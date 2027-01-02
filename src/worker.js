// Static site plus `/download/<file>` served from the R2 bucket (the notarized Pane Relay DMG, uploaded
// by pane-agent/scripts/release.sh) and `/download/pc/<file>`, Pane Relay for Windows (pane-relay-pc/release/README.md).
// Everything else is a static asset.
import { renderSVG } from 'uqr';

const BOT = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless|lighthouse|facebookexternalhit|whatsapp/i;
/** A source tag carried by a link: the app's `s=app-…`, `/get/<source>`, the pages' own download buttons. */
const SOURCE = /^[a-z0-9-]{1,32}$/;
/** Pane in the App Store; `ct` is Apple's campaign token, so App Store Connect counts by the same tag as we do. */
const STORE = 'https://apps.apple.com/app/apple-store/id6823900085?pt=119670565&mt=8&ct=';
/**
 * AI assistants. `user`: the assistant opened the page to answer someone right now; `index`: its crawler was collecting
 * pages for later. Counted apart from people (`ai_read`), to see which pages the answers about Pane rest on.
 */
const ASSISTANTS = [
  [/ChatGPT-User/i, 'chatgpt', 'user'],
  [/OAI-SearchBot|GPTBot/i, 'chatgpt', 'index'],
  [/Claude-User/i, 'claude', 'user'],
  [/ClaudeBot|Claude-SearchBot/i, 'claude', 'index'],
  [/Perplexity-User/i, 'perplexity', 'user'],
  [/PerplexityBot/i, 'perplexity', 'index'],
  [/MistralAI-User/i, 'mistral', 'user'],
  [/DuckAssistBot/i, 'duckduckgo', 'user'],
];
/** Addresses people and assistants guess. */
const MOVED = { '/pricing': '/relay#pricing', '/terms': 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // One address per page: https, the bare domain, no `.html`. The old workers.dev host (baked into app
    // builds up to 17) and plain http land here too, path and query kept. `pnpm dev` sets DEV: wrangler
    // serves the route's host over http there.
    if (!env.DEV) {
      const html = /^(.*?)(\/index)?\.html$/.exec(url.pathname);
      if (url.protocol === 'http:' || url.hostname !== 'pane.video' || html) {
        url.protocol = 'https:';
        url.hostname = 'pane.video';
        url.port = '';
        if (html) url.pathname = html[2] ? `${html[1]}/` : html[1];
        return Response.redirect(url.toString(), 301);
      }
    }
    // `/i` is the installer script (`curl -fsSL https://pane.video/i | sh`, which Pane types into Terminal for
    // "Install it on this Mac"); `/i/<step>` is that script saying how far it got.
    // This route is available only with the installer that supports isolated tab cleanup.
    if (url.pathname === '/i/tab') return installer(request, env, ctx, url);
    const install = /^\/i(?:\/(already|opened|updated|failed-[a-z]{1,16}))?$/.exec(url.pathname);
    if (install) return installer(request, env, ctx, url, install[1]);
    const go = /^\/(go|qr)\/([^/]+?)(?:\.svg)?$/.exec(url.pathname);
    if (go) return go[1] === 'go' ? storeLink(request, env, ctx, url, source(go[2])) : qr(source(go[2]));
    if (Object.hasOwn(MOVED, url.pathname)) return Response.redirect(new URL(MOVED[url.pathname], url).toString(), 302);
    const match = /^\/download\/((?:pc\/)?[A-Za-z0-9._-]+)$/.exec(url.pathname);
    if (!match) return page(request, env, ctx, url);
    const { object, part, tooFar } = await file(env, match[1], request);
    if (!object) return new Response('Not found', { status: 404 });
    // Only the DMG and the PC's setup: the apps' own update checks fetch latest.json from here a few times a day.
    if (request.method === 'GET' && /\.(dmg|exe)$/.test(match[1]) && firstChunk(request) && !BOT.test(request.headers.get('user-agent') ?? '')) {
      // `s` says which page or app screen the download came from (`/get` passes its own source on).
      const from = source(url.searchParams.get('s'));
      // Pane Relay updating itself (`PaneRelay/<version>`, 1.4 on) is not a new download: counted apart, so
      // `relay_downloaded` stays comparable with the hosts that start for the first time.
      const updating = /^PaneRelay\/(\d+(?:\.\d+){0,3})\b/.exec(request.headers.get('user-agent') ?? '');
      const platform = match[1].startsWith('pc/') ? 'windows' : 'macos';
      ctx.waitUntil(
        updating
          ? capture(env, 'relay_update_downloaded', { file: match[1], platform, from_version: updating[1] })
          : capture(env, 'relay_downloaded', { file: match[1], platform, device: device(request, from), source: from }),
      );
    }
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    // On a PC the file is just PaneRelay.exe, whichever processor it is for.
    const name = match[1].replace(/^pc\//, '').replace(/^PaneRelay-(x64|arm64)\.exe$/, 'PaneRelay.exe');
    headers.set('content-disposition', `attachment; filename="${name}"`);
    headers.set('cache-control', 'public, max-age=300');
    headers.set('accept-ranges', 'bytes');
    if (tooFar) {
      headers.set('content-range', `bytes */${object.size}`);
      return new Response(null, { status: 416, headers });
    }
    if (part) headers.set('content-range', `bytes ${part.offset}-${part.offset + part.length - 1}/${object.size}`);
    return new Response(request.method === 'HEAD' ? null : object.body, { status: part ? 206 : 200, headers });
  },
};

/**
 * The file from the bucket, or only the part that was asked for (`Range`), so that a download that broke off goes on
 * where it stopped. Before, Safari got the whole file again and began at zero (seen 30 Dec 2026). `If-Range` names the
 * file the first part came from: after a release it is another one, and then the whole new file is sent. Several ranges
 * at once, or one that makes no sense, get the whole file, as HTTP allows.
 */
async function file(env, name, request) {
  const range = request.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (!range || (!range[1] && !range[2])) return { object: await env.DOWNLOADS.get(name) };
  const head = await env.DOWNLOADS.head(name);
  if (!head) return { object: null };
  const only = request.headers.get('if-range');
  const first = range[1] ? Number(range[1]) : Math.max(0, head.size - Number(range[2]));
  const last = range[1] && range[2] ? Math.min(Number(range[2]), head.size - 1) : head.size - 1;
  if ((only && only !== head.httpEtag) || (range[1] && range[2] && Number(range[2]) < first)) return { object: await env.DOWNLOADS.get(name) };
  if (first >= head.size || (!range[1] && Number(range[2]) === 0)) return { object: head, tooFar: true };
  const part = { offset: first, length: last - first + 1 };
  // The same file as a moment ago, else its parts would not fit together.
  const object = await env.DOWNLOADS.get(name, { range: part, onlyIf: { etagMatches: head.etag } });
  return object?.body ? { object, part } : { object: await env.DOWNLOADS.get(name) };
}

/**
 * The installer script as plain text, never cached, and its steps as `relay_install` events: `started` when curl
 * fetches the script (a browser reading it is not an installation), then what the script reports: `opened`,
 * `already` (Pane Relay was there, it was only opened), `updated` (an older one was replaced) or `failed-<why>`.
 */
async function installer(request, env, ctx, url, step) {
  const run = request.method === 'GET' && /^(curl|PaneRelayInstaller)\//.test(request.headers.get('user-agent') ?? '');
  if (step) {
    if (run) ctx.waitUntil(capture(env, 'relay_install', { step }));
    return new Response(null, { status: 204 });
  }
  const script = await env.ASSETS.fetch(new Request(new URL('/install.sh', url), { method: 'GET' }));
  if (script.status !== 200) return new Response('Not found', { status: 404 });
  if (run) ctx.waitUntil(capture(env, 'relay_install', { step: 'started' }));
  return new Response(request.method === 'HEAD' ? null : script.body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'strict-transport-security': 'max-age=31536000',
    },
  });
}

/**
 * `/go/<tag>`: the one link for everything we post, so each place has its own tag. An iPhone or iPad goes on to the App
 * Store with the tag as Apple's campaign token. Anything else lands on the home page, which carries the tag on and shows
 * a code to scan. Counted as `store_link` with `via` = `link`.
 * The App Store buttons on our pages keep their plain address and report a tap here with a POST (`via` = `button`,
 * js/store-links.js).
 */
function storeLink(request, env, ctx, url, tag) {
  if (!tag) return Response.redirect(`${url.origin}/`, 302);
  const from = device(request);
  const count = (via, more) => ctx.waitUntil(capture(env, 'store_link', { tag, via, device: from, system: system(request), ...more }));
  if (request.method === 'POST') {
    const page = url.searchParams.get('p') ?? '';
    if (request.headers.get('sec-fetch-site') === 'same-origin' && !BOT.test(request.headers.get('user-agent') ?? '')) {
      count('button', { $pathname: /^\/[a-z0-9-/]{0,80}$/.test(page) ? page : undefined });
    }
    return new Response(null, { status: 204 });
  }
  if (request.method === 'GET' && visitor(request)) count('link', { $referring_domain: referrer(request) });
  const apple = /iPhone|iPod|iPad/.test(request.headers.get('user-agent') ?? '');
  return new Response(null, {
    status: 302,
    headers: { location: apple ? STORE + tag : `${url.origin}/?s=${tag}`, 'cache-control': 'no-store', vary: 'user-agent' },
  });
}

/** `/qr/<tag>.svg`: the code a Mac visitor scans with the iPhone camera. It holds `pane.video/go/<tag>`. */
function qr(tag) {
  if (!tag) return new Response('Not found', { status: 404 });
  return new Response(renderSVG(`https://pane.video/go/${tag}`, { border: 2, ecc: 'M' }), {
    headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=604800', 'strict-transport-security': 'max-age=31536000' },
  });
}

/** A static asset. Pages are counted (no cookie, no identifier); images may be cached for a week. */
async function page(request, env, ctx, url) {
  // `/get/<source>` is `/get` with the source in the path: the app types that address into Spotlight on the
  // Mac, where a `?` is one more key to get wrong.
  const alias = /^\/get\/([a-z-]+)$/.exec(url.pathname);
  const pathname = alias ? '/get' : url.pathname;
  const asset = await env.ASSETS.fetch(alias ? new Request(new URL('/get', url), request) : request);
  const response = new Response(asset.body, asset);
  response.headers.set('strict-transport-security', 'max-age=31536000');
  if (url.pathname.startsWith('/img/') && asset.status === 200) response.headers.set('cache-control', 'public, max-age=604800');
  const isPage = request.method === 'GET' && asset.status === 200 && (asset.headers.get('content-type') ?? '').includes('text/html');
  const readable = isPage || pathname === '/llms.txt';
  const assistant = readable && request.method === 'GET' && asset.status === 200 && ASSISTANTS.find(([ua]) => ua.test(request.headers.get('user-agent') ?? ''));
  if (assistant) ctx.waitUntil(capture(env, 'ai_read', { assistant: assistant[1], kind: assistant[2], $pathname: pathname }));
  if (isPage && !url.pathname.startsWith('/review') && visitor(request)) {
    // Where a link to the page came from: the app's own links and the "send to my Mac" share carry `s`.
    const from = source(alias?.[1] ?? url.searchParams.get('s') ?? url.searchParams.get('utm_source'));
    ctx.waitUntil(capture(env, '$pageview', {
      $pathname: pathname,
      $current_url: `${url.origin}${pathname}`,
      $referring_domain: referrer(request),
      device: device(request, from),
      system: system(request, from),
      source: from,
    }));
  }
  return response;
}

/**
 * A person opening a page: not a crawler by name, not a prefetch, and a real navigation. Browsers send
 * `Sec-Fetch-Mode: navigate` (Safari since 16.4); scripts and the crawlers the name list misses do not, and they
 * were about a third of the page views counted before this check (written 26 Nov 2026).
 */
function visitor(request) {
  if (BOT.test(request.headers.get('user-agent') ?? '')) return false;
  if (/prefetch|prerender/.test(request.headers.get('sec-purpose') ?? request.headers.get('purpose') ?? '')) return false;
  return request.headers.get('sec-fetch-mode') === 'navigate';
}

/** The tag as given, or undefined when it is missing or not a plain tag (anyone can type a query string). */
function source(value) {
  return value && SOURCE.test(value) ? value : undefined;
}

/** A download, not a HEAD probe or a later range of the same file (Safari fetches a DMG in pieces). */
function firstChunk(request) {
  const range = request.headers.get('range');
  return !range || /^bytes=0-/.test(range);
}

/**
 * phone, tablet, mac, windows or other, from the user agent. An iPad asks for the desktop site and reads as a Mac, so a
 * visit that came from the app's own links (`app-…`, which only open on an iPhone or iPad) counts as a tablet.
 */
function device(request, from) {
  const ua = request.headers.get('user-agent') ?? '';
  if (/iPhone|iPod|Android.*Mobile/.test(ua)) return 'phone';
  if (/iPad|Android/.test(ua)) return 'tablet';
  if (/Macintosh/.test(ua)) return from?.startsWith('app-') ? 'tablet' : 'mac';
  if (/Windows NT/.test(ua)) return 'windows';
  return 'other';
}

/** android, ios or other. An iPad reads as a Mac here too: `ios` only when the visit came from the app's own links. */
function system(request, from) {
  const ua = request.headers.get('user-agent') ?? '';
  if (/Android/.test(ua)) return 'android';
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && from?.startsWith('app-')) ? 'ios' : 'other';
}

/** The site that linked here, or `$direct`. Never the full referring address. */
function referrer(request) {
  try {
    const host = new URL(request.headers.get('referer') ?? '').hostname;
    return host && host !== 'pane.video' ? host : '$direct';
  } catch {
    return '$direct';
  }
}

/** One anonymous event in the app's PostHog project: a random id per event, no IP, no location, no profile. */
function capture(env, event, properties) {
  if (!env.POSTHOG_KEY) return Promise.resolve();
  return fetch(`${env.POSTHOG_HOST}/i/v0/e/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      api_key: env.POSTHOG_KEY,
      event,
      distinct_id: crypto.randomUUID(),
      properties: { ...properties, $lib: 'pane-site', $process_person_profile: false, $geoip_disable: true },
    }),
  }).then(() => undefined, () => undefined);
}
