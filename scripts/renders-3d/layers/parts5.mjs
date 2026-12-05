// The Relay page's window picker: the iPhone in Window view with an empty middle (base), and one clear layer per Mac window
// (the window and its name chip). Also the "Reachable from anywhere" phone and the Mac's corner for the pairing picture.
import puppeteer from 'puppeteer'; import fs from 'node:fs'; import path from 'node:path';
import { renderPage } from './dc.mjs';
fs.mkdirSync('layers', { recursive: true });
const b = await puppeteer.launch({ headless: true });
const open = async () => { const file = path.resolve('parts/win-layers.html'); fs.writeFileSync(file, renderPage('StorePhoneSession', 390, 844, undefined, { state: 'plain' }));
  const pg = await b.newPage(); await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await pg.goto('file://' + file, { waitUntil: 'networkidle0' }); await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(() => { const [desktop, win] = document.querySelectorAll('.ps-seg span'); desktop.classList.remove('on'); win.classList.add('on');
    const pic = document.querySelector('.ps-pic'); Object.assign(pic.style, { top: '212px', height: '440px', background: 'transparent', overflow: 'visible' });
    const wrap = pic.firstElementChild; Object.assign(wrap.style, { width: '557px', height: '629px', transform: 'scale(0.7)' });
    const sm = wrap.querySelector('.sm'); Object.assign(sm.style, { width: '557px', height: '629px', background: 'none', overflow: 'visible' });
    sm.querySelectorAll('.sm-swoop,.sm-bar,.sm-dock').forEach((n) => n.remove()); });
  return pg; };
const WINDOWS = {
  preview: ['Lake.jpg · Preview', null],
  finder: ['Documents · Finder', null],
  notes: ['Field notes · Notes', `<div style="display:flex;flex:1;min-height:0;font-family:Geist,system-ui,sans-serif;color:#1d1d1f;background:#FBFAF6">
    <div style="width:132px;padding:16px 10px;background:#F0EEE6;font-size:13px;line-height:2.1;color:#5a5a55"><div style="font-size:10px;letter-spacing:.06em;color:#9a988c">ICLOUD</div><div>All notes</div><div style="margin:0 -4px;padding:0 4px;border-radius:6px;background:#E2DFD2;color:#1d1d1f">Field notes</div><div>Ideas</div><div>Personal</div></div>
    <div style="flex:1;padding:26px 28px"><div style="font-family:Georgia,serif;font-size:27px;line-height:1.15">A little further<br>from the everyday.</div>
      <div style="margin-top:14px;font-size:13.5px;line-height:1.5;color:#55554f">Three days, a small cabin, and time to take the long way home.</div>
      <div style="margin-top:20px;font-size:13.5px;font-weight:600">Before we go</div>
      ${['Book the cabin', 'Save the trail maps', 'Pack the camera', 'Find a place for lunch'].map((t, i) => `<div style="display:flex;align-items:center;gap:10px;margin-top:12px;font-size:13.5px;color:#3a3a36"><i style="width:15px;height:15px;border-radius:50%;box-sizing:border-box;${i < 2 ? 'background:#E3A63B' : 'border:1.5px solid #c9c6b8'}"></i>${t}</div>`).join('')}
      <div style="margin-top:22px;padding:12px 14px;border-left:3px solid #9DB58A;background:#E6EDD9;font-size:13px;line-height:1.5;color:#3d4a33">Leave Friday after lunch.<br>Take the road through the forest.</div></div></div>`],
  terminal: ['Development · Terminal', `<div style="flex:1;min-height:0;padding:20px 22px;background:#16181d;color:#c9d1d9;font-family:'Geist Mono',ui-monospace,Menlo,monospace;font-size:14px;line-height:1.75">
    <div style="color:#7d8590">~/projects/pane</div><div><span style="color:#7ee787">$</span> pnpm start</div><div style="color:#7d8590">env: load .env</div><div>Starting Metro Bundler</div>
    <div style="margin-top:10px"><span style="color:#7ee787">✓</span> Ready in 420 ms</div><div>Local: <span style="color:#79c0ff">http://localhost:8081</span></div>
    <div style="margin-top:10px"><span style="color:#7ee787">$</span> pnpm typecheck</div><div><span style="color:#7ee787">✓</span> No errors</div><div style="margin-top:10px"><span style="color:#7ee787">$</span> <span style="display:inline-block;width:9px;height:17px;vertical-align:-3px;background:#c9d1d9"></span></div></div>`],
};
{ const pg = await open();
  await pg.evaluate(() => { document.querySelector('.ps-pic').style.visibility = 'hidden'; document.querySelector('.ps-chip').style.visibility = 'hidden'; });
  await pg.screenshot({ path: 'layers/win-base.png' }); await pg.close(); }
for (const [name, [label, body]] of Object.entries(WINDOWS)) {
  const pg = await open();
  await pg.evaluate((name, label, body) => {
    const sm = document.querySelector('.ps-pic .sm'), [lake, finder] = sm.querySelectorAll('.sm-win');
    const full = { left: '0', top: '0', width: '100%', height: '100%', borderRadius: '0', boxShadow: '0 0 0 0.5px rgba(0,0,0,0.2), 0 30px 50px -24px rgba(8,10,40,0.45)' };
    let win = lake;
    if (name === 'finder') { lake.remove(); win = finder; } else finder.remove();
    Object.assign(win.style, full);
    if (body) { const bar = win.querySelector('.sm-tool'); bar.lastChild.textContent = label.split(' · ')[0]; [...win.children].forEach((c) => { if (c !== bar) c.remove(); });
      win.style.background = name === 'terminal' ? '#16181d' : '#FBFAF6'; if (name === 'terminal') Object.assign(bar.style, { background: '#22252c', color: '#c9d1d9', borderColor: '#000' });
      win.insertAdjacentHTML('beforeend', body); }
    const chip = document.querySelector('.ps-chip');
    chip.innerHTML = '<svg width="17" height="15" viewBox="0 0 17 15" fill="none" stroke="#0E0F12" stroke-width="1.5" stroke-linecap="round"><rect x="1" y="1.5" width="15" height="12" rx="2.5"></rect><path d="M1 5.5h15"></path></svg>' + label;
    document.documentElement.style.background = 'transparent'; document.body.style.background = 'transparent';
    document.body.style.visibility = 'hidden'; for (const el of [document.querySelector('.ps-pic'), chip]) el.style.visibility = 'visible';
  }, name, label, body);
  await pg.screenshot({ path: `layers/win-${name}.png`, omitBackground: true }); await pg.close(); console.log(name);
}
await b.close();
