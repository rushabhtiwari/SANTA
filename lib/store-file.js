'use strict';
/*
 * Storage in a local JSON file, for running on your own laptop (node server.js).
 * One Node process handles requests one at a time between awaits, and every
 * method here is synchronous inside, so draws can't collide.
 */
const fs = require('fs');
const path = require('path');

const { StateStore } = require('./store-state');
const { rideSlots } = require('./rides');

class FileStore extends StateStore {
  constructor(file) {
    super();
    this.file = file;
    this.s = this.load();
  }

  load() {
    let s;
    try {
      s = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') {
        // Never overwrite a file we couldn't read: it may hold the only copy of the matches.
        throw new Error(`Could not read ${this.file}: ${e.message}. Fix or move that file, then start again.`);
      }
      s = {};
    }
    return {
      people: Array.isArray(s.people) ? s.people : [],
      pins: s.pins || {},
      fails: s.fails || {},
      matches: s.matches || {},
      seen: s.seen || {},
      meta: { phase: s.meta?.phase === 'closed' ? 'closed' : 'draw', memes: s.meta?.memes || [] },
      seeded: Boolean(s.seeded),
    };
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const json = JSON.stringify(this.s, null, 2);
    const tmp = `${this.file}.tmp`;
    try {
      fs.writeFileSync(tmp, json);
      fs.renameSync(tmp, this.file);
    } catch {
      fs.writeFileSync(this.file, json); // synced folders (OneDrive) sometimes lock files briefly
    }
  }

  removeRide(id) { for (const slot of rideSlots(id)) fs.rmSync(this.rideFile(slot), { force: true }); }
  // Separate, exclusively created tickets keep ride attempts independent of draw writes.
  rideFile(id) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid participant ID');
    return path.join(path.dirname(this.file), 'rides', id + '.txt');
  }
  readRide(id) {
    try { return fs.readFileSync(this.rideFile(id), 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }
  async getRide(id) { return this.readRide(id); }
  async startRide(id, receipt) {
    const file = this.rideFile(id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { fs.writeFileSync(file, receipt, {flag: 'wx', mode: 0o600}); }
    catch (e) { if (e.code === 'EEXIST') return false; throw e; }
    return true;
  }
  async finishRide(id, receipt, score) {
    if (this.readRide(id) !== receipt) return false;
    fs.writeFileSync(this.rideFile(id), String(score));
    return true;
  }
}

module.exports = { FileStore };
