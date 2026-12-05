# Device layers for the home page

The iPad and the phones on the home page are built from layers, so the screen can change and the phones can move.

- `parts.mjs` pulls single devices out of the App Store artboards (`pane/design/artboards/Store*.dc.html`) as PNG files with a clear background.
- `parts3.mjs` splits the iPad session into the Mac's picture (two displays) and Pane's own controls.
- `parts4.mjs` bakes the shadows into the phones.
- `dc.mjs` is the artboard reader from `pane/store/screenshots/render.mjs`.

They ran in a scratch folder with `puppeteer` installed and write to `parts/` and `layers/` there. The results are `img/pad-desk-1.webp`, `pad-desk-2.webp`, `pad-controls.webp`, `phone-wide.webp`, `phone-home.webp` and `phone-keys.webp` (made with `cwebp`).
