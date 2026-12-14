// Decorations and small interactions shared by the player's screens.
(() => {
  const $ = (selector) => document.querySelector(selector);
  const { Sound, reduce } = window.FX;
  const { h, shuffle } = window.Memes;

  const branch = 'M0 0V-36M-9-27 0-19 9-27M-6-16 0-11 6-16';
  const flake = Array.from(
    { length: 6 },
    (_, i) => '<path transform="rotate(' + i * 60 + ')" d="' + branch + '"/>',
  ).join('');
  const positions = [
    [5, 22, 63, 0.28],
    [41, 9, 25, 0.35],
    [50, 35, 44, 0.26],
    [94, 31, 56, 0.32],
    [90, 13, 22, 0.25],
    [10, 46, 31, 0.28],
    [2, 54, 24, 0.43],
    [47, 80, 34, 0.32],
    [96, 49, 23, 0.43],
    [24, 9, 17, 0.37],
  ];
  $('.crystals').innerHTML = positions
    .map(
      ([x, y, w, a], i) =>
        `<svg width="${w}" viewBox="-40 -40 80 80" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="3.5"
      style="left:${x}%;top:${y}%;opacity:${a};animation-delay:-${i * 2 + 1}s">${flake}</svg>`,
    )
    .join('');
  const hero = $('.hero');
  if (!reduce && matchMedia('(pointer:fine)').matches) {
    document.addEventListener('pointermove', (e) => {
      if (document.body.dataset.screen === 'id')
        hero.style.setProperty('--tilt', (e.clientX / innerWidth - 0.4) * 7 + 'deg');
    });
  }

  [
    [4, 45, 5],
    [1, 50, 2.6],
    [93, 33, 3],
    [87, 78, 5],
    [85, 81, 2.5],
    [65, 52, 3.6],
  ].forEach(([x, y, w], i) =>
    hero.append(
      h('i', { class: 'glint', style: `left:${x}%;top:${y}%;width:${w}%;animation-delay:-${i * 0.39}s` }),
    ),
  );

  // A trail of gold dust extending behind the runners.
  const tail = h('canvas', { width: 700, height: 440, class: 'tail', 'aria-hidden': true });
  hero.append(tail);
  const ctx = tail.getContext('2d');
  const dust = Array.from({ length: 270 }, () => ({
    x: Math.random(),
    y: (Math.random() - 0.5) ** 3 * 610,
    size: Math.random() ** 3 * 3 + 0.4,
  }));
  function paintTrail(time) {
    ctx.clearRect(0, 0, 700, 440);
    for (const d of dust) {
      const t = (d.x + time * 0.00008) % 1;
      const x = 700 - t * 700,
        y = 302 - 310 * t * t + d.y;
      const radius = d.size * (0.8 + 0.35 * Math.sin(time * 0.003 + d.x * 200));
      ctx.fillStyle = '#ffe58e';
      ctx.globalAlpha = (1 - t * t) * 0.95;
      ctx.shadowColor = '#ffc832';
      ctx.shadowBlur = radius * 2;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  paintTrail(0);
  if (!reduce) {
    let timer;
    new IntersectionObserver((entries) => {
      clearInterval(timer);
      if (entries[0].isIntersecting)
        timer = setInterval(() => {
          if (!document.hidden && !$('#ride').open) paintTrail(performance.now());
        }, 50);
    }).observe(tail);
  }
  const giftIdeas = shuffle([
    'For a chai break, pair masala tea with a tiny tin of their favourite biscuits.',
    'Make a desk garden with a small succulent and a hand-painted pot.',
    'For the office DJ, tuck a QR code to a handmade playlist inside a snack box.',
    'For a reader, try a second-hand paperback with a handwritten bookmark.',
    'For a commuter, pair a cable organiser with a couple of pocket chocolates.',
    'For cold office days, wrap festive socks around a hot chocolate sachet.',
    'For a doodler, try a pocket sketchbook and a fine black pen.',
    'For the teammate who always has a snack, build a mini festival of local treats.',
    'For a puzzle fan, wrap a small wooden brain teaser with a sealed hint.',
    'Print a few favourite team memories and tuck them into a handmade desk calendar.',
  ]);
  let nextIdea = 0;
  $('#ideas').onclick = () => {
    $('#suggestion').textContent = giftIdeas[nextIdea++ % giftIdeas.length];
    Sound.pop();
    if (!reduce)
      $('#suggestion').animate(
        [
          { transform: 'perspective(300px) rotateX(-65deg)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 350 },
      );
  };

  const guide = $('#guide'),
    ride = $('#ride');
  $('#how').onclick = () => guide.showModal();
  document
    .querySelectorAll('.close,.close-guide')
    .forEach((button) => (button.onclick = () => button.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach((d) =>
    d.addEventListener('click', (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    }),
  );
  let game;
  async function openRide() {
    if (guide.open) guide.close();
    ride.showModal();
    $('#go').disabled = true;
    $('#go').textContent = 'Loading…';
    try {
      game ||= import('/ride.js').then((module) => module.setup(ride));
      const controller = await game;
      if (ride.open) controller.open();
    } catch {
      game = null;
      $('#instructions').textContent = 'Couldn’t load the sleigh. Close this window and try again.';
      $('#go').textContent = 'Unavailable';
    }
  }
  document.querySelectorAll('[data-ride]').forEach((button) => (button.onclick = openRide));
})();
