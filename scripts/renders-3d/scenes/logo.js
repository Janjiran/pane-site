// lights are placed relative to what the pane faces mirror, so highlights land where the app icon has them
export function faceLights(THREE, group, camPos, defs) {
  group.updateMatrixWorld(true);
  const qn = group.getWorldQuaternion(new THREE.Quaternion());
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(qn), right = new THREE.Vector3(1, 0, 0).applyQuaternion(qn), up = new THREE.Vector3(0, 1, 0).applyQuaternion(qn);
  const v = camPos.clone().normalize();
  const R = n.clone().multiplyScalar(2 * n.dot(v)).sub(v).normalize();
  return defs.map(d => ({ ...d, dir: R.clone().addScaledVector(right, d.at[0]).addScaledVector(up, d.at[1]).toArray() }));
}
export default function ({ THREE, scene, camera, studioEnv, paneGeometry, q }) {
  const size = 1, gap = 0.17;
  const geo = paneGeometry(size, +(q.get('d') || 0.44), +(q.get('e1') || 0.62), +(q.get('e2') || 0.42));
  const mats = {
    gloss: new THREE.MeshPhysicalMaterial({ color: 0x060608, roughness: 0.1, metalness: 0, ior: 1.6 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transmission: 1, ior: 1.52, attenuationColor: new THREE.Color('#15151f'), attenuationDistance: 0.06, thickness: 1 }),
  };
  const mat = mats[q.get('m') || 'gloss'];
  const P = (k, d) => +(q.get(k) ?? d);
  const group = new THREE.Group(), st = P('st', 0.16);
  [[-1, 1, 0], [1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(([x, y, i]) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x * (size + gap) / 2, y * (size + gap) / 2, (i - 1.5) * st); group.add(m);
  });
  group.rotation.set(P('rx', -0.3), P('ry', 0.45), P('rz', 0.06));
  group.position.set(P('px', 0), P('py', 0), 0);
  scene.add(group);
  camera.fov = P('fov', 26); camera.updateProjectionMatrix();
  camera.position.set(0, 0, P('cz', 8.6)); camera.lookAt(0, 0, 0);
  scene.environment = studioEnv([
    ...faceLights(THREE, group, camera.position, [
      { at: [-0.2, 0.2], w: 0.29, h: 0.14, soft: 1, color: '#ffffff', power: P('kw', 40), roll: 0.12 },
      { at: [0.27, -0.3], w: 0.26, h: 0.2, soft: 1, color: '#e060ff', power: P('km', 40) },
      { at: [0.2, -0.2], w: 0.3, h: 0.25, soft: 1, color: '#2b5cff', power: P('kb', 11) },
      { at: [0.06, -0.06], w: 0.6, h: 0.5, soft: 1, color: '#1fbfa6', power: P('kt', 3) },
    ]),
    { dir: [-1, 0.15, -0.2], w: 0.3, h: 1.6, box: 1, soft: 0.8, color: '#dfe4ff', power: P('rl', 9) },
    { dir: [0.1, 1, -0.25], w: 1.6, h: 0.3, box: 1, soft: 0.8, color: '#ffffff', power: P('rt', 7) },
    { dir: [1, -0.4, -0.3], w: 0.3, h: 1.2, box: 1, soft: 0.8, color: '#b78cff', power: P('rr', 5) },
  ], [0.008, 0.008, 0.012]);
}
