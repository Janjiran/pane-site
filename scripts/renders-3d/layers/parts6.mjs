// The "Reachable from anywhere" phone with its shadow baked in.
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import path from 'node:path';
const b = await puppeteer.launch({ headless: true }); const pg = await b.newPage(); const tmp = path.resolve('layers/_s.html'), w = 600, pad = 110;
fs.writeFileSync(tmp, `<!doctype html><body style="margin:0;background:transparent;position:relative"><img id="i" src="${path.resolve('parts/phone-relay.png')}" style="position:absolute;left:${pad}px;top:${pad}px;width:${w}px;filter:drop-shadow(0 50px 70px rgba(0,0,0,.6))">`);
await pg.setViewport({ width: 400, height: 400, deviceScaleFactor: 1 }); await pg.goto('file://' + tmp, { waitUntil: 'networkidle0' });
const h = Math.round(await pg.evaluate(() => document.getElementById('i').getBoundingClientRect().height));
await pg.setViewport({ width: w + pad * 2, height: h + pad * 2, deviceScaleFactor: 1 }); await new Promise((r) => setTimeout(r, 300));
await pg.screenshot({ path: 'layers/phone-relay.png', omitBackground: true }); console.log(w + pad * 2, h + pad * 2); await b.close();
