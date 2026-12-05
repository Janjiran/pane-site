// Splits the iPad session from the store artboard into layers: the Mac's picture (two displays) and Pane's own
// controls on a clear background. Also the phones with their shadows baked in.
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import path from 'node:path';
import { renderPage } from './dc.mjs';
fs.mkdirSync('layers', { recursive: true });
const b = await puppeteer.launch({ headless: true });
const file = path.resolve('parts/pad-layers.html');
fs.writeFileSync(file, renderPage('StorePadShot', 2752, 2064, undefined, { kind: 'keys' }));
const open = async () => { const pg = await b.newPage(); await pg.setViewport({ width: 2752, height: 2064, deviceScaleFactor: 1 });
  await pg.goto('file://' + file, { waitUntil: 'networkidle0' }); await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(() => { const pad = document.querySelector('div[style*="width: 2008px"]'); pad.id = 'pad'; pad.firstElementChild.id = 'scr';
    document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent';
    for (let n = pad; n.parentElement; n = n.parentElement) { if (n !== pad) n.style.background = 'transparent';
      for (const sib of n.parentElement.children) if (sib !== n && !['STYLE', 'LINK', 'SCRIPT'].includes(sib.tagName)) sib.style.visibility = 'hidden'; } });
  return pg; };
// 1 and 2: the Mac's picture alone
for (const which of [1, 2]) {
  const pg = await open();
  await pg.evaluate((which) => { const scr = document.getElementById('scr'); scr.style.borderRadius = '0';
    for (const c of scr.children) if (!c.classList.contains('sp-mac')) c.style.visibility = 'hidden';
    if (which === 2) { const wins = scr.querySelectorAll('.sm-win'); wins[1].style.display = 'none';
      Object.assign(wins[0].style, { left: '20%', top: '15%', width: '60%', height: '62%' });
      const sw = scr.querySelector('.sm-swoop'); if (sw) sw.style.transform = (sw.style.transform || '') + ' scaleX(-1)';
      scr.querySelector('.sm').style.filter = 'hue-rotate(-38deg) saturate(1.05)';
      const bar = scr.querySelector('.sm-bar b'); if (bar) bar.textContent = 'Preview'; } }, which);
  await (await pg.$('#scr')).screenshot({ path: `layers/desk-${which}.png` }); await pg.close();
}
// 3: Pane's controls over a clear screen
{ const pg = await open();
  await pg.evaluate(() => { const scr = document.getElementById('scr'), pad = document.getElementById('pad'); scr.style.background = 'transparent'; scr.style.borderRadius = '0';
    pad.style.background = 'transparent'; pad.style.boxShadow = 'none'; scr.querySelector('.sp-mac').style.visibility = 'hidden'; });
  await (await pg.$('#scr')).screenshot({ path: 'layers/chrome.png', omitBackground: true });
  console.log(await pg.evaluate(() => [...document.getElementById('scr').children].map((c) => { const r = c.getBoundingClientRect(), s = document.getElementById('scr').getBoundingClientRect(); return [c.className || c.tagName, Math.round(r.left - s.left), Math.round(r.top - s.top), Math.round(r.width), Math.round(r.height)].join(' '); })));
  await pg.close(); }
// phones with a baked shadow: pad is the clear margin round the device that holds the shadow
const shadow = async (src, out, w, pad, sh, extra = '') => { const pg = await b.newPage(); const h = Math.round(w * (await ratio(src)));
  await pg.setViewport({ width: w + pad * 2, height: h + pad * 2, deviceScaleFactor: 1 });
  await pg.setContent(`<body style="margin:0;background:transparent;position:relative"><img src="file://${path.resolve(src)}" style="position:absolute;left:${pad}px;top:${pad}px;width:${w}px;filter:${sh}">${extra}`);
  await new Promise((r) => setTimeout(r, 500)); await pg.screenshot({ path: out, omitBackground: true }); await pg.close(); console.log(out, w + pad * 2, h + pad * 2); };
const ratio = async (src) => { const pg = await b.newPage(); const r = await pg.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); return i.height / i.width; }, 'data:image/png;base64,' + fs.readFileSync(src).toString('base64')); await pg.close(); return r; };
await shadow('parts/phone-wide.png', 'layers/phone-wide.png', 1180, 120, 'drop-shadow(0 40px 60px rgba(0,0,0,.75))');
// the island of the Home phone is painted black, as in the old picture (the artboard leaves it open)
await shadow('parts/phone-home.png', 'layers/phone-home.png', 600, 110, 'drop-shadow(0 50px 70px rgba(0,0,0,.6))', '<i style="position:absolute;left:319.7px;top:143.4px;width:180.5px;height:52.4px;border-radius:99px;background:#000"></i>');
await shadow('parts/phone-keys.png', 'layers/phone-keys.png', 600, 110, 'drop-shadow(0 50px 70px rgba(0,0,0,.6))');
await b.close();
