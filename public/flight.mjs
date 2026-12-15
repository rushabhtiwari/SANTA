// The 3D village and the canvas fallback share one course and collision model.
export const duration = 60;
export const laneWidth = 3.65;
export const gateCount = 5;
export const maxHealth = 3;
const spacing = 20;
const lanes = [-1, 0, 1];

export function speedAt(seconds) {
  return 14 + Math.min(duration - 1, Math.floor(seconds)) * 0.5;
}

// Integrate the one-second speed steps exactly, including across skipped frames.
export function distanceAt(seconds) {
  const n = Math.floor(seconds);
  return 14 * n + 0.25 * n * (n - 1) + (seconds - n) * speedAt(seconds);
}

function populate(gate, time, random) {
  gate.done = false;
  gate.lane = lanes[Math.floor(random() * lanes.length)];
  const sides = lanes.filter(lane => lane !== gate.lane);
  if (random() < 0.5) sides.reverse();
  // Keep the scoring lane clear. Later waves increasingly block both other lanes.
  gate.birds = random() < time / duration * 0.8 ? sides : sides.slice(0, 1);
}

export function newFlight(random = Math.random) {
  const gates = Array.from({ length: gateCount }, (_, i) => {
    const gate = { z: -30 - i * spacing, lane: 0, birds: [], done: false };
    if (i) populate(gate, 0, random);
    return gate;
  });
  return {
    random, gates, time: 0, lane: 0, x: 0, points: 0, streak: 0, health: maxHealth,
    protectedUntil: 0, ended: false,
  };
}

export function advance(state, elapsed) {
  const target = Math.min(duration, elapsed);
  let event;
  // Simulate missed frames in small steps so a slow device cannot skip a bird.
  while (!state.ended && state.time < target) {
    const next = Math.min(target, state.time + 1 / 60);
    const travel = distanceAt(next) - distanceAt(state.time);
    state.x += (state.lane * laneWidth - state.x) * (1 - Math.exp((state.time - next) * 13));
    state.time = next;
    for (const gate of state.gates) {
      gate.z += travel;
      if (!gate.done && gate.z >= -1) {
        gate.done = true;
        if (Math.abs(state.x - gate.lane * laneWidth) < laneWidth / 2) {
          state.streak++;
          state.points++;
          event = { kind: 'gift', x: state.x };
        } else {
          state.streak = 0;
          if (next >= state.protectedUntil && gate.birds.some(lane => Math.abs(state.x - lane * laneWidth) < 1.5)) {
            const loss = Math.min(state.points, 2);
            state.points -= loss;
            state.health--;
            state.protectedUntil = next + 1.1;
            event = { kind: 'hit', loss };
          }
        }
      }
      if (gate.z > 7) {
        gate.z -= gateCount * spacing;
        populate(gate, next, state.random);
      }
    }
    state.ended = next >= duration || state.health === 0;
  }
  return event;
}
