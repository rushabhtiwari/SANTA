'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createPool, initGame, postgresGame } = require('../lib/store-postgres');
const fs = require('node:fs');
const path = require('node:path');

test('office roster protection rejects older clients dropping one or all people', {
  skip: !process.env.SANTA_TEST_DATABASE_URL,
}, async () => {
  const pool = createPool(process.env.SANTA_TEST_DATABASE_URL);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const schema = 'test_' + randomUUID().replaceAll('-', '');
    await db.query('CREATE SCHEMA ' + schema);
    await db.query('SET LOCAL search_path TO ' + schema);
    await db.query('CREATE TABLE santa_games (id text PRIMARY KEY, state jsonb NOT NULL)');
    await db.query(fs.readFileSync(path.join(__dirname, '../db/protect-roster.sql'), 'utf8'));
    const people = [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }];
    await db.query("INSERT INTO santa_games VALUES ('office', $1)", [{ people }]);
    const write = people => db.query("UPDATE santa_games SET state = $1 WHERE id = 'office'", [{ people }]);
    await write([...people, { id: 'c', name: 'Cara' }]);
    for (const shortened of [people, []]) {
      await db.query('SAVEPOINT before_attempt');
      await assert.rejects(write(shortened), { code: '23514' });
      await db.query('ROLLBACK TO before_attempt');
    }
    await write([{ ...people[0], wishlist: { wishes: 'Book' } }, people[1], { id: 'c', name: 'Cara' }]);
    const before = (await db.query("SELECT state FROM santa_games WHERE id='office'")).rows[0].state;
    for (let i = 0; i < 2; i++) await initGame(db, 'office-host');
    const games = (await db.query('SELECT state FROM santa_games ORDER BY id')).rows;
    assert.deepEqual(games[0].state, { seeded: true, meta: { phase: 'closed', memes: [] } });
    assert.deepEqual(games[1].state, before);
    await db.query('SAVEPOINT before_wishlist_edit');
    await assert.rejects(db.query("UPDATE santa_games SET state = jsonb_set(state, '{people,0,wishlist,wishes}', '1') WHERE id = 'office-host'"), { code: '23514' });
    await db.query('ROLLBACK TO before_wishlist_edit');
    await db.query("UPDATE santa_games SET state = state #- '{people,0,wishlist}' WHERE id = 'office-host'");
    await assert.rejects(db.query("UPDATE santa_games SET state = '{}' WHERE id = 'office-host'"), { code: '23514' });
  } finally {
    await db.query('ROLLBACK');
    db.release();
    await pool.end();
  }
});

test('Postgres serializes simultaneous draws and ride claims', {
  skip: !process.env.SANTA_TEST_DATABASE_URL,
}, async t => {
  const pool = createPool(process.env.SANTA_TEST_DATABASE_URL);
  const gameId = 'test-' + randomUUID();
  t.after(async () => {
    try { await pool.query('DELETE FROM santa_games WHERE id = $1', [gameId]); }
    finally { await pool.end(); }
  });
  const options = {
    pool, gameId, adminKey: randomUUID(),
    seedNames: Array.from({ length: 32 }, (_, i) => 'Guest ' + i),
  };
  const game = postgresGame(options);
  const send = (r, body) => game.handle({ r, body, method: body ? 'POST' : 'GET', headers: {} });
  const data = result => {
    assert.equal(result.status, 200);
    return JSON.parse(result.body);
  };
  const { names } = data(await send('names'));
  assert.equal(names.length, 32);
  const players = await Promise.all(names.map(async ({ id }) => {
    const claim = data(await send('claim', { id, pin: '1234' }));
    assert.deepEqual(claim.ride, { used: false, remaining: 2, score: null });
    return claim.token;
  }));
  const token = players[0];
  const attempts = await Promise.all(Array.from({ length: 10 }, () => send('ride-start', { token })));
  assert.equal(attempts.filter(a => a.status === 409).length, 8);
  const [{ receipt }, other] = attempts.filter(a => a.status === 200).map(data);
  data(await send('ride-finish', { token, receipt, score: 4 }));
  data(await send('ride-finish', { token, receipt: other.receipt, score: 37 }));
  const matches = await Promise.all(players.map(async token =>
    data(await send('draw', { token })).match.name));
  assert.equal(new Set(matches).size, 32);
  assert.ok(matches.every((name, i) => name !== names[i].name));
  const submissions = await Promise.all(['Tea', 'Coffee'].map(wishes =>
    send('wishlist', { token, wishlist: { wishes } })));
  assert.deepEqual(submissions.map(r => r.status).sort(), [200, 409]);
  const winner = data(submissions.find(r => r.status === 200)).me.wishlist;
  assert.deepEqual(data(await send('session', { token })).me.wishlist, winner);
  await Promise.all(players.slice(1).map((token, i) =>
    send('wishlist', { token, wishlist: { wishes: 'Tea for ' + names[i + 1].name } }).then(data)));
  const reopened = postgresGame(options);
  const headers = { 'x-admin-session': data(await send('admin-login', { password: options.adminKey })).session };
  const roster = data(await reopened.handle({ method: 'GET', r: 'admin-state', headers })).people;
  assert.equal(roster.filter(p => p.wishlistVersion).length, 32);
  const owner = roster.find(p => p.name === matches[0]);
  const details = data(await reopened.handle({
    method: 'POST', r: 'admin-wishlist', body: { id: owner.id }, headers,
  }));
  assert.equal(details.wishlist.wishes, 'Tea for ' + owner.name);
  assert.equal(details.wishlist.version, owner.wishlistVersion);
  const session = data(await reopened.handle({ method: 'POST', r: 'session', body: { token }, headers: {} }));
  assert.equal(session.match.name, matches[0]);
  assert.equal(session.match.wishlist.wishes, 'Tea for ' + matches[0]);
  assert.equal(session.match.unread, true);
  data(await send('wishlist-seen', { token, version: session.match.wishlist.version }));
  assert.equal(data(await send('session', { token })).match.unread, false);
  assert.deepEqual(session.ride, { used: true, remaining: 0, score: 37 });
  assert.deepEqual(data(await send('ride-leaderboard', { token })).scores,
    [{ name: names[0].name, me: true, score: 37, rank: 1 }]);
  await Promise.all(players.slice(1).map(async (token, i) => {
    for (const score of [i, i + 1]) {
      const { receipt } = data(await send('ride-start', { token }));
      data(await send('ride-finish', { token, receipt, score }));
    }
    assert.equal((await send('ride-start', { token })).status, 409);
  }));
  const { scores } = data(await send('ride-leaderboard', { token }));
  assert.equal(scores.length, 32);
  assert.deepEqual(scores.map(row => row.score), [37, ...Array.from({ length: 31 }, (_, i) => 31 - i)]);
  const newPassword = randomUUID();
  const change = () => reopened.handle({ method: 'POST', r: 'admin-password', headers,
    body: { password: options.adminKey, newPassword, confirmPassword: newPassword } });
  const changes = await Promise.all([change(), change()]);
  assert.deepEqual(changes.map(r => r.status).sort(), [200, 401]);
  assert.equal((await send('admin-login', { password: options.adminKey })).status, 401);
  const sessionId = data(await send('admin-login', { password: newPassword })).session;
  const after = data(await game.handle({ method: 'GET', r: 'admin-state', headers: { 'x-admin-session': sessionId } }));
  assert.deepEqual(after.people, roster);
  assert.deepEqual(data(await send('ride-leaderboard', { token })).scores, scores);
});
