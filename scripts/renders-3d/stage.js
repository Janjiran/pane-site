import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { studioEnv, paneGeometry } from '/pt/lib.js';
const q = new URLSearchParams(location.search);
const SPP = +(q.get('spp') || 200);
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(26, innerWidth / innerHeight, 0.1, 100);
const mod = await import(`/pt/scenes/${q.get('scene') || 'logo'}.js`);
await mod.default({ THREE, scene, camera, renderer, studioEnv, paneGeometry, q });
const pt = new WebGLPathTracer(renderer);
pt.bounces = 12; pt.transmissiveBounces = 12; pt.filterGlossyFactor = 0.4; pt.dynamicLowRes = false; pt.fadeDuration = 0; pt.minSamples = 1; pt.renderDelay = 0; { const n = Math.max(2, Math.ceil(Math.sqrt(renderer.domElement.width * renderer.domElement.height / 300000))); pt.tiles.set(n, n); }
pt.textureSize.set(2048, 2048);
pt.setScene(scene, camera);
const t0 = performance.now();
function finish() {
  // bloom: the render plus two blurred copies of itself, added on top
  const bloom = +(q.get('bloom') ?? 0.5), src = renderer.domElement;
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.style.cssText = 'display:block;width:100vw;height:100vh';
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  if (bloom > 0) { const px = src.width / 1000; g.globalCompositeOperation = 'lighter'; g.globalAlpha = bloom; g.filter = `blur(${10 * px}px)`; g.drawImage(src, 0, 0); g.globalAlpha = bloom * 0.7; g.filter = `blur(${44 * px}px)`; g.drawImage(src, 0, 0); }
  src.replaceWith(c); console.log('done', pt.samples, Math.round(performance.now() - t0) + 'ms'); window.__ready = true;
}
function tick() { pt.renderSample(); if (pt.samples >= SPP) return finish(); setTimeout(tick, 0); }
tick();
