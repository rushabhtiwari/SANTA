'use strict';
/*
 * Vercel serverless function: every API call goes to /api/santa?r=<action>.
 * Needs two things set in the Vercel project:
 *   - ADMIN_KEY: initial Host desk password and stable player signing secret
 *   - Neon Postgres (DATABASE_URL) or Upstash Redis (KV_REST_API_URL / KV_REST_API_TOKEN)
 */
const { createCore } = require('../lib/core');
const { RedisStore } = require('../lib/store-redis');
const { createPool, postgresGame } = require('../lib/store-postgres');

let core = null;

function getCore() {
  if (!core) {
    if (process.env.DATABASE_URL && !process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL) {
      core = postgresGame({ pool: createPool(process.env.DATABASE_URL), adminKey: process.env.ADMIN_KEY });
      return core;
    }
    const store = new RedisStore({
      url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
    });
    core = createCore({ store, adminKey: process.env.ADMIN_KEY });
  }
  return core;
}

async function readBody(req) {
  try {
    if (req.body && typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  } catch { return {}; }
  return {};
}

module.exports = async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let out;
  try {
    out = await getCore().handle({
      r: req.query?.r,
      method: req.method,
      body: req.method === 'POST' ? await readBody(req) : {},
      headers: req.headers,
    });
  } catch (err) {
    console.error('Santa API failed', err.code || err.name);
    out = {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: err.code === 'NO_STORE' ? err.message : 'Server error. Check the Vercel logs.' }),
    };
  }
  res.statusCode = out.status;
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  res.end(out.body);
};
