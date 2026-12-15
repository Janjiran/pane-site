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

const env = {
  POSTHOG_HOST: 'https://posthog.invalid',
  POSTHOG_KEY: 'test',
  ASSETS: { fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) },
  DOWNLOADS: {
    get: async (name) =>
      name === 'missing.dmg' ? null : { body: 'dmg', httpEtag: '"1"', writeHttpMetadata: () => undefined },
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
  return { status: response.status, event: sent[0]?.event, props: sent[0]?.properties };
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
got = await visit('/relay');
assert.equal(got.props.device, 'mac');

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

// Old addresses still redirect.
assert.equal((await visit('/relay.html')).status, 301);

console.log('worker.check: ok');
