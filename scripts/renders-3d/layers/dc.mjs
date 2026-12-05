#!/usr/bin/env node
// Renders the Store*.dc.html design artboards to App Store screenshot PNGs.
// Plain Node 22, no dependencies; needs Google Chrome (or Chromium) installed.
//   node store/screenshots/render.mjs            # every row of SHOTS
//   node store/screenshots/render.mjs StoreHero  # one artboard (prefix match)
//   node store/screenshots/render.mjs iphone-69  # one set, or one PNG (prefix match on the output path)
//
// How: a tiny static evaluator of the "Design Component" template format
// (holes {{a.b}}, <sc-for>, <sc-if>, <dc-import>), then headless Chrome
// screenshots the resulting standalone HTML at the exact store size.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const here = "/Users/honza/Documents/pane/store/screenshots";
const ART = path.resolve(here, '../../design/artboards');
const OUT = path.join(here, 'ios/en-US');
// CHROME_PATH: any Chrome binary, for a Mac without one installed (for example Chrome for Testing:
// `npx @puppeteer/browsers install chrome@stable --path <dir>` prints its path).
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find((file) => file && existsSync(file));


const SHOTS = [
  // The iPhone 6.9" and iPad 13" sets: captions.json lists each shot (its PNG, artboard, picture and caption).
  ...storeShots('iphone-6.9', 'iphone-69', 1320, 2868),
  ...storeShots('ipad-13', 'ipad-13', 2752, 2064),
  // App Store Connect creative assets, see store/marketing/README.md
  ['StoreHeader', '../../../marketing/header-universal/5244x2950.png', 5244, 2950],
  ['StoreHeaderWide', '../../../marketing/header-21x9/3840x1646.png', 3840, 1646],
  ['StoreSearch', '../../../marketing/search-results/3840x2560.png', 3840, 2560],
  // iPhone Duo screenshots: real simulator captures (store/marketing/captures/) framed by StoreDuoShot.
  // The outer files are that artboard scaled to cover 1398x2034 and centred (5th column = the
  // artboard's own size); the 6th column is the artboard's props.
  ...duoShots('inner', '2007x2853', 2007, 2853, null, 2007 / 2853),
  ...duoShots('outer', '1398x2034', 1398, 2034, [2007, 2853], 1398 / 2034),
];

// The dark header and search results artboards frame real simulator captures. On the Design canvas those are
// uploaded images (`/_blob/<id>`); here the same files come from captures/.
// Uploading a retaken capture to the canvas gives it a new id: change it in the artboard and here.
const BLOBS = {
  bfd7cf35123e4dec741e0cadd06de3da: 'captures/session-landscape.png',
  c748c2c65c409d69595e4c59af6cc768: 'captures/window.png',
  a1ab877df7973205677d3e051c88c319: 'captures/workspace.png',
  '8bee35eeddb96cea7c17eb17741e1aae': 'captures/desktop-dark.png',
  '880cb668e721ac1b48aa8b2c07358888': '../../assets/icon.png',
};

function captions() {
  return JSON.parse(readFileSync(path.join(here, 'captions.json'), 'utf8')).sets;
}

// A shot of the iPhone 6.9" or iPad 13" set: `artboard` draws it, `file` names the PNG, the rest are the
// artboard's props (the caption, `kind` = which picture, `pro` = the Pro tag).
function storeShots(set, dir, w, h) {
  return captions()[set].shots.map(({ file, artboard, ...props }) => [artboard, `${dir}/${file}.png`, w, h, null, props]);
}

// The Duo shots and their captions are listed in captions.json (`iphone-duo-inner`, `iphone-duo-outer`): each
// shot's `file` names the capture (store/marketing/captures/<display>-<file>.png) and the PNG it becomes,
// `pro` puts the Pro tag beside the pill.
function duoShots(display, size, w, h, from, aspect) {
  return captions()[`iphone-duo-${display}`].shots.map(({ file, pill, pro, lead, title, body }) => [
    'StoreDuoShot',
    `../../../marketing/iphone-duo-${display}/${size}-${file}.png`,
    w, h, from,
    { pill, pro, lead, title, body, aspect, shot: `../../store/marketing/captures/${display}-${file}.png` },
  ]);
}

// ---- template evaluation --------------------------------------------------

// ponytail: the real runtime is React; for a static shot, state never changes.
class DCLogic {
  constructor(props) { this.props = props; this.state = {}; }
  setState() {}
  forceUpdate() {}
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const renderable = (v) => v != null && typeof v !== 'boolean' && typeof v !== 'function';

function loadArtboard(name) {
  const src = readFileSync(path.join(ART, name + '.dc.html'), 'utf8');
  const body = src.match(/<x-dc[^>]*>([\s\S]*?)<\/x-dc>/)[1];
  const helmet = (body.match(/<helmet>([\s\S]*?)<\/helmet>/) || [, ''])[1].trim();
  const markup = body.replace(/<helmet>[\s\S]*?<\/helmet>/, '');
  const [, scriptAttrs, script] = src.match(/<script type="text\/x-dc"([^>]*)>([\s\S]*?)<\/script>/);
  const defaults = {};
  const propsJson = scriptAttrs.match(/data-props='([^']*)'/);
  if (propsJson) {
    for (const [k, v] of Object.entries(JSON.parse(decode(propsJson[1])))) {
      if (k !== '$preview' && v && 'default' in v) defaults[k] = v.default;
    }
  }
  const Component = new Function('DCLogic', script + '\nreturn Component;')(DCLogic);
  return { helmet, markup, defaults, Component };
}

function parseAttrs(s) {
  const out = {};
  for (const m of s.matchAll(/([^\s"=]+)(?:="([^"]*)")?/g)) out[m[1]] = m[2] ?? '';
  return out;
}

function lookup(scope, expr) {
  const p = expr.trim();
  if (p === 'true') return true;
  if (p === 'false') return false;
  if (p === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(p)) return Number(p);
  if (/^(['"]).*\1$/.test(p)) return p.slice(1, -1);
  return p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);
}

// Attribute value: `{{x}}` -> raw value, otherwise the literal string.
function attrValue(raw, scope) {
  const m = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(raw ?? '');
  return m ? lookup(scope, m[1]) : raw;
}

// Fill holes in a segment that contains no <sc-*> tags, then mount <dc-import>s.
function fill(html, scope, ctx) {
  html = html
    // whole-value attributes: drop handlers, hints and falsy; otherwise stringify
    .replace(/\s([\w:-]+)="\{\{([^}]*)\}\}"/g, (_, name, expr) => {
      if (name.startsWith('hint-') || /^on[A-Z]/.test(name)) return '';
      const v = lookup(scope, expr);
      if (v === true) return ` ${name}=""`;
      return renderable(v) ? ` ${name}="${esc(v)}"` : '';
    })
    // interpolated holes in text and attribute strings
    .replace(/\{\{([^}]*)\}\}/g, (_, expr) => {
      const v = lookup(scope, expr);
      return renderable(v) ? esc(v) : '';
    });
  return html.replace(/<dc-import\b([^>]*)>\s*<\/dc-import>/g, (_, attrStr) => {
    const attrs = parseAttrs(attrStr);
    const props = {};
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'name' || k.startsWith('hint-')) continue;
      // ponytail: child props arrive as already-substituted strings; the store
      // artboards pass none. Lift this if a child ever needs an object prop.
      props[k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    }
    return renderArtboard(attrs.name, props, ctx);
  });
}

const OPEN = /<sc-(for|if)\b([^>]*)>/;

function expand(html, scope, ctx) {
  let out = '';
  for (;;) {
    const m = OPEN.exec(html);
    if (!m) return out + fill(html, scope, ctx);
    out += fill(html.slice(0, m.index), scope, ctx);
    const tag = 'sc-' + m[1];
    const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'g');
    re.lastIndex = m.index + m[0].length;
    let depth = 1, mm, close;
    while ((mm = re.exec(html))) {
      depth += mm[0][1] === '/' ? -1 : 1;
      if (depth === 0) { close = mm; break; }
    }
    if (!close) throw new Error(`unclosed <${tag}>`);
    const inner = html.slice(m.index + m[0].length, close.index);
    const attrs = parseAttrs(m[2]);
    if (m[1] === 'if') {
      if (attrValue(attrs.value, scope)) out += expand(inner, scope, ctx);
    } else {
      const list = attrValue(attrs.list, scope) || [];
      list.forEach((item, i) => { out += expand(inner, { ...scope, [attrs.as]: item, $index: i }, ctx); });
    }
    html = html.slice(close.index + close[0].length);
  }
}

function renderArtboard(name, props, ctx) {
  const ab = loadArtboard(name);
  const inst = new ab.Component({ ...ab.defaults, ...props });
  ctx.helmets.add(ab.helmet);
  return expand(ab.markup, inst.renderVals() || {}, ctx);
}

// `from` = the artboard's own size when it differs from the shot: the artboard
// is scaled to cover w x h and centred, so its edges past the shot are cut.
function renderPage(name, w, h, from = [w, h], props = {}) {
  const ctx = { helmets: new Set() };
  let markup = renderArtboard(name, props, ctx);
  if (markup.includes('{{')) throw new Error(`${name}: unresolved hole ${markup.match(/\{\{[^}]*\}\}/)[0]}`);
  markup = markup.replace(/\/_blob\/([0-9a-f]{32})/g, (url, id) => {
    if (!BLOBS[id]) throw new Error(`${name}: no local file for ${url}, add it to BLOBS`);
    return pathToFileURL(path.join(here, BLOBS[id])).href;
  });
  const s = Math.max(w / from[0], h / from[1]);
  if (s !== 1) markup = `<div style="position:absolute;left:${(w - from[0] * s) / 2}px;top:${(h - from[1] * s) / 2}px"><div style="zoom:${s}">${markup}</div></div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${name}</title>
<base href="${pathToFileURL(ART + '/').href}">
${[...ctx.helmets].join('\n')}
<style>html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:#fff}</style>
</head><body>${markup}</body></html>`;
}


export { renderPage, renderArtboard, expand, BLOBS, ART, here };
