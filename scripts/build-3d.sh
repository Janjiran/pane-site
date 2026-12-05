#!/bin/bash
# Builds the live 3D scenes (src/3d) with three.js into one file, js/pane3d.js. Run it after changing
# anything in src/3d; the built file is committed, so a deploy does not need it.
set -euo pipefail
cd "$(dirname "$0")/.."
node_modules/.bin/esbuild src/3d/main.js --bundle --format=esm --minify --target=es2020 --legal-comments=none --outfile=js/pane3d.js
ls -l js/pane3d.js
