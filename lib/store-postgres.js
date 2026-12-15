'use strict';

const { Pool } = require('pg');
const { StateStore } = require('./store-state');
const { createCore } = require('./core');

function createPool(connectionString) {
  const url = new URL(connectionString);
  if (url.hostname.endsWith('.neon.tech')) url.searchParams.set('sslmode', 'verify-full');
  const pool = new Pool({ connectionString: url.href, max: 5, connectionTimeoutMillis: 10000 });
  pool.on('error', err => console.error('Idle database connection failed', err.code));
  return pool;
}

// A whole office game fits in one row (300 people maximum). Lock that row
// for a mutation so different function instances cannot award the same turn.
async function initGame(pool, gameId, state = {}) {
  await pool.query('CREATE TABLE IF NOT EXISTS santa_games (id text PRIMARY KEY, state jsonb NOT NULL)');
  // Retired builds authenticate with only the original setup key. Give them
  // an empty, paused game instead of access to the password-managed roster.
  if (gameId === 'office-host') {
    await pool.query(`
      WITH moved AS (
        UPDATE santa_games SET id = $1
        WHERE id = 'office' AND NOT EXISTS (SELECT 1 FROM santa_games WHERE id = $1)
        RETURNING id
      )
      INSERT INTO santa_games (id, state)
      SELECT 'office', '{"seeded":true,"meta":{"phase":"closed","memes":[]}}'::jsonb FROM moved
    `, [gameId]);
  }
  const result = await pool.query(
    'INSERT INTO santa_games (id, state) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [gameId, state],
  );
  return result.rowCount === 1;
}

function postgresGame({ pool, adminKey, gameId = 'office-host', seedNames }) {
  if (!adminKey) throw new Error('Missing Host key');
  let ready;
  const read = 'SELECT state FROM santa_games WHERE id = $1';
  const run = (store, req) => createCore({ store, adminKey, seedNames }).handle(req);

  async function handle(req) {
    ready ??= initGame(pool, gameId).catch(err => { ready = null; throw err; });
    await ready;
    // Wishlist polling reads a single consistent snapshot without locking the draw.
    if (req.method === 'GET' || (req.method === 'POST' && ['session', 'admin-wishlist', 'ride-leaderboard'].includes(req.r))) {
      const { rows: [row] } = await pool.query(read, [gameId]);
      if (row.state.seeded || !(seedNames?.length ?? process.env.SANTA_NAMES)) {
        return run(new StateStore(row.state), req);
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [row] } = await client.query(read + ' FOR UPDATE', [gameId]);
      const store = new StateStore(row.state);
      const result = await run(store, req);
      // Failed PIN attempts are intentional writes even when the response is 401.
      if (store.dirty && result.status < 500) {
        await client.query('UPDATE santa_games SET state = $2 WHERE id = $1', [gameId, store.s]);
      }
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  return { handle };
}

module.exports = { createPool, initGame, postgresGame };
