// usage: node render.mjs <scene> <out.png> <w> <h> [scale=2] [transparent=0]
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const [,, scene, out, w = '1440', h = '900', scale = '2', transparent = '0'] = process.argv;
const root = path.resolve('.');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r));
const port = server.address().port;
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 900000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('console', m => console.log('[page]', m.text()));
page.on('pageerror', e => console.log('[err]', e.message));
await page.setViewport({ width: +w, height: +h, deviceScaleFactor: +scale });
await page.goto(`http://127.0.0.1:${port}/${process.env.PAGE || "stage.html"}?scene=${scene}&t=${transparent}&spp=${process.env.SPP || 200}&${process.env.Q || ""}`, { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__ready === true', { timeout: 900000 });
await page.screenshot(out.endsWith('.webp') ? { path: out, type: 'webp', quality: 90 } : { path: out, omitBackground: transparent === '1' });
await browser.close(); server.close();
