// The App Store links on every page. The plain address stays in the HTML (it works without this script); here it gets
// Apple's campaign token, so a download can be told apart by the place it came from, and a tap is counted.
// The tag is the `s` a link brought (`pane.video/?s=reddit-macapps`), else the page. No cookie, nothing is stored:
// the tag travels on in the links between our own pages.
const APP = 'https://apps.apple.com/app/id6823900085';
const given = new URLSearchParams(location.search).get('s');
const tag = /^[a-z0-9-]{1,32}$/.test(given ?? '') ? given : null;
const page = location.pathname.replace(/^\/|\/$/g, '') || 'home';
const place = tag ?? `site-${page}`.slice(0, 32);

for (const link of document.querySelectorAll(`a[href="${APP}"]`)) {
  link.href = `https://apps.apple.com/app/apple-store/id6823900085?pt=119670565&mt=8&ct=${place}`;
  link.addEventListener('click', () => navigator.sendBeacon(`/go/${place}?p=${location.pathname}`));
}

if (tag) {
  for (const link of document.querySelectorAll('a[href^="/"]')) {
    const url = new URL(link.href);
    if (url.pathname.startsWith('/download/') || url.searchParams.has('s')) continue;
    url.searchParams.set('s', tag);
    link.href = url.href;
  }
}

// The code to scan (shown by the stylesheet on a computer only) opens the same way as the link the visitor came by.
if (tag) for (const code of document.querySelectorAll('.scan img')) code.src = `/qr/${tag}.svg`;
