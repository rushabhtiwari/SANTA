/* Santa Slot — Host desk. */
(() => {
  const { h } = window.Memes;
  const $ = s => document.querySelector(s);
  let key = sessionStorage.getItem('santa-admin') || '';
  let data = null;
  let showMatches = false;
  let timer = null;
  let memesDirty = false;
  const wishlistDialog = $('#a-wishlist');
  const wishlistContent = $('#a-wishlist-content');
  let selected = null;
  let matchSnapshot = '';

  async function api(route, body) {
    const res = await fetch(`/api/santa?r=${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-admin-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (route === 'admin-export' && res.ok) return res.blob();
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(json.error || 'Could not reach the server.'), { status: res.status });
    return json;
  }

  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('bad', bad);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Plain http on a LAN IP has no clipboard API; fall back to the old way.
      const ta = h('textarea', { style: 'position:fixed;opacity:0' });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  }

  const groupMessage = () =>
    '🎅 Secret Santa is LIVE!\n\n' +
    `1. Open ${location.origin}\n` +
    '2. Find your name and set a 4-digit PIN (don’t forget it!)\n' +
    '3. Hit Start 🎰 and meet your giftee. Wait 5 seconds or press Stop early.\n' +
    '4. Choose a gift worth at least ₹500.\n\n' +
    'Kisi ko bataana mat 🤫';

  /* ------------------------------------------------------------- auth */
  function showLogin(msg = '') {
    clearInterval(timer);
    key = '';
    sessionStorage.removeItem('santa-admin');
    data = null;
    showMatches = false;
    clearMatchesView();
    $('#a-people').replaceChildren();
    $('#a-login').hidden = false;
    $('#a-dash').hidden = true;
    $('#a-logout').hidden = true;
    $('#a-login-error').textContent = msg;
    $('#a-key').focus();
  }

  $('#a-login-form').addEventListener('submit', async e => {
    e.preventDefault();
    key = $('#a-key').value.trim();
    try {
      await load();
      sessionStorage.setItem('santa-admin', key);
      $('#a-key').value = '';
    } catch (err) {
      showLogin(err.message);
    }
  });

  $('#a-logout').addEventListener('click', () => showLogin());

  /* ------------------------------------------------------------- data */
  async function load() {
    const currentKey = key;
    if (!currentKey) return;
    const result = await api('admin-state');
    if (key !== currentKey) return;
    data = result;
    $('#a-login').hidden = true;
    $('#a-dash').hidden = false;
    $('#a-logout').hidden = false;
    render();
    clearInterval(timer);
    timer = setInterval(() => api('admin-state').then(d => {
      if (key !== currentKey) return;
      data = d;
      render();
    }).catch(err => {
      if (err.status === 401 && key === currentKey) showLogin('Your admin key changed. Enter the new one.');
    }), 5000);
  }

  const pill = (yes, yesText, noText, warn) =>
    h('span', { class: `pill ${yes ? 'yes' : 'no'}`, style: warn ? 'background:var(--bubblegum);color:var(--ink)' : null }, yes ? yesText : noText);

  function clearWishlist() {
    selected = null;
    $('#a-wishlist-name').textContent = '';
    wishlistContent.replaceChildren();
  }
  wishlistDialog.addEventListener('close', clearWishlist);

  function clearMatchesView() {
    wishlistDialog.close();
    clearWishlist();
    matchSnapshot = '';
    $('#a-matches').replaceChildren();
    $('#a-matches-wrap').hidden = true;
  }

  async function viewWishlist(person) {
    // Ignore in-flight responses after closing, switching names or locking the desk.
    const request = { id: person.id, version: person.wishlistVersion };
    selected = request;
    $('#a-wishlist-name').textContent = person.name;
    wishlistContent.textContent = 'Loading wishlist…';
    if (!wishlistDialog.open) wishlistDialog.showModal();
    try {
      const { wishlist } = await api('admin-wishlist', { id: person.id });
      if (request !== selected || !wishlistDialog.open) return;
      request.version = wishlist?.version || null;
      const status = pill(!!wishlist, 'Submitted', 'Pending');
      if (!wishlist) {
        wishlistContent.replaceChildren(status, h('p', {}, 'No gift clues yet. This will update when they save their wishlist.'));
        return;
      }
      const details = h('dl');
      const labels = { wishes: 'Wishlist', hobbies: 'Hobbies', interests: 'Interests', color: 'Favourite colour' };
      for (const [field, label] of Object.entries(labels)) {
        details.append(h('dt', {}, label), h('dd', {}, wishlist[field] || 'Not provided'));
      }
      wishlistContent.replaceChildren(status, details);
    } catch (err) {
      if (request !== selected || !wishlistDialog.open) return;
      if (err.status === 401) return showLogin('Enter your admin key again.');
      wishlistContent.replaceChildren(h('p', {}, err.message),
        h('button', { type: 'button', class: 'mini', onclick: () => viewWishlist(person) }, 'Try again'));
    }
  }

  function matchCell(person, role) {
    const cell = h('td', { 'data-role': role });
    if (!person) {
      cell.append(h('span', { class: 'hint' }, 'Not spun yet'));
      return cell;
    }
    cell.append(h('div', { class: 'match-person' },
      h('div', {}, h('strong', {}, person.name), pill(!!person.wishlistVersion, 'Submitted', 'Pending')),
      h('button', { class: 'mini', type: 'button', 'aria-haspopup': 'dialog',
        'aria-label': 'View Wishlist for ' + person.name, onclick: () => viewWishlist(person) }, 'View Wishlist')));
    return cell;
  }

  function renderMatches(people) {
    const byId = new Map(people.map(p => [p.id, p]));
    if (selected && wishlistDialog.open) {
      const person = byId.get(selected.id);
      if (!person) wishlistDialog.close();
      else if (person.wishlistVersion !== selected.version) viewWishlist(person);
    }
    // Keep keyboard focus when the five-second refresh has nothing new to show.
    const snapshot = JSON.stringify(people.map(p => [p.id, p.name, p.gifteeId, p.wishlistVersion]));
    if (snapshot === matchSnapshot) return;
    matchSnapshot = snapshot;
    const rows = people.map(p => h('tr', {},
      matchCell(p, 'Secret Santa'), matchCell(byId.get(p.gifteeId), 'Gifts to')));
    $('#a-matches').replaceChildren(...(rows.length ? rows : [
      h('tr', {}, h('td', { colspan: 2, class: 'hint' }, 'Add people to see their wishlists here.')),
    ]));
  }

  function render() {
    const { stats, people } = data;
    const pinned = people.filter(p => p.pinSet).length;
    $('#a-stats').replaceChildren(
      ...[[stats.total, 'people'], [pinned, 'joined'], [stats.drawn, 'spun']]
        .map(([n, label]) => h('span', { class: 'a-stat' }, h('b', {}, n), label)));

    // Draw state
    const open = stats.phase === 'draw';
    const done = stats.total > 0 && stats.drawn === stats.total;
    $('#a-phase-text').replaceChildren(
      h('span', { class: `phase-badge ${open ? 'draw' : 'wishlist'}` }, open ? 'Draw open' : 'Draw paused'),
      done ? 'Everyone has spun. All matched 🎉 Download the Excel sheet below.'
        : open ? `People can spin now. ${stats.total - stats.drawn} still to go.`
          : 'People can join, but nobody can spin until you open it.');
    $('#a-phase-btn').textContent = open ? 'Pause the draw' : 'Open the draw';
    $('#a-phase-btn').className = open ? 'btn btn-ghost' : 'btn btn-red';
    $('#a-phase-hint').textContent = open ? 'Pause it if you want everyone to spin at the same time later.' : '';

    // People
    const locked = people.some(p => p.hasDrawn);
    $('#a-add-form').querySelectorAll('textarea, button[type=submit]').forEach(el => { el.disabled = locked; });
    const lockNotice = 'The list is locked once someone has spun. Clear all matches to change it.';
    const addError = $('#a-add-error');
    if (locked) addError.textContent = lockNotice;
    else if (addError.textContent === lockNotice) addError.textContent = '';
    const sorted = people.slice().sort((a, b) => a.name.localeCompare(b.name));
    $('#a-people').replaceChildren(...(sorted.length ? sorted.map(p => h('tr', {},
      h('td', {}, p.name),
      h('td', {}, p.pinLocked ? pill(false, '', 'Locked out', true) : pill(p.pinSet, 'Set', 'Not yet')),
      h('td', {}, pill(p.hasDrawn, 'Spun', 'Not yet')),
      h('td', { style: 'white-space:nowrap' },
        (p.pinSet || p.pinLocked) && h('button', { class: 'mini', type: 'button', onclick: () => resetPin(p) }, 'Reset PIN'), ' ',
        !locked && h('button', { class: 'mini bad', type: 'button', onclick: () => removePerson(p) }, 'Remove')),
    )) : [h('tr', {}, h('td', { colspan: 5, class: 'hint' }, 'No one yet. Paste your names above.'))]));

    // Matches
    const submitted = people.filter(p => p.wishlistVersion).length;
    $('#a-matches-text').textContent = `${stats.drawn} of ${stats.total} matched. ${submitted} of ${stats.total} wishlists submitted. ` +
      (showMatches ? 'Each button opens the wishlist of the person beside it.' : 'Show matches to see everyone’s wishlists and pairings.');
    $('#a-export').textContent = done ? 'Download Excel (final)' : 'Download Excel';
    const wrap = $('#a-matches-wrap');
    wrap.hidden = !showMatches;
    $('#a-toggle-matches').textContent = showMatches ? 'Hide matches' : 'Show matches';
    $('#a-toggle-matches').setAttribute('aria-expanded', String(showMatches));
    if (showMatches) renderMatches(sorted);
    else if (matchSnapshot) clearMatchesView();

    // Memes (don't overwrite what the host is typing)
    if (!memesDirty) $('#a-memes').value = data.memes.join('\n');
    renderMemePreview();
  }

  let lastPreview = '';
  function renderMemePreview() {
    const text = $('#a-memes').value;
    if (text === lastPreview) return; // keeps embedded videos from reloading every 5 s
    lastPreview = text;
    const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
    $('#a-meme-preview').replaceChildren(...lines.map((l, i) => {
      const card = window.Memes.renderMedia(l, i);
      if (!card) return h('p', { class: 'field-error on-dark' }, `Can’t show this one: ${l}`);
      const m = window.Memes.mediaFromUrl(l);
      card.append(h('p', { class: 'm-hi', style: 'margin:8px 0 0' }, m.moment === 'any' ? 'Waiting room + reveal' : m.moment === 'wait' ? 'Waiting room' : 'Reveal'));
      return card;
    }));
  }

  /* ---------------------------------------------------------- actions */
  $('#a-phase-btn').addEventListener('click', async () => {
    const open = data.stats.phase === 'draw';
    try {
      await api('admin-phase', { phase: open ? 'closed' : 'draw' });
      toast(open ? 'Draw paused' : 'Draw opened. Everyone waiting gets a ping 🎰');
      await load();
    } catch (err) { toast(err.message, true); }
  });

  $('#a-names').addEventListener('input', () => { $('#a-add-error').textContent = ''; });
  $('#a-add-form').addEventListener('submit', async e => {
    e.preventDefault();
    const names = $('#a-names').value;
    if (!names.trim()) { $('#a-add-error').textContent = 'Paste at least one name.'; return; }
    try {
      const r = await api('admin-people', { names });
      $('#a-names').value = '';
      $('#a-add-error').textContent = r.skipped.length ? `Already on the list, skipped: ${r.skipped.join(', ')}` : '';
      toast(`Added ${r.added} ${r.added === 1 ? 'person' : 'people'}`);
      await load();
    } catch (err) { $('#a-add-error').textContent = err.message; }
  });

  async function removePerson(p) {
    if (!confirm(`Remove ${p.name} from the game?`)) return;
    try { await api('admin-remove', { id: p.id }); toast(`${p.name} removed`); await load(); }
    catch (err) { toast(err.message, true); }
  }

  async function resetPin(p) {
    if (!confirm(`Reset ${p.name}’s PIN? They’ll set a new one next time they open the site. Their match stays.`)) return;
    try { await api('admin-resetpin', { id: p.id }); toast(`${p.name} can set a new PIN now`); await load(); }
    catch (err) { toast(err.message, true); }
  }

  $('#a-copy-all').addEventListener('click', async () => {
    await copy(groupMessage());
    toast('Group message copied. Paste it in your team chat.');
  });

  $('#a-toggle-matches').addEventListener('click', () => { showMatches = !showMatches; render(); });

  $('#a-export').addEventListener('click', async () => {
    try {
      const blob = await api('admin-export');
      const a = h('a', { href: URL.createObjectURL(blob), download: 'secret-santa-matches.xlsx' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (err) { toast(err.message, true); }
  });

  $('#a-memes').addEventListener('input', () => { memesDirty = true; renderMemePreview(); });
  $('#a-memes-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('admin-memes', { urls: $('#a-memes').value });
      memesDirty = false;
      $('#a-memes-error').textContent = '';
      toast('Memes saved');
      await load();
    } catch (err) { $('#a-memes-error').textContent = err.message; }
  });

  $('#a-reset-draws').addEventListener('click', async () => {
    if (!confirm('Clear every match? People keep their names and PINs, and can spin again.')) return;
    try { await api('admin-reset', { scope: 'draws' }); toast('All matches cleared'); await load(); }
    catch (err) { toast(err.message, true); }
  });

  $('#a-reset-all').addEventListener('click', async () => {
    if (!confirm('Delete everyone, every PIN and every match? This can’t be undone.')) return;
    try { await api('admin-reset', { scope: 'all' }); toast('Everything deleted'); await load(); }
    catch (err) { toast(err.message, true); }
  });

  /* ------------------------------------------------------------- start */
  if (key) load().catch(() => showLogin()); else showLogin();
})();

/* ---- highlight the section you are looking at in the desk nav */
(() => {
  const links = [...document.querySelectorAll('#desk-nav a')];
  const byId = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
  const mark = id => links.forEach(a => a.classList.toggle('is-here', a === byId.get(id)));
  const seen = new Map();
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => seen.set(e.target.id, e.isIntersecting));
    const first = [...byId.keys()].find(id => seen.get(id));
    if (first) mark(first);
  }, { rootMargin: '-80px 0px -55% 0px' });
  byId.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  links.forEach(a => a.addEventListener('click', () => mark(a.getAttribute('href').slice(1))));
})();
