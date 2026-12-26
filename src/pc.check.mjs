// Exercise the actual /pc script offline: which file a PC gets, which steps it reads, and what a phone shows.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../pc.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
assert.ok(html.includes('href="/download/pc/PaneRelay-x64.exe"'), 'a direct download is available even with JavaScript off');

async function load(path, userAgent, architecture) {
  const { search, href } = new URL(path, 'https://pane.video');
  const location = { search, href };
  const ids = { file: {}, 'on-pc': {}, elsewhere: { hidden: true }, send: { addEventListener() {} } };
  const lists = { '.other': [{ hidden: false }, { hidden: false }], '.edge': [{ hidden: true }, { hidden: true }] };
  const navigator = { userAgent, ...(architecture ? { userAgentData: { getHighEntropyValues: async () => ({ architecture }) } } : {}) };
  const document = { getElementById: (id) => ids[id], querySelectorAll: (s) => lists[s] };
  await runInNewContext(script, { document, navigator, location, URLSearchParams, setTimeout: (fn) => fn() });
  await new Promise((done) => setTimeout(done, 0));
  return { location, ids, edge: !lists['.edge'][0].hidden, other: !lists['.other'][0].hidden };
}

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
let page = await load('/pc?s=app-setup', `${WINDOWS} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`, 'arm');
assert.equal(page.location.href, '/download/pc/PaneRelay-arm64.exe?s=app-setup');
assert.deepEqual([page.edge, page.other], [true, false]);
page = await load('/pc', `${WINDOWS} Chrome/143.0.0.0 Safari/537.36`, 'x86');
assert.equal(page.location.href, '/download/pc/PaneRelay-x64.exe');
assert.deepEqual([page.edge, page.other], [false, true]);
page = await load('/pc', `${WINDOWS} Gecko/20100101 Firefox/146.0`);
assert.equal(page.location.href, '/download/pc/PaneRelay-x64.exe', 'a browser that does not say gets the file that runs everywhere');
page = await load('/pc', 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)');
assert.equal(page.ids['on-pc'].hidden, true);
assert.equal(page.ids.elsewhere.hidden, false);
assert.equal(page.location.href, 'https://pane.video/pc', 'a phone downloads nothing');
console.log('pc.check: ok');
