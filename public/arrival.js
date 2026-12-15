// Keep the entrance independent of the limited Sleigh Ride attempts.
const sleigh = document.querySelector('.sleigh');
const screen = document.querySelector('#screen-id');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const ride = document.querySelector('#ride');
const stage = sleigh.querySelector('.flight');
let model,
  renderer,
  scene,
  camera,
  firstFrame,
  frameId,
  last = 0,
  focus = 0,
  aim = 0;
let active = false,
  visible = true,
  progress = 0;
let loading;
const duration = 3650;

async function prepare() {
  if (reduce.matches) return;
  const [T, { buildSleigh }] = await Promise.all([import('./vendor/three.js'), import('./sleigh-model.js')]);
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!gl) return;
  renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  scene = new T.Scene();
  // The transparent margin keeps antlers and runners in frame during a bank.
  camera = new T.OrthographicCamera(-750, 750, 500, -500, 1, 3000);
  camera.position.z = 1500;
  model = await buildSleigh(stage.querySelector('img'));
  scene.add(model.root);
  stage.append(canvas);
  canvas.addEventListener('webglcontextlost', () => {
    model = null;
    stage.classList.remove('has-model');
  });
  function resize() {
    const w = Math.min(1500, Math.round(sleigh.clientWidth * Math.min(2.5, devicePixelRatio * 1.8)));
    if (w > 0) renderer.setSize(w, Math.round((w * 2) / 3), false);
  }
  new ResizeObserver(resize).observe(sleigh);
  resize();
  if (active) resume();
}

function resume() {
  if (!frameId && active && visible && !document.hidden && !ride.open && !reduce.matches)
    frameId = requestAnimationFrame(draw);
}
function draw(time) {
  frameId = 0;
  if (!active || !visible || document.hidden || ride.open || reduce.matches) return;
  // Allow for fractional frame timestamps on 60 Hz screens.
  if (time - last < 1000 / (progress < 1 ? 60 : 30) - 1) return resume();
  last = time;
  firstFrame ??= time;
  progress = Math.min(1, (time - firstFrame) / duration);
  const t = progress,
    u = 1 - t;
  if (t < 1 || stage.style.transform) {
    const r = sleigh.getBoundingClientRect();
    const startX = innerWidth * 0.045 - r.left - r.width / 2;
    const startY = Math.max(78, innerHeight * 0.117) - r.top - r.height / 2;
    const x = startX * (1 - t * t * (3 - 2 * t)) - r.width * 0.12 * Math.sin(t * 2 * Math.PI) * u;
    const y = startY * u * u * (1 + 1.5 * t) + r.height * 0.28 * Math.sin(t * Math.PI) ** 2;
    const size = 0.103 + 0.897 * t * t * (3 - 2 * t) + 0.046 * Math.sin(Math.PI * t) ** 2;
    stage.style.transform =
      t === 1
        ? ''
        : `translate3d(${x}px,${y}px,0) scale(${size}) rotate(${u * 18 - 7 * Math.sin(t * 2 * Math.PI)}deg)`;
  }
  if (model) {
    focus += (aim - focus) * 0.075;
    model.pose(time * 0.001, u, focus, Math.max(u, Number(sleigh.matches(':hover'))));
    renderer.render(scene, camera);
    stage.classList.add('has-model');
  }
  if (t < 1 || model) resume();
}
function enter() {
  if (screen.hidden || reduce.matches) {
    active = false;
    stage.style.transform = '';
    return;
  }
  active = true;
  loading ??= prepare().catch(() => {
    model = null;
    stage.classList.remove('has-model');
  });
  firstFrame = undefined;
  progress = 0;
  resume();
}
document.addEventListener(
  'pointermove',
  (e) => {
    aim = (e.clientX / innerWidth) * 2 - 1;
  },
  { passive: true },
);
new MutationObserver(enter).observe(screen, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(resume).observe(ride, { attributes: true, attributeFilter: ['open'] });
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  resume();
}).observe(sleigh);
document.addEventListener('visibilitychange', resume);
reduce.addEventListener('change', enter);
document.addEventListener('santa-arrival', enter);
enter();
