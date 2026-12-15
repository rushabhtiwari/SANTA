// The 3D village and the canvas fallback share one course and collision model.
export const duration = 60;
export const laneWidth = 3.65;
export const gateCount = 5;
export const maxHealth = 3;
export const shieldStreak = 5;
export const doubleTime = duration - 10;
const spacing = 20;
const lanes = [-1, 0, 1];

export function speedAt(seconds) {
  return 14 + 0.30 * seconds + 0.0048 * seconds ** 2;
}

// Exact integral of speedAt, so acceleration is smooth at any refresh rate.
export function distanceAt(seconds) {
  return 14 * seconds + 0.15 * seconds ** 2 + 0.0016 * seconds ** 3;
}

function populate(gate, number, random) {
  gate.done = false;
  gate.number = number;
  gate.star = number % 5 === 0;
  gate.lane = lanes[Math.floor(random() * lanes.length)];
  const sides = lanes.filter(lane => lane !== gate.lane);
  if (random() < 0.5) sides.reverse();
  // Keep the scoring lane clear. Later waves increasingly block both other lanes.
  const difficulty = (number * spacing + 9) / distanceAt(duration);
  gate.birds = random() < difficulty ? sides : sides.slice(0, 1);
}

export function newFlight(random = Math.random) {
  const gates = Array.from({ length: gateCount }, (_, i) => {
    const gate = { z: -30 - i * spacing, number: 1, star: false, lane: 0, birds: [], done: false };
    if (i) populate(gate, i + 1, random);
    return gate;
  });
  return {
    random, gates, time: 0, lane: 0, x: 0, points: 0, streak: 0, health: maxHealth,
    shield: false, blocked: false, bestStreak: 0, protectedUntil: 0, ended: false,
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
          state.bestStreak = Math.max(state.bestStreak, state.streak);
          const charged = !state.shield && state.streak === shieldStreak;
          if (charged) state.shield = true;
          const gain = (gate.star ? 3 : 1) * (next >= doubleTime ? 2 : 1);
          state.points += gain;
          event = { kind: 'gift', x: state.x, gain, star: gate.star, charged };
        } else {
          state.streak = 0;
          if (next >= state.protectedUntil && gate.birds.some(lane => Math.abs(state.x - lane * laneWidth) < 1.5)) {
            state.blocked = state.shield;
            if (state.shield) {
              state.shield = false;
              event = { kind: 'blocked' };
            } else {
              const loss = Math.min(state.points, 2);
              state.points -= loss;
              state.health--;
              event = { kind: 'hit', loss };
            }
            state.protectedUntil = next + 1.1;
          }
        }
      }
      if (gate.z > 7) {
        gate.z -= gateCount * spacing;
        populate(gate, gate.number + gateCount, state.random);
      }
    }
    state.ended = next >= duration || state.health === 0;
  }
  return event;
}
