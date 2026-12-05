// The three live scenes. Each one builds its objects once and returns `update(f)`, which poses them for
// a frame. `f` carries: t (seconds), amp (0..1, the idle motion fading in), k(rate) (how far to move
// toward a target this frame), px/py (pointer on the canvas, -1..1, y up), near (0..1, how much the
// pointer counts: 0 on touch screens), s (0..1, how far the picture has scrolled through the window),
// s0 (s on the first frame) and aspect.
// The first frame (t = 0, amp = 0) is the still image, so the swap from the image to the canvas is not seen.
import * as THREE from 'three';
import { paneGeometry, paneZ, obsidian, paneStudio, slabGeometry, device, loadTexture } from './lib.js';
import GLYPHS from './glyphs.json';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const _v = new THREE.Vector3();
// how close the pointer is to an object, 1 on it, 0 far away
function pointerOn(obj, camera, f, reach) {
  obj.getWorldPosition(_v).project(camera);
  const dx = (_v.x - f.px) * f.aspect, dy = _v.y - f.py;
  return f.near * Math.exp(-(dx * dx + dy * dy) / reach);
}

// The mark: four pillows. Each one drifts toward the viewer and back, the group leans to the pointer,
// and the pillow under the pointer comes forward.
function makeLogo({ scene, camera }) {
  const size = 1, gap = 0.17, geo = paneGeometry(size, 0.44, 0.62, 0.42), mat = obsidian();
  // at rest the tiles face the viewer, like the app icon; they tilt only with the pointer, the scroll and the drift
  const group = new THREE.Group(), rest = [0, 0, 0];
  const tiles = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, y], i) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x * (size + gap) / 2, y * (size + gap) / 2, 0);
    m.userData = { z: m.position.z, push: 0 };
    group.add(m); return m;
  });
  group.rotation.set(...rest); group.scale.setScalar(0.9); scene.add(group);
  camera.fov = 26; camera.position.set(0, 0, 6.4); camera.lookAt(0, 0, 0);
  let rx = 0, ry = 0;
  return {
    // little blue: four blue tiles read as the Windows logo
    env: paneStudio(group, camera, { teal: 0.8, blue: 3 }),
    update(f) {
      rx += (-f.py * 0.045 * f.near + (f.s - f.s0) * 0.14 - rx) * f.k(3);
      ry += (f.px * 0.07 * f.near - ry) * f.k(3);
      group.rotation.set(rest[0] + rx + f.amp * 0.02 * Math.sin(f.t * 0.5), rest[1] + ry + f.amp * 0.035 * Math.sin(f.t * 0.37), rest[2]);
      tiles.forEach((m, i) => {
        const u = m.userData;
        u.push += (pointerOn(m, camera, f, 0.14) - u.push) * f.k(5);
        m.position.z = u.z + f.amp * 0.13 * Math.sin(f.t * 1.05 + i * 1.9) + u.push * 0.36;
        m.rotation.x = f.amp * 0.045 * Math.sin(f.t * 0.8 + i * 1.3);
        m.rotation.y = f.amp * 0.045 * Math.cos(f.t * 0.7 + i * 2.3);
      });
    },
  };
}

// The modifier keys. A held key is white with a dark legend, like the dock in the app. The held key
// walks from ⌘ to ⇧ as the row scrolls up the window, and the key under the pointer goes down too.
function makeKeys({ scene, camera }) {
  const size = 1, depth = 0.34, e1 = 0.62, e2 = 0.42, gap = 0.16, geo = paneGeometry(size, depth, e1, e2);
  const DARK = new THREE.Color(0x060608), PEARL = new THREE.Color(0x8e8f9a), group = new THREE.Group();
  const keys = ['command', 'option', 'control', 'shift'].map((name, i) => {
    const body = new THREE.MeshPhysicalMaterial({ color: DARK.clone(), roughness: 0.1, metalness: 0, ior: 1.6 });
    const legend = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.35, emissive: new THREE.Color('#eef0ff'), emissiveIntensity: 2.2 });
    const key = new THREE.Group(), sc = 0.019, r = 0.021;
    key.add(new THREE.Mesh(geo, body));
    for (const g of GLYPHS[name]) {
      const pts = [];
      for (let j = 0; j < g.p.length; j += 2) { const x = g.p[j] * sc, y = g.p[j + 1] * sc; pts.push(new THREE.Vector3(x, y, paneZ(x, y, size, depth, e1, e2) + r * 0.25)); }
      const curve = new THREE.CatmullRomCurve3(pts, !!g.c, 'centripetal', 0.5);
      key.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(48, pts.length * 3), r, 10, !!g.c), legend));
      if (!g.c) for (const e of [pts[0], pts[pts.length - 1]]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), legend); cap.position.copy(e); key.add(cap); }
    }
    key.position.set((i - 1.5) * (size + gap), 0, 0);
    key.userData = { body, legend, p: i === 0 ? 1 : 0 };
    group.add(key); return key;
  });
  group.rotation.set(-0.62, 0.42, 0.1); scene.add(group);
  camera.fov = 24; camera.position.set(0, 0, 8); camera.lookAt(0, 0, 0);
  const pose = (key) => {
    const u = key.userData, p = ease(u.p);
    key.position.z = -0.12 * p;
    u.body.color.copy(DARK).lerp(PEARL, p); u.body.roughness = 0.1 + 0.22 * p;
    u.legend.emissiveIntensity = 2.2 * (1 - p);
  };
  keys.forEach(pose);
  return {
    env: paneStudio(group, camera, { white: 30, whiteAt: [-0.36, 0.36], whiteSize: [0.2, 0.1], extra: [{ dir: [-0.2, 0.7, 1], w: 1.3, h: 1.3, soft: 1, color: '#ffffff', power: 0.9 }] }),
    update(f) {
      // each key is held for a while, then hands over to the next one
      const x = clamp((f.s - 0.34) / 0.36) * 3, at = Math.min(Math.floor(x), 2), head = at + ease((x - at - 0.25) / 0.5);
      group.position.y = f.amp * 0.03 * Math.sin(f.t * 0.8);
      keys.forEach((key, i) => {
        const u = key.userData, want = Math.max(clamp(1 - Math.abs(head - i)), clamp(pointerOn(key, camera, f, 0.012) * 1.6));
        u.p += (want - u.p) * f.k(10);
        pose(key);
      });
    },
  };
}

// the laptop's keyboard, drawn once: rows of dark keys
function keyboardTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400;
  const g = c.getContext('2d'); g.fillStyle = '#050507'; g.fillRect(0, 0, 1024, 400); g.fillStyle = '#1b1b22';
  const rows = [14, 14, 14, 13, 12, 9], pad = 8;
  rows.forEach((n, r) => {
    const h = (400 - pad) / rows.length - pad, y = pad + r * (h + pad);
    let x = pad;
    for (let i = 0; i < n; i++) {
      let w = (1024 - pad) / 14 - pad;
      if (n < 14 && (i === 0 || i === n - 1)) w += ((14 - n) * (w + pad)) / 2;      // wider keys at the ends
      if (r === 5 && i === 4) w = w * 5 + pad * 4;                                    // the space bar
      g.beginPath(); g.roundRect(x, y, w, h, 9); g.fill(); x += w + pad;
    }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Pane Relay: the Mac at home and the iPhone away show the same screen. A line of light joins them
// through a small pane (the relay), and the picture travels along it.
async function makeRelay({ scene, camera }) {
  const [desk, session] = await Promise.all([loadTexture('/img/mac-desktop.webp'), loadTexture('/img/phone-desktop.webp')]);
  const group = new THREE.Group(), rest = [0.3, 0.26, 0.02];
  const shell = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0f, roughness: 0.42, metalness: 0, ior: 1.5, envMapIntensity: 0.55 });
  // the Mac: a laptop with the lid open
  const W = 2.7, H = 1.76, mac = new THREE.Group(), lid = new THREE.Group();
  const screen = device(desk, W, H, { depth: 0.045, corner: 0.09, bezel: 0.05, glow: 0.9, flat: true });
  screen.position.y = H / 2; lid.add(screen); lid.rotation.x = -0.22;
  const base = new THREE.Mesh(slabGeometry(W, H, 0.07, 0.09, 0.03), shell);
  base.rotation.x = -Math.PI / 2; base.position.set(0, -0.04, H / 2 - 0.01);
  const flat = (w, h, y, z, material) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.rotation.x = -Math.PI / 2; m.position.set(0, y, z); return m; };
  const keyboard = flat(W * 0.86, H * 0.44, -0.004, H * 0.31, new THREE.MeshStandardMaterial({ map: keyboardTexture(), roughness: 0.6, metalness: 0, envMapIntensity: 0.5 }));
  const trackpad = flat(W * 0.34, H * 0.3, -0.004, H * 0.76, new THREE.MeshStandardMaterial({ color: 0x121217, roughness: 0.5, envMapIntensity: 0.6 }));
  mac.add(lid, base, keyboard, trackpad); mac.position.set(-1.2, -0.75, -0.9); mac.rotation.y = 0.1;
  // the iPhone
  const phone = device(session, 2.16, 1.0, { corner: 0.15, glow: 0.9, flat: true });
  // the screens keep their own colours: they give the glow pass very little of their light, or the glow washes them out
  const lit = [screen.children[1].material, phone.children[1].material];
  scene.userData.glow = (on) => { for (const m of lit) m.color.setScalar(on ? 0.035 : 0.95); };
  phone.scale.setScalar(0.86); phone.position.set(1.55, -0.3, 1.0); phone.rotation.set(-0.3, -0.3, -0.04);
  // the line between them, and the relay on it
  const a = new THREE.Vector3(-1.2, 1.05, -1.3), b = new THREE.Vector3(1.55, 0.25, 0.85), mid = new THREE.Vector3(0.35, 3.0, -0.2);
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.01, 8, false), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#b9a8ff'), emissiveIntensity: 0.6 }));
  const relay = new THREE.Mesh(paneGeometry(0.46, 0.22, 0.62, 0.42, 96, 48), obsidian());
  relay.position.copy(curve.getPoint(0.5));
  const glow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 6 });
  const back = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#e060ff'), emissiveIntensity: 5 });
  // the screen goes out to the phone, the taps come back
  const pulses = [[0.16, 1, glow, 0.052], [0.66, 1, glow, 0.052], [0.4, -1, back, 0.038]].map(([at, dir, m, r]) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); p.userData = { at, dir }; group.add(p); return p;
  });
  group.add(mac, phone, line, relay); group.rotation.set(...rest); scene.add(group);
  camera.fov = 24; camera.position.set(0, 0, 11.4); camera.lookAt(0.2, 0.2, 0);
  let rx = 0, ry = 0; const py0 = phone.position.y;
  const place = (t) => pulses.forEach((p) => {
    const u = (((p.userData.at + p.userData.dir * t * 0.11) % 1) + 1) % 1;
    p.position.copy(curve.getPoint(u)); p.scale.setScalar(0.25 + 0.75 * Math.sin(Math.PI * u));
  });
  place(0);
  return {
    env: paneStudio(group, camera, { white: 5, magenta: 16, blue: 6, teal: 1.5, rimT: 2.2, rimL: 6 }),
    update(f) {
      rx += (-f.py * 0.05 * f.near - rx) * f.k(3); ry += (f.px * 0.09 * f.near - ry) * f.k(3);
      group.rotation.set(rest[0] + rx, rest[1] + ry + f.amp * 0.02 * Math.sin(f.t * 0.4), rest[2]);
      phone.position.y = py0 + f.amp * 0.045 * Math.sin(f.t * 0.9);
      relay.rotation.set(f.amp * 0.25 * Math.sin(f.t * 0.6), f.amp * 0.5 * Math.sin(f.t * 0.45), 0);
      place(f.t);
    },
  };
}

export const scenes = {
  logo: { make: makeLogo, bloom: 0.5 },
  keys: { make: makeKeys, bloom: 0.35 },
  relay: { make: makeRelay, bloom: 0.3 },
};
