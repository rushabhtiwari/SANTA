import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, distanceAt, duration, newFlight, speedAt } from '../public/flight.mjs';

test('speed rises every millisecond, with a 60-second limit even after dropped frames', () => {
  assert.equal(duration, 60);
  for (let ms = 1; ms <= duration * 1000; ms++) {
    const t = ms / 1000;
    assert.ok(speedAt(t) > speedAt(t - 0.001));
    const average = (distanceAt(t) - distanceAt(t - 0.001)) * 1000;
    assert.ok(average > speedAt(t - 0.001) && average < speedAt(t));
  }
  const state = newFlight(() => 0.5); // all gold rings in the centre
  advance(state, 59.999);
  assert.equal(state.ended, false);
  advance(state, 120);
  assert.equal(state.time, duration);
  assert.equal(state.points, 151);
  assert.equal(state.bestStreak, 85);
  assert.equal(state.health, 3);
  assert.equal(state.ended, true);
});

test('a five-ring streak arms a single shield and every fifth ring is a bonus star', () => {
  const s = newFlight(() => 0.5);
  advance(s, 6);
  assert.equal(s.points, 4);
  assert.equal(s.shield, false);
  const gift = advance(s, 7.3);
  assert.ok(gift.star && gift.charged);
  assert.equal(s.points, 7);
  assert.equal(s.shield, true);
  const next = s.gates.find(g => g.number === 6);
  next.birds = [0];
  next.lane = 1;
  assert.equal(advance(s, 8.6).kind, 'blocked');
  assert.equal(s.shield, false);
  assert.equal(s.streak, 0);
  assert.equal(s.health, 3);
  assert.equal(s.points, 7);
  assert.equal(s.bestStreak, 5);
});

test('final ten seconds pay double for regular rings and stars', () => {
  const s = newFlight(() => 0.5);
  advance(s, 50);
  assert.equal(s.points, 87);
  assert.equal(advance(s, 50.45).gain, 2);
  assert.equal(advance(s, 50.95).gain, 6);
});

test('birds cost a heart and up to two points, with brief protection and early game over', () => {
  const s = newFlight(() => 0.1);
  // Force a collision, then a second just inside the recovery window.
  s.points = 3;
  s.streak = 3;
  for (const [i, gate] of s.gates.entries()) {
    Object.assign(gate, { z: -2 - i * 12, lane: 1, birds: [0] });
  }
  assert.deepEqual(advance(s, 0.1), { kind: 'hit', loss: 2 });
  assert.equal(s.streak, 0);
  assert.equal(s.points, 1);
  assert.equal(s.health, 2);
  advance(s, 1);
  assert.equal(s.health, 2);
  advance(s, 2);
  assert.equal(s.health, 1);
  assert.equal(s.points, 0);
  advance(s, 60);
  assert.equal(s.health, 0);
  assert.equal(s.ended, true);
  assert.ok(s.time < 4);
  assert.equal(s.points, 0);
});

test('even at full speed a clear lane is reachable, with no birds on the ring', () => {
  let seed = 1;
  const s = newFlight(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let double = false;
  for (let i = 1; i <= 60 * 30; i++) {
    const next = s.gates.filter(g => !g.done).sort((a, b) => b.z - a.z)[0];
    assert.ok(!next.birds.includes(next.lane));
    if (next.birds.length === 2) double = true;
    s.lane = next.lane;
    advance(s, i / 30);
  }
  assert.ok(double);
  assert.equal(s.points, 151);
  assert.equal(s.health, 3);
});
