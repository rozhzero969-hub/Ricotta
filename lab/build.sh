#!/bin/sh
# Builds Ricotta Lab into lab/dist: the app's own files from the repository
# root, plus the Lab's pretend server (lab-mock.js).
#   dist/page.html   the page body, for publishing as a claude.ai Artifact (build with: sh lab/build.sh artifact)
#   dist/index.html  the same page as a full document, for a local preview:
#                    python3 -m http.server 8765 --directory lab/dist
set -e
cd "$(dirname "$0")"
# LAB_BUILT=1: tests that run side by side share one build instead of deleting it under each other.
[ -n "${LAB_BUILT:-}" ] && [ -f dist/index.html ] && exit 0
rm -rf dist
mkdir -p dist
# The app's own scripts exactly as page.html loads them (a new script is never left out), plus its files.
for f in $(sed -n 's/.*<script[^>]* src="\([^"/]*\.js\)".*/\1/p' page.html | grep -v '^lab-') style.css privacy.html qr.html qr-card.png code-page.js icon-192.png apple-touch-icon.png ricotta-map.jpg; do
  cp "../$f" dist/
done
mkdir -p dist/supabase/functions/_shared
cp ../supabase/functions/_shared/search.js ../supabase/functions/_shared/app-map.js ../supabase/functions/_shared/receipts.js ../supabase/functions/_shared/transfers.js ../supabase/functions/_shared/stock-link.js ../supabase/functions/_shared/recipe-cost.js ../supabase/functions/_shared/order-levels.js dist/supabase/functions/_shared/
cp -R ../fonts dist/fonts
cp -R ../mac-icons dist/mac-icons
cp ../install-icon.webp dist/
mkdir -p dist/vendor
cp ../vendor/xlsx-0.20.3.min.js ../vendor/zxing-0.23.0.min.js dist/vendor/
cp lab-mock.js lab-panel.js lab-panel.css dist/
# The loading screen is the app's own: its style and its markup come from index.html.
awk 'NR==FNR{ if(/^<style>/)a=1; if(a)css=css $0 "\n"; if(/^<\/style>/)a=0; if(/^<div id="splash"/)b=1; if(b)box=box $0 "\n"; if(/^<\/div>/)b=0; next }
  /<!-- loading-style -->/{ printf "%s", css; next } /<!-- loading-screen -->/{ printf "%s", box; next } { print }' ../index.html page.html > dist/page.html
# An Artifact shows the page inside a frame, and the app refuses to run framed (so nobody can wrap
# the real sign-in in another site). Only a build for an Artifact (sh lab/build.sh artifact) drops that
# guard, in the Lab's own copy; the local Lab, the tests and the app keep it.
if [ "${1:-}" = "artifact" ]; then
  guard='if(window.top!==window.self){'
  grep -qF "$guard" dist/app.js || { echo "build.sh: the frame guard in app.js changed; update build.sh" >&2; exit 1; }
  sed -i.bak 's/if(window\.top!==window\.self){/if(false){/' dist/app.js && rm dist/app.js.bak
fi
{
  printf '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>'
  cat dist/page.html
  printf '</body></html>\n'
} > dist/index.html
echo "Built lab/dist"
