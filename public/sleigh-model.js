import * as T from './vendor/three.js';

// Register the original artwork to a curved, articulated relief. All landmarks
// use pixel coordinates in the original 1200 x 800 illustration, with +Z forward.
const width = 1200,
  height = 800;
const smooth = (lo, hi, v) => T.MathUtils.smoothstep(v, lo, hi);
const mound = (x, y, rx, ry) => Math.exp(-((x / rx) ** 2 + (y / ry) ** 2));
function depth(x, y) {
  return (
    134 * mound(x - 444, y - 153, 175, 158) +
    72 * mound(x - 446, y - 166, 54, 51) +
    95 * mound(x - 196, y - 219, 154, 105) +
    85 * mound(x - 473, y - 465, 222, 163) +
    107 * mound(x - 395, y - 642, 420, 146) +
    55 * mound(x - 641, y - 329, 110, 135) +
    95 * mound(x - 1020, y - 167, 155, 155) +
    68 * mound(x - 1064, y - 188, 64, 56) +
    62 * mound(x - 946, y - 397, 170, 96) +
    43 * mound(x - 1111, y - 466, 86, 86) -
    60 * mound(x - 136, y - 370, 176, 124) -
    48 * mound(x - 1145, y - 370, 90, 100)
  );
}
export async function buildSleigh(image) {
  const skin = await new T.TextureLoader().loadAsync(image.src);
  skin.colorSpace = T.SRGBColorSpace;
  const joints = [];
  function joint(parent, x, y, z = depth(x, y)) {
    const j = new T.Bone();
    j.userData.index = joints.length;
    joints.push(j);
    const pos = new T.Vector3(x - width / 2, height / 2 - y, z);
    j.userData.origin = pos;
    j.position.copy(pos);
    if (parent) {
      j.position.sub(parent.userData.origin);
      parent.add(j);
    }
    return j;
  }
  const runner = joint(null, 600, 400, 0);
  const santa = joint(runner, 433, 414);
  const head = joint(santa, 447, 278);
  const pom = joint(head, 248, 90);
  const arm = joint(santa, 343, 337);
  const wrist = joint(arm, 201, 218);
  const grip = joint(santa, 631, 316);
  const knee = joint(runner, 403, 523);
  const deer = joint(runner, 933, 380);
  const neck = joint(deer, 1025, 303);
  const tail = joint(deer, 883, 326);
  const legs = [
    [joint(deer, 995, 416), 1054, 406],
    [joint(deer, 1093, 375), 1146, 364],
    [joint(deer, 863, 423), 802, 484],
    [joint(deer, 924, 449), 869, 492],
  ].map(([hip, x, y]) => ({ hip, lower: joint(hip, x, y) }));

  // Limit each vertex to four influences. The harness takes its position from
  // both ends, so the leather stays attached even as the deer rises and falls.
  function rig(x, y) {
    const weights = new Map([[runner, 1]]);
    function blend(bone, a) {
      if (a <= 0) return;
      if (a === 1) weights.clear();
      else for (const [b, w] of weights) weights.set(b, w * (1 - a));
      weights.set(bone, a);
    }
    const sled = smooth(410, 485, y) * (1 - smooth(713, 793, x));
    blend(santa, smooth(157, 327, x) * (1 - smooth(395, 480, y)) * (1 - smooth(648, 729, x)));
    const hat = 1 - smooth(103, 147, y);
    blend(head, Math.max(hat, smooth(268, 353, x)) * (1 - smooth(230, 353, y)) * (1 - smooth(566, 656, x)));
    blend(pom, hat * (1 - smooth(183, 267, x)));
    // Thumb and mitten sit ahead of the gift stack. Anchor the cuff at its seam.
    const sleeve =
      (1 - smooth(0.69 * x + 130, 0.69 * x + 166, y)) *
      smooth(85, 140, y) *
      (1 - smooth(231, 333, x - 0.34 * (y - 175)));
    blend(arm, sleeve * (1 - smooth(285, 377, y)));
    blend(wrist, sleeve * (1 - smooth(350, 458, x + y)) * (1 - smooth(205, 263, x)));
    blend(knee, mound(x - 452, y - 461, 99, 69) * (1 - smooth(481, 549, y)));
    const harness = smooth(595, 645, x) * smooth(191, 290, y) * (1 - smooth(349, 435, y));
    blend(grip, harness * (1 - smooth(682, 876, x)));
    const body = Math.max(smooth(704, 833, x), smooth(683, 756, x) * smooth(411, 497, y)) * (1 - sled);
    blend(deer, body);
    blend(tail, body * smooth(211, 268, y) * (1 - smooth(287, 340, y)) * (1 - smooth(854, 918, x)));
    blend(neck, smooth(778, 865, x) * (1 - smooth(266, 319, y)));
    if (y > 332) {
      const fore = smooth(946, 1004, x);
      const near = 1 - smooth(1077, 1116, x - 0.48 * (y - 377));
      const back = 1 - smooth(847, 875, x + 0.78 * (y - 450));
      const limb = (index, weight, bend) => {
        blend(legs[index].hip, weight * (1 - bend));
        blend(legs[index].lower, weight * bend);
      };
      const frontWeight = fore * smooth(357, 422, y);
      limb(0, near * frontWeight, smooth(383, 441, y));
      limb(1, (1 - near) * fore * smooth(339, 397, y), smooth(349, 401, y));
      const rearWeight = body * (1 - fore) * smooth(407, 485, y);
      limb(2, back * rearWeight, smooth(455, 512, y));
      limb(3, (1 - back) * rearWeight, smooth(457, 517, y));
    }
    return [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }
  const geometry = new T.PlaneGeometry(width, height, 240, 160);
  const vertex = geometry.attributes.position;
  const ids = [],
    weights = [];
  for (let i = 0; i < vertex.count; i++) {
    const x = vertex.getX(i) + 600,
      y = 400 - vertex.getY(i);
    vertex.setZ(i, depth(x, y));
    const influences = rig(x, y);
    const sum = influences.reduce((s, [, v]) => s + v, 0);
    for (let n = 0; n < 4; n++) {
      const [bone, w] = influences[n] || [runner, 0];
      ids.push(bone.userData.index);
      weights.push(w / sum);
    }
  }
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(ids, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  const root = new T.SkinnedMesh(
    geometry,
    new T.MeshBasicMaterial({
      map: skin,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  root.add(runner);
  root.bind(new T.Skeleton(joints));
  root.frustumCulled = false;
  const { sin, cos } = Math;
  function pose(t, approach, look, wave) {
    const phase = t * 4.25;
    const lift = sin(phase),
      stride = cos(phase);
    const effort = 0.68 + approach * 0.32;
    runner.rotation.set(
      0.024 * cos(1.9 * t),
      -0.037 + 0.036 * sin(t) + 0.079 * look + 0.19 * approach,
      0.058 + 0.018 * sin(1.9 * t) - 0.13 * approach,
    );
    runner.position.y = 8 * sin(t * 1.86);
    santa.rotation.z = 0.013 * sin(t * 2.5);
    head.rotation.set(0.024 * cos(phase), 0.032 * sin(1.9 * t) + look * 0.043, 0.022 * cos(2.1 * t));
    pom.rotation.z = 0.055 * sin(phase - 0.8);
    const greeting = 0.48 + 0.52 * Math.max(wave, Math.max(0, cos(0.98 * t)) ** 4);
    arm.rotation.z = -0.038 - 0.038 * sin(3.7 * t);
    wrist.rotation.set(0.14 * cos(t * 5.7), 0.14 * sin(t * 5.7), greeting * (0.162 * sin(t * 5.7) - 0.113));
    grip.position.y = 98 + 4 * lift;
    knee.position.y = -123 + 5 * sin(phase - 0.9);
    deer.position.y = 20 + 9 + effort * 15 * lift;
    deer.position.x = 333 + 9 + 5 * stride;
    deer.rotation.z = 0.038 * stride;
    neck.rotation.set(0.041 * stride, -0.055 * sin(1.76 * t), 0.043 * sin(phase - 0.94));
    tail.rotation.z = 0.145 * cos(phase * 1.1);
    legs.forEach(({ hip, lower }, i) => {
      const cycle = phase + [0, 1.19, 3.25, 4.24][i];
      hip.rotation.z = effort * (i < 2 ? 0.19 : 0.115) * sin(cycle);
      lower.rotation.z = effort * (i < 2 ? 0.225 : 0.115) * cos(cycle - 0.55);
      lower.rotation.x = 0.105 * sin(cycle + 0.95);
    });
  }
  return { root, pose };
}
