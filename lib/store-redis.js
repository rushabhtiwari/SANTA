'use strict';
/*
 * Storage on Upstash Redis over its REST API (what Vercel's "Upstash for Redis"
 * integration gives you). No npm packages: plain fetch.
 *
 * Every draw runs inside a short Redis lock, so even if all 32 people press
 * Stop at the same second, draws happen one at a time and no one can be
 * picked twice.
 */
const crypto = require('crypto');

const P = '{santa}:';
const K = {
  people: P + 'people', // hash  id -> JSON {id, name, createdAt}
  pins: P + 'pins',     // hash  id -> PIN hash
  fails: P + 'fails',   // hash  id -> wrong PIN count
  giftee: P + 'giftee', // hash  santaId -> gifteeId
  rides: P + 'rides',
  seen: P + 'seen',
  meta: P + 'meta',     // hash  phase, memes
  lock: P + 'lock',
  seeded: P + 'seeded',
  hostAuth: P + 'host-auth',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const toObj = arr => {
  const o = {};
  if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) o[arr[i]] = arr[i + 1];
  else if (arr && typeof arr === 'object') Object.assign(o, arr);
  return o;
};

class RedisStore {
  constructor({ url, token, fetchImpl } = {}) {
    if (!url || !token) {
      const err = new Error('No database connected. In Vercel, open Storage, add Upstash for Redis to this project, then redeploy.');
      err.code = 'NO_STORE';
      throw err;
    }
    this.url = url.replace(/\/$/, '');
    this.token = token;
    this.fetch = fetchImpl || fetch;
  }

  async cmd(...args) {
    const res = await this.fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args.map(String)),
    });
    const json = await res.json();
    if (json.error) throw new Error(`Redis: ${json.error}`);
    return json.result;
  }

  async pipe(cmds) {
    const res = await this.fetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmds.map(c => c.map(String))),
    });
    const json = await res.json();
    if (!Array.isArray(json)) throw new Error(`Redis: ${json.error || 'pipeline failed'}`);
    return json.map(r => { if (r.error) throw new Error(`Redis: ${r.error}`); return r.result; });
  }

  async getHostAuth() { return this.cmd('GET', K.hostAuth); }
  async replaceHostAuth(previous, next) {
    if (previous === null) return await this.cmd('SET', K.hostAuth, next, 'NX') === 'OK';
    const script = "if redis.call('GET',KEYS[1]) ~= ARGV[1] then return 0 end " +
      "redis.call('SET',KEYS[1],ARGV[2]) return 1";
    return Number(await this.cmd('EVAL', script, 1, K.hostAuth, previous, next)) === 1;
  }

  /* people */
  async getPeople() {
    return Object.values(toObj(await this.cmd('HGETALL', K.people)))
      .map(v => JSON.parse(v)).sort((a, b) => a.createdAt - b.createdAt);
  }
  async getPerson(id) {
    const v = await this.cmd('HGET', K.people, id);
    return v ? JSON.parse(v) : null;
  }
  async saveWishlistOnce(id, wishlist) {
    const script = `
      local raw = redis.call('HGET', KEYS[1], ARGV[1])
      if not raw then return nil end
      local person = cjson.decode(raw)
      if person.wishlist and person.wishlist ~= cjson.null then
        return cjson.encode(person.wishlist)
      end
      person.wishlist = cjson.decode(ARGV[2])
      redis.call('HSET', KEYS[1], ARGV[1], cjson.encode(person))
      return ARGV[2]
    `;
    const saved = await this.cmd('EVAL', script, 1, K.people, id, JSON.stringify(wishlist));
    return saved ? JSON.parse(saved) : null;
  }
  async addPeople(list) {
    if (list.length) await this.cmd('HSET', K.people, ...list.flatMap(p => [p.id, JSON.stringify(p)]));
  }
  async trySeedOnce() { return (await this.cmd('SET', K.seeded, '1', 'NX')) === 'OK'; }

  /* PINs */
  async getPins() { return toObj(await this.cmd('HGETALL', K.pins)); }
  async getPin(id) { return this.cmd('HGET', K.pins, id); }
  async claimPin(id, hash) { return Number(await this.cmd('HSETNX', K.pins, id, hash)) === 1; }
  async resetPin(id) { await this.pipe([['HDEL', K.pins, id], ['HDEL', K.fails, id]]); }
  async getFails(id) { return Number(await this.cmd('HGET', K.fails, id)) || 0; }
  async getAllFails() {
    const o = toObj(await this.cmd('HGETALL', K.fails));
    for (const k of Object.keys(o)) o[k] = Number(o[k]);
    return o;
  }
  async incrFail(id) { return Number(await this.cmd('HINCRBY', K.fails, id, 1)); }
  async clearFails(id) { await this.cmd('HDEL', K.fails, id); }

  async getRides(slots) { return this.cmd('HMGET', K.rides, ...slots); }
  async startRide(id, receipt) {
    return Number(await this.cmd('HSETNX', K.rides, id, receipt)) === 1;
  }
  async finishRide(id, receipt, score) {
    const script = "if redis.call('HGET',KEYS[1],ARGV[1]) ~= ARGV[2] then return 0 end " +
      "redis.call('HSET',KEYS[1],ARGV[1],ARGV[3]) return 1";
    return Number(await this.cmd('EVAL', script, 1, K.rides, id, receipt, score)) === 1;
  }

  /* matches */
  async getMatches() { return toObj(await this.cmd('HGETALL', K.giftee)); }
  async getSeen(id) { return this.cmd('HGET', K.seen, id); }
  async markSeen(id, version) { await this.cmd('HSET', K.seen, id, version); }
  async clearMatches() { await this.cmd('DEL', K.giftee, K.seen); }

  /**
   * Atomic draw. Takes the lock, re-reads the latest matches, lets `pick`
   * choose from them, writes the result, releases the lock.
   */
  async draw(santaId, pick) {
    const lockToken = crypto.randomUUID();
    let locked = false;
    for (let i = 0; i < 80 && !locked; i++) {
      locked = (await this.cmd('SET', K.lock, lockToken, 'NX', 'PX', 10000)) === 'OK';
      if (!locked) await sleep(60 + crypto.randomInt(140));
    }
    if (!locked) { const e = new Error('busy'); e.code = 'BUSY'; throw e; }
    try {
      const [ids, matchArr] = await this.pipe([['HKEYS', K.people], ['HGETALL', K.giftee]]);
      const matches = toObj(matchArr);
      if (matches[santaId]) return matches[santaId];
      if (!ids.includes(santaId)) return null;
      const chosen = pick(ids.map(id => ({ id, giftee: matches[id] || null })));
      if (!chosen) return null;
      // HSETNX: belt and braces — a Santa can only ever be written once.
      const ok = Number(await this.cmd('HSETNX', K.giftee, santaId, chosen.id)) === 1;
      return ok ? chosen.id : await this.cmd('HGET', K.giftee, santaId);
    } finally {
      if ((await this.cmd('GET', K.lock)) === lockToken) await this.cmd('DEL', K.lock);
    }
  }

  /* settings */
  async getMeta() {
    const m = toObj(await this.cmd('HGETALL', K.meta));
    let memes = [];
    try { memes = JSON.parse(m.memes || '[]'); } catch { /* ignore */ }
    return { phase: m.phase === 'closed' ? 'closed' : 'draw', memes };
  }
  async setMeta(partial) {
    const args = [];
    if (partial.phase) args.push('phase', partial.phase);
    if (partial.memes) args.push('memes', JSON.stringify(partial.memes));
    if (args.length) await this.cmd('HSET', K.meta, ...args);
  }
}

module.exports = { RedisStore, KEYS: K };
