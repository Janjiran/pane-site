# pane-site

Public website for **Pane: Remote Desktop for Mac** (iOS / iPadOS VNC & Screen Sharing client).

Static HTML, no build step. Served by a Cloudflare Worker (`npx wrangler deploy`; `src/worker.js` also serves `/download/*` from the `pane-downloads` R2 bucket). GitHub Pages still serves the frozen `github-pages` branch for links baked into older app builds; `main` is not published there anymore.

- https://pane.video/ — landing (GitHub Pages copy: https://janjiran.github.io/pane-site/)
- https://janjiran.github.io/pane-site/privacy.html — privacy policy
- https://janjiran.github.io/pane-site/support.html — support
- https://janjiran.github.io/pane-site/review/ — App Review demo videos (keep online until the version is approved)

Edit the `.html` files directly, commit, and `npx wrangler deploy`.

The three moving 3D pictures (the logo, the keys and the Pane Relay scene) are live WebGL. Their source is in `src/3d` and is built with three.js into `js/pane3d.js` by `scripts/build-3d.sh` (run `pnpm install` first). The built file is committed, so a deploy needs no build. Each picture is an `<img data-live="...">` whose image is the scene's first frame: it is what shows without WebGL or with reduced motion.

## Links, tags and what is counted

- `https://pane.video/go/<tag>` is the link for everything we post (one tag per place: `reddit-macapps`, `hn`, `press-macstories`). A phone or iPad goes on to the App Store with the tag as Apple's campaign token (`ct`), a computer to the home page with a code to scan that carries the same tag. Tags: lowercase letters, digits and dashes, at most 32.
- `/qr/<tag>.svg` is that code. On a computer it comes up when the pointer or the keyboard is on the App Store button, and it stands openly at the end of the home page (`.scan` in `style.css`). A phone never shows it.
- `js/store-links.js` puts the tag on every App Store link of a page and reports the tap. No cookie, nothing stored in the browser.
- PostHog events from the Worker: `$pageview`, `store_link` (`tag`, `via` = `link` or `button`, `device`), `ai_read` (`assistant`, `kind` = `user` or `index`, `$pathname`), `relay_downloaded`, `relay_install`.
- Test locally without counting: `npx wrangler dev --var DEV:1 --var POSTHOG_KEY:""`.
- The Worker uses `uqr`, so run `pnpm install` before a deploy.

`app/switches.json` turns features of the app on and off (from Pane 2.0). Before a change run `node tools/switches.mjs <this file>` in the `pane` repository, and read `docs/switches.md` there. It is public: no notes about people or plans in it.
