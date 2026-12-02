#!/usr/bin/env bash
# Construye la interfaz y publica el resultado en la rama gh-pages.
# GitHub Pages sirve esa rama en https://cryz-m.github.io/entregable-3/
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/web"

npm ci
npm run build

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -R dist/. "$TMP/"
touch "$TMP/.nojekyll"

cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="cryz-m" \
    -c user.email="176692322+cryz-m@users.noreply.github.com" \
    commit -q -m "deploy: publicar el club"
git remote add origin "$(git -C "$ROOT" remote get-url origin)"
git push -f origin gh-pages

echo "Publicado en la rama gh-pages."
