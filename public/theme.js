// Pick a sky before the first paint so returning players avoid a bright flash.
(() => {
  const root = document.documentElement;
  // Everyone starts the new round in red, including previous moonlight users.
  const key = 'santa-sky-morning';
  function setSky(night) {
    root.dataset.sky = night ? 'night' : 'morning';
    document.querySelector('meta[name="theme-color"]').content = night ? '#192942' : '#76273b';
    const toggle = document.getElementById('theme');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(night));
      toggle.title = night ? 'Switch to Christmas morning' : 'Switch to moonlight';
    }
  }
  setSky(localStorage.getItem(key) === 'night');
  document.addEventListener('DOMContentLoaded', () => {
    setSky(root.dataset.sky === 'night');
    document.getElementById('theme').onclick = () => {
      setSky(root.dataset.sky !== 'night');
      localStorage.setItem(key, root.dataset.sky);
    };
  });
  addEventListener('storage', (e) => {
    if (e.key === key) setSky(e.newValue === 'night');
  });
})();
