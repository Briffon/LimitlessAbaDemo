#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/node/bin:$PATH"
PAGES_BASE=/limitless-ai-demo-pages/ npm run build:pages
publish_dir=$(mktemp -d /tmp/limitless-pages.XXXXXX)
git clone --branch main https://github.com/Briffon/limitless-ai-demo-pages.git "$publish_dir"
cp -R apps/web/dist/. "$publish_dir/"
touch "$publish_dir/.nojekyll"
git -C "$publish_dir" add .nojekyll index.html assets
if git -C "$publish_dir" diff --cached --quiet; then
  printf 'The public demo is already up to date.\n'
else
  git -C "$publish_dir" commit -m "Update fictional scheduling demo"
  git -C "$publish_dir" push origin main
fi
printf 'Build checkout: %s\n' "$publish_dir"
