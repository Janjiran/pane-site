// Pulls single devices out of the store artboards as pictures with a clear background.
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import path from 'node:path';
import { renderPage } from './dc.mjs';
const jobs = [
  ['StorePadShot', 2752, 2064, { kind: 'keys' }, 'div[style*="width: 2008px"]', 'pad-keys'],
  ['StorePadShot', 2752, 2064, { kind: 'home' }, 'div[style*="width: 2008px"]', 'pad-home'],
  ['StorePadShot', 2752, 2064, { kind: 'fit' }, 'div[style*="width: 2008px"]', 'pad-fit'],
  ['StoreShot', 1320, 2868, { kind: 'keys' }, '.ss-phone', 'phone-keys'],
  ['StoreShot', 1320, 2868, { kind: 'home' }, '.ss-phone', 'phone-home'],
  ['StoreShot', 1320, 2868, { kind: 'relay' }, '.ss-phone', 'phone-relay'],
  ['StoreHero', 1320, 2868, {}, 'div[style*="width: 1240px"]', 'phone-wide'],
  ['StoreHero', 1320, 2868, {}, 'div[style*="width: 1120px"]', 'mac-lid'],
];
const only = process.argv[2];
const b = await puppeteer.launch({ headless: true });
for (const [name, w, h, props, sel, out] of jobs) {
  if (only && !out.startsWith(only)) continue;
  const file = path.resolve(`parts/${out}.html`);
  fs.writeFileSync(file, renderPage(name, w, h, undefined, props));
  const pg = await b.newPage(); await pg.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await pg.goto('file://' + file, { waitUntil: 'networkidle0' }); await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate((sel) => {
    const el = document.querySelector(sel);
    document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent';
    for (let n = el; n.parentElement; n = n.parentElement) {
      if (n !== el) n.style.background = 'transparent';
      for (const sib of n.parentElement.children) if (sib !== n && !['STYLE', 'LINK', 'SCRIPT'].includes(sib.tagName)) sib.style.visibility = 'hidden';
    }
    el.style.boxShadow = 'inset 0 0 0 2px #4b4e5c, inset 0 0 0 5px #17181d'; el.style.background = '#0b0c10';
  }, sel);
  const el = await pg.$(sel); await el.screenshot({ path: `parts/${out}.png`, omitBackground: true });
  const box = await el.boundingBox(); console.log(out, Math.round(box.width), Math.round(box.height));
  await pg.close();
}
await b.close();
