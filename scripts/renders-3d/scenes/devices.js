import { device, loadTexture, paneStudio } from '/pt/lib.js';
export default async function ({ THREE, scene, camera, q }) {
  const P = (k, d) => +(q.get(k) ?? d), layout = q.get('layout') || 'pair';
  const T = (n) => loadTexture(`/assets/${n}.webp`);
  const group = new THREE.Group();
  let rot = [-0.38, 0.5, 0.07], cz = 7.6, studio = { white: 16, magenta: 22, blue: 7, teal: 1.5 };
  if (layout === 'pair') {
    const land = device(await T('session'), 2.16, 1.0, { corner: 0.15 }); land.position.set(-0.35, -0.42, 0.55);
    const port = device(await T('home'), 1.0, 2.16, { corner: 0.15, glow: 0.42 }); port.position.set(1.05, 0.2, -0.35);
    group.add(land, port);
  } else if (layout === 'two') {
    const a = device(await T('window'), 1.0, 2.17, { corner: 0.15, glow: 0.42 }); a.position.set(-0.62, 0.12, 0.25);
    const b = device(await T('workspace'), 1.0, 2.17, { corner: 0.15, glow: 0.42 }); b.position.set(0.62, -0.12, -0.25);
    group.add(a, b); rot = [-0.3, 0.46, 0.06]; cz = 8.2;
  } else if (layout === 'pad') {
    const pad = device(await T('pad-home'), 3.0, 2.1, { corner: 0.13, bezel: 0.05, depth: 0.07, glow: 0.42 });
    group.add(pad); rot = [-0.5, 0.36, 0.08]; cz = 9;
  } else if (layout === 'session') {
    const land = device(await T('session'), 2.16, 1.0, { corner: 0.15 }); group.add(land); rot = [-0.5, 0.42, 0.08]; cz = 6.6;
  }
  group.rotation.set(P('rx', rot[0]), P('ry', rot[1]), P('rz', rot[2]));
  scene.add(group);
  camera.fov = 24; camera.updateProjectionMatrix();
  camera.position.set(0, 0, P('cz', cz)); camera.lookAt(0, 0, 0);
  scene.environment = paneStudio(group, camera, studio);
}
