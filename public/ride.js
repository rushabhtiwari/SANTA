// Sleigh Ride runs locally. Neither the player's identity nor draw data enters this game.
const laneWidth = 3.65;
const flight = 30;
const $ = (id) => document.getElementById(id);

export async function setup(dialog) {
  const { Sound } = window.FX;
  const sky = $('sky'),
    menu = $('ride-menu'),
    start = $('go'),
    note = $('game-note');
  let scene;
  try {
    const { makeVillage } = await import('./village.js');
    scene = makeVillage(sky);
  } catch {
    // Keep the ride playable on phones and browsers with WebGL disabled.
    scene = await simpleScene(sky);
  }
  let playing, frame, last, remaining, points, lane, x, gates, streak, flash;
  let best = Number(localStorage.getItem('santa-best')) || 0;
  const showBest = () => ($('best').textContent = best ? 'Personal best · ' + best + ' gifts' : '');
  const score = () => ($('delivered').textContent = '🎁 ' + points + ' delivered');
  function reset() {
    remaining = flight;
    points = streak = lane = x = flash = 0;
    gates = Array.from({ length: 5 }, (_, i) => ({
      lane: i === 0 ? 0 : randomLane(),
      z: -30 - i * 20,
      done: false,
    }));
    note.textContent = '';
    score();
    $('clock').textContent = '30s';
    scene.reset();
    scene.draw(x, gates, 0, 0, 0);
  }
  function randomLane() {
    return Math.floor(Math.random() * 3) - 1;
  }
  function open() {
    cancelAnimationFrame(frame);
    playing = false;
    reset();
    $('scoreboard').hidden = true;
    menu.hidden = false;
    start.disabled = false;
    start.textContent = 'Let’s fly!';
    $('instructions').textContent = 'Fly through the golden rings to deliver gifts. You’ve got 30 seconds!';
    showBest();
    start.focus();
  }
  function finish() {
    playing = false;
    if (points > best) {
      best = points;
      localStorage.setItem('santa-best', String(best));
    }
    Sound.jackpot();
    showBest();
    menu.hidden = false;
    $('scoreboard').hidden = true;
    note.textContent = '';
    $('instructions').textContent =
      points +
      ' gifts delivered! ' +
      (points >= 20
        ? 'North Pole legend.'
        : points >= 10
          ? 'Santa just approved your leave.'
          : 'Even Santa needs a practice run.');
    start.textContent = 'Fly again';
    start.focus();
  }
  function tick(now) {
    if (!playing || !dialog.open) return;
    const dt = Math.max(0, Math.min(0.2, (now - last) / 1000));
    last = now;
    remaining = Math.max(0, remaining - dt);
    $('clock').textContent = Math.ceil(remaining) + 's';
    const dx = lane * laneWidth - x;
    x += dx * (1 - Math.exp(-dt * 13));
    const travel = dt * (14 + (flight - remaining) * 0.34);
    flash -= dt;
    if (flash <= 0) note.textContent = '';
    for (const g of gates) {
      g.z += travel;
      if (!g.done && g.z >= -1) {
        g.done = true;
        if (Math.abs(x - g.lane * laneWidth) < 1.85) {
          streak++;
          points++;
          score();
          Sound.tone(660 + Math.min(streak, 8) * 55, 0.36);
          Sound.tone(1320, 0.32, { when: 0.08, gain: 0.05 });
          note.textContent = streak > 1 ? streak + ' in a row!' : '+1 gift';
          flash = 0.58;
          scene.deliver(x);
        } else streak = 0;
      }
      if (g.z > 7) {
        g.z -= gates.length * 20;
        g.lane = randomLane();
        g.done = false;
      }
    }
    scene.draw(x, gates, travel, dx, flight - remaining);
    if (!remaining) finish();
    else frame = requestAnimationFrame(tick);
  }
  start.onclick = () => {
    reset();
    playing = true;
    menu.hidden = true;
    sky.tabIndex = -1;
    sky.focus({ preventScroll: true });
    $('scoreboard').hidden = false;
    Sound.start();
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  dialog.addEventListener('keydown', (e) => {
    if (!playing) return;
    const direction = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    lane = Math.max(-1, Math.min(1, lane + direction));
  });
  const steer = (e) => {
    if (!playing) return;
    const box = sky.getBoundingClientRect();
    lane = Math.max(-1, Math.min(1, Math.floor(((e.clientX - box.left) / box.width) * 3) - 1));
  };
  sky.onpointerdown = steer;
  sky.onpointermove = (e) => {
    if (e.buttons) steer(e);
  };
  dialog.addEventListener('close', () => {
    playing = false;
    cancelAnimationFrame(frame);
  });
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
  });
  new ResizeObserver(() => {
    if (dialog.open && !playing && gates) scene.draw(x, gates, 0, 0, 0);
  }).observe(sky);
  return { open };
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
    draw(x, gates, travel, dx, time) {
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
        c.strokeStyle = '#ffd44e';
        c.lineWidth = Math.max(2, r * 0.1);
        c.beginPath();
        c.arc(w / 2 + g.lane * laneWidth * scale * depth, h * (0.28 + 0.41 * depth), r, 0, 2 * Math.PI);
        c.stroke();
      }
      c.drawImage(images[1], w / 2 + (x - 1.5) * scale, h * 0.69 - scale, 3 * scale, 2 * scale);
    },
  };
}
