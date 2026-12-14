// Jingle Bells and Deck the Halls arranged for celesta, plucked bass and softly bowed chords.
// The beat clock is the audio device's clock, independent of the 3D frame rate.
(() => {
  const { Sound } = window.FX;
  const control = document.querySelector('#sound');
  const track = document.querySelector('#carols');
  const notes = {
    F: [41, 53, 57, 60],
    C: [36, 52, 55, 60],
    Dm: [38, 50, 53, 57],
    Bb: [34, 50, 53, 58],
    Gm: [43, 50, 55, 58],
    A: [33, 49, 52, 57],
  };
  // A zero sustains the previous note. Each line is one four-beat bar.
  const halls = [
    ['F', 'C', 72, 0, 0, 70, 69, 0, 67, 0],
    ['F', 'C', 65, 0, 67, 0, 69, 0, 65, 0],
    ['Gm', 'F', 67, 69, 70, 67, 69, 0, 0, 67],
    ['C', 'F', 65, 0, 64, 0, 65, 0, 0, 0],
  ];
  const bridge = [
    ['C', 'F', 67, 0, 0, 69, 70, 0, 67, 0],
    ['C', 'F', 69, 0, 0, 70, 72, 0, 67, 0],
    ['Dm', 'A', 69, 71, 72, 0, 74, 76, 77, 0],
    ['C', 'C', 76, 0, 74, 0, 72, 0, 0, 0],
  ];
  const bells = [
    ['F', 'F', 69, 0, 69, 0, 69, 0, 0, 0],
    ['F', 'F', 69, 0, 69, 0, 69, 0, 0, 0],
    ['F', 'C', 69, 0, 72, 0, 65, 0, 67, 0],
    ['F', 'F', 69, 0, 0, 0, 0, 0, 0, 0],
    ['Bb', 'Bb', 70, 0, 70, 0, 70, 0, 70, 0],
    ['Bb', 'F', 70, 0, 69, 0, 69, 0, 69, 69],
  ];
  const chorus = [
    ...bells,
    ['Gm', 'C', 69, 0, 67, 0, 67, 0, 69, 0],
    ['C', 'C', 67, 0, 0, 0, 72, 0, 0, 0],
    ...bells,
    ['C', 'C', 72, 0, 72, 0, 70, 0, 67, 0],
    ['F', 'F', 65, 0, 0, 0, 0, 0, 0, 0],
  ];
  const dashing = [
    ['F', 'F', 60, 0, 69, 0, 67, 0, 65, 0],
    ['F', 'F', 60, 0, 0, 0, 0, 0, 60, 60],
    ['F', 'F', 60, 0, 69, 0, 67, 0, 65, 0],
    ['Bb', 'Bb', 62, 0, 0, 0, 0, 0, 0, 0],
    ['Bb', 'Bb', 62, 0, 70, 0, 69, 0, 67, 0],
    ['C', 'C', 64, 0, 0, 0, 0, 0, 0, 0],
  ];
  const score = [
    ...chorus,
    ...dashing,
    ['C', 'C', 72, 0, 72, 0, 70, 0, 67, 0],
    ['F', 'F', 69, 0, 0, 0, 0, 0, 0, 0],
    ...dashing,
    ['C', 'C', 72, 0, 72, 0, 72, 0, 72, 0],
    ['C', 'F', 74, 0, 72, 0, 70, 0, 67, 0],
    ...chorus,
    ...halls,
    ...halls,
    ...bridge,
    ['F', 'C', 72, 0, 0, 70, 69, 0, 67, 0],
    ['F', 'Dm', 65, 0, 67, 0, 69, 0, 65, 0],
    ['Bb', 'F', 74, 74, 74, 74, 72, 0, 0, 70],
    ['C', 'F', 69, 0, 67, 0, 65, 0, 0, 0],
    ['F', 'Bb', 0, 0, 0, 0, 0, 0, 0, 0],
    ['F', 'C', 0, 0, 0, 0, 0, 0, 0, 0],
  ];
  const interval = 60 / 234;
  const musicLevel = 2.15;
  let ctx,
    music,
    echo,
    limiter,
    next,
    beat = 0,
    timer;
  function note(midi, at, seconds, peak, attack, sustain = false, ratio = 1) {
    const tone = ctx.createOscillator(),
      volume = ctx.createGain();
    tone.frequency.value = 440 * 2 ** ((midi - 69) / 12) * ratio;
    tone.type = sustain ? 'triangle' : 'sine';
    volume.gain.setValueAtTime(0.00001, at);
    volume.gain.linearRampToValueAtTime(peak, at + attack);
    if (sustain) volume.gain.linearRampToValueAtTime(peak * 0.67, at + seconds * 0.7);
    volume.gain.exponentialRampToValueAtTime(0.00001, at + seconds);
    tone.connect(volume).connect(music);
    tone.start(at);
    tone.stop(at + seconds + 0.01);
  }
  function playBeat(index, at) {
    const row = score[Math.floor(index / 8) % score.length],
      step = index % 8;
    const chord = notes[row[step < 4 ? 0 : 1]],
      melody = row[step + 2];
    if (step % 4 === 0) {
      note(chord[0], at, 1.22, 0.085, 0.047);
      chord.slice(1).forEach((pitch, i) => note(pitch, at + i * 0.027, 1.59, 0.019, 0.29, true));
    }
    if (step % 2 === 0 || !melody) {
      const pitch = chord[[1, 2, 3, 2][step % 4]] + 12;
      note(pitch, at, 0.85, 0.023, 0.018);
      note(pitch, at, 0.42, 0.006, 0.009, false, 2);
    }
    if (melody) {
      const bar = Math.floor(index / 8) % score.length;
      const bell = bar < 8 || (bar >= 32 && bar < 48);
      const pitch = melody + (bell ? 12 : 0);
      note(pitch, at, 1.68, 0.078, 0.009);
      note(pitch, at, 0.65, 0.011, 0.006, false, 2.008);
      note(pitch, at, 0.23, 0.004, 0.005, false, 3.98);
      // A quieter lower voice gives the bells some warmth on phone speakers.
      if (bell) note(melody, at + 0.012, 1.1, 0.038, 0.024);
    }
    if (step === 2 || step === 6) {
      for (const ratio of [1, 1.37, 1.65]) note(100, at, 0.16, 0.005, 0.004, false, ratio);
    }
  }
  function schedule() {
    if (ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.035;
    while (next < ctx.currentTime + 0.24) {
      playBeat(beat++, next);
      next += interval;
    }
  }
  function startSynth() {
    if (!Sound.on || document.hidden) return;
    ctx = Sound.ensure();
    if (!ctx) return;
    ctx.onstatechange = () => {
      if (ctx.state === 'running' && !music) startSynth();
      sync();
    };
    if (ctx.state !== 'running' || music) return;
    music = ctx.createGain();
    music.gain.value = 0;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 5;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    music.connect(limiter).connect(ctx.destination);
    echo = ctx.createDelay();
    echo.delayTime.value = 0.226;
    const reflection = ctx.createGain();
    reflection.gain.value = 0.112;
    echo.connect(reflection).connect(limiter);
    music.connect(echo);
    next = ctx.currentTime + 0.05;
    music.gain.setTargetAtTime(musicLevel, ctx.currentTime, 0.07);
    schedule();
    timer = setInterval(schedule, 100);
    sync();
  }
  function silence() {
    track.pause();
    if (!music) return;
    clearInterval(timer);
    for (const bus of [music, echo, limiter]) bus.disconnect();
    music = echo = limiter = null;
  }
  // Use a single player across all screens. The browser can grant different
  // autoplay permissions to media elements and Web Audio.
  let useScore = false;
  function playing() {
    return useScore ? !!music && ctx.state === 'running' : !track.paused;
  }
  function sync() {
    const active = playing() && Sound.on;
    const label = active ? 'Mute music and sounds' :
      Sound.on ? 'Music enabled, waiting for browser permission' : 'Unmute music and sounds';
    control.setAttribute('aria-pressed', String(active));
    control.setAttribute('aria-label', label);
    control.title = label;
    control.classList.toggle('waiting', !active && Sound.on);
  }
  function fallback() {
    if (useScore) return;
    useScore = true;
    track.autoplay = false;
    track.pause();
    startSynth();
    sync();
  }
  function checkAutoScore() {
    if (Sound.ctx?.state === 'running' && track.paused && Sound.on && !document.hidden) fallback();
  }
  function tryAutoScore() {
    if (useScore || !track.paused || !Sound.on || document.hidden) return;
    let audio;
    try { audio = Sound.ensure(false); } catch { return; }
    // A new context may report suspended until its first state change.
    if (!audio) return;
    if (audio.state === 'running') checkAutoScore();
    else audio.addEventListener('statechange', checkAutoScore, { once: true });
  }
  function start() {
    if (!Sound.on || document.hidden || playing()) return;
    if (useScore) return startSynth();
    if (track.error) return fallback();
    track.play().catch(error => {
      if (error.name === 'NotSupportedError') fallback();
      if (error.name === 'NotAllowedError') tryAutoScore();
      sync();
    });
  }
  track.addEventListener('error', fallback);
  track.addEventListener('playing', () => {
    Sound.ctx?.removeEventListener('statechange', checkAutoScore);
    if (!Sound.on || useScore || document.hidden) track.pause();
    sync();
  });
  track.addEventListener('pause', sync);
  track.addEventListener('ended', start);
  // WebKit can rewind a loop to zero and leave the media paused without 'ended'.
  track.addEventListener('seeked', () => {
    if (track.currentTime === 0 && track.paused) start();
  });
  control.addEventListener('click', () => {
    const replay = control.classList.contains('waiting') && document.body.dataset.screen === 'id';
    Sound.setOn(!playing());
    if (Sound.on) start();
    else {
      track.autoplay = false;
      silence();
    }
    if (replay) document.dispatchEvent(new Event('santa-arrival'));
    sync();
  });
  function unlock(e) {
    if (e.target.closest?.('#sound') || !Sound.on || playing()) return;
    start();
  }
  for (const event of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']) {
    document.addEventListener(event, unlock, { capture: true, passive: true });
  }
  window.addEventListener('pageshow', start);
  window.addEventListener('focus', start);
  window.addEventListener('pagehide', silence);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) silence();
    else start();
    sync();
  });
  start();
  sync();
})();
