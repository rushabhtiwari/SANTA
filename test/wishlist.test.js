'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../lib/core');
const { FileStore } = require('../lib/store-file');

test('32 Santas see only their outgoing match, including late clues and revisions', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'santa-list-'));
  const file = path.join(directory, 'state.json');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const seedNames = Array.from({ length: 32 }, (_, i) => 'Santa ' + i);
  const open = () => createCore({ store: new FileStore(file), adminKey: 'host', seedNames });
  let game = open();
  async function send(r, body, status = 200) {
    const result = await game.handle({ r, body, method: body ? 'POST' : 'GET',
      headers: r.startsWith('admin-') ? { 'x-admin-key': 'host' } : {} });
    assert.equal(result.status, status, r);
    return JSON.parse(result.body);
  }
  const { names } = await send('names');
  assert.equal(names.length, 32);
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
  await send('admin-phase', { phase: 'closed' });
  await send('draw', { token }, 409);
  await send('admin-phase', { phase: 'draw' });
  const initial = await send('draw', { token });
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
  await save(late, { wishes: 'Revised' });
  await send('wishlist-seen', { token, version: old.version }, 409);
  assert.equal((await send('login', accounts[0])).match.unread, true);
  await send('admin-reset', { scope: 'matches' });
  for (const account of accounts) await send('admin-resetpin', account);
  assert.deepEqual(await send('stats'), { phase: 'draw', total: 32, joined: 0, drawn: 0 });
  await send('claim', accounts[0]);
  await send('session', { token }, 401);
});
