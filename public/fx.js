/* Snow, confetti and sound for Santa Slot. No libraries. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fitCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = innerWidth, h = innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  /* ---------- falling snow ---------- */
  function startSnow(canvas) {
    if (!canvas || reduce) return;
    let ctx, w, h, flakes = [];
    const make = anywhere => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -8,
      r: Math.random() * 2.2 + 0.6,
      s: Math.random() * 0.55 + 0.25,
      d: Math.random() * Math.PI * 2,
    });
    const resize = () => {
      ({ ctx, w, h } = fitCanvas(canvas));
      const count = Math.round(Math.min(110, (w * h) / 14000));
      flakes = Array.from({ length: count }, () => make(true));
    };
    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(246,243,255,.75)';
      for (const f of flakes) {
        f.y += f.s; f.d += 0.012; f.x += Math.sin(f.d) * 0.35;
        if (f.y > h + 6) Object.assign(f, make(false));
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(frame);
    };
    addEventListener('resize', resize);
    resize();
    requestAnimationFrame(frame);
  }

  /* ---------- confetti burst from both bottom corners ---------- */
  function confetti(canvas) {
    if (!canvas) return;
    const { ctx, w, h } = fitCanvas(canvas);
    const colors = ['#f4c24d', '#d7263d', '#f6f3ff', '#ff7eb6', '#9be7c4'];
    const n = reduce ? 50 : 220;
    const parts = Array.from({ length: n }, (_, i) => {
      const left = i % 2 === 0;
      const angle = (left ? -60 : -120) + (Math.random() * 30 - 15);
      const speed = Math.random() * 9 + 11;
      return {
        x: left ? -10 : w + 10, y: h * 0.85,
        vx: Math.cos(angle * Math.PI / 180) * speed * (w / 900 + 0.4),
        vy: Math.sin(angle * Math.PI / 180) * speed,
        rot: Math.random() * 6, vr: Math.random() * 0.3 - 0.15,
        size: Math.random() * 7 + 6,
        color: colors[i % colors.length],
        round: Math.random() < 0.25,
      };
    });
    const start = performance.now();
    const frame = t => {
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      for (const p of parts) {
        p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        if (p.y < h + 20) alive++;
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (alive && t - start < 6000) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    };
    requestAnimationFrame(frame);
  }

  /* ---------- synthesized sounds ---------- */
  const Sound = {
    // Each visit starts with music enabled. Mute lasts until the page is reloaded.
    on: true,
    ctx: null,
    lastTick: 0,
    ensure(resume = true) {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (resume && this.ctx && ['suspended', 'interrupted'].includes(this.ctx.state))
        this.ctx.resume().catch(() => {});
      return this.ctx;
    },
    setOn(v) { this.on = v; },
    tone(freq, dur, { type = 'sine', gain = 0.12, when = 0 } = {}) {
      if (!this.on) return;
      const c = this.ensure(); if (!c) return;
      const t = c.currentTime + when;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t); o.stop(t + dur + 0.05);
    },
    tick() {
      const now = performance.now();
      if (now - this.lastTick < 32) return;
      this.lastTick = now;
      this.tone(1300 + Math.random() * 400, 0.03, { type: 'square', gain: 0.03 });
    },
    start() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', gain: 0.09, when: i * 0.06 })); },
    thunk() { this.tone(150, 0.2, { gain: 0.3 }); this.tone(95, 0.25, { type: 'triangle', gain: 0.15, when: 0.02 }); },
    reelStop() { this.tone(220, 0.12, { type: 'square', gain: 0.05 }); this.tone(880, 0.1, { gain: 0.06 }); },
    pop() { this.tone(880, 0.08, { type: 'triangle', gain: 0.08 }); this.tone(1320, 0.1, { type: 'triangle', gain: 0.06, when: 0.05 }); },
    buzz() { this.tone(120, 0.28, { type: 'sawtooth', gain: 0.05 }); this.tone(90, 0.3, { type: 'sawtooth', gain: 0.04, when: 0.12 }); },
    /* Jingle Bells chorus (public domain, 1857) on sleigh-bell sines */
    jackpot() {
      const E = 659, G = 784, C = 523, D = 587;
      const tune = [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4]];
      let t = 0; const beat = 0.15;
      for (const [f, len] of tune) {
        this.tone(f, beat * len + 0.25, { gain: 0.13, when: t });
        this.tone(f * 2, 0.18, { gain: 0.03, when: t });
        t += beat * len;
      }
    },
  };

  window.FX = { startSnow, confetti, Sound, reduce };
})();
