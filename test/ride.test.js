'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../lib/core');
const { FileStore } = require('../lib/store-file');

test('two rides per participant survive restarts and PIN resets, independent of the draw', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'santa-ride-'));
  const file = path.join(directory, 'state.json');
  t.after(() => {
    fs.rmSync(file, { force: true });
    fs.rmSync(path.join(directory, 'rides'), { recursive: true, force: true });
    fs.rmdirSync(directory);
  });
  const adminKey = 'test-host';
  const create = () => createCore({ store: new FileStore(file), adminKey, seedNames: ['A', 'B'] });
  let game = create();
  let hostSession;
  async function request(r, body, status = 200) {
    const result = await game.handle({
      r,
      body,
      method: body ? 'POST' : 'GET',
      headers: r.startsWith('admin-') ? { 'x-admin-session': hostSession } : {},
    });
    assert.equal(result.status, status, r);
    return JSON.parse(result.body);
  }
  hostSession = (await request('admin-login', { password: adminKey })).session;
  const {
    names: [a, b],
  } = await request('names');
  await request('ride-start', {}, 401);
  const { token, ride } = await request('claim', { id: a.id, pin: '1378' });
  assert.deepEqual(ride, { used: false, remaining: 2, score: null });
  const attempts = await Promise.all(
    Array.from({ length: 10 }, () => game.handle({ r: 'ride-start', method: 'POST', body: { token } })),
  );
  assert.equal(attempts.filter((r) => r.status === 200).length, 2);
  assert.equal(attempts.filter((r) => r.status === 409).length, 8);
  const [receipt, other] = attempts.filter(r => r.status === 200).map(r => JSON.parse(r.body).receipt);
  assert.notEqual(receipt, other);
  game = create();
  assert.deepEqual((await request('session', { token })).ride, { used: true, remaining: 0, score: null });
  await request('ride-start', { token }, 409);
  await request('ride-finish', { token, receipt, score: 152 }, 400);
  await request('ride-finish', { token, receipt: other, score: 151 });
  await request('ride-finish', { token, receipt, score: 0 });
  await request('ride-finish', { token, receipt, score: 7 }, 409);
  const draw = await request('draw', { token });
  assert.equal(draw.match.name, b.name);
  assert.deepEqual((await request('draw', { token })).match, draw.match);
  await request('admin-resetpin', { id: a.id });
  const signedIn = await request('claim', { id: a.id, pin: '9012' });
  assert.deepEqual(signedIn.ride, { used: true, remaining: 0, score: 151 });
  await request('ride-start', { token: signedIn.token }, 409);
  fs.writeFileSync(new FileStore(file).rideFile(b.id), '18'); // pre-upgrade ride
  const second = await request('claim', { id: b.id, pin: '1489' });
  assert.deepEqual(second.ride, { used: false, remaining: 1, score: 18 });
  const final = await request('ride-start', { token: second.token });
  assert.equal(final.ride.remaining, 0);
  await request('ride-start', { token: second.token }, 409);
  await request('ride-finish', { token: signedIn.token, receipt: final.receipt, score: 12 }, 409);
  await request('ride-finish', { token: second.token, receipt, score: 12 }, 409);
  const tickets = fs.readdirSync(path.join(directory, 'rides'));
  await request('admin-reset', { scope: 'all' }, 403);
  await request('admin-remove', { id: a.id }, 403);
  assert.deepEqual(fs.readdirSync(path.join(directory, 'rides')), tickets);
  assert.equal((await request('session', { token: signedIn.token })).match.name, b.name);
});

test('standings include one best score per player, shared ranks and zero scores', async () => {
  const { StateStore } = require('../lib/store-state');
  const store = new StateStore();
  const game = createCore({ store, adminKey: 'host', seedNames: ['Alice', 'Ben', 'Cara', 'Dev', 'Eli'] });
  async function send(r, body, status = 200) {
    const result = await game.handle({ r, body, method: body ? 'POST' : 'GET' });
    assert.equal(result.status, status, r);
    return JSON.parse(result.body);
  }
  await send('ride-leaderboard', {}, 401);
  const { names } = await send('names');
  const tokens = await Promise.all(names.map(async p => (await send('claim', { id: p.id, pin: '1001' })).token));
  const standings = () => send('ride-leaderboard', { token: tokens[1] });
  assert.deepEqual((await standings()).scores, []);
  async function play(token, score) {
    const { receipt } = await send('ride-start', { token });
    if (score != null) await send('ride-finish', { token, receipt, score });
  }
  await play(tokens[0], 0);
  await play(tokens[1], 31);
  await play(tokens[1], 3);
  await play(tokens[2], 6);
  await play(tokens[2], 31);
  await play(tokens[3], 24);
  await play(tokens[4]); // abandoned ride
  assert.deepEqual((await standings()).scores, [
    { name: 'Ben', score: 31, me: true, rank: 1 },
    { name: 'Cara', score: 31, me: false, rank: 1 },
    { name: 'Dev', score: 24, me: false, rank: 3 },
    { name: 'Alice', score: 0, me: false, rank: 4 },
  ]);
});
