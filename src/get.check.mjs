// Exercise the actual /get script offline, including iPad's desktop user agent and the second share hop.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../get.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
const dmg = '/download/PaneRelay.dmg';
assert.ok(html.includes('href="' + dmg + '"'), 'a direct download is available even with JavaScript off');

function load(path, device = 'desktop', share = true) {
  const { pathname, search, href } = new URL(path, 'https://pane.video');
  const location = { pathname, search, href };
  const ids = { 'on-mac': {}, 'on-phone': { hidden: true }, send: { addEventListener(_, fn) { this.click = fn; } } };
  const sections = {};
  for (const [, name, hidden] of html.matchAll(/class="(by-camera|from-app|by-session|by-scan)"( hidden)?>/g)) {
    (sections['.' + name] ??= []).push({ hidden: !!hidden });
  }
  const link = { href: dmg };
  const document = {
    querySelectorAll: selector => selector === '#on-mac a[href^="/download/"]' ? [link] : sections[selector],
    getElementById: id => ids[id],
  };
  let sent;
  const navigator = {
    userAgent: device === 'phone' ? 'iPhone' : 'Macintosh',
    maxTouchPoints: device === 'desktop' ? 0 : 5,
    share: share && (async ({ url }) => { sent = url; }),
    clipboard: { writeText: async url => { sent = url; } },
  };
  runInNewContext(script, { document, navigator, location, URLSearchParams, setTimeout: fn => fn() });
  const visible = Object.entries(sections).filter(([, nodes]) => nodes.some(n => !n.hidden)).map(([key]) => key);
  return { location, link, visible, ids, send: async () => { await ids.send.click({ preventDefault() {} }); return sent; } };
}

for (const tag of ['session', 'relay-by-hand', 'relay-options', 'relay-takeover', 'relay-background',
  'relay-locked', 'relay-dark', 'relay-covered', 'relay-no-terminal', 'relay-no-code', 'relay-busy',
  'relay-ended', 'relay-failed', 'relay-timeout', 'relay-ask', 'relay-ask-no-code', 'relay-ask-failed',
  'relay-ask-stopped', 'relay-connect-failed', 'relay-outside']) {
  for (const path of ['/get?s=' + tag, '/get/' + tag]) {
    const page = load(path);
    assert.deepEqual(page.visible, ['.from-app', tag === 'relay-outside' || tag === 'relay-connect-failed' ? '.by-scan' : '.by-session'], path);
    assert.equal(page.link.href, dmg + '?s=' + tag);
    assert.equal(page.location.href, page.link.href);
    for (const device of ['phone', 'tablet']) {
      const mobile = load(path, device, device === 'phone');
      assert.equal(mobile.location.href, 'https://pane.video' + path);
      assert.ok(mobile.ids['on-mac'].hidden && !mobile.ids['on-phone'].hidden);
      assert.equal(await mobile.send(), 'https://pane.video/get?s=' + tag);
    }
  }
}

for (const tag of ['', 'relay', 'share', 'app-about', 'relay-unknown', 'bad%20tag']) {
  const page = load('/get?s=' + tag);
  assert.deepEqual(page.visible, ['.by-camera']);
  assert.equal(page.link.href, dmg + (tag && !tag.includes('%') ? '?s=' + tag : ''));
  assert.equal(await load('/get?s=' + tag, 'phone').send(), 'https://pane.video/get?s=share');
}
console.log('get.check: ok');
