import * as T from './vendor/three.js';
import { gateCount, laneWidth } from './flight.mjs';

// The sleigh stays near the origin and the village loops below it.
export function makeVillage(container) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
  container.replaceChildren(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(56, 1, 0.1, 160);
  scene.fog = new T.FogExp2(0x8e91da, 0.017);
  const light = new T.DirectionalLight(0xffe5bd, 1.85);
  light.position.set(-9, 16, 8);
  scene.add(new T.HemisphereLight(0xe0e5ff, 0x9263a9, 1.45), light);
  const rim = new T.DirectionalLight(0x83eaff, 2);
  rim.position.set(4, 6, -8);
  scene.add(rim);

  const crimson = 0xdd1028,
    white = 0xfff9e7,
    gold = 0xffb01d,
    pine = 0x0e644f,
    ice = 0xd1e8ff;
  const cube = new T.BoxGeometry(),
    orb = new T.SphereGeometry(1, 14, 10),
    fir = new T.ConeGeometry(1, 1, 9);
  const materials = new Map();
  function material(color) {
    if (!materials.has(color)) {
      materials.set(
        color,
        new T.MeshStandardMaterial({
          color,
          metalness: color === gold ? 0.38 : 0.05,
          roughness: 0.46,
          emissive: color === gold ? 0xff7800 : 0,
          emissiveIntensity: 0.28,
        }),
      );
    }
    return materials.get(color);
  }
  const luminous = (color) => new T.MeshBasicMaterial({ color });
  const warm = luminous(0xffdf76),
    cream = luminous(0xfffbe2);
  function place(parent, obj, x, y, z) {
    parent.add(obj);
    obj.position.set(x, y, z);
    return obj;
  }
  const group = (parent, x = 0, y = 0, z = 0) => place(parent, new T.Group(), x, y, z);
  function mesh(parent, geo, color, x, y, z, w = 1, h = 1, d = 1) {
    const m = place(parent, new T.Mesh(geo, color.isMaterial ? color : material(color)), x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  const box = (p, c, ...args) => mesh(p, cube, c, ...args);
  const ball = (p, c, x, y, z, w, h = w, d = w) => mesh(p, orb, c, x, y, z, w, h, d);
  const cone = (p, c, x, y, z, r, h) => mesh(p, fir, c, x, y, z, r, h, r);

  // Batch the static parts of the town into one draw per shape and material.
  function batch(root) {
    const batches = new Map();
    root.updateMatrixWorld();
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const id = obj.geometry.id + '-' + obj.material.id;
      if (!batches.has(id)) batches.set(id, []);
      batches.get(id).push(obj);
    });
    root.clear();
    for (const items of batches.values()) {
      const m = new T.InstancedMesh(items[0].geometry, items[0].material, items.length);
      items.forEach((item, i) => m.setMatrixAt(i, item.matrixWorld));
      root.add(m);
    }
  }
  const town = group(scene);
  const shade = new T.MeshBasicMaterial({
    color: 0x353677,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const shadowShape = new T.CircleGeometry(1, 15);
  function shadow(p, r) {
    const disk = mesh(p, shadowShape, shade, 0.46, 0.035, -0.3, r * 1.25, r, 1);
    disk.rotation.x = -Math.PI / 2;
  }
  function cabin(parent, x, z) {
    const p = group(parent, x, 0, z);
    shadow(p, 2.55);
    p.rotation.y = (Math.random() - 0.5) * 0.7;
    box(
      p,
      [0x9b3640, 0x59457a, 0x337487, 0xb65a47][Math.floor(Math.random() * 4)],
      0,
      1.22,
      0,
      3.6,
      2.44,
      3.2,
    );
    box(p, 0x572541, 0, 1, 1.64, 0.76, 2, 0.09);
    box(p, 0x5f2e42, 0.85, 3.4, -0.65, 0.45, 1.8, 0.54);
    box(p, white, 0.85, 4.3, -0.65, 0.56, 0.18, 0.62);
    for (const s of [-1, 1]) {
      const roof = box(p, 0x803259, s, 2.85, 0, 2.76, 0.38, 3.96);
      roof.rotation.z = -s * 0.56;
      box(p, ice, s, 3.13, 0, 2.8, 0.36, 4.06).rotation.z = roof.rotation.z;
      box(p, warm, s * 1.03, 1.38, 1.63, 0.7, 0.87, 0.06);
      box(p, warm, s * 1.82, 1.38, 0.25, 0.06, 0.87, 0.93);
      for (let j = 0; j < 6; j++) ball(p, j % 2 ? cream : warm, s * j * 0.39, 3.35 - j * 0.25, 2, 0.068);
    }
    box(p, 0x8e384c, 0, 2.17, 0, 1.98, 1.98, 3.22).rotation.z = 0.785;
    ball(p, cream, 0, 2.77, 1.62, 0.21);
  }
  function tree(parent, x, z, size) {
    const p = group(parent, x, 0, z);
    p.scale.setScalar(size);
    shadow(p, 1.05);
    box(p, 0x563245, 0, 0.46, 0, 0.33, 0.95, 0.33);
    for (let j = 0; j < 3; j++) {
      cone(p, 0x105366, 0, 1.25 + j * 0.82, 0, 1.18 - j * 0.22, 1.92);
      cone(p, ice, 0, 1.52 + j * 0.82, 0, 1.05 - j * 0.22, 1.76);
    }
    if (size > 1.15) ball(p, warm, 0, 4.08, 0, 0.12);
  }
  for (let i = 0; i < 30; i++) {
    const z = 9 - i * 5;
    for (const s of [-1, 1]) {
      tree(town, s * (6 + Math.random() * 2), z, 0.65 + Math.random() * 0.9);
      if (i % 2 === 0) cabin(town, s * (10 + Math.random() * 3), z);
      tree(town, s * (15 + Math.random() * 6), z, 1 + Math.random() * 1.45);
      ball(town, ice, s * 24, -1, z, 6, 3 + Math.random() * 8, 9);
    }
    if (i % 3 === 1) cabin(town, (i % 2 ? 1 : -1) * 3.65, z);
    else tree(town, (Math.random() - 0.5) * 6, z, 0.55 + Math.random() * 0.4);
  }
  batch(town);
  const nextTown = town.clone();
  scene.add(nextTown);
  box(scene, 0xb7d7ff, 0, -0.15, -66, 150, 0.28, 155);
  box(scene, 0x738ec5, 0, 0.006, -66, 4.1, 0.01, 155);
  const stars = new T.BufferGeometry(),
    coords = [];
  for (let i = 0; i < 1150; i++)
    coords.push(Math.random() * 90 - 45, Math.random() * 34, 5 - Math.random() * 86);
  stars.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  const snow = new T.Points(
    stars,
    new T.PointsMaterial({ color: 0xfff7e2, size: 0.085, transparent: true, opacity: 0.85, fog: false }),
  );
  scene.add(snow);
  const moon = ball(scene, new T.MeshBasicMaterial({ color: 0xfff6cf, fog: false }), -11, 19, -77, 5.1);
  const halo = document.createElement('canvas');
  halo.width = halo.height = 128;
  const glow = halo.getContext('2d');
  const falloff = glow.createRadialGradient(64, 64, 0, 64, 64, 64);
  falloff.addColorStop(0, '#ffdf8e');
  falloff.addColorStop(0.35, '#ffefba65');
  falloff.addColorStop(1, '#ffb57700');
  glow.fillStyle = falloff;
  glow.fillRect(0, 0, 128, 128);
  const haloTexture = new T.CanvasTexture(halo);
  const aura = new T.Sprite(
    new T.SpriteMaterial({
      map: haloTexture,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  aura.scale.set(32, 32, 1);
  aura.position.copy(moon.position);
  scene.add(aura);

  function gift(parent, x, y, z, color) {
    const p = group(parent, x, y, z);
    box(p, color, 0, 0, 0, 0.52, 0.51, 0.52);
    box(p, gold, 0, 0, 0, 0.09, 0.53, 0.53);
    box(p, gold, 0, 0, 0, 0.54, 0.53, 0.09);
    for (const s of [-1, 1]) ball(p, gold, 0.078 * s, 0.31, 0, 0.105, 0.065, 0.052).rotation.z = 0.55 * s;
    return p;
  }
  const craft = group(scene);
  const sled = group(craft);
  box(sled, crimson, 0, 0, 0, 1.9, 0.47, 2.38);
  box(sled, gold, 0, -0.21, 0, 1.96, 0.12, 2.42);
  box(sled, crimson, 0, 0.36, 1.04, 1.9, 0.86, 0.3);
  box(sled, gold, 0, 0.79, 1.04, 1.98, 0.09, 0.36);
  for (const s of [-1, 1]) {
    box(sled, gold, 0.81 * s, -0.58, 0.01, 0.11, 0.1, 3.1);
    for (const k of [-1, 1]) box(sled, gold, 0.81 * s, -0.39, k * 0.86, 0.13, 0.4, 0.13);
    box(sled, crimson, 0.9 * s, 0.36, 0, 0.16, 0.46, 2.38);
    box(sled, gold, 0.9 * s, 0.6, 0, 0.19, 0.1, 2.42);
    ball(sled, cream, s * 0.74, 0.36, 1.19, 0.1);
    gift(sled, s * 0.49, 0.72, 0.7, s > 0 ? pine : 0x317ede).rotation.y = 0.28 * s;
  }
  gift(sled, 0, 0.93, 0.82, 0x9d142d);
  // Santa, with a draped stocking cap and fur collar.
  ball(sled, crimson, 0, 0.86, -0.34, 0.77, 0.8, 0.67);
  ball(sled, white, 0, 1.32, -0.34, 0.72, 0.26, 0.67);
  ball(sled, white, 0, 1.66, -0.38, 0.56, 0.56, 0.56);
  ball(sled, crimson, 0, 2.06, -0.38, 0.54, 0.46, 0.55);
  ball(sled, white, 0, 1.9, -0.38, 0.61, 0.16, 0.61);
  ball(sled, crimson, 0.34, 2.34, -0.36, 0.55, 0.2, 0.26).rotation.z = -0.38;
  ball(sled, white, 0.8, 2.07, -0.3, 0.18);
  for (const s of [-1, 1]) {
    ball(sled, crimson, 0.67 * s, 1, -0.6, 0.25, 0.35, 0.48);
    ball(sled, pine, 0.71 * s, 1.02, -1.05, 0.2);
    box(sled, gold, s * 0.91, 0.73, -2.31, 0.03, 0.036, 2.91).rotation.x = -0.18;
  }
  const deer = group(craft, 0, 0, -4.4);
  const coat = 0x985332;
  ball(deer, coat, 0, 0.28, 0, 0.46, 0.55, 0.94);
  ball(deer, white, 0, 0.52, 0.8, 0.19, 0.17, 0.32);
  ball(deer, coat, 0, 1, -0.62, 0.39, 0.52, 0.38);
  ball(deer, coat, 0, 1.44, -0.84, 0.46, 0.46, 0.57);
  ball(deer, crimson, 0, 1.36, -1.38, 0.18);
  ball(deer, gold, 0, 0.96, -0.63, 0.46, 0.11, 0.46);
  const legs = [];
  for (const s of [-1, 1]) {
    ball(deer, coat, 0.48 * s, 1.62, -0.83, 0.29, 0.14, 0.13).rotation.z = s * 0.32;
    box(deer, 0x693120, 0.4 * s, 2.05, -0.81, 0.09, 0.9, 0.1).rotation.z = -s * 0.38;
    box(deer, 0x693120, s * 0.62, 2.14, -0.81, 0.44, 0.09, 0.1).rotation.z = s * 0.45;
    for (const j of [-1, 1]) {
      const leg = group(deer, 0.24 * s, 0.15, j * 0.56);
      ball(leg, coat, 0, -0.34, 0, 0.12, 0.44, 0.12);
      ball(leg, 0x3f2222, 0, -0.73, 0, 0.13, 0.15, 0.13);
      legs.push(leg);
    }
  }
  const ringGeo = new T.TorusGeometry(1.7, 0.089, 10, 48);
  const mint = luminous(0x63faff);
  const starShape = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? 0.46 : 1.07;
    const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
    if (i) starShape.lineTo(x, y);
    else starShape.moveTo(x, y);
  }
  starShape.closePath();
  const starGeo = new T.ExtrudeGeometry(starShape, { depth: 0.16, bevelSize: 0.065, bevelThickness: 0.05, bevelSegments: 2 });
  const shield = group(craft, 0, 0.55, 0);
  const shell = new T.MeshBasicMaterial({color: 0x62ffff, transparent: true, opacity: 0.15, depthWrite: false});
  ball(shield, shell, 0, 0, 0, 1.66, 1.64, 2.2);
  mesh(shield, new T.TorusGeometry(1.65, 0.032, 8, 48), mint, 0, 0, 0);
  // Purple snowbirds face the sleigh. Pivot each wing at the shoulder.
  const hazard = luminous(0xff5365);
  const warningHoop = new T.TorusGeometry(1.48, 0.052, 6, 36);
  function bird() {
    const body = group(scene);
    const feathers = 0x42257d;
    mesh(body, warningHoop, hazard, 0, 0, -0.48);
    ball(body, feathers, 0, 0, 0, 0.8, 0.77, 0.69);
    ball(body, 0xcebcff, 0, -0.25, 0.35, 0.6, 0.49, 0.36);
    cone(body, 0xff981c, 0, -0.08, 0.85, 0.24, 0.56).rotation.x = Math.PI / 2;
    const wings = [];
    for (const side of [-1, 1]) {
      ball(body, cream, side * 0.29, 0.22, 0.57, 0.255, 0.26, 0.15);
      ball(body, 0x211429, side * 0.24, 0.19, 0.72, 0.088, 0.12, 0.05);
      box(body, 0x2b1949, side * 0.29, 0.415, 0.71, 0.58, 0.115, 0.12).rotation.z = side * 0.38;
      const wing = group(body, side * 0.6, 0, 0);
      ball(wing, 0x6935bd, side * 0.4, 0, 0, 0.6, 0.17, 0.41);
      ball(wing, 0xa56eff, side * 0.72, -0.07, -0.11, 0.45, 0.09, 0.21);
      wings.push(wing);
    }
    return { body, wings };
  }
  const rings = Array.from({ length: gateCount }, () => {
    const ring = group(scene);
    const hoop = mesh(ring, ringGeo, gold, 0, 0, 0);
    const star = mesh(ring, starGeo, mint, 0, 0, 0);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      ball(ring, i % 2 ? warm : cream, 1.7 * Math.cos(a), 1.7 * Math.sin(a), 0.024, 0.095);
    }
    const parcel = gift(ring, 0, 0, 0, crimson);
    parcel.scale.setScalar(1.7);
    return { ring, hoop, star, parcel, flock: [bird(), bird()] };
  });
  const drops = Array.from({ length: 4 }, () => gift(scene, 0, 0, 0, 0x00aa65));
  const sparkles = Array.from({ length: 26 }, () => ball(scene, warm, 0, 0, 0, 0.066));
  let distance = 0,
    dropIndex = 0,
    burstX = 0,
    burstAge = 2;
  return {
    reset() {
      distance = 0;
      burstAge = 2;
      drops.forEach((d) => (d.visible = false));
    },
    deliver(x) {
      const drop = drops[dropIndex++ % drops.length];
      drop.position.set(x, 4.94, 0.6);
      drop.visible = true;
      burstAge = 0;
      burstX = x;
    },
    draw(x, gates, travel, dx, time, shielded = false) {
      const w = container.clientWidth,
        h = container.clientHeight;
      if (!w || !h) return;
      if (
        camera.aspect !== w / h ||
        renderer.domElement.clientWidth !== w ||
        renderer.domElement.clientHeight !== h
      ) {
        camera.aspect = w / h;
        renderer.setSize(w, h, false);
        camera.updateProjectionMatrix();
      }
      const distanceToPlayer = Math.max(10.5, 10.5 / camera.aspect);
      camera.position.set(x * 0.17, 6 + distanceToPlayer * 0.45, distanceToPlayer);
      camera.lookAt(x * 0.06, 6, -distanceToPlayer * 1.05);
      distance = (distance + travel) % 150;
      town.position.z = distance;
      nextTown.position.z = distance - 150;
      snow.position.z = (time * 6) % 17;
      snow.rotation.y = 0.1 * Math.sin(time * 0.4);
      craft.position.set(x, 5.8 + Math.sin(3 * time) * 0.11, 0);
      craft.rotation.z = -dx * 0.054;
      craft.rotation.y = -dx * 0.038;
      shield.visible = shielded;
      shield.scale.setScalar(1 + Math.sin(time * 5) * 0.035);
      deer.position.y = 0.05 + Math.sin(time * 8) * 0.13;
      legs.forEach(
        (leg, i) => (leg.rotation.x = Math.sin(time * 8 + (i % 2) * Math.PI) * 0.6 + (i % 2 ? 0.38 : -0.45)),
      );
      gates.forEach(({ z, lane, done, birds, star: bonus }, i) => {
        const { ring, hoop, star, parcel, flock } = rings[i];
        ring.visible = !done;
        hoop.material = bonus ? mint : material(gold);
        star.visible = bonus;
        star.rotation.z = -time * 0.5;
        star.scale.setScalar(0.97 + 0.12 * Math.sin(time * 6));
        parcel.visible = !bonus;
        ring.position.set(lane * laneWidth, 6.25, z);
        parcel.rotation.set(0.3, time * 2, 0.23);
        ring.rotation.z = time * 0.5;
        flock.forEach(({ body, wings }, j) => {
          body.visible = !done && j < birds.length;
          if (!body.visible) return;
          const phase = time * 13 + i * 2 + j;
          body.position.set(birds[j] * laneWidth, 6.3 + Math.sin(phase) * 0.14, z);
          body.rotation.y = -birds[j] * 0.15;
          wings[1].rotation.z = 0.9 * Math.sin(phase);
          wings[0].rotation.z = -wings[1].rotation.z;
        });
      });
      for (const drop of drops)
        if (drop.visible) {
          drop.position.y -= travel * 0.47;
          drop.position.z += travel * 0.54;
          drop.rotation.x += travel * 0.35;
          if (drop.position.y < 0) drop.visible = false;
        }
      burstAge += travel * 0.06;
      sparkles.forEach((sp, i) => {
        sp.visible = burstAge < 0.75;
        if (!sp.visible) return;
        const a = i * 2.4,
          r = 1 + burstAge * ((i % 4) + 2);
        sp.position.set(burstX + Math.cos(a) * r, 6.2 + Math.sin(a) * r, burstAge * 3);
        sp.scale.setScalar(0.1 * (1 - burstAge));
      });
      renderer.render(scene, camera);
    },
  };
}
