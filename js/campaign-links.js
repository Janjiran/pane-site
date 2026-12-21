const campaigns = new Map([
  ['/headless-mac-mini-ipad', new Set(['tech-dad', 'geeky-gadgets', 'youtube-headless', '9to5mac-newsletter', 'paved-newsletter'])],
  ['/jump-desktop-alternative', new Set(['google-jump'])],
  ['/screens-alternative', new Set(['google-screens'])],
]);

const source = new URLSearchParams(location.search).get('s');
if (campaigns.get(location.pathname)?.has(source)) {
  const campaignLink = new URL('https://apps.apple.com/app/apple-store/id6823900085?pt=119670565&mt=8');
  campaignLink.searchParams.set('ct', source);
  for (const link of document.querySelectorAll('a[href="https://apps.apple.com/app/id6823900085"]')) {
    link.href = campaignLink.href;
  }
}
