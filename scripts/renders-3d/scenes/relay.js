import { obsidian, paneStudio } from '/pt/lib.js';
// one pane at home, one pane away, a thread of light between them through a bead: the relay
export default function ({ THREE, scene, camera, paneGeometry, q }) {
  const P = (k, d) => +(q.get(k) ?? d);
  const group = new THREE.Group(), dark = obsidian();
  const home = new THREE.Mesh(paneGeometry(1.25, 0.5, 0.62, 0.42), dark); home.position.set(-2.1, -0.25, 0);
  const away = new THREE.Mesh(paneGeometry(0.86, 0.36, 0.62, 0.42), dark); away.position.set(2.2, 0.35, 0.3);
  const a = new THREE.Vector3(-1.5, 0.05, 0.28), b = new THREE.Vector3(1.85, 0.5, 0.5), mid = new THREE.Vector3(0.1, 1.25, 0.6);
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const light = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#e9dcff'), emissiveIntensity: 5 });
  const thread = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, 0.018, 12, false), light);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 64, 32), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transmission: 1, ior: 1.5, thickness: 1 }));
  bead.position.copy(curve.getPoint(0.5));
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 32, 16), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color('#e060ff'), emissiveIntensity: 14 }));
  core.position.copy(bead.position);
  group.add(home, away, thread, bead, core);
  group.rotation.set(P('rx', -0.34), P('ry', 0.34), P('rz', 0.03));
  scene.add(group);
  camera.fov = 24; camera.updateProjectionMatrix();
  camera.position.set(0, 0, P('cz', 12)); camera.lookAt(0, 0.25, 0);
  scene.environment = paneStudio(group, camera, {});
}
