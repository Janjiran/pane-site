import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { paneZ, obsidian, paneStudio } from '/pt/lib.js';
const GLYPHS = {
  command: ['M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3'],
  option: ['M3 5h6l6 14h6', 'M14 5h7'],
  control: ['M18 14l-6-6-6 6'],
  shift: ['M9 19v-6H5l7-8 7 8h-4v6H9z'],
};
export default function ({ THREE, scene, camera, paneGeometry, q }) {
  const P = (k, d) => +(q.get(k) ?? d);
  const size = 1, depth = 0.34, e1 = 0.62, e2 = 0.42, gap = 0.16;
  const geo = paneGeometry(size, depth, e1, e2);
  const dark = obsidian();
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0x8e8f9a, roughness: 0.32, metalness: 0, ior: 1.5 });
  const ink = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.35 });
  const lit = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#eef0ff'), emissiveIntensity: P('leg', 2.2) });
  const loader = new SVGLoader(), group = new THREE.Group(), names = ['command', 'option', 'control', 'shift'];
  names.forEach((name, i) => {
    const key = new THREE.Group(), held = i === 0;
    key.add(new THREE.Mesh(geo, held ? pearl : dark));
    const sc = 0.019, r = 0.021;
    for (const d of GLYPHS[name]) {
      const data = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`);
      for (const sp of data.paths[0].subPaths) {
        const closed = /z\s*$/i.test(d);
        const pts = sp.getPoints(48).map(p => { const x = (p.x - 12) * sc, y = -(p.y - 12) * sc; return new THREE.Vector3(x, y, paneZ(x, y, size, depth, e1, e2) + r * 0.25); });
        if (closed) pts.pop();
        const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal', 0.5);
        key.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 400, r, 12, closed), held ? ink : lit));
        if (!closed) for (const e of [pts[0], pts[pts.length - 1]]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), held ? ink : lit); cap.position.copy(e); key.add(cap); }
      }
    }
    key.position.set((i - 1.5) * (size + gap), 0, held ? -0.12 : 0);
    group.add(key);
  });
  group.rotation.set(P('rx', -0.62), P('ry', 0.42), P('rz', 0.1));
  scene.add(group);
  camera.fov = 24; camera.updateProjectionMatrix();
  camera.position.set(0, 0, P('cz', 8)); camera.lookAt(0, 0, 0);
  scene.environment = paneStudio(group, camera, { white: 34, extra: [{ dir: [-0.2, 0.7, 1], w: 1.3, h: 1.3, soft: 1, color: '#ffffff', power: 0.9 }] });
}
