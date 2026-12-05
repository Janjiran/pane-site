// usage: node render-bento.mjs <out dir> [name ...]     Needs puppeteer and cwebp; run from anywhere.
// Draws the objects of bento.js as PNG files with a clear background and saves them as WebP too.
import puppeteer from 'puppeteer'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(here, '../../..'), [,, out = 'out', ...only] = process.argv;
fs.mkdirSync(out, { recursive: true });
const bundle = path.join(out, '_bento.bundle.js');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(here, 'bento.js'), '--bundle', '--format=iife', '--target=es2020', `--alias:three=${path.join(root, 'node_modules/three')}`, `--outfile=${bundle}`], { stdio: 'ignore' });
const types = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/_bento.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><body style="margin:0;background:transparent"><script src="/_bento.js"></script>'); return; }
  const p = u === '/_bento.js' ? path.resolve(bundle) : path.join(root, u);
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const b = await puppeteer.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage(); pg.on('pageerror', (e) => console.log('[err]', e.message)); pg.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
await pg.goto(`http://127.0.0.1:${server.address().port}/_bento.html`, { waitUntil: 'networkidle0' });
const SIZE = { displays: [1400, 1120], pinch: [1400, 800], router: [1100, 800], loop: [1100, 760] };
for (const name of await pg.evaluate(() => window.bentoNames)) {
  if (only.length && !only.includes(name)) continue;
  const [w, h] = SIZE[name] || [1000, 800];
  const url = await pg.evaluate(async (name, w, h) => { const c = document.createElement('canvas'); await window.drawBento(c, name, { w, h }); return c.toDataURL('image/png'); }, name, w, h);
  const png = path.join(out, `bento-${name}.png`); fs.writeFileSync(png, Buffer.from(url.split(',')[1], 'base64'));
  try { execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '92', '-m', '6', png, '-o', png.replace(/\.png$/, '.webp')]); } catch { console.log('cwebp not found: PNG only'); }
  console.log(name, w, h);
}
await b.close(); server.close();
