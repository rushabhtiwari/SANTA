'use strict';
/*
 * All game rules live here. The Vercel function (api/santa.js) and the local
 * server (server.js) both call core.handle(); only the storage differs.
 */
const crypto = require('crypto');
const { pickGiftee } = require('./draw');
const { rideSlots, rideView, leaderboard } = require('./rides');
const { buildXlsx } = require('./xlsx');
const SEED_NAMES = (process.env.SANTA_NAMES || '').split(/[,\r\n]+/).map(name => name.trim()).filter(Boolean);

const MAX_PEOPLE = 300;
const MAX_MEMES = 30;
const MAX_PIN_FAILS = 8;

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

/** Convert uppercase names to title case. Keep mixed case as typed. */
function niceName(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().split(' ').map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

function cleanUrl(raw, { httpsOnly = false } = {}) {
  const s = String(raw || '').trim();
  if (!s) return '';
  let u;
  try { u = new URL(s); } catch { return null; }
  const ok = httpsOnly ? u.protocol === 'https:' : /^https?:$/.test(u.protocol);
  return ok && s.length <= 500 ? u.toString() : null;
}

const newId = () => 'p' + crypto.randomBytes(6).toString('hex');
// A new claim must revoke old sessions even if the participant reuses their PIN.
function hashPin(id, pin, salt = crypto.randomBytes(16).toString('hex')) {
  const suffix = salt ? ':' + salt : '';
  const hash = crypto.scryptSync(String(pin), 'santa-pin:' + id + suffix, 32).toString('hex');
  return salt ? salt + ':' + hash : hash;
}

function cleanWishlist(input) {
  const fields = {};
  for (const [key, limit] of Object.entries({ wishes: 600, hobbies: 180, interests: 180, color: 60 })) {
    const value = input?.[key] ?? '';
    if (typeof value !== 'string' || value.length > limit) throw new HttpError(400, 'Invalid wishlist field: ' + key);
    fields[key] = value.trim();
  }
  if (!Object.values(fields).some(Boolean)) throw new HttpError(400, 'Add at least one clue for Santa.');
  return fields;
}
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function createCore({ store, adminKey, seedNames = SEED_NAMES }) {
  const secret = crypto.createHash('sha256').update(`santa-session:${adminKey || 'unset'}`).digest();
  // A session token is tied to the person's PIN: resetting the PIN logs them out everywhere.
  const sign = (id, pinHash) => crypto.createHmac('sha256', secret).update(`${id}:${pinHash}`).digest('hex').slice(0, 40);
  const tokenFor = (id, pinHash) => `${id}.${sign(id, pinHash)}`;

  let seedChecked = false;
  async function ensureSeeded() {
    if (seedChecked) return;
    if (seedNames.length && await store.trySeedOnce()) {
      const people = await store.getPeople();
      if (!people.length) await addNames(seedNames, people);
    }
    seedChecked = true;
  }

  async function addNames(names, existing) {
    const seen = new Set(existing.map(p => p.name.toLowerCase()));
    const added = [], skipped = [];
    const now = Date.now();
    for (const raw of names) {
      const name = niceName(raw);
      if (!name) continue;
      if (seen.has(name.toLowerCase()) || existing.length + added.length >= MAX_PEOPLE) { skipped.push(name); continue; }
      seen.add(name.toLowerCase());
      added.push({ id: newId(), name, createdAt: now + added.length });
    }
    if (added.length) await store.addPeople(added);
    return { added, skipped };
  }

  function stats(people, matches, meta, pins) {
    return {
      phase: meta.phase,
      total: people.length,
      joined: pins ? people.filter(p => pins[p.id]).length : undefined,
      drawn: Object.keys(matches).length,
    };
  }

  async function sessionView(person, extra = {}) {
    const [people, matches, meta, pins, ride] = await Promise.all([
      store.getPeople(), store.getMatches(), store.getMeta(), store.getPins(), rideView(store, person.id)
    ]);
    const g = matches[person.id] ? people.find(p => p.id === matches[person.id]) : null;
    const unread = g?.wishlist ? await store.getSeen(person.id) !== g.wishlist.version : false;
    return {
      ...extra,
      me: { name: person.name, hasDrawn: Boolean(g), wishlist: person.wishlist || null },
      ride,
      match: g ? { name: g.name, wishlist: g.wishlist || null, unread } : null,
      stats: stats(people, matches, meta, pins),
    };
  }

  async function requirePlayer(body) {
    const [id, sig] = String(body?.token || '').split('.');
    const pinHash = id && sig ? await store.getPin(id) : null;
    if (!pinHash || !safeEqual(sig, sign(id, pinHash))) throw new HttpError(401, 'Your session ended. Pick your name again.');
    const person = await store.getPerson(id);
    if (!person) throw new HttpError(401, 'Your name is no longer on the list. Ask the host.');
    return person;
  }

  async function requirePersonById(id) {
    const person = id ? await store.getPerson(String(id)) : null;
    if (!person) throw new HttpError(404, 'That name is not on the list. Ask the host to add you.');
    return person;
  }

  function checkPin(pin) {
    if (!/^\d{4}$/.test(String(pin || ''))) throw new HttpError(400, 'Your PIN must be 4 digits.');
  }

  function requireAdmin(headers) {
    if (!adminKey) throw new HttpError(503, 'Set ADMIN_KEY in your hosting settings to use the Host desk.');
    if (!safeEqual(headers['x-admin-key'] || '', adminKey)) throw new HttpError(401, "That admin key isn't right.");
  }

  const rosterLocked = matches => Object.keys(matches).length > 0;
  const LOCKED_MSG = 'Clear all matches before adding names to a draw in progress.';
  const PROTECTED_MSG = 'The host cannot remove participants from the roster.';

  async function route(r, method, body, headers) {
    await ensureSeeded();
    const post = method === 'POST';
    switch (`${method} ${r}`) {
      /* ------------------------------------------------ player */
      case 'GET stats': {
        const [people, matches, meta, pins] = await Promise.all([store.getPeople(), store.getMatches(), store.getMeta(), store.getPins()]);
        return stats(people, matches, meta, pins);
      }
      case 'GET memes':
        return { memes: (await store.getMeta()).memes };

      case 'GET names': {
        const [people, pins, matches, meta] = await Promise.all([store.getPeople(), store.getPins(), store.getMatches(), store.getMeta()]);
        return {
          names: people.map(p => ({ id: p.id, name: p.name, claimed: Boolean(pins[p.id]) }))
            .sort((a, b) => a.name.localeCompare(b.name)),
          stats: stats(people, matches, meta, pins),
        };
      }

      case 'POST claim': { // first visit: set a PIN for your name
        const person = await requirePersonById(body.id);
        checkPin(body.pin);
        const h = hashPin(person.id, body.pin);
        if (!await store.claimPin(person.id, h)) {
          throw new HttpError(409, 'This name already has a PIN. If that wasn’t you, ask the host to reset it.', { claimed: true });
        }
        return sessionView(person, { token: tokenFor(person.id, h) });
      }

      case 'POST login': {
        const person = await requirePersonById(body.id);
        checkPin(body.pin);
        const saved = await store.getPin(person.id);
        if (!saved) throw new HttpError(409, 'No PIN yet for this name. Create one first.', { claimed: false });
        if (await store.getFails(person.id) >= MAX_PIN_FAILS) {
          throw new HttpError(429, 'Too many wrong PINs. Ask the host to reset yours.');
        }
        const salt = saved.includes(':') ? saved.split(':')[0] : '';
        if (!safeEqual(hashPin(person.id, body.pin, salt), saved)) {
          const fails = await store.incrFail(person.id);
          const left = Math.max(0, MAX_PIN_FAILS - fails);
          throw new HttpError(401, left ? `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong PINs. Ask the host to reset yours.');
        }
        await store.clearFails(person.id);
        return sessionView(person, { token: tokenFor(person.id, saved) });
      }

      case 'POST session':
        return sessionView(await requirePlayer(body));

      case 'POST wishlist': {
        const person = await requirePlayer(body);
        const fields = cleanWishlist(body.wishlist);
        if (Object.keys(fields).some(key => fields[key] !== person.wishlist?.[key])) {
          person.wishlist = { ...fields, version: crypto.randomUUID() };
          await store.savePerson(person);
        }
        return sessionView(person);
      }

      case 'POST wishlist-seen': {
        const person = await requirePlayer(body);
        const giftee = (await store.getMatches())[person.id];
        const list = giftee && (await store.getPerson(giftee))?.wishlist;
        if (!list || list.version !== body.version) throw new HttpError(409, 'Wishlist changed. Refresh to see it.');
        await store.markSeen(person.id, list.version);
        return { ok: true };
      }

      case 'POST ride-leaderboard': {
        const { id } = await requirePlayer(body);
        return { scores: await leaderboard(store, id) };
      }

      case 'POST ride-start': {
        const { id } = await requirePlayer(body);
        const receipt = crypto.randomUUID() + '.' + Date.now();
        // Each store claims a slot atomically, even across simultaneous requests.
        for (const slot of rideSlots(id)) {
          if (await store.startRide(slot, receipt)) return { receipt, ride: await rideView(store, id) };
        }
        throw new HttpError(409, 'Both rides have been used.', { ride: await rideView(store, id) });
      }

      case 'POST ride-finish': {
        const { id } = await requirePlayer(body);
        const { receipt, score } = body;
        // 85 rings + 17 star bonuses of 2. The final 22 rings (5 stars) pay twice.
        // Allow for network delay when submitting the result.
        if (typeof receipt !== 'string' || !/^[a-f0-9-]{36}\.\d{13}$/.test(receipt) ||
            !Number.isInteger(score) || score < 0 || score > 151) {
          throw new HttpError(400, 'Invalid ride result.');
        }
        if (Date.now() - Number(receipt.split('.')[1]) <= 75000) {
          for (const slot of rideSlots(id)) {
            if (await store.finishRide(slot, receipt, score)) return { ride: await rideView(store, id) };
          }
        }
        throw new HttpError(409, 'This ride has ended.');
      }

      case 'POST reel': {
        const person = await requirePlayer(body);
        const people = await store.getPeople();
        return { names: people.filter(p => p.id !== person.id).map(p => p.name) };
      }

      case 'POST draw': {
        const person = await requirePlayer(body);
        const [matches, meta] = await Promise.all([store.getMatches(), store.getMeta()]);
        if (matches[person.id]) return sessionView(person); // no re-rolls: same answer every time
        if (meta.phase !== 'draw') throw new HttpError(409, 'The draw is paused right now. Your host will open it again.');
        let gifteeId;
        try {
          // Atomic: the store serializes draws so two people can never get the same giftee.
          gifteeId = await store.draw(person.id, people => pickGiftee(people, person.id, crypto.randomInt));
        } catch (err) {
          if (err.code === 'BUSY') throw new HttpError(503, 'Lots of people are spinning right now. Press Stop again.');
          throw err;
        }
        if (!gifteeId) throw new HttpError(409, 'Nobody is left in the hat. Ask your host to check the draw.');
        return sessionView(person);
      }

      /* ------------------------------------------------- admin */
      case 'GET admin-state': {
        requireAdmin(headers);
        const [people, pins, fails, matches, meta] = await Promise.all([
          store.getPeople(), store.getPins(), store.getAllFails(), store.getMatches(), store.getMeta(),
        ]);
        const byId = new Map(people.map(p => [p.id, p]));
        return {
          stats: stats(people, matches, meta, pins),
          memes: meta.memes,
          people: people.map(p => ({
            id: p.id,
            name: p.name,
            pinSet: Boolean(pins[p.id]),
            pinLocked: (fails[p.id] || 0) >= MAX_PIN_FAILS,
            hasDrawn: Boolean(matches[p.id]),
            gifteeId: matches[p.id] || null,
            gifteeName: matches[p.id] ? byId.get(matches[p.id])?.name ?? null : null,
            wishlistVersion: p.wishlist?.version || null,
          })),
        };
      }

      case 'POST admin-wishlist': {
        requireAdmin(headers);
        const { wishlist } = await requirePersonById(body.id);
        if (!wishlist) return { wishlist: null };
        const { wishes, hobbies, interests, color, version } = wishlist;
        return { wishlist: { wishes, hobbies, interests, color, version } };
      }

      case 'POST admin-people': {
        requireAdmin(headers);
        if (rosterLocked(await store.getMatches())) throw new HttpError(409, LOCKED_MSG);
        const names = Array.isArray(body.names) ? body.names : String(body.names || '').split(/\r?\n|,/);
        const r2 = await addNames(names, await store.getPeople());
        return { added: r2.added.length, skipped: r2.skipped };
      }

      case 'POST admin-remove': {
        requireAdmin(headers);
        throw new HttpError(403, PROTECTED_MSG);
      }

      case 'POST admin-resetpin': {
        requireAdmin(headers);
        await requirePersonById(body.id);
        await store.resetPin(String(body.id));
        return { ok: true };
      }

      case 'POST admin-phase': {
        requireAdmin(headers);
        const phase = body.phase === 'closed' ? 'closed' : 'draw';
        if (phase === 'draw' && (await store.getPeople()).length < 2) throw new HttpError(409, 'Add at least 2 people before opening the draw.');
        await store.setMeta({ phase });
        return { phase };
      }

      case 'POST admin-memes': {
        requireAdmin(headers);
        const list = (Array.isArray(body.urls) ? body.urls : String(body.urls || '').split(/\r?\n/))
          .map(s => String(s).trim()).filter(Boolean);
        const bad = list.filter(u => !cleanUrl(u.replace(/^(wait|reveal)\s*:\s*/i, ''), { httpsOnly: true }));
        if (bad.length) throw new HttpError(400, `These links need to start with https://: ${bad.slice(0, 3).join(', ')}`);
        await store.setMeta({ memes: list.slice(0, MAX_MEMES) });
        return { ok: true };
      }

      case 'POST admin-reset': {
        requireAdmin(headers);
        if (body.scope === 'all') throw new HttpError(403, PROTECTED_MSG);
        if (!['draws', 'matches'].includes(body.scope)) throw new HttpError(400, 'Invalid reset scope.');
        await store.clearMatches();
        return { ok: true };
      }

      case 'GET admin-export': {
        requireAdmin(headers);
        const [people, pins, matches] = await Promise.all([store.getPeople(), store.getPins(), store.getMatches()]);
        const byId = new Map(people.map(p => [p.id, p]));
        const pickedBy = new Map(Object.entries(matches).map(([santa, giftee]) => [giftee, santa]));
        const sorted = people.slice().sort((a, b) => a.name.localeCompare(b.name));
        const buf = buildXlsx([
          {
            name: 'Matches',
            columns: [{ header: '#', width: 5, type: 'number' }, { header: 'Secret Santa', width: 26 }, { header: 'Gifts to', width: 26 }],
            rows: sorted.map((p, i) => [i + 1, p.name, matches[p.id] ? byId.get(matches[p.id])?.name : 'Not spun yet']),
          },
          {
            name: 'Status',
            columns: [{ header: 'Name', width: 26 }, { header: 'Joined', width: 10 }, { header: 'Spun', width: 10 }, { header: 'Their Secret Santa', width: 26 }],
            rows: sorted.map(p => [
              p.name,
              pins[p.id] ? 'Yes' : 'No',
              matches[p.id] ? 'Yes' : 'No',
              pickedBy.has(p.id) ? byId.get(pickedBy.get(p.id))?.name : '',
            ]),
          },
        ]);
        return {
          __raw: buf,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': 'attachment; filename="secret-santa-matches.xlsx"',
          },
        };
      }

      default:
        throw new HttpError(404, post ? 'Unknown action.' : 'Not found.');
    }
  }

  /** Returns { status, headers, body } where body is a string or Buffer. */
  async function handle({ r, method, body, headers }) {
    try {
      const out = await route(String(r || ''), method, body || {}, headers || {});
      if (out && out.__raw) return { status: 200, headers: { 'Cache-Control': 'no-store', ...out.headers }, body: out.__raw };
      return { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(out) };
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      const message = status === 500
        ? (err.code === 'NO_STORE' ? err.message : 'Something broke on the server. Try again.')
        : err.message;
      return {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ error: message, ...(err.extra || {}) }),
      };
    }
  }

  return { handle };
}

module.exports = { createCore, HttpError, niceName };
