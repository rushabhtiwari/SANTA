'use strict';
const crypto = require('node:crypto');
const scrypt = require('node:util').promisify(crypto.scrypt);
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const lifetime = 12 * 60 * 60 * 1000;

async function derive(password, salt) {
  const key = await scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return key.toString('hex');
}

function equal(a, b) {
  return crypto.timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
}

// Only the initial sign-in uses ADMIN_KEY. Session tokens are random and
// independent of the setup key and of the secrets used for the player draw.
async function hostAuth(store, setupKey, route, headers, body, HttpError) {
  if (!setupKey) throw new HttpError(503, 'Host access is not configured.');
  const saved = await store.getHostAuth();
  const auth = saved === null ? { initial: true, sessions: [] } : JSON.parse(saved);
  const now = Date.now();
  const active = auth.sessions.filter(s => s.until > now);
  const token = headers['x-admin-session'];
  const id = typeof token === 'string' && token.length === 64 ? digest(token) : '';
  const login = route === 'POST admin-login';
  if (!login && !active.some(s => s.id === id)) {
    throw new HttpError(401, 'Your session ended. Sign in again.');
  }
  async function save(next) {
    if (!await store.replaceHostAuth(saved, JSON.stringify(next))) {
      throw new HttpError(409, 'Host access changed. Please try again.');
    }
  }
  if (route === 'POST admin-logout') {
    await save({ ...auth, sessions: active.filter(s => s.id !== id) });
    return { ok: true };
  }
  if (!login && route !== 'POST admin-password') return;

  if (auth.retryAt > now) throw new HttpError(429, 'Too many attempts. Wait a minute and try again.');
  const current = body.password;
  const valid = typeof current === 'string' && current.length > 0 && current.length <= 1024 &&
    (auth.initial === true
      ? equal(current, setupKey)
      : equal(await derive(current, auth.salt), auth.hash));
  if (!valid) {
    const failures = (auth.failures || 0) + 1;
    await save({ ...auth, sessions: active, failures: failures % 10,
      retryAt: failures >= 10 ? now + 60000 : 0 });
    throw new HttpError(login ? 401 : 400, login ? 'Incorrect admin password.' : 'Incorrect current password.');
  }
  if (login) {
    const session = crypto.randomBytes(32).toString('hex');
    await save({ ...auth, failures: 0, retryAt: 0,
      sessions: [...active.slice(-9), { id: digest(session), until: now + lifetime }] });
    return { session };
  }
  const next = body.newPassword;
  if (typeof next !== 'string' || next.length > 256 || Array.from(next.trim()).length < 15) {
    throw new HttpError(400, 'Choose a password with 15 to 256 characters.');
  }
  if (next !== body.confirmPassword) throw new HttpError(400, 'The new passwords don’t match.');
  if (equal(next, current) || equal(next, setupKey)) throw new HttpError(400, 'Choose a different password.');
  const salt = crypto.randomBytes(16).toString('hex');
  await save({ salt, hash: await derive(next, salt), sessions: [] });
  return { ok: true };
}

module.exports = { hostAuth };
