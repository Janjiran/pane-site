// The six small 3D objects of the "Also in Pane" grid on the home page. Stills only: this file is not part of
// js/pane3d.js. It uses the shapes and the lighting of the live scenes (src/3d/lib.js). render-bento.mjs draws them.
import * as THREE from 'three';
import { paneGeometry, paneZ, obsidian, paneStudio, slabGeometry, device, loadTexture } from '../../../src/3d/lib.js';

const VERT = 'precision highp float; attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const quad = (fragmentShader, uniforms, extra) => new THREE.RawShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
// the glow of src/3d/main.js: a small copy of the frame, tone mapped, blurred tight and wide, added on top
class Glow {
  constructor(renderer, strength, aspect) {
    this.renderer = renderer;
    const wa = 288, ha = Math.round(wa / aspect), wb = 72, hb = Math.round(wb / aspect);
    const small = (w, h) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.hdr = new THREE.WebGLRenderTarget(wa * 2, ha * 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.a = [small(wa, ha), small(wa, ha)]; this.b = [small(wb, hb), small(wb, hb)]; Object.assign(this, { wa, ha, wb, hb });
    this.tone = quad(`precision highp float; uniform sampler2D map; varying vec2 vUv;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>
      void main(){ vec4 c = texture2D(map, vUv); gl_FragColor = vec4(sRGBTransferOETF(vec4(ACESFilmicToneMapping(c.rgb), 1.0)).rgb, 1.0); }`,
      { map: { value: null }, toneMappingExposure: { value: 1 } });
    this.blur = quad(`precision highp float; uniform sampler2D map; uniform vec2 step; uniform float sigma; varying vec2 vUv;
      void main(){ vec3 sum = vec3(0.0); float total = 0.0;
        for (int i = -7; i <= 7; i++) { float x = float(i); float w = exp(-x * x / (2.0 * sigma * sigma)); sum += texture2D(map, vUv + step * x).rgb * w; total += w; }
        gl_FragColor = vec4(sum / total, 1.0); }`,
      { map: { value: null }, step: { value: new THREE.Vector2() }, sigma: { value: 3 } });
    this.add = quad(`precision highp float; uniform sampler2D tight; uniform sampler2D wide; uniform float k; varying vec2 vUv;
      void main(){ vec3 g = k * texture2D(tight, vUv).rgb + 0.7 * k * texture2D(wide, vUv).rgb; gl_FragColor = vec4(g, max(g.r, max(g.g, g.b))); }`,
      { tight: { value: null }, wide: { value: null }, k: { value: strength } },
      { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.mesh.frustumCulled = false;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  pass(material, target) { this.mesh.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.mesh, this.camera); }
  render(scene, camera) {
    const r = this.renderer, { tone, blur, add, a, b } = this;
    scene.userData.glow?.(true); r.setRenderTarget(this.hdr); r.clear(); r.render(scene, camera); scene.userData.glow?.(false);
    tone.uniforms.map.value = this.hdr.texture; this.pass(tone, a[0]);
    blur.uniforms.sigma.value = 2.9;
    blur.uniforms.map.value = a[0].texture; blur.uniforms.step.value.set(1 / this.wa, 0); this.pass(blur, a[1]);
    blur.uniforms.map.value = a[1].texture; blur.uniforms.step.value.set(0, 1 / this.ha); this.pass(blur, a[0]);
    blur.uniforms.sigma.value = 3.1;
    blur.uniforms.map.value = a[0].texture; blur.uniforms.step.value.set(1 / this.wb, 0); this.pass(blur, b[1]);
    blur.uniforms.map.value = b[1].texture; blur.uniforms.step.value.set(0, 1 / this.hb); this.pass(blur, b[0]);
    r.setRenderTarget(null); r.clear(); r.render(scene, camera);
    add.uniforms.tight.value = a[0].texture; add.uniforms.wide.value = b[0].texture; this.pass(add, null);
  }
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lit = (color = '#eef0ff', k = 2.2) => new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.35, emissive: new THREE.Color(color), emissiveIntensity: k });
const pearl = () => new THREE.MeshPhysicalMaterial({ color: 0x8e8f9a, roughness: 0.3, metalness: 0, ior: 1.6 });
// a glowing line through points, with round ends
function tube(group, pts, r, mat, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal', 0.5);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(48, pts.length * 4), r, 12, closed), mat));
  if (!closed) for (const e of [pts[0], pts[pts.length - 1]]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat); cap.position.copy(e); group.add(cap); }
}
const add = (group, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); group.add(m); return m; };

const SCENES = {
  // a padlock
  lock(g) {
    const body = add(g, paneGeometry(1.3, 0.56, 0.62, 0.36), obsidian(), [0, -0.3, 0]); body.scale.y = 0.8;
    const R = 0.34, t = 0.085, bar = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0e, roughness: 0.12, metalness: 0, ior: 1.6 });
    add(g, new THREE.TorusGeometry(R, t, 24, 72, Math.PI), bar, [0, 0.46, 0]);
    for (const x of [-R, R]) add(g, new THREE.CylinderGeometry(t, t, 0.36, 24), bar, [x, 0.28, 0]);
    const w = lit();
    add(g, new THREE.SphereGeometry(0.085, 20, 14), w, [0, -0.2, 0.262]);
    tube(g, [V(0, -0.24, 0.27), V(0, -0.43, 0.262)], 0.04, w);
    return { rot: [-0.2, 0.5, 0.04], fill: 0.74 };
  },
  // a round power button
  wake(g) {
    const size = 1.6, depth = 0.5, e1 = 0.7, e2 = 1;
    add(g, paneGeometry(size, depth, e1, e2, 200, 100), obsidian());
    const w = lit(), r = 0.37, on = (x, y) => V(x, y, paneZ(x, y, size, depth, e1, e2) + 0.012), arc = [];
    for (let a = 122; a <= 418; a += 6) arc.push(on(r * Math.cos(a * Math.PI / 180), r * Math.sin(a * Math.PI / 180)));
    tube(g, arc, 0.036, w);
    tube(g, [on(0, 0.14), on(0, 0.3), on(0, 0.48)], 0.036, w);
    return { rot: [-0.34, 0.42, 0.05], fill: 0.76 };
  },
  // a clipboard, and a second one behind it
  clip(g) {
    const board = () => new THREE.Mesh(slabGeometry(1.25, 1.62, 0.1, 0.16, 0.045), obsidian());
    const back = board(); back.position.set(0.42, 0.24, -0.5); back.rotation.z = -0.07; g.add(back);
    g.add(board());
    add(g, slabGeometry(0.56, 0.24, 0.15, 0.09, 0.05), pearl(), [0, 0.76, 0.06]);
    const w = lit(), v = lit('#b78cff', 2.4), z = 0.064;
    [[0.34, 0.86, w], [0.1, 0.86, w], [-0.14, 0.86, w], [-0.38, 0.5, v]].forEach(([y, len, m]) => tube(g, [V(-0.43, y, z), V(-0.43 + len, y, z)], 0.03, m));
    return { rot: [-0.22, 0.52, 0.06], fill: 0.8 };
  },
  // two displays on stands, both lit
  async displays(g, scene) {
    const [a, b] = await Promise.all([loadTexture('/img/pad-desk-1.webp'), loadTexture('/img/pad-desk-2.webp')]), screens = [];
    const monitor = (tex, pos, ry) => {
      const m = new THREE.Group(), d = device(tex, 2.05, 1.43, { depth: 0.08, corner: 0.085, bezel: 0.04, glow: 0.95, flat: true });
      screens.push(d.children[1].material); m.add(d);
      const stand = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0e, roughness: 0.16, metalness: 0, ior: 1.6 });
      add(m, new THREE.CylinderGeometry(0.075, 0.075, 0.46, 24), stand, [0, -0.9, -0.06]);
      add(m, slabGeometry(0.86, 0.5, 0.06, 0.12, 0.028), stand, [0, -1.13, -0.02], [-Math.PI / 2, 0, 0]);
      m.position.set(...pos); m.rotation.y = ry; g.add(m);
    };
    monitor(b, [1.0, 0.16, -0.75], -0.3);
    monitor(a, [-0.78, 0, 0.3], 0.16);
    scene.userData.glow = (on) => { for (const m of screens) m.color.setScalar(on ? 0.04 : 0.95); };
    return { rot: [-0.1, 0.22, 0], fill: 0.9, bloom: 0.3 };
  },
  // two fingers on a screen, moving apart
  pinch(g) {
    add(g, slabGeometry(2.1, 1.46, 0.09, 0.15, 0.04), obsidian());
    const w = lit(), v = lit('#b78cff', 2.4), z = 0.058, u = [0.86, 0.5], n = [-u[1], u[0]];
    for (const s of [-1, 1]) {
      const c = [s * 0.3, s * 0.175];
      add(g, new THREE.TorusGeometry(0.15, 0.03, 16, 64), w, [c[0], c[1], z]);
      const at = (k, side = 0) => V(c[0] + s * u[0] * k + n[0] * side, c[1] + s * u[1] * k + n[1] * side, z);
      tube(g, [at(0.27), at(0.55)], 0.026, v);
      tube(g, [at(0.44, 0.1), at(0.57), at(0.44, -0.1)], 0.026, v);
    }
    return { rot: [-0.5, 0.36, 0.08], fill: 0.86 };
  },
  // a globe with a path round it
  globe(g) {
    const R = 0.8, w = lit('#dfe4ff', 0.85), r = R + 0.004, t = 0.01;
    add(g, new THREE.SphereGeometry(R, 96, 64), obsidian());
    const circle = (f) => { const p = []; for (let a = 0; a < 360; a += 5) p.push(f(a * Math.PI / 180)); return p; };
    for (const k of [0, 60, 120]) { const c = Math.cos(k * Math.PI / 180), s = Math.sin(k * Math.PI / 180); tube(g, circle((a) => V(r * Math.cos(a) * c, r * Math.sin(a), r * Math.cos(a) * s)), t, w, true); }
    for (const lat of [-40, 0, 40]) { const y = r * Math.sin(lat * Math.PI / 180), q = r * Math.cos(lat * Math.PI / 180); tube(g, circle((a) => V(q * Math.cos(a), y, q * Math.sin(a))), t, w, true); }
    const path = new THREE.Group(), v = lit('#c040ff', 1.25);
    add(path, new THREE.TorusGeometry(1.14, 0.017, 12, 160), v);
    add(path, new THREE.SphereGeometry(0.075, 20, 14), lit('#ffffff', 3), [1.14 * Math.cos(-0.6), 1.14 * Math.sin(-0.6), 0]);
    path.rotation.set(1.22, 0.32, 0); g.add(path);
    return { rot: [-0.22, 0.3, 0.12], fill: 0.86, bloom: 0.32 };
  },
  // ---- the Relay page ----
  // a tile with a code to scan
  qr(g) {
    const size = 1.6, depth = 0.4, e1 = 0.62, e2 = 0.36, w = lit('#eef0ff', 1.9), N = 11, c = 0.098, on = (x, y) => paneZ(x, y, size, depth, e1, e2);
    add(g, paneGeometry(size, depth, e1, e2, 200, 100), obsidian());
    const at = (i, j) => [(i - (N - 1) / 2) * c, ((N - 1) / 2 - j) * c], eye = (i, j) => (i < 3 && j < 3) || (i > N - 4 && j < 3) || (i < 3 && j > N - 4);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (eye(i, j) || rnd() < 0.5) continue;
      const [x, y] = at(i, j); add(g, new THREE.BoxGeometry(c * 0.8, c * 0.8, 0.03), w, [x, y, on(x, y) + 0.004]);
    }
    for (const [i, j] of [[1, 1], [N - 2, 1], [1, N - 2]]) {            // the three corner marks: a ring and a dot
      const [x, y] = at(i, j), h = c * 1.06, z = on(x, y) + 0.012, k = 0.03;
      tube(g, [V(x - h, y - h, z), V(x + h, y - h, z), V(x + h, y + h, z), V(x - h, y + h, z)].flatMap((p, n, a) => { const q = a[(n + 1) % 4]; return [p.clone().lerp(q, 0.18), p.clone().lerp(q, 0.82)]; }), k, w, true);
      add(g, new THREE.BoxGeometry(c * 0.8, c * 0.8, 0.03), w, [x, y, z - 0.006]);
    }
    return { rot: [-0.3, 0.42, 0.05], fill: 0.74 };
  },
  // a router: a box, two antennas, lights on the front
  router(g) {
    const body = new THREE.MeshPhysicalMaterial({ color: 0x08080b, roughness: 0.12, metalness: 0, ior: 1.6 });
    add(g, slabGeometry(2.1, 0.5, 0.95, 0.17, 0.11), body, [0, -0.45, 0]);
    for (const s of [-1, 1]) { const a = new THREE.Group(); add(a, new THREE.CylinderGeometry(0.05, 0.05, 1.05, 20), body, [0, 0.52, 0]); add(a, new THREE.SphereGeometry(0.05, 16, 12), body, [0, 1.045, 0]);
      a.position.set(s * 0.78, -0.24, -0.32); a.rotation.z = -s * 0.2; g.add(a); }
    const w = lit(), v = lit('#b78cff', 2.4);
    [-0.72, -0.54, -0.36].forEach((x, i) => add(g, new THREE.SphereGeometry(0.038, 14, 10), i === 0 ? v : w, [x, -0.45, 0.478]));
    tube(g, [V(0.3, -0.45, 0.48), V(0.74, -0.45, 0.48)], 0.026, w);
    for (const r of [0.22, 0.4, 0.58]) { const p = []; for (let a = 52; a <= 128; a += 4) p.push(V(r * Math.cos(a * Math.PI / 180), 0.02 + r * Math.sin(a * Math.PI / 180), -0.32)); tube(g, p, 0.024, w); }
    return { rot: [-0.32, 0.5, 0.04], fill: 0.84 };
  },
  // a shield with a tick
  shield(g) {
    const sh = new THREE.Shape(); sh.moveTo(0, 0.92);
    sh.bezierCurveTo(-0.3, 0.8, -0.56, 0.76, -0.76, 0.74); sh.lineTo(-0.76, 0.06); sh.bezierCurveTo(-0.76, -0.5, -0.36, -0.84, 0, -1.02);
    sh.bezierCurveTo(0.36, -0.84, 0.76, -0.5, 0.76, 0.06); sh.lineTo(0.76, 0.74); sh.bezierCurveTo(0.56, 0.76, 0.3, 0.8, 0, 0.92);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.1, bevelSegments: 14, curveSegments: 48 }); geo.translate(0, 0, -0.05);
    add(g, geo, obsidian());
    tube(g, [V(-0.3, -0.02, 0.18), V(-0.08, -0.24, 0.18), V(0.32, 0.22, 0.18)], 0.055, lit());
    return { rot: [-0.18, 0.5, 0.04], fill: 0.8 };
  },
  // a loop that never ends, with a light going round it
  loop(g) {
    const pts = [], a = 1.15, at = (t) => { const d = 1 + Math.sin(t) ** 2; return V(a * Math.cos(t) / d, a * Math.sin(t) * Math.cos(t) / d, 0.13 * Math.sin(t)); };
    for (let t = 0; t < Math.PI * 2; t += Math.PI / 60) pts.push(at(t));
    tube(g, pts, 0.14, obsidian(), true);
    const trail = []; for (let t = 0.3; t <= 1.02; t += 0.04) { const p = at(t); p.z += 0.155; trail.push(p); }
    tube(g, trail, 0.022, lit('#b78cff', 2.2));
    const bead = at(1.02); add(g, new THREE.SphereGeometry(0.07, 20, 14), lit('#ffffff', 3), [bead.x, bead.y, bead.z + 0.16]);
    return { rot: [-0.5, 0.36, 0.08], fill: 0.88 };
  },
};

// Draws one object into the canvas on a clear background, centred, `fill` of the shorter side.
window.drawBento = async (canvas, name, o = {}) => {
  const W = o.w ?? 1120, H = o.h ?? 896;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.autoClear = false; renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 100), group = new THREE.Group();
  const made = await SCENES[name](group, scene);
  group.rotation.set(...made.rot); scene.add(group);
  camera.position.set(0, 0, 8); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); scene.updateMatrixWorld(true);
  const bounds = () => { camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; const v = new THREE.Vector3();
    group.traverse((m) => { if (!m.isMesh) return; const p = m.geometry.attributes.position, st = Math.max(1, Math.floor(p.count / 4000));
      for (let i = 0; i < p.count; i += st) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } });
    return { x0, x1, y0, y1 }; };
  let b = bounds(); const fill = o.fill ?? made.fill ?? 0.8;
  camera.zoom = fill / Math.max((b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2); b = bounds();
  camera.setViewOffset(W, H, (b.x0 + b.x1) / 4 * W, -(b.y0 + b.y1) / 4 * H, W, H); camera.updateProjectionMatrix();
  const env = paneStudio(group, camera, { teal: 0.8, blue: 3, ...(made.studio || {}) });
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromEquirectangular(env).texture;
  new Glow(renderer, made.bloom ?? 0.4, W / H).render(scene, camera);
};
window.bentoNames = Object.keys(SCENES);
