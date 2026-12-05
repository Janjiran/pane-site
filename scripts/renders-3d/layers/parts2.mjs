// The two drawn screens for the Relay page: the iPhone's window view, and the top right corner of the Mac with Pane Relay open.
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import path from 'node:path';
import { renderPage } from './dc.mjs';
const b = await puppeteer.launch({ headless: true });
const open = async (name, w, h, props, scale, out) => {
  const file = path.resolve(`parts/${out}.html`);
  fs.writeFileSync(file, renderPage(name, w, h, undefined, props));
  const pg = await b.newPage(); await pg.setViewport({ width: w, height: h, deviceScaleFactor: scale });
  await pg.goto('file://' + file, { waitUntil: 'networkidle0' }); await pg.evaluate(() => document.fonts.ready);
  return pg;
};

// Window view, laid out like store/screenshots/captures/window.png: Window picked, one Mac window across the screen, its name in the chip.
{
  const pg = await open('StorePhoneSession', 390, 844, { state: 'plain' }, 2.4487, 'screen-window');
  await pg.evaluate(() => {
    const [desktop, win] = document.querySelectorAll('.ps-seg span'); desktop.classList.remove('on'); win.classList.add('on');
    const pic = document.querySelector('.ps-pic'); Object.assign(pic.style, { top: '212px', height: '440px', background: 'transparent', overflow: 'visible' });
    const wrap = pic.firstElementChild; Object.assign(wrap.style, { width: '557px', height: '629px', transform: 'scale(0.7)' });
    const sm = wrap.querySelector('.sm'); Object.assign(sm.style, { width: '557px', height: '629px', background: 'none', overflow: 'visible' });
    sm.querySelectorAll('.sm-swoop,.sm-bar,.sm-dock').forEach((n) => n.remove());
    const [lake, finder] = sm.querySelectorAll('.sm-win'); finder.remove();
    Object.assign(lake.style, { left: '0', top: '0', width: '100%', height: '100%', borderRadius: '0', boxShadow: '0 0 0 0.5px rgba(0,0,0,0.2), 0 30px 50px -24px rgba(8,10,40,0.45)' });
    const chip = document.querySelector('.ps-chip');
    chip.innerHTML = '<svg width="17" height="15" viewBox="0 0 17 15" fill="none" stroke="#0E0F12" stroke-width="1.5" stroke-linecap="round"><rect x="1" y="1.5" width="15" height="12" rx="2.5"></rect><path d="M1 5.5h15"></path></svg>Lake.jpg · Preview';
  });
  await pg.screenshot({ path: 'parts/screen-window.png' }); await pg.close(); console.log('screen-window');
}

// The Mac's screen, with Pane Relay's icon in the menu bar (StatusIcon in pane-agent: four 7pt tiles, 2pt apart, in an 18pt square).
{
  const pg = await open('StoreMac', 1000, 625, { w: '1000', h: '625', scene: 'finder' }, 2, 'screen-mac');
  const at = await pg.evaluate(() => {
    document.querySelectorAll('.sm-win')[1].remove();   // the Finder window would sit half under the fade on the left
    const battery = document.querySelector('.sm-bar .sm-grow').nextElementSibling;
    const icon = document.createElement('span');
    icon.style.cssText = 'display:flex;align-items:center;justify-content:center;width:30px;height:22px;margin-right:-6px;border-radius:5px;background:rgba(255,255,255,0.24)';
    icon.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="#fff"><rect x="1" y="1" width="7" height="7" rx="2.2"/><rect x="10" y="1" width="7" height="7" rx="2.2"/><rect x="1" y="10" width="7" height="7" rx="2.2"/><rect x="10" y="10" width="7" height="7" rx="2.2"/></svg>';
    battery.before(icon); const r = icon.getBoundingClientRect(); return { x: r.left + r.width / 2, bottom: 28 };
  });
  await pg.screenshot({ path: 'parts/screen-mac.png' }); await pg.close(); console.log('screen-mac', JSON.stringify(at));
}
await b.close();
