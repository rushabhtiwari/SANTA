/* Santa Slot — player app. */
(() => {
  const { Sound, confetti, startSnow, reduce } = window.FX;
  const M = window.Memes;
  const { h } = M;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const session = {
    get token() { return localStorage.getItem('santa-token') || ''; },
    set token(v) { v ? localStorage.setItem('santa-token', v) : localStorage.removeItem('santa-token'); },
  };

  let view = null;        // { me, match, stats } from the server
  let hostMemes = [];     // links the host added
  let current = null;     // current screen name
  let pollTimer = null;
  let reaction = null;

  async function api(route, body) {
    const res = await fetch(`/api/santa?r=${route}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Could not reach the server. Check your connection and try again.'), { status: res.status, data });
    return data;
  }

  const displayName = n => n === n.toUpperCase() ? n.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()) : n;
  const firstName = n => displayName(n).split(' ')[0];

  /* ------------------------------------------------------------ toast + push */
  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('bad', bad);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  let pushTimer;
  function notify(title, text) {
    const p = $('#push');
    $('#push-title').textContent = title;
    $('#push-text').textContent = text || '';
    p.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('show')));
    clearTimeout(pushTimer);
    pushTimer = setTimeout(hidePush, 6500);
    // Also a real system notification when the tab is in the background.
    if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState === 'hidden') {
      try { new Notification(title, { body: text, tag: 'santa-slot' }); } catch { /* some mobile browsers only allow this from a service worker */ }
    }
  }
  function hidePush() { $('#push').classList.remove('show'); }
  $('#push').addEventListener('click', hidePush);

  /* ------------------------------------------------------------------ router */
  function show(name) {
    current = name;
    stopPoll();
    $$('.screen').forEach(s => { s.hidden = s.id !== `screen-${name}`; });
    document.body.dataset.screen = name;
    if (name !== 'wait') $('#wait-memes').replaceChildren();
    if (name !== 'reveal') $('#reveal-media').replaceChildren();
    $('#whoami').hidden = !view;
    $('#logout').hidden = !view;
    $('#logout').disabled = false;
    if (view) $('#whoami').textContent = `Hi, ${firstName(view.me.name)}`;
    const heading = $(`#screen-${name} h1, #screen-${name} h2`);
    if (heading && name !== 'id') { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  function route() {
    if (!view) return renderId();
    if (view.match) return renderReveal(false);
    if (view.stats.phase !== 'draw') return renderWait();
    return renderSpin();
  }

  function stopPoll() { clearInterval(pollTimer); pollTimer = null; }
  function startPoll(ms) { stopPoll(); pollTimer = setInterval(refresh, ms); }

  async function refresh() {
    const token = session.token;
    const previous = view;
    if (!token) return;
    try {
      const latest = await api('session', { token });
      if (token !== session.token || view !== previous) return;
      if (current === 'wishes') {
        // A second device can finish the letter while this form is open.
        if (latest.me.wishlist && !view.me.wishlist && !saveWish.disabled) {
          view = latest;
          showWishes();
        }
        return;
      }
      view = latest;
      if (current === 'reveal') {
        if (latest.match?.name !== previous.match?.name) return route();
        if (latest.match.wishlist?.version !== previous.match.wishlist?.version ||
            latest.match.unread !== previous.match.unread) renderClues();
      }
      if (current === 'wait') {
        if (view.match) return route();
        if (view.stats.phase === 'draw') {
          notify('The draw is open 🎰', 'Chalo, apna giftee dhoondo.');
          Sound.pop();
          renderSpin();
        } else updateWaitCount();
      }
    } catch (err) {
      if (err.status === 401 && token === session.token) logout();
    }
  }

  function logout() {
    hidePush();
    $('#toast').classList.remove('show');
    $('#wish-form').reset();
    $('#gift-clues').replaceChildren();
    $('#giftee-name').textContent = '';
    $('#pin').value = $('#pin2').value = '';
    $('#spin-caption').textContent = '';
    reels?.main.setItems(['· · ·']);
    const tag = $('#tag-image');
    tag.getContext('2d').clearRect(0, 0, tag.width, tag.height);
    $('#tag-note').value = '';
    $('#push-text').textContent = '';
    $('#push-title').textContent = '';
    clearTimeout(stopTimer);
    clearInterval(captionTimer);
    session.token = '';
    view = null;
    reaction = null;
    renderId();
  }
  $('#logout').addEventListener('click', logout);

  // Keep ride starts tied to the identity shown on screen, even across tabs.
  let game, requestRideAfterLogin = false;
  const rideDialog = $('#ride');
  async function openRide() {
    if (current === 'spin' && spinState !== 'idle') {
      toast('Finish your spin first.');
      return;
    }
    if ($('#guide').open) $('#guide').close();
    const token = session.token;
    const player = view;
    const go = $('#go');
    rideDialog.showModal();
    $('#ride-menu').hidden = false;
    $('#scoreboard').hidden = true;
    $('#standings').hidden = true;
    $('#bonuses').hidden = true;
    $('#game-note').textContent = '';
    $('#best').textContent = '';
    $('#instructions').textContent = '';
    $('.keys', rideDialog).hidden = true;
    go.disabled = true;
    go.textContent = 'Loading…';
    try {
      game ||= import('/ride.js').then(module => module.setup(rideDialog)).catch(err => {
        game = null;
        throw err;
      });
      const [controller, latest] = await Promise.all([game, player ? api('session', { token }) : null]);
      if (!rideDialog.open || token !== session.token) return;
      controller.open({
        signedIn: !!player,
        ride: latest?.ride,
        leaderboard: () => api('ride-leaderboard', { token }),
        signIn() {
          requestRideAfterLogin = true;
          rideDialog.close();
          ($('#step-name').hidden ? $('#pin') : $('#name-search')).focus();
          toast('Sign in to unlock your two rides.');
        },
        async start() {
          if (!player || !token || token !== session.token) throw new Error('Sign in again before starting.');
          const {receipt, ride} = await api('ride-start', {token});
          if (!receipt) throw new Error('Sleigh Ride is unavailable. Please try again later.');
          if (token === session.token && view) view.ride = ride;
          return async score => {
            const result = await api('ride-finish', {token,receipt,score});
            if (token === session.token && view) view.ride = result.ride;
            return result.ride;
          };
        }
      });
    } catch (err) {
      if (err.status === 401) { rideDialog.close(); logout(); return; }
      $('#instructions').textContent = 'Couldn’t load the sleigh. Close this window and try again.';
      go.textContent = 'Unavailable';
    }
  }
  $$('[data-ride]').forEach(b => b.addEventListener('click',openRide));
  addEventListener('storage', e => {
    if (e.key === 'santa-token' || e.key === null) location.reload();
  });

  /* ------------------------------------------------- 1. pick your name + PIN */
  let roster = [];   // [{ id, name, claimed }]
  let chosen = null; // the name picked on this screen
  const norm = v => String(v).toLowerCase().replace(/\s+/g, ' ').trim();

  async function renderId() {
    show('id');
    showNameStep();
    let total = '';
    try {
      const r = await api('names');
      roster = r.names;
      total = r.stats.total;
      $('#name-error').textContent = '';
    } catch (err) {
      $('#name-error').textContent = err.message;
    }
    $('#id-count').hidden = !total;
    $('#id-count span').textContent = `${total} Santas`;
    roster.forEach((n,i) => { n.avatar = i % 9; });
    renderNameList();
  }

  function showNameStep() {
    chosen = null;
    $('#step-name').hidden = false;
    $('#step-pin').hidden = true;
    $('#name-search').value = '';
    renderNameList();
  }

  function matchingNames() {
    const q = norm($('#name-search').value);
    return roster.filter(n => norm(n.name).includes(q));
  }

  function avatar(i) {
    return h('span', {class:'avatar', 'aria-hidden':'true',
      style:`background-position:${i%3*50}% ${Math.floor(i/3)*50}%`});
  }

  function renderNameList() {
    const list = matchingNames();
    const rows = list.map(n => {
      const icons = $('#row-icons').content.cloneNode(true);
      if (!n.claimed) $('.lock',icons).remove();
      const btn = h('button', {type:'button', class:'name-opt', onclick: () => choose(n)},
        avatar(n.avatar), h('span', {class:'person'}, displayName(n.name)),
        n.claimed && h('span', {class:'sr-only'}, 'PIN already set'), icons);
      return h('li', {}, btn);
    });
    if (!list.length) rows.push(h('li', {class:'name-empty'},
      roster.length ? 'No match. Check the spelling or ask your host.' : 'Ask your host to add names to the draw.'));
    $('#name-list').replaceChildren(...rows);
    $('#name-list').scrollTop = 0;
  }

  $('#name-search').addEventListener('input', renderNameList);
  // The phone keyboard can shrink the visible viewport without resizing the page.
  function keepFieldVisible() {
    const viewport = window.visualViewport;
    const field = document.activeElement;
    if (!viewport || viewport.scale !== 1 || innerHeight - viewport.height < 120 ||
        !field?.matches('#ticket input')) return;
    const top = field.getBoundingClientRect().top - viewport.offsetTop;
    if (top < 25 || top + 150 > viewport.height) field.scrollIntoView({ block: 'start' });
  }
  window.visualViewport?.addEventListener('resize', keepFieldVisible);
  $('#ticket').addEventListener('focusin', keepFieldVisible);
  const listElement = $('#name-list');
  const track = $('.scroll-track');
  function updateScroll() {
    const height = listElement.clientHeight;
    const max = listElement.scrollHeight - height;
    track.hidden = max <= 1 || !height;
    if (track.hidden) return;
    const thumb = $('i', track);
    const size = Math.max(28, track.clientHeight * height / listElement.scrollHeight);
    thumb.style.height = size + 'px';
    thumb.style.transform = 'translateY('+(track.clientHeight-size)*listElement.scrollTop/max+'px)';
  }
  function scrollToPointer(e) {
    const thumb = $('i', track).offsetHeight;
    const pct = (e.clientY - track.getBoundingClientRect().top - thumb/2)/(track.clientHeight-thumb);
    listElement.scrollTop = pct * (listElement.scrollHeight-listElement.clientHeight);
  }
  track.onpointerdown = e => { track.setPointerCapture(e.pointerId); scrollToPointer(e); };
  track.onpointermove = e => { if (track.hasPointerCapture(e.pointerId)) scrollToPointer(e); };
  listElement.addEventListener('scroll', updateScroll);
  new ResizeObserver(updateScroll).observe(listElement);
  new MutationObserver(updateScroll).observe(listElement,{childList:true});
  $('#name-search').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const list = matchingNames();
    if (list.length === 1) choose(list[0]);
  });

  function choose(n) {
    Sound.ensure(); Sound.pop();
    chosen = n;
    $('#step-name').hidden = true;
    $('#step-pin').hidden = false;
    $('#pin-hello').textContent = `Hi, ${firstName(n.name)} 👋`;
    $('#pin').value = ''; $('#pin2').value = '';
    $('#pin-error').textContent = '';
    const creating = !n.claimed;
    $('#pin-label').textContent = creating ? 'Create a 4-digit PIN' : 'Enter your PIN';
    $('#pin2-wrap').hidden = !creating;
    $('#pin').setAttribute('autocomplete', creating ? 'new-password' : 'current-password');
    $('#pin-help').textContent = creating
      ? 'Keep your PIN private. You’ll need it to see your match again.'
      : 'Forgot it? Ask your host to reset it.';
    $('#pin-btn').textContent = creating ? 'Set PIN and enter' : 'Let me in';
    $('#pin').enterKeyHint = creating ? 'next' : 'go';
    $('#pin').focus();
  }

  $('#pin-back').addEventListener('click', () => { showNameStep(); $('#name-search').focus(); });
  $('#pin').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !$('#pin2-wrap').hidden) {
      e.preventDefault();
      $('#pin2').focus();
    }
  });
  ['#pin', '#pin2'].forEach(sel => $(sel).addEventListener('input', e => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  }));

  $('#step-pin').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#pin-error');
    const pin = $('#pin').value;
    const creating = !chosen.claimed;
    if (!/^\d{4}$/.test(pin)) { err.textContent = 'Your PIN must be 4 digits.'; return; }
    if (creating && $('#pin2').value !== pin) { err.textContent = 'The two PINs don’t match. Type them again.'; $('#pin2').value = ''; $('#pin2').focus(); return; }
    const btn = $('#pin-btn');
    btn.disabled = $('#pin-back').disabled = true;
    err.textContent = '';
    try {
      const res = await api(creating ? 'claim' : 'login', { id: chosen.id, pin });
      session.token = res.token;
      delete res.token;
      view = res;
      Sound.pop();
      if (!view.me.wishlist && !view.match && !requestRideAfterLogin) showWishes();
      else route();
      if (requestRideAfterLogin) {
        requestRideAfterLogin = false;
        openRide();
      }
    } catch (ex) {
      if (ex.data && typeof ex.data.claimed === 'boolean' && ex.data.claimed !== chosen.claimed) {
        // Someone set (or the host reset) this name's PIN in the meantime: switch modes.
        chosen.claimed = ex.data.claimed;
        choose(chosen);
      }
      $('#pin-error').textContent = ex.status === 401 ? `${ex.message} ${M.WRONG_ID}` : ex.message;
      $('#pin').value = ''; $('#pin2').value = ''; $('#pin').focus();
      Sound.buzz();
      $('#ticket').classList.remove('shake'); void $('#ticket').offsetWidth; $('#ticket').classList.add('shake');
    } finally {
      btn.disabled = $('#pin-back').disabled = false;
    }
  });

  const wishForm = $('#wish-form');
  const labels = { wishes: 'Wishlist', hobbies: 'Hobbies', interests: 'Interests', color: 'Favourite colour' };
  const wishFields = Object.keys(labels).map(key => wishForm.elements[key]);
  const saveWish = $('button[type=submit]', wishForm);
  const wishHint = $('#wishes').placeholder;
  const wishNotice = $('#wish-notice').textContent;
  function showWishes() {
    hidePush();
    $('#toast').classList.remove('show');
    const saved = view.me.wishlist;
    wishForm.classList.toggle('saved', !!saved);
    for (const field of wishFields) {
      field.value = saved?.[field.name] || '';
      field.readOnly = !!saved;
      field.closest('.field').hidden = !!saved && !field.value && field.name !== 'wishes';
    }
    $('#wishes').placeholder = saved ? 'No specific gift requested' : wishHint;
    saveWish.hidden = !!saved;
    $('#wish-notice').textContent = saved ? '✓ Saved. Your wishlist is read-only.' : wishNotice;
    $('#wish-back').textContent = saved || view.match ? 'Go back' : 'Skip for now';
    $('#wish-error').textContent = '';
    show('wishes');
    if (!saved) startPoll(15000);
  }
  $$('[data-wishes]').forEach(button => button.addEventListener('click', () => {
    showWishes();
    if (!view.me.wishlist) refresh();
  }));
  $('#wish-back').addEventListener('click', () => {
    route();
    if (current === 'reveal' || current === 'wait') refresh();
  });
  wishForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!view || view.me.wishlist || saveWish.disabled) return;
    const wishlist = Object.fromEntries(new FormData(wishForm));
    const token = session.token;
    const buttons = $$('#wish-form button, #logout');
    buttons.forEach(b => b.disabled = true);
    wishFields.forEach(field => field.readOnly = true);
    try {
      const next = await api('wishlist', { token, wishlist });
      if (session.token !== token) return;
      view = next;
      Sound.pop();
      route();
      toast('Wishlist saved and sealed! 🎁');
    } catch (err) {
      if (session.token !== token) return;
      if (err.status === 401) return logout();
      if (err.status === 409 && err.data?.wishlist) {
        view.me.wishlist = err.data.wishlist;
        showWishes();
        toast('Already saved. Here’s your original wishlist.');
        return;
      }
      $('#wish-error').textContent = err.message;
    } finally {
      wishFields.forEach(field => field.readOnly = !!view?.me.wishlist);
      buttons.forEach(b => b.disabled = false);
    }
  });

  function renderClues() {
    const { name, wishlist, unread } = view.match;
    const box = $('#gift-clues');
    if (!wishlist) {
      box.textContent = '✉ Wishlist pending. We’ll let you know here when ' + firstName(name) + ' adds gift clues.';
      return;
    }
    const list = h('dl');
    for (const [key, label] of Object.entries(labels)) {
      if (wishlist[key]) list.append(h('dt', {}, label), h('dd', {}, wishlist[key]));
    }
    box.replaceChildren(h('strong', {}, '✉ ' + firstName(name) + '’s gift clues'), list);
    if (unread) {
      const version = wishlist.version;
      const read = h('button', { class: 'link-btn', type: 'button' }, 'Mark as read');
      read.onclick = async () => {
        read.disabled = true;
        try {
          await api('wishlist-seen', { token: session.token, version });
          if (view?.match?.wishlist?.version === version) {
            view.match.unread = false;
            read.remove();
          }
        } catch (err) {
          read.disabled = false;
          toast(err.message, true);
          refresh();
        }
      };
      box.append(read);
      notify('Wishlist update 🎁', 'Your giftee has shared new gift clues.');
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (current === 'reveal' || current === 'wishes')) refresh();
  });

  /* ------------------------------------------------------------ 2b. waiting */
  function renderWait() {
    show('wait');
    updateWaitCount();
    const wall = $('#wait-memes');
    wall.textContent = '';
    const host = hostMemes.filter(m => m.moment !== 'reveal');
    const own = M.shuffle([...M.WAIT, ...M.ARRIVE]);
    // Interleave the host's GIFs/videos with the built-in stickers.
    const cards = [];
    own.forEach((m, i) => {
      cards.push(M.render(m, i, { total: view.stats.total }));
      if (host[i]) cards.push(M.renderMedia(host[i], i + 1));
    });
    host.slice(own.length).forEach((m, i) => cards.push(M.renderMedia(m, i)));
    wall.append(...cards.filter(Boolean));
    $('#notify-me').hidden = !('Notification' in window) || Notification.permission !== 'default';
    startPoll(6000);
  }

  function updateWaitCount() {
    const { joined = 0, total } = view.stats;
    const pct = total ? Math.round((joined / total) * 100) : 0;
    $('#wait-bar i').style.setProperty('--p', pct + '%');
    $('#wait-bar').setAttribute('aria-valuenow', String(joined));
    $('#wait-bar').setAttribute('aria-valuemax', String(total));
    $('#wait-count').textContent = `${joined} of ${total} Santas have joined`;
  }

  $('#notify-me').addEventListener('click', async () => {
    const result = await Notification.requestPermission();
    $('#notify-me').hidden = true;
    toast(result === 'granted' ? 'Done. We’ll ping you when the draw opens.' : 'No pings then. Keep this tab open.');
  });

  /* ------------------------------------------------------------- 3. the reels */
  const loop = {
    reels: new Set(), last: 0, running: false,
    add(r) {
      this.reels.add(r);
      if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(this.frame); }
    },
    frame: t => {
      const dt = Math.min(0.05, Math.max(0, (t - loop.last) / 1000));
      loop.last = t;
      for (const r of loop.reels) if (!r.update(dt)) loop.reels.delete(r);
      if (loop.reels.size) requestAnimationFrame(loop.frame); else loop.running = false;
    },
  };

  class Reel {
    constructor(el, items, { speed = 20, ticks = false } = {}) {
      this.el = el;
      this.items = items;
      this.speed = speed;   // items per second at full spin
      this.ticks = ticks;
      this.pos = 0; this.v = 0; this.mode = 'idle'; this.lastIdx = 0;
      this.strip = h('div', { class: 'reel-strip' });
      this.nodes = Array.from({ length: 6 }, () => h('div', { class: 'reel-item' }));
      this.strip.append(...this.nodes);
      el.append(this.strip);
      this.measure();
    }
    measure() {
      if (!this.el.clientHeight && this.H) return;
      const height = this.el.clientHeight / 3 || 58;
      const ratio = height / (this.H || height);
      this.H = height;
      for (const key of ['pos','v','vmax','landFrom','landTo']) {
        if (this[key] != null) this[key] *= ratio;
      }
      this.render();
    }
    setItems(items) { this.items = items.length ? items : ['—']; this.render(); }
    itemAt(j) { const n = this.items.length; return this.items[((j % n) + n) % n]; }
    render() {
      const H = this.H, base = Math.floor(this.pos / H);
      for (let k = 0; k < 6; k++) {
        const j = base - 2 + k;
        const y = this.pos - j * H + H; // y === H means "sitting on the payline"
        const n = this.nodes[k];
        const txt = this.itemAt(j);
        if (n.dataset.item !== String(txt)) {
          n.dataset.item = txt;
          if (this.ticks) n.textContent = txt;
          else n.replaceChildren(txt === '🎁' ? h('img',{src:'/art/gift-dance.png',alt:''}) : avatar(txt));
        }
        n.style.setProperty('--t', `translate3d(0,${y.toFixed(2)}px,0)`);
        n.style.transform = 'var(--t)';
        n.classList.toggle('is-center', this.mode === 'idle' && Math.abs(y - H) < 1);
      }
      const blur = reduce ? 0 : Math.min(2.4, this.v / (H * 9));
      this.strip.style.filter = blur > 0.25 ? `blur(${blur.toFixed(2)}px)` : '';
    }
    spin() {
      this.vmax = this.speed * this.H * (reduce ? 0.4 : 1);
      this.mode = 'accel';
      loop.add(this);
    }
    halt() { this.mode = 'idle'; this.v = 0; this.render(); }
    update(dt) {
      if (this.mode === 'accel') {
        this.v = Math.min(this.vmax, this.v + this.vmax * 2.4 * dt);
        this.pos += this.v * dt;
        if (this.v >= this.vmax) this.mode = 'spin';
      } else if (this.mode === 'spin') {
        this.pos += this.v * dt;
      } else if (this.mode === 'land') {
        const p = Math.min(1, Math.max(0, (performance.now() - this.landStart) / this.landDur));
        const prev = this.pos;
        this.pos = this.landFrom + (this.landTo - this.landFrom) * (1 - Math.pow(1 - p, 3));
        this.v = dt ? (this.pos - prev) / dt : 0;
        if (p >= 1) {
          this.pos = this.landTo; this.v = 0; this.mode = 'idle';
          this.render();
          const done = this.onLand; this.onLand = null;
          done && done();
          return false;
        }
      } else return false;
      const idx = Math.floor(this.pos / this.H);
      if (idx !== this.lastIdx) { this.lastIdx = idx; if (this.ticks) Sound.tick(); }
      this.render();
      return true;
    }
    /** Decelerate smoothly so `target` comes to rest on the payline. */
    land(target, minDur = 2.4) {
      return new Promise(resolve => {
        const H = this.H, n = this.items.length;
        const v = Math.max(this.v, H * 6);
        let j = Math.ceil((this.pos + (v * minDur) / 3) / H);
        if (!this.items.includes(target)) this.items[((j % n) + n) % n] = target;
        for (let guard = 0; this.itemAt(j) !== target && guard <= n; guard++) j++;
        const to = j * H;
        const dur = reduce ? .12 : Math.min(minDur + .85, Math.max(.6, (3 * (to - this.pos)) / v));
        Object.assign(this, { landFrom: this.pos, landTo: to, landDur: dur * 1000, landStart: performance.now(), mode: 'land', onLand: resolve });
        loop.add(this);
      });
    }
  }

  const SYMBOLS = ['🎁', 0, 1, 2, 3, 4, 5, 6, 7, 8];
  let reels = null;
  let spinState = 'idle';
  let spinStartedAt = 0;
  let stopTimer;
  const autoStopMs = 5000;
  let captionTimer = null;
  let reelNames = ['· · ·'];

  function makeSequence(names) {
    if (!names.length) return ['—'];
    const seq = [];
    while (seq.length < 24) {
      const s = M.shuffle(names.slice());
      if (seq.length && s.length > 1 && s[0] === seq[seq.length - 1]) [s[0], s[1]] = [s[1], s[0]];
      seq.push(...s);
    }
    // The reel wraps around, so the last name must not repeat the first one either.
    const last = seq.length - 1;
    if (names.length > 2 && seq[last] === seq[0]) [seq[last], seq[last - 1]] = [seq[last - 1], seq[last]];
    return seq;
  }

  async function renderSpin() {
    show('spin');
    resetCabinet();
    updateLed();
    if (!reels) {
      $('#bulbs').append(...Array.from({ length: 16 }, () => h('span')));
      reels = {
        l: new Reel($('#reel-l'), M.shuffle(SYMBOLS.slice()), { speed: 16 }),
        main: new Reel($('#reel-main'), ['· · ·'], { speed: 18, ticks: true }),
        r: new Reel($('#reel-r'), M.shuffle(SYMBOLS.slice()), { speed: 22 }),
      };
      addEventListener('resize', () => Object.values(reels).forEach(r => r.measure()));
    } else {
      Object.values(reels).forEach(r => r.measure());
    }
    const token = session.token;
    reels.main.setItems(['· · ·']);
    try {
      const { names } = await api('reel', { token });
      if (current !== 'spin' || token !== session.token || spinState !== 'idle') return;
      reelNames = makeSequence(names);
      reels.main.setItems(reelNames.slice());
    } catch (err) {
      if (current !== 'spin' || token !== session.token || spinState !== 'idle') return;
      if (err.status === 401) logout();
      toast(err.message, true);
    }
  }

  function updateLed() {
    const left = Math.max(0, view.stats.total - view.stats.drawn);
    $('#led').textContent = `${String(left).padStart(2, '0')} left in the hat`;
  }

  function resetCabinet() {
    clearTimeout(stopTimer);
    spinState = 'idle';
    $('#logout').disabled = false;
    $('#cabinet').classList.remove('is-spinning', 'is-win');
    setBtn('Start');
    $('#spin-caption').textContent = 'Auto-stop in 5 seconds, or press Stop early.';
  }

  function setBtn(label, mode = 'start', disabled = false) {
    const b = $('#spin-btn');
    delete b.dataset.countdown;
    b.textContent = label;
    b.classList.toggle('is-stop', mode === 'stop');
    b.disabled = disabled;
    b.setAttribute('aria-label', mode === 'stop' ? 'Stop now, or wait 5 seconds for automatic stop' : mode === 'start' ? 'Start the reels' : 'Landing…');
  }

  function countdown(token) {
    if (current !== 'spin' || spinState !== 'spinning') return;
    if (token !== session.token) {
      Object.values(reels).forEach(r => r.halt());
      return logout();
    }
    const remaining = autoStopMs - (performance.now() - spinStartedAt);
    if (remaining <= 0) return toggleSpin();
    const seconds = Math.ceil(remaining / 1000);
    $('#spin-btn').dataset.countdown = seconds + 's';
    stopTimer = setTimeout(() => countdown(token), remaining - (seconds - 1) * 1000);
  }

  function rotateCaptions() {
    const caps = M.shuffle(M.CAPTIONS.slice());
    let i = 0;
    $('#spin-caption').textContent = caps[0];
    clearInterval(captionTimer);
    captionTimer = setInterval(() => { i = (i + 1) % caps.length; $('#spin-caption').textContent = caps[i]; }, 1500);
  }

  function pullLever() {
    const l = $('#lever');
    l.classList.add('pulled');
    setTimeout(() => l.classList.remove('pulled'), 380);
  }

  async function toggleSpin() {
    if (spinState === 'idle') {
      if (view.match) return renderReveal(false);
      if (reels.main.items[0] === 'Try again') reels.main.setItems(reelNames.slice());
      spinState = 'spinning';
      $('#screen-spin [data-wishes]').disabled = true;
      $('#logout').disabled = true;
      spinStartedAt = performance.now();
      Sound.ensure(); Sound.start();
      pullLever();
      setBtn('Stop', 'stop');
      $('#cabinet').classList.remove('is-win');
      $('#cabinet').classList.add('is-spinning');
      Object.values(reels).forEach(r => r.spin());
      rotateCaptions();
      countdown(session.token);
      return;
    }
    if (spinState !== 'spinning') return;

    spinState = 'landing';
    clearTimeout(stopTimer);
    setBtn('…', 'wait', true);
    pullLever();
    Sound.thunk();
    const minSpin = reduce ? 300 : 1100;
    const elapsed = performance.now() - spinStartedAt;

    let res;
    try {
      [res] = await Promise.all([api('draw', { token: session.token }), sleep(Math.max(0, minSpin - elapsed) + (reduce ? 0 : M.rand(900)))]);
    } catch (err) {
      clearInterval(captionTimer);
      Object.values(reels).forEach(r => r.halt());
      reels.main.setItems(['Try again']);
      reels.main.pos = 0; reels.main.render();
      $('#cabinet').classList.remove('is-spinning');
      $('#spin-caption').textContent = err.message;
      Sound.buzz();
      spinState = 'idle';
      $('#screen-spin [data-wishes]').disabled = false;
      $('#logout').disabled = false;
      setBtn('Start');
      if (err.status === 401) {
        logout();
        toast(err.message, true);
        return;
      }
      if (err.status === 409) { await refresh(); if (current === 'spin' && view.stats.phase !== 'draw') renderWait(); }
      return;
    }

    view = res;
    clearInterval(captionTimer);
    $('#spin-caption').textContent = 'Dil thaam ke baitho…';
    // How long each reel coasts is random too, so the stop can't be timed.
    await reels.l.land('🎁', reduce ? 0.4 : 0.7 + M.randFloat() * 0.5); Sound.reelStop();
    await reels.r.land('🎁', reduce ? 0.4 : 0.5 + M.randFloat() * 0.5); Sound.reelStop();
    await reels.main.land(view.match.name, reduce ? 0.6 : 2 + M.randFloat() * 1.6);
    Sound.reelStop();
    $('#cabinet').classList.remove('is-spinning');
    $('#cabinet').classList.add('is-win');
    $('#spin-caption').textContent = `It’s ${view.match.name}!`;
    Sound.jackpot();
    confetti($('#confetti'));
    updateLed();
    await sleep(reduce ? 400 : 1500);
    spinState = 'idle';
    renderReveal(true);
  }

  $('#spin-btn').addEventListener('click', toggleSpin);
  $('#lever').addEventListener('click', toggleSpin);
  document.addEventListener('keydown', e => {
    if ($('dialog[open]') || current !== 'spin' || e.code !== 'Space' || e.repeat) return;
    if (e.target.closest('button, input, textarea, a')) return;
    e.preventDefault();
    toggleSpin();
  });

  /* ---------------------------------------------------------------- 4. reveal */
  function renderReveal(fresh) {
    $('#screen-spin [data-wishes]').disabled = false;
    show('reveal');
    renderRevealContent();
    renderClues();
    startPoll(15000);
    if (view.match.unread) return;
    if (fresh) notify('You’ve got a match! 🎁', 'Keep it secret. Kisi ko bataana mat 🤫');
    else notify('Your match is saved', 'Your PIN brings you back here any time.');
  }

  function renderRevealContent() {
    const { match } = view;
    $('#giftee-name').textContent = displayName(match.name);
    $('#suggestion').textContent = '';
    reaction = reaction || M.pick(M.REACTIONS);
    $('#reaction').replaceChildren(M.render(reaction, 1));

    const media = $('#reveal-media');
    media.textContent = '';
    const pool = hostMemes.filter(m => m.moment === 'reveal');
    const fallback = hostMemes.filter(m => m.moment === 'any');
    const chosen = pool.length ? M.pick(pool) : fallback.length ? M.pick(fallback) : null;
    if (chosen) media.append(M.renderMedia(chosen, 0));
  }

  /* ------------------------------------------------------------------- start */
  async function init() {
    startSnow($('#snow'));

    try { hostMemes = ((await api('memes')).memes || []).map(M.mediaFromUrl).filter(Boolean); } catch { /* memes are optional */ }

    if (session.token) {
      try { view = await api('session', { token: session.token }); }
      catch (err) { if (err.status === 401) session.token = ''; }
    }
    route();
  }

  init();
})();
