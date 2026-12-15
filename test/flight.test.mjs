import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, distanceAt, duration, newFlight, speedAt } from '../public/flight.mjs';

test('speed rises every second, with a 60-second limit even after dropped frames', () => {
  assert.equal(duration, 60);
  for (let second = 1; second < duration; second++) {
    assert.ok(speedAt(second) > speedAt(second - 1));
    assert.equal(distanceAt(second) - distanceAt(second - 1), speedAt(second - 1));
  }
  const state = newFlight(() => 0.5); // all gold rings in the centre
  advance(state, 59.999);
  assert.equal(state.ended, false);
  advance(state, 120);
  assert.equal(state.time, duration);
  assert.equal(state.points, 85);
  assert.equal(state.health, 3);
  assert.equal(state.ended, true);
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
  assert.equal(s.points, 85);
  assert.equal(s.health, 3);
});
