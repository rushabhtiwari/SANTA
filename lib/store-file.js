'use strict';
/*
 * Storage in a local JSON file, for running on your own laptop (node server.js).
 * One Node process handles requests one at a time between awaits, and every
 * method here is synchronous inside, so draws can't collide.
 */
const fs = require('fs');
const path = require('path');

const clone = v => JSON.parse(JSON.stringify(v));

class FileStore {
  constructor(file) {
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

  async getPeople() { return clone(this.s.people).sort((a, b) => a.createdAt - b.createdAt); }
  async getPerson(id) { const p = this.s.people.find(x => x.id === id); return p ? clone(p) : null; }
  async savePerson(p) {
    const i = this.s.people.findIndex(x => x.id === p.id);
    if (i >= 0) { this.s.people[i] = clone(p); this.save(); }
  }
  async addPeople(list) { this.s.people.push(...clone(list)); this.save(); }
  async removePerson(id) {
    this.s.people = this.s.people.filter(p => p.id !== id);
    delete this.s.pins[id]; delete this.s.fails[id];
    fs.rmSync(this.rideFile(id), { force: true });
    this.save();
  }
  async deleteAll() {
    for (const person of this.s.people) fs.rmSync(this.rideFile(person.id), { force: true });
    Object.assign(this.s, { people: [], pins: {}, fails: {}, matches: {} });
    this.s.meta.phase = 'draw';
    this.save();
  }
  async trySeedOnce() {
    if (this.s.seeded) return false;
    this.s.seeded = true; this.save();
    return true;
  }

  async getPins() { return { ...this.s.pins }; }
  async getPin(id) { return this.s.pins[id] || null; }
  async claimPin(id, hash) {
    if (this.s.pins[id]) return false;
    this.s.pins[id] = hash; this.save();
    return true;
  }
  async resetPin(id) { delete this.s.pins[id]; delete this.s.fails[id]; this.save(); }
  async getFails(id) { return this.s.fails[id] || 0; }
  async getAllFails() { return { ...this.s.fails }; }
  async incrFail(id) { this.s.fails[id] = (this.s.fails[id] || 0) + 1; this.save(); return this.s.fails[id]; }
  async clearFails(id) { if (this.s.fails[id]) { delete this.s.fails[id]; this.save(); } }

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

  async getMatches() { return { ...this.s.matches }; }
  async clearMatches() { this.s.matches = {}; this.save(); }
  async draw(santaId, pick) {
    // No awaits in here: this runs start to finish before any other request.
    const m = this.s.matches;
    if (m[santaId]) return m[santaId];
    if (!this.s.people.some(p => p.id === santaId)) return null;
    const chosen = pick(this.s.people.map(p => ({ id: p.id, giftee: m[p.id] || null })));
    if (!chosen) return null;
    m[santaId] = chosen.id;
    this.save();
    return chosen.id;
  }

  async getMeta() { return clone(this.s.meta); }
  async setMeta(partial) {
    if (partial.phase) this.s.meta.phase = partial.phase;
    if (partial.memes) this.s.meta.memes = partial.memes;
    this.save();
  }
}

module.exports = { FileStore };
