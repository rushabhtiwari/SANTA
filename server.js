'use strict';
/*
 * Santa Slot — local server, for testing on your laptop or running on office Wi-Fi.
 * (On Vercel, api/santa.js is used instead and this file is ignored.)
 *
 *   node server.js
 *
 * Saves to data/state.json. If Upstash env vars are set it uses Redis instead,
 * the same database as your Vercel deployment.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createCore } = require('./lib/core');
const { FileStore } = require('./lib/store-file');
const { RedisStore } = require('./lib/store-redis');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');

function localAdminKey() {
  if (process.env.ADMIN_KEY) return process.env.ADMIN_KEY;
  const file = path.join(DATA_DIR, 'admin-key.txt');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* first run */ }
  const key = crypto.randomBytes(6).toString('base64url');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, key);
  return key;
}

const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const store = redisUrl && redisToken
  ? new RedisStore({ url: redisUrl, token: redisToken })
  : new FileStore(path.join(DATA_DIR, 'state.json'));
const adminKey = localAdminKey();
// Optional local roster, kept out of the public repository.
const seedNames = !process.env.SANTA_NAMES && fs.existsSync(path.join(__dirname, 'lib', 'names.js'))
  ? require('./lib/names')
  : undefined;
const core = createCore({ store, adminKey, seedNames });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

function readBody(req) {
  return new Promise(resolve => {
    const chunks = [];
    let size = 0;
    req.on('data', c => { size += c.length; if (size < 200_000) chunks.push(c); });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  if (!path.extname(rel)) rel += '.html'; // /admin -> admin.html, like Vercel's cleanUrls
  try { rel = decodeURIComponent(rel); } catch { res.writeHead(400); return res.end('Bad path'); }
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const headers = {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Content-Length': buf.length,
    };
    // Mobile media players probe and seek the track using byte ranges.
    if (path.extname(file) === '.mp3') {
      headers['Accept-Ranges'] = 'bytes';
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, buf.length - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), buf.length - 1) : buf.length - 1;
        if (start > end) {
          res.writeHead(416, { 'Content-Range': 'bytes */' + buf.length });
          return res.end();
        }
        headers['Content-Range'] = `bytes ${start}-${end}/${buf.length}`;
        headers['Content-Length'] = end - start + 1;
        res.writeHead(206, headers);
        return res.end(buf.subarray(start, end + 1));
      }
    }
    res.writeHead(200, headers);
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/santa') {
    const out = await core.handle({
      r: url.searchParams.get('r'),
      method: req.method,
      body: req.method === 'POST' ? await readBody(req) : {},
      headers: req.headers,
    });
    res.writeHead(out.status, out.headers);
    return res.end(out.body);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  const lan = Object.values(require('os').networkInterfaces()).flat()
    .filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
  console.log('\n  🎅  Santa Slot is running\n');
  console.log(`  Players:    http://localhost:${PORT}`);
  for (const ip of lan) console.log(`  On Wi-Fi:   http://${ip}:${PORT}`);
  console.log(`  Host desk:  http://localhost:${PORT}/admin`);
  if (!process.env.ADMIN_KEY) console.log('  Initial Host desk password stored in data/admin-key.txt');
  console.log(`  Storage:    ${store instanceof RedisStore ? 'Upstash Redis' : path.join(DATA_DIR, 'state.json')}\n`);
});
