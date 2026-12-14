'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCore } = require('../lib/core');
const { FileStore } = require('../lib/store-file');

test('each participant gets one ride, independent of the gift draw', async (t) => {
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
  async function request(r, body, status = 200) {
    const result = await game.handle({
      r,
      body,
      method: body ? 'POST' : 'GET',
      headers: r.startsWith('admin-') ? { 'x-admin-key': adminKey } : {},
    });
    assert.equal(result.status, status, r);
    return JSON.parse(result.body);
  }
  const {
    names: [a, b],
  } = await request('names');
  await request('ride-start', {}, 401);
  const { token } = await request('claim', { id: a.id, pin: '1378' });
  const attempts = await Promise.all(
    Array.from({ length: 10 }, () => game.handle({ r: 'ride-start', method: 'POST', body: { token } })),
  );
  assert.equal(attempts.filter((r) => r.status === 200).length, 1);
  assert.equal(attempts.filter((r) => r.status === 409).length, 9);
  const { receipt } = JSON.parse(attempts.find((r) => r.status === 200).body);
  game = create();
  assert.deepEqual((await request('session', { token })).ride, { used: true, score: null });
  await request('ride-start', { token }, 409);
  await request('ride-finish', { token, receipt, score: 99 }, 400);
  await request('ride-finish', { token, receipt, score: 0 });
  await request('ride-finish', { token, receipt, score: 7 }, 409);
  const draw = await request('draw', { token });
  assert.equal(draw.match.name, b.name);
  assert.deepEqual((await request('draw', { token })).match, draw.match);
  await request('admin-resetpin', { id: a.id });
  const signedIn = await request('claim', { id: a.id, pin: '9012' });
  assert.deepEqual(signedIn.ride, { used: true, score: 0 });
  await request('ride-start', { token: signedIn.token }, 409);
  const second = await request('claim', { id: b.id, pin: '1489' });
  await request('ride-start', { token: second.token });
  await request('ride-finish', { token: second.token, receipt, score: 12 }, 409);
});
