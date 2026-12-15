'use strict';
const { rideSlots } = require('./rides');

// A private copy per database transaction, or one instance for the local server.
const clone = v => JSON.parse(JSON.stringify(v));

class StateStore {
  constructor(state = {}) {
    this.s = {
      people: [], pins: {}, fails: {}, matches: {}, rides: {}, seen: {},
      meta: { phase: 'draw', memes: [] }, seeded: false, ...state,
    };
    this.dirty = false;
  }

  save() { this.dirty = true; }

  removeRide(id) { for (const slot of rideSlots(id)) delete this.s.rides[slot]; }
  async getRide(id) { return this.s.rides[id] ?? null; }
  async getRides(slots) { return Promise.all(slots.map(slot => this.getRide(slot))); }
  async startRide(id, receipt) {
    if (this.s.rides[id] != null) return false;
    this.s.rides[id] = receipt;
    this.save();
    return true;
  }
  async finishRide(id, receipt, score) {
    if (this.s.rides[id] !== receipt) return false;
    this.s.rides[id] = String(score);
    this.save();
    return true;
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
    delete this.s.seen[id];
    this.removeRide(id);
    this.save();
  }
  async deleteAll() {
    for (const person of this.s.people) this.removeRide(person.id);
    Object.assign(this.s, { people: [], pins: {}, fails: {}, matches: {}, seen: {} });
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

  async getMatches() { return { ...this.s.matches }; }
  async getSeen(id) { return this.s.seen[id]; }
  async markSeen(id, version) { this.s.seen[id] = version; this.save(); }
  async clearMatches() { this.s.matches = {}; this.s.seen = {}; this.save(); }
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

module.exports = { StateStore };
