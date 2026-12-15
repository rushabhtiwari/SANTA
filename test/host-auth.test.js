'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../lib/store-file');
const { StateStore } = require('../lib/store-state');
const { createCore } = require('../lib/core');

test('password changes revoke every host session, survive restart and preserve the player game', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-change-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'state.json');
  const setup = crypto.randomUUID();
  const open = (adminKey = setup) => createCore({ store: new FileStore(file), adminKey, seedNames: ['Alice', 'Bob'] });
  let app = open();
  async function send(r, body, session, status = 200) {
    const res = await app.handle({ r, method: body ? 'POST' : 'GET', body,
      headers: { 'x-admin-session': session, 'x-admin-key': setup } });
    assert.equal(res.status, status, r);
    return JSON.parse(res.body);
  }
  const login = async (password, status) => (await send('admin-login', { password }, null, status)).session;
  const change = (session, password, newPassword, status, confirmPassword = newPassword) =>
    send('admin-password', { password, newPassword, confirmPassword }, session, status);
  const id = (await send('names')).names[0].id;
  const { token } = await send('claim', { id, pin: '1234' });
  await send('wishlist', { token, wishlist: { wishes: 'A surprise' } });
  const { receipt } = await send('ride-start', { token });
  await send('ride-finish', { token, receipt, score: 12 });
  const player = await send('draw', { token });
  const next = '✨ ' + crypto.randomUUID() + ' ☃';
  await send('admin-state', null, null, 401);
  await change(null, setup, next, 401);
  const a = await login(setup);
  const b = await login(setup);
  await change(a, 'incorrect', next, 400);
  await change(a, setup, 'too short', 400);
  await change(a, setup, next, 400, next + 'x');
  await change(a, setup, setup, 400);
  const before = await send('admin-state', null, b);
  await change(a, setup, next);
  await send('admin-state', null, a, 401);
  await send('admin-reset', { scope: 'draws' }, b, 401);
  await send('admin-export', null, b, 401);
  await login(setup, 401);
  app = open();
  assert.deepEqual(await send('session', { token }), player);
  const c = await login(next);
  assert.deepEqual(await send('admin-state', null, c), before);
  const saved = fs.readFileSync(file, 'utf8');
  for (const value of [setup, next, a, b, c]) assert.ok(!saved.includes(value));
  await change(c, next, setup, 400);
  const last = crypto.randomUUID();
  await change(c, next, last);
  const alternate = crypto.randomUUID();
  app = open(alternate);
  await login(alternate, 401);
  await login(next, 401);
  const d = await login(last);
  await send('admin-logout', {}, d);
  await send('admin-state', null, d, 401);
});

test('host sessions expire and repeated failures trigger a temporary cooldown', async t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const adminKey = crypto.randomUUID();
  const app = createCore({ store: new StateStore(), adminKey, seedNames: [] });
  const login = password => app.handle({ r: 'admin-login', method: 'POST', body: { password } });
  const session = JSON.parse((await login(adminKey)).body).session;
  for (let i = 0; i < 10; i++) assert.equal((await login('wrong')).status, 401);
  assert.equal((await login(adminKey)).status, 429);
  Date.now.mock.mockImplementation(() => now + 12 * 3600 * 1000);
  const result = await app.handle({ r: 'admin-state', method: 'GET', headers: { 'x-admin-session': session } });
  assert.equal(result.status, 401);
  assert.equal((await login(adminKey)).status, 200);
});
