// node src/worker.check.mjs : what the Worker counts and what it leaves out. No network: PostHog is a stub.
import assert from 'node:assert/strict';

import worker from './worker.js';

const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';

const sent = [];
globalThis.fetch = async (_url, init) => {
  sent.push(JSON.parse(init.body));
  return new Response('{}');
};

const FILE = { body: '0123456789', size: 10, etag: '1', httpEtag: '"1"', writeHttpMetadata: () => undefined };
const env = {
  POSTHOG_HOST: 'https://posthog.invalid',
  POSTHOG_KEY: 'test',
  ASSETS: { fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) },
  DOWNLOADS: {
    head: async (name) => (name === 'missing.dmg' ? null : { ...FILE, body: undefined }),
    get: async (name, options) => {
      if (name === 'missing.dmg') return null;
      if (options?.onlyIf && options.onlyIf.etagMatches !== FILE.etag) return { ...FILE, body: undefined };
      const { offset = 0, length = FILE.size } = options?.range ?? {};
      return { ...FILE, body: FILE.body.slice(offset, offset + length) };
    },
  },
};

/** One request through the Worker; resolves to what it reported to PostHog (or undefined). */
async function visit(path, { ua = SAFARI_MAC, navigate = true, headers = {}, method = 'GET' } = {}) {
  sent.length = 0;
  const waiting = [];
  const request = new Request(`https://pane.video${path}`, {
    method,
    headers: { 'user-agent': ua, ...(navigate ? { 'sec-fetch-mode': 'navigate' } : {}), ...headers },
  });
  const response = await worker.fetch(request, env, { waitUntil: (p) => waiting.push(p) });
  await Promise.all(waiting);
  return { status: response.status, location: response.headers.get('location'), event: sent[0]?.event, props: sent[0]?.properties, response };
}

// Page views: a person's navigation counts, with where it came from.
let got = await visit('/get/session');
assert.equal(got.event, '$pageview');
assert.equal(got.props.$pathname, '/get');
assert.equal(got.props.source, 'session');
assert.equal(got.props.device, 'mac');

got = await visit('/relay?s=app-about', { ua: SAFARI_IPHONE });
assert.deepEqual([got.props.device, got.props.source], ['phone', 'app-about']);

// An iPad asks for the desktop site: the app's own link gives it away.
got = await visit('/relay?s=app-home');
assert.equal(got.props.device, 'tablet');
assert.equal(got.props.system, 'ios');
got = await visit('/relay');
assert.deepEqual([got.props.device, got.props.system], ['mac', 'other']);
// Android beside it, on a page and on a link to the App Store. Only the word goes out, never the browser's own text.
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36';
for (const [path, options] of [['/relay', {}], ['/go/hn', {}], ['/go/site-home?p=/relay', { method: 'POST', navigate: false, headers: { 'sec-fetch-site': 'same-origin' } }]]) {
  got = await visit(path, { ua: ANDROID, ...options });
  assert.deepEqual([got.props.device, got.props.system], ['phone', 'android'], path);
  assert.ok(!/Pixel|Chrome|Mozilla/.test(JSON.stringify(got.props)), path);
  got = await visit(path, { ua: ANDROID.replace(' Mobile', ''), ...options });
  assert.deepEqual([got.props.device, got.props.system], ['tablet', 'android'], path);
  got = await visit(path, { ua: SAFARI_IPHONE, ...options });
  assert.deepEqual([got.props.device, got.props.system], ['phone', 'ios'], path);
}

// Not people: scripts without a navigation, crawlers by name, prefetches, an empty user agent.
assert.equal((await visit('/', { navigate: false })).event, undefined);
assert.equal((await visit('/', { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' })).event, undefined);
assert.equal((await visit('/', { headers: { 'sec-purpose': 'prefetch' } })).event, undefined);
assert.equal((await visit('/', { ua: '', navigate: false })).event, undefined);

// A tag that is not a plain tag is dropped, the view still counts.
got = await visit('/relay?s=%3Cscript%3E');
assert.equal(got.event, '$pageview');
assert.equal(got.props.source, undefined);

// Downloads: the DMG counts once per first chunk, with the source /get passes on.
got = await visit('/download/PaneRelay.dmg?s=session');
assert.deepEqual([got.status, got.event, got.props.file, got.props.device, got.props.source], [200, 'relay_downloaded', 'PaneRelay.dmg', 'mac', 'session']);
got = await visit('/download/PaneRelay.dmg');
assert.equal(got.props.source, undefined);
assert.equal((await visit('/download/PaneRelay.dmg', { headers: { range: 'bytes=4096-' } })).event, undefined);
assert.equal((await visit('/download/PaneRelay.dmg', { method: 'HEAD' })).event, undefined);
assert.equal((await visit('/download/latest.json')).event, undefined);
assert.equal((await visit('/download/PaneRelay.dmg', { ua: 'curl/8.7.1' })).event, undefined);
assert.equal((await visit('/download/missing.dmg')).status, 404);

// A download that broke off goes on where it stopped. Whatever can't be answered in parts gets the whole file.
const ranged = async (range, more = {}) => {
  const { response, event } = await visit('/download/PaneRelay.dmg', { headers: { range, ...more } });
  return [response.status, response.headers.get('content-range'), await response.text(), event];
};
assert.deepEqual(await ranged('bytes=4-'), [206, 'bytes 4-9/10', '456789', undefined]);
assert.deepEqual(await ranged('bytes=4-6'), [206, 'bytes 4-6/10', '456', undefined]);
assert.deepEqual(await ranged('bytes=0-3'), [206, 'bytes 0-3/10', '0123', 'relay_downloaded']);
assert.deepEqual(await ranged('bytes=8-99'), [206, 'bytes 8-9/10', '89', undefined]);
assert.deepEqual(await ranged('bytes=-3'), [206, 'bytes 7-9/10', '789', undefined]);
assert.deepEqual(await ranged('bytes=4-', { 'if-range': '"1"' }), [206, 'bytes 4-9/10', '456789', undefined]);
assert.deepEqual((await ranged('bytes=4-', { 'if-range': '"old"' })).slice(0, 3), [200, null, '0123456789']);
assert.deepEqual((await ranged('bytes=10-')).slice(0, 3), [416, 'bytes */10', '']);
for (const odd of ['bytes=6-4', 'bytes=0-1,4-5', 'bytes=-', 'lines=1-2'])
  assert.deepEqual((await ranged(odd)).slice(0, 3), [200, null, '0123456789'], odd);
assert.equal((await visit('/download/missing.dmg', { headers: { range: 'bytes=4-' } })).status, 404);
got = await visit('/download/PaneRelay.dmg', { method: 'HEAD', headers: { range: 'bytes=4-' } });
assert.deepEqual([got.status, got.response.headers.get('accept-ranges')], [200, 'bytes']);

// The PC's: a setup counts, its own update list and program do not count as new downloads, and the file is PaneRelay.exe.
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
got = await visit('/download/pc/PaneRelay-arm64.exe?s=app-setup', { ua: EDGE });
assert.deepEqual([got.event, got.props.file, got.props.device, got.props.source], ['relay_downloaded', 'pc/PaneRelay-arm64.exe', 'windows', 'app-setup']);
assert.equal(got.props.platform, 'windows');
assert.equal(got.response.headers.get('content-disposition'), 'attachment; filename="PaneRelay.exe"');
assert.equal((await visit('/download/pc/latest.json')).event, undefined);
assert.equal((await visit('/download/pc/pane-relay-x64.exe', { ua: 'PaneRelay/1.0.1 (windows)' })).event, 'relay_update_downloaded');

// The installer: the script as plain text for curl, counted as a start; its steps as it reports them.
const INSTALLER = 'PaneRelayInstaller/1 (Macintosh)';
got = await visit('/i', { ua: 'curl/8.7.1', navigate: false });
assert.deepEqual([got.status, got.event, got.props.step], [200, 'relay_install', 'started']);
assert.equal((await visit('/i/tab', { ua: 'curl/8.7.1', navigate: false })).props.step, 'started');
assert.equal((await visit('/i')).event, undefined); // a browser reading the script
got = await visit('/i/opened', { ua: INSTALLER, navigate: false });
assert.deepEqual([got.status, got.event, got.props.step], [204, 'relay_install', 'opened']);
got = await visit('/i/updated', { ua: INSTALLER, navigate: false });
assert.deepEqual([got.status, got.event, got.props.step], [204, 'relay_install', 'updated']);
got = await visit('/i/failed-signature', { ua: INSTALLER, navigate: false });
assert.equal(got.props.step, 'failed-signature');
assert.equal((await visit('/i/anything-else', { ua: INSTALLER, navigate: false })).event, undefined);
got = await visit('/download/PaneRelay.dmg?s=install', { ua: INSTALLER, navigate: false });
assert.deepEqual([got.event, got.props.device, got.props.source], ['relay_downloaded', 'mac', 'install']);

// Pane Relay updating itself is counted apart from downloads, with the version it updates from.
got = await visit('/download/PaneRelay.dmg?s=update', { ua: 'PaneRelay/1.4.0', navigate: false });
assert.deepEqual([got.status, got.event, got.props.file, got.props.from_version], [200, 'relay_update_downloaded', 'PaneRelay.dmg', '1.4.0']);
assert.equal(got.props.device, undefined);
assert.equal((await visit('/download/PaneRelay.dmg?s=update', { ua: 'PaneRelay/1.4.0', navigate: false, headers: { range: 'bytes=4096-' } })).event, undefined);

// `/go/<tag>`: a phone goes to the App Store with the tag, a computer to the home page that carries it on.
got = await visit('/go/reddit-macapps', { ua: SAFARI_IPHONE, headers: { referer: 'https://www.reddit.com/r/macapps' } });
assert.equal(got.status, 302);
assert.equal(new URL(got.location).hostname, 'apps.apple.com');
assert.equal(new URL(got.location).searchParams.get('ct'), 'reddit-macapps');
assert.deepEqual([got.event, got.props.tag, got.props.via, got.props.device, got.props.$referring_domain], ['store_link', 'reddit-macapps', 'link', 'phone', 'www.reddit.com']);
got = await visit('/go/hn');
assert.deepEqual([got.status, got.location, got.props.device], [302, 'https://pane.video/?s=hn', 'mac']);
got = await visit('/go/%3Cscript%3E');
assert.deepEqual([got.status, got.location, got.event], [302, 'https://pane.video/', undefined]);
assert.equal((await visit('/go/hn', { ua: 'Mozilla/5.0 (compatible; Twitterbot/1.0)' })).event, undefined);
got = await visit('/go/site-home?p=/relay', { method: 'POST', navigate: false, headers: { 'sec-fetch-site': 'same-origin' } });
assert.deepEqual([got.status, got.event, got.props.via, got.props.$pathname], [204, 'store_link', 'button', '/relay']);
assert.equal((await visit('/go/site-home', { method: 'POST', navigate: false, headers: { 'sec-fetch-site': 'cross-site' } })).event, undefined);
got = await visit('/qr/qr-home.svg', { navigate: false });
assert.equal(got.response.headers.get('content-type'), 'image/svg+xml');
assert.match(await got.response.text(), /^<svg/);
assert.equal(got.event, undefined);

// Addresses people and assistants guess.
assert.deepEqual([(await visit('/pricing')).status, (await visit('/pricing')).location], [302, 'https://pane.video/relay#pricing']);
assert.equal(new URL((await visit('/terms')).location).hostname, 'www.apple.com');

// An assistant reading a page is counted apart from people.
got = await visit('/support', { ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot' });
assert.deepEqual([got.event, got.props.assistant, got.props.kind, got.props.$pathname], ['ai_read', 'chatgpt', 'user', '/support']);
got = await visit('/', { ua: 'Mozilla/5.0 (compatible; ClaudeBot/1.0)', navigate: false });
assert.deepEqual([got.props.assistant, got.props.kind], ['claude', 'index']);

// Old addresses still redirect.
assert.equal((await visit('/relay.html')).status, 301);

console.log('worker.check: ok');
