'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../lib/core');
const { FileStore } = require('../lib/store-file');

test('32 Santas see only their outgoing match, including late clues that cannot be edited', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'santa-list-'));
  const file = path.join(directory, 'state.json');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const seedNames = Array.from({ length: 32 }, (_, i) => 'Santa ' + i);
  const open = () => createCore({ store: new FileStore(file), adminKey: 'host', seedNames });
  let game = open();
  let hostSession;
  async function send(r, body, status = 200) {
    const result = await game.handle({ r, body, method: body ? 'POST' : 'GET',
      headers: r.startsWith('admin-') ? { 'x-admin-session': hostSession } : {} });
    assert.equal(result.status, status, r);
    return JSON.parse(result.body);
  }
  hostSession = (await send('admin-login', { password: 'host' })).session;
  const { names } = await send('names');
  assert.equal(names.length, 32);
  await send('admin-remove', { id: names[0].id }, 403);
  await send('admin-reset', { scope: 'all' }, 403);
  assert.deepEqual((await send('names')).names, names);
  const accounts = names.map(({ id }, i) => ({ id, pin: String(1000 + i) }));
  const lists = names.map(({ name }) => ({
    wishes: 'Book for ' + name, interests: 'Music', hobbies: 'Painting', color: 'Red',
  }));
  const first = await send('claim', accounts[0]);
  const token = first.token;
  await send('wishlist', { wishlist: lists[0] }, 401);
  await send('wishlist', { token, wishlist: { wishes: ' ' } }, 400);
  await send('wishlist', { token, wishlist: { hobbies: 'a'.repeat(181) } }, 400);
  await send('wishlist', { token, wishlist: { ...lists[0], santa: 'fake' } });
  const initialRoster = (await send('admin-state')).people;
  assert.equal(initialRoster.filter(p => p.wishlistVersion).length, 1);
  assert.equal(initialRoster.find(p => p.id === names[0].id).hasDrawn, false);
  assert.deepEqual(await send('admin-wishlist', { id: names[1].id }), { wishlist: null });
  await send('admin-wishlist', { id: 'missing' }, 404);
  for (const headers of [{}, { 'x-admin-key': 'wrong' }]) {
    const denied = await game.handle({ r: 'admin-wishlist', method: 'POST', headers, body: { token, id: names[0].id } });
    assert.equal(denied.status, 401);
    assert.ok(!denied.body.includes('Book for'));
  }
  await send('admin-phase', { phase: 'closed' });
  await send('draw', { token }, 409);
  await send('admin-phase', { phase: 'draw' });
  const initial = await send('draw', { token });
  await send('admin-reset', { scope: 'unknown' }, 400);
  assert.deepEqual((await send('session', { token })).match, initial.match);
  assert.equal(initial.match.wishlist, null);
  const late = names.findIndex(n => n.name === initial.match.name);
  const players = [first, ...await Promise.all(accounts.slice(1).map(a => send('claim', a)))];
  assert.equal(players[late].match, null);
  assert.equal(players[late].me.wishlist, null);
  assert.equal(JSON.stringify(players[late]).includes(lists[0].wishes), false);
  const save = (i, wishlist) => send('wishlist', { token: players[i].token, wishlist });
  await save(late, lists[late]);
  assert.equal((await send('session', { token })).match.unread, true);
  const matches = await Promise.all(players.map(({ token }) => send('draw', { token })));
  assert.equal(new Set(matches.map(p => p.match.name)).size, 32);
  await Promise.all(lists.map((list, i) => save(i, list)));
  for (const route of ['names', 'admin-state', 'stats']) {
    assert.equal(JSON.stringify(await send(route)).includes('Book for'), false);
  }
  game = open();
  const desk = (await send('admin-state')).people;
  assert.equal(desk.length, 32);
  for (const [i, { id }] of names.entries()) {
    const person = desk.find(p => p.id === id);
    assert.equal(person.gifteeName, matches[i].match.name);
    assert.equal(desk.find(p => p.id === person.gifteeId).name, person.gifteeName);
    const { wishlist } = await send('admin-wishlist', { id });
    assert.ok(person.wishlistVersion);
    assert.deepEqual(wishlist, { ...lists[i], version: person.wishlistVersion });
  }
  for (const [i, account] of accounts.entries()) {
    const result = await send('login', account);
    const j = names.findIndex(n => n.name === result.match.name);
    assert.notEqual(j, i);
    assert.equal(matches[i].match.name, result.match.name);
    assert.equal(result.match.unread, true);
    assert.equal(result.me.wishlist.wishes, lists[i].wishes);
    const { version, ...fields } = result.match.wishlist;
    assert.deepEqual(fields, lists[j]);
    assert.deepEqual(Object.keys(result).sort(), ['match', 'me', 'ride', 'stats', 'token']);
    const auth = { token: result.token };
    await send('wishlist-seen', { ...auth, version });
    assert.equal((await send('session', auth)).match.unread, false);
  }
  await save(late, lists[late]);
  assert.equal((await send('session', { token })).match.unread, false);
  const old = (await send('session', { token })).match.wishlist;
  for (const key of Object.keys(lists[late])) {
    const wishlist = { ...lists[late], [key]: 'Changed' };
    const blocked = await send('wishlist', { token: players[late].token, wishlist }, 409);
    assert.deepEqual(blocked.wishlist, old);
  }
  assert.deepEqual((await send('admin-wishlist', { id: names[late].id })).wishlist, old);
  await send('wishlist-seen', { token, version: 'stale' }, 409);
  assert.equal((await send('login', accounts[0])).match.unread, false);
  await send('admin-reset', { scope: 'matches' });
  for (const account of accounts) await send('admin-resetpin', account);
  assert.deepEqual(await send('stats'), { phase: 'draw', total: 32, joined: 0, drawn: 0 });
  const again = await send('claim', accounts[0]);
  assert.deepEqual(again.me.wishlist.wishes, lists[0].wishes);
  await send('wishlist', { token: again.token, wishlist: { wishes: 'Replacement' } }, 409);
  await send('session', { token }, 401);
});

test('one winner for simultaneous wishlist saves, including partial lists and retries', async () => {
  const { StateStore } = require('../lib/store-state');
  const game = createCore({ store: new StateStore(), adminKey: 'host', seedNames: ['Alice', 'Bob'] });
  const post = (r, body) => game.handle({ r, method: 'POST', body });
  const { names } = JSON.parse((await game.handle({ r: 'names', method: 'GET' })).body);
  const { token } = JSON.parse((await post('claim', { id: names[0].id, pin: '1234' })).body);
  const save = wishlist => post('wishlist', { token, wishlist });
  const responses = await Promise.all([save({ color: 'Pink' }), save({ color: 'Green' })]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const original = JSON.parse(responses.find(r => r.status === 200).body).me.wishlist;
  assert.equal(original.wishes, '');
  assert.equal((await save({ color: original.color, wishes: 'New gift' })).status, 409);
  const retry = await save({ color: original.color });
  assert.equal(retry.status, 200);
  assert.deepEqual(JSON.parse(retry.body).me.wishlist, original);
});
