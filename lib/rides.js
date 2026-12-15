'use strict';

// The original ticket stays in slot one, including old scores and abandoned rides.
const rideSlots = id => [id, id + '_2'];

function summarize(tickets) {
  const remaining = tickets.filter(value => value == null).length;
  const scores = tickets.filter(value => /^\d+$/.test(value)).map(Number);
  return { used: remaining === 0, remaining, score: scores.length ? Math.max(...scores) : null };
}

async function rideView(store, id) {
  return summarize(await store.getRides(rideSlots(id)));
}

async function leaderboard(store, viewer) {
  const people = await store.getPeople();
  const slots = people.flatMap(p => rideSlots(p.id));
  const values = await store.getRides(slots);
  const tickets = new Map(slots.map((slot, i) => [slot, values[i]]));
  const scores = [];
  for (const { id, name } of people) {
    const { score } = summarize(rideSlots(id).map(slot => tickets.get(slot)));
    if (score != null) scores.push({ name, score, me: id === viewer });
  }
  scores.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  scores.forEach((row, i) => {
    row.rank = i && scores[i - 1].score === row.score ? scores[i - 1].rank : i + 1;
  });
  return scores;
}

module.exports = { rideSlots, rideView, leaderboard };
