// Shapes, materials and lighting shared by the live scenes on the site. The same code drew the stills.
import * as THREE from 'three';

// Soft HDR studio as an equirect float texture. Each light is a soft-edged card on the sphere:
// dir (where it sits), w/h (half extents on the tangent plane), soft (edge falloff 0..1), color, power.
export function studioEnv(lights, ambient = [0.004, 0.004, 0.006], W = 768, H = 384) {
  const data = new Float32Array(W * H * 4);
  const L = lights.map(l => {
    const c = new THREE.Vector3(...l.dir).normalize();
    const up0 = Math.abs(c.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up0, c).normalize();
    const up = new THREE.Vector3().crossVectors(c, right).normalize();
    if (l.roll) { const q = new THREE.Quaternion().setFromAxisAngle(c, l.roll); right.applyQuaternion(q); up.applyQuaternion(q); }
    const col = new THREE.Color(l.color).convertSRGBToLinear();
    return { c, right, up, w: l.w, h: l.h, box: l.box, soft: l.soft ?? 0.5, r: col.r * l.power, g: col.g * l.power, b: col.b * l.power };
  });
  const d = new THREE.Vector3(), p = new THREE.Vector3();
  const sm = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  for (let y = 0; y < H; y++) {
    const lat = ((y + 0.5) / H - 0.5) * Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W - 0.5) * Math.PI * 2;
      d.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
      let r = ambient[0], g = ambient[1], b = ambient[2];
      for (const l of L) {
        const k = d.dot(l.c); if (k <= 0.05) continue;
        p.copy(d).multiplyScalar(1 / k).sub(l.c);
        const u = Math.abs(p.dot(l.right)) / l.w, v = Math.abs(p.dot(l.up)) / l.h;
        const a = l.box ? sm((1 - u) / l.soft) * sm((1 - v) / l.soft) : sm((1 - Math.hypot(u, v)) / l.soft);
        if (a > 0) { r += l.r * a; g += l.g * a; b += l.b * a; }
      }
      const i = (y * W + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 1;
    }
  }
  // half float: iOS cannot filter full float textures, and the environment would come out black
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 60000));
  const t = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}
// a pane: a superellipsoid. Squircle outline, gently pillowed faces, smooth all over (analytic normals).
// size = full width, depth = full thickness, e1 = profile (smaller is boxier), e2 = outline (smaller is squarer)
export function paneGeometry(size = 1, depth = 0.42, e1 = 0.5, e2 = 0.42, U = 160, V = 80) {
  const a = size / 2, c = depth / 2, P = (w, p) => Math.sign(w) * Math.pow(Math.abs(w), p);
  const pos = [], nor = [], idx = [];
  for (let j = 0; j <= V; j++) {
    const v = -Math.PI / 2 + Math.PI * j / V, cv = Math.cos(v), sv = Math.sin(v);
    for (let i = 0; i <= U; i++) {
      const u = -Math.PI + 2 * Math.PI * i / U, cu = Math.cos(u), su = Math.sin(u);
      pos.push(a * P(cv, e1) * P(cu, e2), a * P(cv, e1) * P(su, e2), c * P(sv, e1));
      const n = new THREE.Vector3(P(cv, 2 - e1) * P(cu, 2 - e2) / a, P(cv, 2 - e1) * P(su, 2 - e2) / a, P(sv, 2 - e1) / c).normalize();
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const p = j * (U + 1) + i, q = p + U + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// height of a pane's front face above its centre plane at (x, y)
export function paneZ(x, y, size = 1, depth = 0.42, e1 = 0.62, e2 = 0.42) {
  const a = size / 2, c = depth / 2, r = Math.pow(Math.pow(Math.abs(x / a), 2 / e2) + Math.pow(Math.abs(y / a), 2 / e2), e2 / e1);
  return r >= 1 ? 0 : c * Math.pow(1 - r, e1 / 2);
}
export const obsidian = () => new THREE.MeshPhysicalMaterial({ color: 0x060608, roughness: 0.1, metalness: 0, ior: 1.6 });
// The house lighting: lights sit where a face (normal +z of `group`) mirrors them, so every scene gets the
// app icon's look: white highlight upper left, teal to blue to magenta lower right, thin cool rims.
export function paneStudio(group, camera, k = {}) {
  group.updateMatrixWorld(true);
  const qn = group.getWorldQuaternion(new THREE.Quaternion());
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(qn), right = new THREE.Vector3(1, 0, 0).applyQuaternion(qn), up = new THREE.Vector3(0, 1, 0).applyQuaternion(qn);
  const v = camera.position.clone().normalize(), R = n.clone().multiplyScalar(2 * n.dot(v)).sub(v).normalize();
  const at = (x, y) => R.clone().addScaledVector(right, x).addScaledVector(up, y).toArray(), s = k.spread ?? 1;
  return studioEnv([
    { dir: at((k.whiteAt?.[0] ?? -0.2) * s, (k.whiteAt?.[1] ?? 0.2) * s), w: (k.whiteSize?.[0] ?? 0.29) * s, h: (k.whiteSize?.[1] ?? 0.14) * s, soft: 1, color: '#ffffff', power: k.white ?? 40, roll: 0.12 },
    { dir: at(0.27 * s, -0.3 * s), w: 0.26 * s, h: 0.2 * s, soft: 1, color: '#e060ff', power: k.magenta ?? 40 },
    { dir: at(0.2 * s, -0.2 * s), w: 0.3 * s, h: 0.25 * s, soft: 1, color: '#2b5cff', power: k.blue ?? 11 },
    { dir: at(0.06 * s, -0.06 * s), w: 0.6 * s, h: 0.5 * s, soft: 1, color: '#1fbfa6', power: k.teal ?? 3 },
    { dir: [-1, 0.15, -0.2], w: 0.3, h: 1.6, box: 1, soft: 0.8, color: '#dfe4ff', power: k.rimL ?? 9 },
    { dir: [0.1, 1, -0.25], w: 1.6, h: 0.3, box: 1, soft: 0.8, color: '#ffffff', power: k.rimT ?? 7 },
    { dir: [1, -0.4, -0.3], w: 0.3, h: 1.2, box: 1, soft: 0.8, color: '#b78cff', power: k.rimR ?? 5 },
    ...(k.extra || []),
  ], k.ambient ?? [0.008, 0.008, 0.012]);
}

// outline of a rounded rectangle as points with outward normals
function roundedOutline(w, h, r, n = 24) {
  const pts = [], cx = w / 2 - r, cy = h / 2 - r;
  [[cx, cy, 0], [-cx, cy, 1], [-cx, -cy, 2], [cx, -cy, 3]].forEach(([x, y, k]) => {
    for (let i = 0; i <= n; i++) { const a = (k + i / n) * Math.PI / 2; pts.push({ x: x + r * Math.cos(a), y: y + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }); }
  });
  return pts;
}
// a slab: flat faces, circular corners, edges rounded with radius `edge`. For phones, tablets, cards.
export function slabGeometry(w, h, depth, corner, edge, T = 16) {
  edge = Math.min(edge, depth / 2); const zf = depth / 2 - edge;
  const out = roundedOutline(w - 2 * edge, h - 2 * edge, Math.max(corner - edge, 0.0001)), N = out.length;
  const pos = [], nor = [], idx = [];
  for (let j = 0; j <= T; j++) {
    const t = -Math.PI / 2 + Math.PI * j / T, c = Math.cos(t), s = Math.sin(t);
    for (const p of out) { pos.push(p.x + p.nx * edge * c, p.y + p.ny * edge * c, (s >= 0 ? zf : -zf) + edge * s); nor.push(p.nx * c, p.ny * c, s); }
  }
  for (let j = 0; j < T; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c2 = a + N, d = b + N; idx.push(a, b, c2, b, d, c2); }
  for (const z of [depth / 2, -depth / 2]) {           // caps as fans around the centre
    const base = pos.length / 3, sgn = Math.sign(z);
    pos.push(0, 0, z); nor.push(0, 0, sgn);
    for (const p of out) { pos.push(p.x, p.y, z); nor.push(0, 0, sgn); }
    for (let i = 0; i < N; i++) { const a = base + 1 + i, b = base + 1 + (i + 1) % N; sgn > 0 ? idx.push(base, a, b) : idx.push(base, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
// a flat rounded rectangle with uvs, for screens
export function screenGeometry(w, h, r) {
  const out = roundedOutline(w, h, r), pos = [0, 0, 0], uv = [0.5, 0.5], nor = [0, 0, 1], idx = [];
  for (const p of out) { pos.push(p.x, p.y, 0); uv.push(p.x / w + 0.5, p.y / h + 0.5); nor.push(0, 0, 1); }
  for (let i = 0; i < out.length; i++) idx.push(0, 1 + i, 1 + (i + 1) % out.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
export async function loadTexture(url) {
  const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// a device: dark glossy body with a lit screen. w/h are the body size; the screenshot fills the screen.
// `flat` shows the screen's picture in its own colours (no tone mapping, no reflections), for a screen that has to stay readable.
export function device(tex, w, h, { depth = 0.075, corner = 0.12, bezel = 0.028, glow = 1.15, flat = false } = {}) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(slabGeometry(w, h, depth, corner, depth * 0.42), new THREE.MeshPhysicalMaterial({ color: 0x0a0a0d, roughness: 0.18, metalness: 0, ior: 1.6 })));
  const scr = new THREE.Mesh(screenGeometry(w - 2 * bezel, h - 2 * bezel, corner - bezel), flat
    ? new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setScalar(glow), toneMapped: false })
    : new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, ior: 1.5, emissive: new THREE.Color(0xffffff), emissiveMap: tex, emissiveIntensity: glow }));
  scr.position.z = depth / 2 + 0.0015; g.add(scr);
  return g;
}
