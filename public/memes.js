/*
 * Meme stickers for Santa Slot. Each one is written for the screen it shows on:
 * arriving, waiting for the draw, spinning, and the reveal.
 * Original GIFs and jokes, with stills for reduced motion.
 * Hosts can add real GIFs/videos from the Host desk; those are rendered by renderMedia().
 */
(() => {
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  /* Landing screen: you just opened the link. {total} is filled in live. */
  const ARRIVE = [
    { t: 'pov', top: 'POV: the Secret Santa link just dropped in the office group', art: '📱💨', hi: 'Sab ek doosre ko dekh rahe hain 👀' },
    { t: 'text', art: '🐎', big: 'Kitne aadmi the?', small: 'Sardar, {total}… aur sabko gift milega.' },
  ];

  /* Waiting room: joined, but the host has paused the draw. */
  const WAIT = [
    { t: 'pov', top: 'Me at 5:59 on the last working day', gif: 'deadline', bottom: 'Setting my out of office for the third time.' },
    { t: 'pov', top: 'POV: you’re only here for the office gossip', gif: 'chai', bottom: 'Chai ready. Draw pending.' },
    { t: 'pov', top: 'When your gift actually arrives before the party', gif: 'gift-dance', bottom: 'Tracking page ko finally chhutti.' },
    { t: 'loading', top: 'Me waiting for the host to open the draw', art: '🧍', label: 'Picture abhi baaki hai… 99%' },
    { t: 'bars', top: 'My budget vs my taste', bars: [{ label: 'Budget', v: 14, text: '₹500' }, { label: 'Taste', v: 100, text: '₹5,000' }], hi: 'Salary credit hui hai, bonus nahi 😭' },
    { t: 'vs', a: { label: 'Expectation', art: '🎧' }, b: { label: 'Reality', art: '☕' }, hi: '"World’s Best Employee" mug. Phir se.' },
    { t: 'pov', top: 'Office AC in December', art: '🐧', artClass: 'm-shiver', bottom: 'Santa bhi penguin ban gaya' },
    { t: 'nobody', lines: ['Nobody:', 'Absolutely no one:', 'Me at 11:59 pm:'], punch: 'refreshing to see if the draw is open', art: '🙈' },
    { t: 'text', art: '🤫', big: 'Jor jor se bolke sabko scheme mat bata dena', small: 'It’s called Secret Santa for a reason.' },
    { t: 'text', art: '🧸💸', big: 'Labubu on a ₹500 cap?', small: 'Be so for real.' },
    { t: 'pov', top: 'Corporate majdoor reading “max ₹500”', art: '🙇', bottom: 'Adjust kar lenge' },
    { t: 'text', art: '🧩', big: '790 of 1,000 puzzle pieces is not a gift', small: 'Real office story. Don’t be that Santa.' },
    { t: 'pov', top: 'POV: your Secret Santa actually knows your taste', art: '🥺', bottom: 'Ek number!' },
  ];

  /* While the reels spin. */
  const CAPTIONS = [
    'Checking the nice list twice…',
    'Santa is typing…',
    'Reindeer stuck in traffic 🦌',
    'Consulting the office chai council…',
    'Algorithm is cooking 🍳',
    'Bhagwan bharose 🙏',
    'Dil thaam ke baitho…',
    'Manifesting an easy giftee ✨',
    'Jor jor se mat bolna, secret hai 🤫',
    'Thoda suspense banta hai 😬',
    'No re-rolls, bhai',
  ];

  /* Right after the name lands. */
  const REACTIONS = [
    { t: 'text', art: '😈', big: 'Mogambo khush hua', small: 'Ab gift bhi dhoondhna padega.' },
    { t: 'text', art: '🎯', big: 'Ek number!', small: 'The machine has spoken.' },
    { t: 'text', art: '😭', big: 'Ab toh gift dena hi padega', small: '₹500 tak. Promise.' },
    { t: 'text', art: '🕵️', big: 'Mission accepted', small: 'Kisi ko bataana mat.' },
    { t: 'text', art: '🤲', big: 'Six-seven level luck', small: 'No take-backsies.' },
    { t: 'text', art: '🎬', big: 'Picture abhi baaki hai', small: 'See you on gift day.' },
  ];

  /* Wishlist price feedback. Returns null when there's nothing to say. */
  function priceSticker(price) {
    if (!Number.isFinite(price)) return null;
    if (price > 500) return { bad: true, text: `₹${price.toLocaleString('en-IN')}? Bhai, cap ₹500 hai. Shaadi ka gift nahi 💀` };
    if (price === 500) return { bad: false, text: 'Exactly ₹500. Full paisa vasool 💯' };
    if (price === 67) return { bad: false, text: 'six sevennn 🤲' };
    return null;
  }

  const WRONG_ID = 'Moye moye 😢';

  function render(m, i = 0, vars = {}) {
    const fill = s => String(s ?? '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
    const r = (i % 2 ? 1 : -1) * (1.2 + ((i * 37) % 3) * 0.8);
    const card = h('figure', { class: `sticker meme meme-${m.t}`, style: `--r:${r}deg` });
    const gif = m.gif || (REACTIONS.includes(m) && 'gift-dance');
    const art = (cls = 'bob') => gif
      ? h('img', {class:'m-gif', src:'/art/'+gif+(matchMedia('(prefers-reduced-motion: reduce)').matches ? '.png' : '.gif'), alt:''})
      : h('span', { class: `m-art ${m.artClass || cls}`, 'aria-hidden': 'true' }, m.art);
    switch (m.t) {
      case 'pov':
        card.append(h('figcaption', { class: 'm-top' }, fill(m.top)), art());
        if (m.bottom) card.append(h('p', { class: 'm-bottom' }, fill(m.bottom)));
        break;
      case 'nobody':
        card.append(h('div', { class: 'm-lines' }, m.lines.map(l => h('p', {}, l)), h('p', {}, m.punch)), art());
        break;
      case 'vs':
        card.append(h('div', { class: 'm-vs' }, [m.a, m.b].map(x =>
          h('div', { class: 'm-vs-cell' }, h('span', { class: 'm-art', 'aria-hidden': 'true' }, x.art), h('span', { class: 'm-vs-label' }, x.label)))));
        break;
      case 'loading':
        card.append(h('figcaption', { class: 'm-top' }, m.top), art(), h('div', { class: 'm-load' }, h('i')), h('p', { class: 'm-load-label' }, m.label));
        break;
      case 'bars':
        card.append(h('figcaption', { class: 'm-top' }, m.top), h('div', { class: 'm-bars' }, m.bars.map(b =>
          h('div', { class: 'm-bar' }, h('span', {}, b.label), h('span', { class: 'm-bar-track' }, h('i', { style: `--v:${b.v}%` })), h('span', { class: 'm-bar-val' }, b.text)))));
        break;
      default:
        card.append(art('bob'), h('p', { class: 'm-big' }, fill(m.big)));
        if (m.small) card.append(h('p', { class: 'm-small' }, fill(m.small)));
    }
    if (m.hi) card.append(h('p', { class: 'm-hi' }, fill(m.hi)));
    return card;
  }

  /* -------- host-added GIFs / videos --------
     A line may start with "wait:" or "reveal:" to pin it to that screen. */
  function mediaFromUrl(line) {
    let moment = 'any';
    const tag = String(line).match(/^(wait|reveal)\s*:\s*/i);
    if (tag) { moment = tag[1].toLowerCase(); line = line.slice(tag[0].length); }
    let u;
    try { u = new URL(String(line).trim()); } catch { return null; }
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.replace(/^www\./, '');
    const p = u.pathname;
    let m;
    if (/\.(gif|png|jpe?g|webp)$/i.test(p)) return { kind: 'img', src: u.href, moment };
    if (/\.(mp4|webm|mov)$/i.test(p)) return { kind: 'video', src: u.href, moment };
    if (host === 'giphy.com' && (m = p.match(/^\/(?:gifs|stickers|embed|clips)\/(?:[\w-]*-)?([A-Za-z0-9]+)\/?$/))) {
      return { kind: 'iframe', src: `https://giphy.com/embed/${m[1]}`, ar: '1 / 1', moment };
    }
    if (host === 'tenor.com' && (m = p.match(/-(\d+)\/?$/))) {
      return { kind: 'iframe', src: `https://tenor.com/embed/${m[1]}`, ar: '1 / 1', moment };
    }
    let yt = null, shorts = false;
    if (host === 'youtu.be') yt = p.slice(1);
    else if (host.endsWith('youtube.com')) {
      if (p === '/watch') yt = u.searchParams.get('v');
      else if ((m = p.match(/^\/(shorts|embed)\/([\w-]+)/))) { yt = m[2]; shorts = m[1] === 'shorts'; }
    }
    if (yt && /^[\w-]{6,20}$/.test(yt)) {
      return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&loop=1&playlist=${yt}&playsinline=1&rel=0`, ar: shorts ? '9 / 16' : '16 / 9', moment };
    }
    return null;
  }

  function renderMedia(line, i = 0) {
    const media = typeof line === 'string' ? mediaFromUrl(line) : line;
    if (!media) return null;
    const r = (i % 2 ? 1 : -1) * 1.5;
    let el;
    if (media.kind === 'img') el = h('img', { src: media.src, alt: 'Meme', loading: 'lazy', referrerpolicy: 'no-referrer' });
    else if (media.kind === 'video') el = h('video', { src: media.src, autoplay: true, muted: true, loop: true, playsinline: true });
    else el = h('iframe', { src: media.src, title: 'Meme', loading: 'lazy', allow: 'autoplay; encrypted-media; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', style: `--ar:${media.ar}` });
    if (el.tagName === 'VIDEO') el.muted = true; // the attribute alone doesn't mute in every browser
    return h('figure', { class: 'sticker media-card', style: `--r:${r}deg` }, el);
  }

  /* Cryptographically secure randomness (Web Crypto), without modulo bias. */
  const rand = n => {
    if (n <= 1) return 0;
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / n) * n;
    do crypto.getRandomValues(buf); while (buf[0] >= limit);
    return buf[0] % n;
  };
  const randFloat = () => rand(1e9) / 1e9;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = a => a[rand(a.length)];

  window.Memes = { h, render, renderMedia, mediaFromUrl, priceSticker, shuffle, pick, rand, randFloat, ARRIVE, WAIT, CAPTIONS, REACTIONS, WRONG_ID };
})();
