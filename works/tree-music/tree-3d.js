import * as THREE from 'three';

const WIDTH = 560;
const HEIGHT = 680;
const UP = new THREE.Vector3(0, 0, 1);
const TAU = Math.PI * 2;
const palettes = {
  gold: { bark: 0x746044, light: 0xd3a77a, cool: 0x47717b, leaves: [0x466250, 0x69855b, 0xa2a66b, 0xbfb278], key: 0xffe1ad, rim: 0x89c4c6 },
  day: { bark: 0x645d45, light: 0xa38e66, cool: 0x57736a, leaves: [0x355d43, 0x587947, 0x7d9a58, 0xa5ad72], key: 0xfff0cc, rim: 0xc3e6ee },
  ink: { bark: 0x51677e, light: 0x9caab5, cool: 0x537d9a, leaves: [0x34576b, 0x527b78, 0x8c9767, 0xc7ab61], key: 0xffe8bc, rim: 0x76b8ef }
};

function depthAt(x, y, seed) {
  const height = Math.max(0, (650 - y) / 650);
  return height * (Math.sin(x * 0.021 + y * 0.018 + seed) * 29 +
    Math.cos(x * 0.038 - y * 0.013 + seed) * 18);
}

function branchPoint(x, y, seed) {
  return new THREE.Vector3(x, HEIGHT - y, depthAt(x, y, seed));
}

// A fork begins when its parent reaches the joint, even if it grows sideways or down.
function growthTiming(data) {
  let bottom = 0, top = HEIGHT;
  for (const s of data.segs) {
    bottom = Math.max(bottom, s.y1, s.y2);
    top = Math.min(top, s.y1, s.y2);
  }
  for (const leaf of data.leaves) top = Math.min(top, leaf.y);
  const height = Math.max(1, bottom - top);
  const rise = y => THREE.MathUtils.clamp((bottom - y) / height, 0, 1);
  const heightTime = (x, y, depth) => {
    const level = rise(y);
    const stagger = depth === 0 ? 0 : 0.079 * Math.sin(x * 0.035 + data.seed * 0.41);
    return Math.pow(level, 0.87) * (0.74 + stagger);
  };
  const joints = new Map();
  const spans = new Map();
  for (const s of data.segs) {
    const start = joints.get(s.x1 + ',' + s.y1) ?? heightTime(s.x1, s.y1, s.depth);
    const length = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const end = Math.max(start + length / height * 0.46, heightTime(s.x2, s.y2, s.depth));
    spans.set(s, [start, end]);
    joints.set(s.x2 + ',' + s.y2, end);
  }
  let last = 0.86;
  for (const span of spans.values()) last = Math.max(last, span[1]);
  const scale = 0.87 / last;
  for (const span of spans.values()) {
    span[0] *= scale;
    span[1] *= scale;
  }
  return { spans, rise };
}

function growthMaterial(options, progress, isLeaf) {
  const material = new THREE.MeshStandardMaterial(options);
  material.customProgramCacheKey = () => isLeaf ? 'tree-leaf-growth' : 'tree-branch-growth';
  material.onBeforeCompile = shader => {
    shader.uniforms.treeProgress = progress;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nuniform float treeProgress;\nattribute float growthTime;\nvarying float vGrowthTime;' +
      (isLeaf ? '' : '\nattribute vec3 growthOffset;'));
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvGrowthTime = growthTime;' +
      (isLeaf
        ? '\nfloat unfurl = smoothstep(growthTime, growthTime + 0.11, treeProgress);\ntransformed *= unfurl;'
        : '\nfloat spread = smoothstep(growthTime, growthTime + 0.022, treeProgress);\ntransformed -= (1.0 - spread) * growthOffset;'));
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform float treeProgress;\nvarying float vGrowthTime;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif (treeProgress < vGrowthTime) discard;');
  };
  return material;
}

function branchPaths(segments) {
  // Branches of the same order share a continuous surface through each joint.
  const key = (s, end) => s.depth + ':' + (end ? s.x2 + ',' + s.y2 : s.x1 + ',' + s.y1);
  const starts = new Map(segments.map(s => [key(s, false), s]));
  const ends = new Set(segments.map(s => key(s, true)));
  const used = new Set();
  const paths = [];
  for (const first of segments) {
    if (ends.has(key(first, false)) || used.has(first)) continue;
    const path = [];
    for (let s = first; s && !used.has(s); s = starts.get(key(s, true))) {
      used.add(s);
      path.push(s);
    }
    paths.push(path);
  }
  return paths;
}

function makeOak(data, palette, timing, progress) {
  const paths = branchPaths(data.segs);
  const trunk = paths.filter(path => path[0].depth === 0)
    .reduce((main, path) => !main || path[0].y1 > main[0].y1 ? path : main, null);
  const positions = [], colors = [], indices = [], growthTimes = [], growthOffsets = [];
  const surface = new THREE.Color(palette.bark);
  const light = new THREE.Color(palette.light);
  const shade = new THREE.Color(palette.bark).lerp(new THREE.Color(0x29241e), 0.62);
  const color = new THREE.Color();
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const face = new THREE.Vector3();
  const rootPhase = data.seed * 0.71;
  const radius = w => Math.max(0.24, w * 0.52);
  const smooth = THREE.MathUtils.smoothstep;
  const mix = THREE.MathUtils.lerp;

  for (const path of paths) {
    const isTrunk = path === trunk;
    const head = path[0];
    if (head.depth === 0 && !isTrunk) continue; // The root flare supplies the visible roots.
    const tail = path[path.length - 1];
    const knots = [branchPoint(head.x1, head.y1, data.seed)];
    for (const s of path) knots.push(branchPoint(s.x2, s.y2, data.seed));
    const foot = knots[0].y;
    const curve = new THREE.CatmullRomCurve3(knots);
    const startRadius = radius(head.w);
    const radial = isTrunk ? 64 : head.depth === 1 ? 32 : startRadius > 1.5 ? 12 : 6;
    const stepSize = head.depth <= 1 ? 1.7 : 3.8;
    const barkRelief = smooth(startRadius, 0.65, 3.2);
    const first = positions.length / 3;
    const phase = head.x1 * 0.031 + head.y1 * 0.017 + rootPhase;
    let rings = 0;
    let distance = 0;

    for (let i = 0; i < path.length; i++) {
      const length = knots[i].distanceTo(knots[i + 1]);
      const steps = Math.max(2, Math.ceil(length / stepSize));
      const start = i === 0 ? startRadius : radius((path[i - 1].w + path[i].w) * 0.5);
      const end = i + 1 < path.length ? radius((path[i].w + path[i + 1].w) * 0.5) : radius(tail.w * 0.56);

      const [birth, mature] = timing.spans.get(path[i]);
      for (let j = i === 0 ? 0 : 1; j <= steps; j++) {
        const u = j / steps;
        const growthTime = mix(birth, mature, u);
        const t = (i + u) / path.length;
        curve.getPoint(t, point);
        curve.getTangent(t, tangent);
        const along = distance + length * u;
        const collar = head.depth <= 2 && !isTrunk ? 1 - smooth(along, 0, startRadius * 3) : 0;
        if (collar) point.addScaledVector(tangent, -startRadius * 0.39 * collar);
        cross.crossVectors(UP, tangent).normalize();
        face.crossVectors(tangent, cross).normalize();
        const height = Math.max(0, point.y - foot);
        const flare = isTrunk ? 1 - smooth(height, 0, startRadius * 2.15) : 0;
        const contact = isTrunk ? 1 - smooth(height, 0, startRadius * 0.33) : 0;
        const baseRadius = mix(start, end, u) *
          (1 + collar * 0.18 + (isTrunk ? 0.055 * Math.sin(height * 0.038 + phase) : 0));
        const firstVertex = first + rings * radial;

        for (let k = 0; k < radial; k++) {
          const angle = k * TAU / radial;
          const ca = Math.cos(angle);
          const sa = Math.sin(angle);
          // Slowly wandering grooves give the bark a lengthwise texture through the joins.
          const drift = 0.11 * Math.sin(along * 0.039 + phase + Math.cos(angle * 2)) +
            0.048 * Math.sin(along * 0.093 - angle * 3);
          const grain = Math.sin((angle + drift) * 11 + phase + 0.63 * Math.sin(angle * 3 + phase));
          const fine = Math.cos((angle + drift) * 23 - phase + Math.sin(angle * 5));
          const breaks = smooth(Math.sin(along * 0.13 + angle * 7 + phase) +
            0.48 * Math.sin(along * 0.045 - angle * 10), -0.64, 0.88);
          const fissure = Math.pow(Math.max(0, -grain), 4) *
            (0.12 + 0.88 * breaks) * barkRelief;
          const root = flare ? 0.18 + 0.71 * Math.pow(Math.max(0, Math.cos(angle - 0.29)), 6) +
            0.52 * Math.pow(Math.max(0, Math.cos(angle - 3.33)), 8) +
            0.47 * Math.pow(Math.max(0, Math.cos(angle - 1.66 + 0.4 * Math.sin(rootPhase))), 8) : 0;
          const r = baseRadius * (1 + barkRelief * (0.044 * Math.sin(angle * 3 + phase) +
            grain * (0.012 + breaks * 0.026) + fine * 0.014) - fissure * 0.047 + flare * root);
          const dx = cross.x * ca + face.x * sa;
          const dy = cross.y * ca + face.y * sa;
          const dz = cross.z * ca + face.z * sa;
          // Leave small gaps between the roots along the ground.
          const groundOffset = contact * (1.3 - root * 4.4);
          const ox = dx * r, oy = dy * r * (1 - flare) + groundOffset, oz = dz * r;
          positions.push(point.x + ox, point.y + oy, point.z + oz);
          growthOffsets.push(ox, oy, oz);
          color.copy(surface).lerp(light, barkRelief * 0.13 * smooth(grain, -0.1, 1) * (0.44 + breaks * 0.56))
            .lerp(shade, fissure * 0.53 + contact * 0.38)
            .multiplyScalar(0.96 + barkRelief * (0.061 * fine + Math.sin(along * 0.085 + angle * 6) * 0.026));
          colors.push(color.r, color.g, color.b);
          growthTimes.push(growthTime);
          if (rings > 0) {
            const a = firstVertex + k;
            const b = firstVertex + (k + 1) % radial;
            indices.push(a - radial, b - radial, a, b - radial, b, a);
          }
        }
        rings++;
      }
      distance += length;
    }

    // Close the exposed tips without adding a separate end piece at any of the joints.
    const tip = first + (rings - 1) * radial;
    for (let k = 1; k < radial - 1; k++) {
      indices.push(first, first + k + 1, first + k, tip, tip + k, tip + k + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('growthTime', new THREE.Float32BufferAttribute(growthTimes, 1));
  geometry.setAttribute('growthOffset', new THREE.Float32BufferAttribute(growthOffsets, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, growthMaterial({ roughness: 0.97, vertexColors: true }, progress, false));
  if (trunk) {
    const base = trunk[0];
    mesh.userData.foot = { x: base.x1, y: base.y1 + 2, width: base.w };
  }
  return mesh;
}

function paintContactShadow(ctx, foot, transform, daylight) {
  const scale = transform.tw / WIDTH;
  const x = transform.tx + foot.x * scale;
  const y = transform.ty + foot.y * transform.th / HEIGHT;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(foot.width * scale * 1.46, foot.width * scale * 0.24);
  const falloff = ctx.createRadialGradient(0, 0, 0.06, 0, 0, 1);
  falloff.addColorStop(0, daylight ? 'rgba(59,48,35,0.32)' : 'rgba(17,13,9,0.55)');
  falloff.addColorStop(1, 'rgba(17,13,9,0)');
  ctx.fillStyle = falloff;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function makeBranches(data, palette, timing, progress) {
  if (data.species === 'oak') return makeOak(data, palette, timing, progress);
  const positions = [], colors = [], indices = [], growthTimes = [], growthOffsets = [];
  const nodeRadius = new Map();
  const nodeKey = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);
  const surface = new THREE.Color(palette.bark);
  const highlight = new THREE.Color(palette.light);
  const cool = new THREE.Color(palette.cool);
  const color = new THREE.Color();
  const point = new THREE.Vector3();
  const cross = new THREE.Vector3();
  const face = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const radius = (width, y) => Math.max(0.23, width * 0.52 * (1 + 0.37 * Math.exp(-Math.max(0, 650 - y) / 18)));

  // The width at the next segment sets the taper through each shared joint.
  for (const seg of data.segs) {
    const key = nodeKey(seg.x1, seg.y1);
    nodeRadius.set(key, Math.max(nodeRadius.get(key) || 0, radius(seg.w, seg.y1)));
  }

  for (const seg of data.segs) {
    const length = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
    if (length < 0.2) continue;
    const startRadius = radius(seg.w, seg.y1);
    const endRadius = Math.min(startRadius, nodeRadius.get(nodeKey(seg.x2, seg.y2)) || startRadius * 0.42);
    const radial = startRadius > 2.5 ? 24 : 6;
    const steps = length > 14 || startRadius > 2.5 ? 6 : 3;
    const phase = seg.x1 * 0.012 + seg.y1 * 0.019;
    const curve = new THREE.QuadraticBezierCurve3(
      branchPoint(seg.x1, seg.y1, data.seed),
      branchPoint(seg.cx, seg.cy, data.seed),
      branchPoint(seg.x2, seg.y2, data.seed)
    );
    const first = positions.length / 3;
    const [birth, mature] = timing.spans.get(seg);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const growthTime = THREE.MathUtils.lerp(birth, mature, t);
      curve.getPoint(t, point);
      curve.getTangent(t, tangent);
      cross.crossVectors(UP, tangent).normalize();
      face.crossVectors(tangent, cross).normalize();
      // Sink each fork slightly into the parent surface so it reads as wood.
      if (j === 0 && !seg.flat) point.addScaledVector(tangent, -Math.min(1.7, startRadius * 0.38));
      for (let k = 0; k < radial; k++) {
        const angle = k / radial * TAU;
        const grain = Math.sin(angle * 5 + phase + t * 0.38);
        const ridge = Math.sin(angle * 9 + Math.sin(phase + t * 0.8) * 0.8);
        const r = THREE.MathUtils.lerp(startRadius, endRadius, t) * (1 + grain * 0.085 + ridge * 0.043);
        const cx = Math.cos(angle) * r;
        const cy = Math.sin(angle) * r;
        const ox = cross.x * cx + face.x * cy;
        const oy = cross.y * cx + face.y * cy;
        const oz = cross.z * cx + face.z * cy;
        positions.push(point.x + ox, point.y + oy, point.z + oz);
        growthOffsets.push(ox, oy, oz);
        color.copy(surface).lerp(highlight, Math.pow(Math.max(0, grain), 3) * 0.27)
          .lerp(cool, Math.pow(Math.max(0, -ridge), 5) * 0.19);
        colors.push(color.r, color.g, color.b);
        growthTimes.push(growthTime);
        if (j < steps) {
          const a = first + j * radial + k;
          const b = first + j * radial + (k + 1) % radial;
          indices.push(a, b, a + radial, b, b + radial, a + radial);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('growthTime', new THREE.Float32BufferAttribute(growthTimes, 1));
  geometry.setAttribute('growthOffset', new THREE.Float32BufferAttribute(growthOffsets, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, growthMaterial({ roughness: 0.86, vertexColors: true, side: THREE.DoubleSide }, progress, false));
}

function leafGeometry(species) {
  // A raised midrib and two folded surfaces catch light independently.
  const wide = species === 'ginkgo' ? 0.39 : species === 'conifer' ? 0.07 : 0.23;
  const front = species === 'ginkgo' ? 0.42 : 0.57;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, -0.5, 0, -wide * 0.7, -0.19, -0.035, -wide, 0.17, -0.05, 0, front, 0,
    wide, 0.17, -0.05, wide * 0.7, -0.19, -0.035, 0, 0.02, 0.10
  ], 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([
    .48,.53,.44, .77,.78,.70, .83,.86,.75, .91,.94,.82, .98,1,.94, .94,.96,.85, 1,1,.96
  ], 3));
  geometry.setIndex([0,5,6,5,4,6,4,3,6,3,2,6,2,1,6,1,0,6]);
  geometry.computeVertexNormals();
  return geometry;
}

function makeLeaves(data, palette, timing, progress) {
  const random = window.TreeForms.random(data.seed ^ 0x5318);
  const colors = palette.leaves.map(hex => new THREE.Color(hex));
  const color = new THREE.Color();
  const anchors = data.leaves.slice();
  if (data.species === 'oak') {
    const sprigRandom = window.TreeForms.random(data.seed ^ 0x2988);
    for (const branch of data.segs) {
      const length = Math.hypot(branch.x2 - branch.x1, branch.y2 - branch.y1);
      if (branch.depth < 2 || branch.y2 > 420 || length < 7 || branch.w > 3.1 || sprigRandom() > 0.46) continue;
      const bearing = Math.atan2(branch.y2 - branch.y1, branch.x2 - branch.x1);
      const mature = timing.spans.get(branch)[1];
      for (let side = -1; side <= 1; side += 2) {
        const bud = window.TreeForms.pointOn(branch, 0.2 + sprigRandom() * 0.64);
        const angle = bearing + side * (0.48 + sprigRandom() * 0.69);
        anchors.push({ x: bud.x + Math.cos(angle) * 4, y: bud.y + Math.sin(angle) * 4, a: angle, w: 4.5, mature });
      }
    }
  }
  const samples = Math.min(Math.round(anchors.length * 1.75), 9000);
  const mesh = new THREE.InstancedMesh(leafGeometry(data.species), growthMaterial({
    roughness: 0.72, side: THREE.DoubleSide, vertexColors: true
  }, progress, true), samples);
  const growthTimes = new Float32Array(samples);
  const blade = new THREE.Object3D();
  for (let i = 0; i < samples; i++) {
    const leaf = anchors[Math.floor(i * anchors.length / samples)];
    const z = depthAt(leaf.x, leaf.y, data.seed);
    const angle = Number.isFinite(leaf.a) ? -leaf.a - Math.PI / 2 : (random() - 0.5) * TAU;
    const width = Math.max(4, Math.min(12, leaf.w || 7));
    const length = (5 + width * 0.59 + random() * 6) * (data.species === 'willow' ? 1.28 : 1);
    blade.position.set(leaf.x + (random() - 0.5) * 10, HEIGHT - leaf.y + (random() - 0.5) * 7, z + (random() - 0.5) * 42);
    blade.rotation.set((random() - 0.5) * 2.15, (random() - 0.5) * 2.4, angle + (random() - 0.5) * 1.25);
    blade.scale.set(length * (data.species === 'willow' ? 0.57 : 1), length, length);
    blade.updateMatrix();
    mesh.setMatrixAt(i, blade.matrix);
    const rank = (random() * colors.length) | 0;
    color.copy(colors[rank]).multiplyScalar(0.68 + random() * 0.41);
    mesh.setColorAt(i, color);
    const stagger = 0.5 + 0.5 * Math.sin(leaf.x * 0.083 + leaf.y * 0.11) * Math.cos(i * 0.63);
    growthTimes[i] = Math.max(leaf.mature || 0, 0.21 + Math.pow(timing.rise(leaf.y), 0.88) * 0.56 + stagger * 0.10);
  }
  mesh.geometry.setAttribute('growthTime', new THREE.InstancedBufferAttribute(growthTimes, 1));
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function createRenderer() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, WIDTH, HEIGHT, 0, 1, 1500);
  camera.position.z = 700;
  const tree = new THREE.Group();
  scene.add(tree);
  const ambient = new THREE.HemisphereLight(0xebeddd, 0x53463c, 1.52);
  const key = new THREE.DirectionalLight(0xffead5, 2.4);
  key.position.set(-110, 630, 400);
  const bounce = new THREE.DirectionalLight(0xa6c8c8, 1.23);
  bounce.position.set(690, 480, -280);
  scene.add(ambient, key, bounce);

  let previousData, previousTint, lastFrame = 0, lastWidth = 0, lastHeight = 0;
  let lost = false;
  let leavesWereVisible;
  let lastGrowth = 1;
  const progress = { value: 1 };
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; });
  renderer.domElement.addEventListener('webglcontextrestored', () => { lost = false; previousData = null; });
  return function paint(ctx, data, transform, tint, now, air, energy, strength, leavesOn, growth = 1) {
    if (!data || lost || transform.tw <= 0) return false;
    const palette = palettes[tint] || palettes.gold;
    const changed = previousData !== data || previousTint !== tint;
    if (changed) {
      for (const child of [...tree.children]) {
        tree.remove(child);
        child.geometry.dispose();
        child.material.dispose();
        if (child.isInstancedMesh) child.dispose();
      }
      const timing = growthTiming(data);
      tree.add(makeBranches(data, palette, timing, progress), makeLeaves(data, palette, timing, progress));
      key.color.setHex(palette.key);
      bounce.color.setHex(palette.rim);
      previousData = data;
      previousTint = tint;
    }
    const ratio = Math.min(devicePixelRatio || 1, 1.65);
    const width = Math.max(1, Math.round(transform.tw * ratio));
    const height = Math.max(1, Math.round(transform.th * ratio));
    const resized = width !== lastWidth || height !== lastHeight;
    if (resized) {
      renderer.setSize(width, height, false);
      lastWidth = width;
      lastHeight = height;
    }
    // Draw and composite in the same frame so the stage also exports to records.
    const motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : air.wind;
    const leaves = tree.children[1];
    leaves.position.x = Math.sin(now / 1450) * (1.2 * motion + energy.mid * 0.7);
    leaves.visible = leavesOn && data.leaves.length > 0;
    key.intensity = 2.15 + strength * 0.62 - air.fog * 0.4;
    if (changed || resized || leavesWereVisible !== leaves.visible || now - lastFrame >= 28 ||
        (growth !== lastGrowth && (growth === 1 || growth < lastGrowth))) {
      progress.value = growth;
      renderer.render(scene, camera);
      lastFrame = now;
      lastGrowth = growth;
      leavesWereVisible = leaves.visible;
    }
    const foot = tree.children[0].userData.foot;
    if (foot) paintContactShadow(ctx, foot, transform, tint === 'day');
    ctx.drawImage(renderer.domElement, transform.tx, transform.ty, transform.tw, transform.th);
    return true;
  };
}

try { window.paintTree3D = createRenderer(); }
catch (error) { console.info('3D tree renderer unavailable. Using the canvas renderer.', error.message); }
