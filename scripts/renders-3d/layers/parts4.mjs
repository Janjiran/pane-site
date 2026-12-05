// The phones with their shadows baked in: pad is the clear margin round the device that holds the shadow.
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import path from 'node:path';
const b = await puppeteer.launch({ headless: true });
const shadow = async (src, out, w, pad, sh, extra = '') => { const pg = await b.newPage(); const tmp = path.resolve('layers/_s.html');
  fs.writeFileSync(tmp, `<!doctype html><body style="margin:0;background:transparent;position:relative"><img id="i" src="${path.resolve(src)}" style="position:absolute;left:${pad}px;top:${pad}px;width:${w}px;filter:${sh}">${extra}`);
  await pg.setViewport({ width: 400, height: 400, deviceScaleFactor: 1 }); await pg.goto('file://' + tmp, { waitUntil: 'networkidle0' });
  const h = Math.round(await pg.evaluate(() => document.getElementById('i').getBoundingClientRect().height));
  await pg.setViewport({ width: w + pad * 2, height: h + pad * 2, deviceScaleFactor: 1 }); await new Promise((r) => setTimeout(r, 300));
  await pg.screenshot({ path: out, omitBackground: true }); await pg.close(); console.log(out, w + pad * 2, h + pad * 2); };
await shadow('parts/phone-wide.png', 'layers/phone-wide.png', 1180, 120, 'drop-shadow(0 40px 60px rgba(0,0,0,.75))');
// the island of the Home phone is painted black, as in the old picture (the artboard leaves it open)
await shadow('parts/phone-home.png', 'layers/phone-home.png', 600, 110, 'drop-shadow(0 50px 70px rgba(0,0,0,.6))', '<i style="position:absolute;left:319.7px;top:143.4px;width:180.5px;height:52.4px;border-radius:99px;background:#000"></i>');
await shadow('parts/phone-keys.png', 'layers/phone-keys.png', 600, 110, 'drop-shadow(0 50px 70px rgba(0,0,0,.6))');
await b.close();
