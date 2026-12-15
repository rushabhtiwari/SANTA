import { advance, distanceAt, doubleTime, duration, laneWidth, maxHealth, newFlight, shieldStreak, speedAt } from './flight.mjs';

const $ = id => document.getElementById(id);
const instructions = '60 seconds. One ever-faster sleigh! Fly through gold rings for 1 point. Dodge the birds or lose a heart and 2 points.';

export async function setup(dialog) {
  const { Sound } = window.FX;
  const sky = $('sky'), menu = $('ride-menu'), start = $('go'), note = $('game-note');
  const controls = dialog.querySelector('.keys');
  const lights = Array.from({ length: shieldStreak }, () => document.createElement('i'));
  $('shield-lights').replaceChildren(...lights);
  let scene;
  try {
    const { makeVillage } = await import('./village.js');
    scene = makeVillage(sky);
  } catch {
    scene = await simpleScene(sky);
  }
  let state, frame, started, access, saveScore;
  let playing = false, generation = 0, noteUntil = 0;
  let rankingTimer;
  const standings = $('standings'), scores = $('ride-scores');

  function hideStandings() {
    clearTimeout(rankingTimer);
    standings.hidden = true;
    scores.replaceChildren();
    $('my-rank').textContent = '';
  }
  async function loadStandings(version) {
    const active = () => version === generation && dialog.open && !standings.hidden;
    try {
      const { scores: rows } = await access.leaderboard();
      if (!active()) return;
      const mine = rows.find(row => row.me);
      $('my-rank').textContent = mine ? 'Your rank: #' + mine.rank + ' of ' + rows.length
        : rows.length ? 'Best score per player' : 'No completed rides yet';
      const { h } = window.Memes;
      const scroll = scores.scrollTop;
      scores.replaceChildren(...rows.map(row => h('li', { class: row.me ? 'my-score' : '' },
        h('b', {}, '#' + row.rank), h('span', {}, row.name), h('strong', {}, row.score + ' pts'))));
      scores.scrollTop = scroll;
    } catch {
      if (active()) $('my-rank').textContent = 'Couldn’t refresh scores. Retrying…';
    }
    if (active()) rankingTimer = setTimeout(() => loadStandings(version), 15000);
  }

  function action(label, fn) {
    start.disabled = false;
    start.textContent = label;
    start.onclick = fn;
    start.focus({ preventScroll: true });
  }
  function setText(id, text) {
    const element = $(id);
    if (element.textContent !== text) element.textContent = text;
  }
  function updateHud() {
    const { health, time, points } = state;
    setText('health', '♥'.repeat(health) + '♡'.repeat(maxHealth - health));
    if ($('health').dataset.count !== String(health)) {
      $('health').dataset.count = health;
      $('health').setAttribute('aria-label', health + ' hearts remaining');
    }
    setText('delivered', points + (points === 1 ? ' pt' : ' pts'));
    setText('clock', Math.ceil(duration - time) + 's');
    setText('speed', (speedAt(time) / speedAt(0)).toFixed(2) + '×');
    sky.classList.toggle('hit', state.protectedUntil > time && !state.blocked);
    $('clock').classList.toggle('urgent', time >= doubleTime);
    $('rush').hidden = time < doubleTime;
    $('shield-meter').classList.toggle('charged', state.shield);
    lights.forEach((light, i) => light.classList.toggle('lit', state.shield || state.streak > i));
    setText('shield-label', state.shield ? 'Shield ready' : state.streak + '/5 to shield');
  }
  function reset() {
    state = newFlight();
    noteUntil = 0;
    note.textContent = '';
    scene.reset();
    scene.draw(0, state.gates, 0, 0, 0);
    updateHud();
  }
  function showMenu(ride, result = '') {
    hideStandings();
    menu.hidden = false;
    menu.scrollTop = 0;
    controls.hidden = true;
    $('scoreboard').hidden = true;
    sky.classList.remove('hit');
    note.textContent = '';
    $('instructions').textContent = result || instructions;
    $('bonuses').hidden = !!result || (access.signedIn && ride.remaining < 2);
    if (!access.signedIn) {
      $('best').textContent = 'Two rides per person. Sign in to fly.';
      return action('Choose my name', access.signIn);
    }
    if (ride.remaining < 2) {
      standings.hidden = false;
      $('my-rank').textContent = 'Loading scores…';
      loadStandings(generation);
    }
    const best = ride.score == null ? '' : 'Best score: ' + ride.score + ' · ';
    if (ride.remaining === 0) {
      $('instructions').textContent = result || 'Both rides are complete. Thanks for flying with us!';
      $('best').textContent = best + 'No rides left';
      return action('Back to Santa Slot', () => dialog.close());
    }
    controls.hidden = !!result;
    $('best').textContent = best + (ride.remaining === 2 ? '2 rides left' : '1 ride left') +
      '. Closing or refreshing ends your ride.';
    action(ride.remaining === 2 ? 'Start my ride' : 'Start final ride', begin);
  }
  function open(player) {
    generation++;
    access = player;
    cancelAnimationFrame(frame);
    playing = false;
    reset();
    showMenu(access.ride);
  }
  async function begin() {
    const version = ++generation;
    hideStandings();
    start.disabled = true;
    start.textContent = 'Getting ready…';
    try {
      const save = await access.start();
      if (generation !== version || !dialog.open) return;
      saveScore = save;
    } catch (err) {
      if (generation !== version || !dialog.open) return;
      if (err.status === 409 && err.data?.ride) return showMenu(err.data.ride);
      $('instructions').textContent = err.message;
      action('Go back', () => dialog.close());
      return;
    }
    reset();
    playing = true;
    menu.hidden = true;
    sky.tabIndex = -1;
    sky.focus({ preventScroll: true });
    $('scoreboard').hidden = false;
    Sound.start();
    started = performance.now();
    frame = requestAnimationFrame(tick);
  }
  async function finish() {
    playing = false;
    const version = generation;
    const result = (state.health ? 'Time’s up! ' : 'Out of hearts! ') + state.points +
      (state.points === 1 ? ' point' : ' points') + ' in ' + Math.ceil(state.time) + ' seconds.' +
      (state.bestStreak > 1 ? ' Best streak of ' + state.bestStreak + '!' : '');
    if (state.health) Sound.jackpot();
    note.textContent = '';
    sky.classList.remove('hit');
    $('scoreboard').hidden = true;
    menu.hidden = false;
    controls.hidden = true;
    $('instructions').textContent = result;
    $('best').textContent = '';
    start.textContent = 'Saving…';
    start.disabled = true;
    try {
      const ride = await saveScore(state.points);
      if (version === generation && dialog.open) showMenu(ride, result);
    } catch {
      if (version !== generation || !dialog.open) return;
      $('best').textContent = 'Score could not be saved. Reopen the game to check remaining rides.';
      action('Back to Santa Slot', () => dialog.close());
    }
  }
  function tick(now) {
    if (!playing || !dialog.open) return;
    const before = distanceAt(state.time);
    const event = advance(state, (now - started) / 1000);
    if (event) {
      const hit = event.kind === 'hit';
      note.classList.toggle('damage', hit);
      note.classList.toggle('bonus', !!event.star || event.kind === 'blocked' || !!event.charged);
      if (hit) {
        Sound.buzz();
        note.textContent = '−1 ♥' + (event.loss ? '  −' + event.loss + (event.loss === 1 ? ' pt' : ' pts') : '');
      } else if (event.kind === 'blocked') {
        Sound.tone(880, 0.27);
        note.textContent = 'Shield saved you!';
      } else {
        Sound.tone(660 + Math.min(state.streak, 8) * 55, 0.36);
        Sound.tone(1320, 0.32, { when: 0.08, gain: 0.05 });
        if (event.star) Sound.tone(1760, 0.36, { when: 0.16, gain: 0.06 });
        const extra = event.charged ? 'Shield up!' : event.star ? '★' : state.streak > 1 ? state.streak + ' in a row!' : '';
        note.textContent = extra + ' +' + event.gain;
        scene.deliver(event.x);
      }
      noteUntil = state.time + (hit || event.charged || event.kind === 'blocked' ? 0.85 : 0.42);
    } else if (state.time >= noteUntil && note.textContent) note.textContent = '';
    updateHud();
    scene.draw(state.x, state.gates, distanceAt(state.time) - before, state.lane * laneWidth - state.x, state.time, state.shield);
    if (state.ended) finish();
    else frame = requestAnimationFrame(tick);
  }
  dialog.addEventListener('keydown', e => {
    if (!playing) return;
    const direction = { arrowleft: -1, arrowright: 1, a: -1, d: 1 }[e.key.toLowerCase()];
    if (!direction) return;
    e.preventDefault();
    state.lane = Math.max(-1, Math.min(1, state.lane + direction));
  });
  const steer = e => {
    if (!playing) return;
    const box = sky.getBoundingClientRect();
    state.lane = Math.max(-1, Math.min(1, Math.floor(((e.clientX - box.left) / box.width) * 3) - 1));
  };
  sky.onpointerdown = steer;
  sky.onpointermove = e => { if (e.buttons) steer(e); };
  dialog.addEventListener('close', () => {
    generation++;
    hideStandings();
    playing = false;
    cancelAnimationFrame(frame);
  });
  new ResizeObserver(() => {
    if (dialog.open && !playing && state) scene.draw(state.x, state.gates, 0, 0, state.time, state.shield);
  }).observe(sky);
  return { open };
}

// Same red warning circle, purple feathers and flapping wings as the 3D birds.
function drawBird(c, x, y, radius, time) {
  c.save();
  c.translate(x, y + Math.sin(time * 13) * radius * 0.08);
  c.scale(radius, radius);
  const oval = (color, x, y, w, h) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
    c.fill();
  };
  c.strokeStyle = '#ff5365';
  c.lineWidth = 0.08;
  c.beginPath();
  c.arc(0, 0, 0.94, 0, 2 * Math.PI);
  c.stroke();
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.translate(0.35, 0);
    c.rotate(Math.sin(time * 13) * 0.88);
    oval('#a973ff', 0.38, 0, 0.52, 0.16);
    c.restore();
  }
  oval('#472582', 0, 0, 0.57, 0.56);
  oval('#cebcff', 0, 0.22, 0.43, 0.32);
  for (const side of [-1, 1]) {
    oval('#fffcea', side * 0.2, -0.12, 0.17, 0.19);
    oval('#211429', side * 0.16, -0.1, 0.064, 0.09);
  }
  c.fillStyle = '#ffac2c';
  c.beginPath();
  c.moveTo(-0.18, 0.04);
  c.lineTo(0.18, 0.04);
  c.lineTo(0, 0.26);
  c.fill();
  c.restore();
}

async function simpleScene(sky) {
  const canvas = document.createElement('canvas');
  sky.replaceChildren(canvas);
  const c = canvas.getContext('2d');
  const images = await Promise.all(
    ['village', 'sleigh'].map(async (name) => {
      const image = new Image();
      image.src = '/art/' + name + '.webp';
      await image.decode();
      return image;
    }),
  );
  return {
    reset() {},
    deliver() {},
    draw(x, gates, travel, dx, time, shielded = false) {
      const w = (canvas.width = sky.clientWidth),
        h = (canvas.height = sky.clientHeight);
      c.drawImage(images[0], 0, h * 0.44, w, h * 0.56);
      c.fillStyle = 'white';
      for (let i = 0; i < 150; i++) c.fillRect((i * 397) % w, (i * 175.2 + time * 52) % h, 2, 2);
      const scale = Math.min(w / 12, h / 8);
      for (const g of gates.slice().sort((a, b) => a.z - b.z)) {
        if (g.done) continue;
        const depth = 13 / (13 - g.z),
          r = 1.6 * scale * depth;
        const y = h * (0.28 + 0.41 * depth);
        for (const lane of g.birds) drawBird(c, w / 2 + lane * laneWidth * scale * depth, y, r, time);
        const center = w / 2 + g.lane * laneWidth * scale * depth;
        c.strokeStyle = g.star ? '#63faff' : '#ffd44e';
        c.lineWidth = Math.max(2, r * 0.1);
        c.beginPath();
        c.arc(center, y, r, 0, 2 * Math.PI);
        c.stroke();
        if (g.star) {
          c.fillStyle = '#63faff';
          c.beginPath();
          for (let i = 0; i < 10; i++) {
            const a = i * Math.PI / 5;
            const radius = r * (i % 2 ? 0.3 : 0.68 + 0.08 * Math.sin(time * 6));
            c.lineTo(center + radius * Math.sin(a), y - radius * Math.cos(a));
          }
          c.fill();
        }
      }
      c.drawImage(images[1], w / 2 + (x - 1.5) * scale, h * 0.69 - scale, 3 * scale, 2 * scale);
      if (shielded) {
        c.beginPath();
        c.arc(w / 2 + x * scale, h * 0.69, scale * (1.55 + 0.05 * Math.sin(time * 5)), 0, 2 * Math.PI);
        c.fillStyle = '#63faff26';
        c.strokeStyle = '#63faff';
        c.lineWidth = 2;
        c.fill();
        c.stroke();
      }
    },
  };
}
