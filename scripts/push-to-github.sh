#!/usr/bin/env bash
# Push Aevum Invoice Pay to GitHub AFTER the repo exists.
# Prerequisite (ONE human step, ~1 minute): create the EMPTY public repo at
#   https://github.com/new
#   Owner: shasaderu | Name: aevum-invoice-pay | Public | (no README/gitignore/license)
# The gh CLI token on this VM cannot create repos (403 "Resource not accessible
# by integration"), but it CAN push to a repo that already exists.
# Then: bash scripts/push-to-github.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

git push -u origin main

# Publish the built demo to the gh-pages branch.
cd app && npm run build >/dev/null 2>&1 && cd ..
TMP="$(mktemp -d)"
git clone --quiet --branch gh-pages --single-branch . "$TMP/pages" 2>/dev/null || { git clone --quiet . "$TMP/pages"; git -C "$TMP/pages" checkout --orphan gh-pages; git -C "$TMP/pages" rm -rf . >/dev/null 2>&1; }
# The clone above uses the LOCAL repo as source, so its origin points at the
# local path — repoint it at GitHub or the push below only updates local.
git -C "$TMP/pages" remote set-url origin https://github.com/shasaderu/aevum-invoice-pay.git
cp -r app/dist/* "$TMP/pages/"
git -C "$TMP/pages" add -A
git -C "$TMP/pages" -c user.name="shasaderu" -c user.email="shasaderu3@gmail.com" commit -m "Publish demo" || echo "pages unchanged"
git -C "$TMP/pages" push origin gh-pages
rm -rf "$TMP"

# Enable GitHub Pages (gh-pages branch, root).
gh api -X POST repos/shasaderu/aevum-invoice-pay/pages -f source[branch]=gh-pages -f source[path]=/ 2>&1 | head -5 || \
  gh api repos/shasaderu/aevum-invoice-pay/pages 2>&1 | head -5

echo "DONE. Repo: https://github.com/shasaderu/aevum-invoice-pay"
echo "Demo:  https://shasaderu.github.io/aevum-invoice-pay/ (may take ~1 min to go live)"
