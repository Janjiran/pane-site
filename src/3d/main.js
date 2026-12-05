// Turns the still 3D pictures on the page into live ones. An <img data-live="logo"> keeps its place in
// the layout; a canvas is laid exactly over it and the image fades out once the first frame is drawn.
// If anything fails (no WebGL, lost context) the image simply stays. Built into /js/pane3d.js by
// scripts/build-3d.sh; the pages load it after the page itself, and not at all with reduced motion.
import * as THREE from 'three';
import { scenes } from './scenes.js';

const VERT = 'precision highp float; attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const quad = (fragmentShader, uniforms, extra) => new THREE.RawShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

// The glow around bright parts. A small copy of the frame is tone mapped, blurred twice (tight and wide)
// and added on top of the sharp frame.
class Glow {
  constructor(renderer, strength) {
    this.renderer = renderer;
    const small = (type) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.a = [small(THREE.UnsignedByteType), small(THREE.UnsignedByteType)];
    this.b = [small(THREE.UnsignedByteType), small(THREE.UnsignedByteType)];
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
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.mesh.frustumCulled = false;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  // the tight blur is 1% of the width and the wide one 4.4%, as in the stills; each runs at a size where that is about 3 texels
  size(aspect) {
    const wa = 288, ha = Math.round(wa / aspect), wb = 72, hb = Math.round(wb / aspect);
    this.hdr.setSize(wa * 2, ha * 2); this.a.forEach((t) => t.setSize(wa, ha)); this.b.forEach((t) => t.setSize(wb, hb));
    this.wa = wa; this.ha = ha; this.wb = wb; this.hb = hb;
  }
  pass(material, target) { this.mesh.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.mesh, this.camera); }
  render(scene, camera) {
    const r = this.renderer, { tone, blur, add, a, b } = this;
    // a scene may dim what should not glow much (a readable screen) for this pass only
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

// ?live=t:2,s:0.5,px:0.3,py:-0.2 holds a scene still in that state, for screenshots
const held = (() => {
  const m = /[?&]live=([^&]*)/.exec(location.search); if (!m) return null;
  const o = {}; for (const part of decodeURIComponent(m[1]).split(',')) { const [k, v] = part.split(':'); if (k) o[k] = +v; }
  return o;
})();
const pointer = { x: 0, y: 0, seen: 0 };
const hover = matchMedia('(hover: hover)').matches;
if (hover) {
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = 1; } }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.seen = 0; });
}

const all = [];
class Live {
  constructor(img, def) { this.img = img; this.def = def; this.t = 0; this.near = 0; this.visible = false; this.s0 = null; }
  async start() {
    const img = this.img, canvas = this.canvas = document.createElement('canvas');
    canvas.className = 'live3d'; canvas.setAttribute('aria-hidden', 'true');
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    this.aspect = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : img.width / img.height;
    this.camera.aspect = this.aspect;
    const made = await this.def.make({ scene: this.scene, camera: this.camera });
    this.camera.updateProjectionMatrix();
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromEquirectangular(made.env).texture; made.env.dispose(); pmrem.dispose();
    this.update = made.update;
    this.glow = new Glow(renderer, this.def.bloom); this.glow.size(this.aspect);
    canvas.addEventListener('webglcontextlost', () => this.stop());
    img.after(canvas); this.layout();
    new ResizeObserver(() => this.layout()).observe(img);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }, { rootMargin: '80px' }).observe(canvas);
    this.frame(0); this.visible = true;
    img.classList.add('live-on'); all.push(this);
  }
  stop() { const i = all.indexOf(this); if (i >= 0) all.splice(i, 1); this.img.classList.remove('live-on'); this.canvas.remove(); }
  // the canvas takes the image's box, so the page's own CSS keeps deciding where the picture sits
  layout() {
    const img = this.img, w = img.offsetWidth, h = img.offsetHeight; if (!w || !h) return;
    Object.assign(this.canvas.style, { left: img.offsetLeft + 'px', top: img.offsetTop + 'px', width: w + 'px', height: h + 'px' });
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (w * h)));
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    if (this.update) this.frame(0);
  }
  frame(dt) {
    const rect = this.canvas.getBoundingClientRect(), vh = innerHeight;
    let s = Math.min(1, Math.max(0, (vh - rect.top) / (vh + rect.height)));
    let px = 0, py = 0, want = 0;
    if (pointer.seen && rect.width) {
      px = ((pointer.x - rect.left) / rect.width) * 2 - 1; py = 1 - ((pointer.y - rect.top) / rect.height) * 2;
      want = Math.abs(px) < 1.6 && Math.abs(py) < 1.6 ? 1 : 0;      // only while the pointer is on or beside the picture
      px = Math.max(-1.3, Math.min(1.3, px)); py = Math.max(-1.3, Math.min(1.3, py));
    }
    this.t += dt;
    let amp = Math.min(1, this.t / 1.4); amp = amp * amp * (3 - 2 * amp);
    this.near += (want - this.near) * (1 - Math.exp(-4 * dt));
    let t = this.t, near = this.near;
    if (held) { t = held.t ?? 0; amp = held.amp ?? 1; if (held.s != null) s = held.s; if (held.px != null) { px = held.px; py = held.py ?? 0; near = 1; } else near = 0; dt = 100; }
    if (this.s0 == null) this.s0 = held ? (held.s0 ?? s) : s;
    this.update({ t, amp, px, py, near, s, s0: this.s0, aspect: this.aspect, k: (rate) => 1 - Math.exp(-rate * dt) });
    this.glow.render(this.scene, this.camera);
  }
}

let last = 0;
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (!document.hidden) for (const live of all) if (live.visible) live.frame(held ? 0 : dt);
  if (!held) requestAnimationFrame(tick);
}

const waiting = [...document.querySelectorAll('img[data-live]')].filter((img) => scenes[img.dataset.live]);
// build a scene only when its picture comes near the window, and one at a time
const near = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    near.unobserve(e.target);
    const img = e.target, begin = () => new Live(img, scenes[img.dataset.live]).start().then(() => { window.__live = (window.__live || 0) + 1; if (held) for (const l of all) l.frame(0); }, (err) => console.warn('pane3d', err));
    img.complete ? begin() : img.addEventListener('load', begin, { once: true });
  }
}, { rootMargin: held ? '100000px' : '500px' });
waiting.forEach((img) => near.observe(img));
requestAnimationFrame(tick);
