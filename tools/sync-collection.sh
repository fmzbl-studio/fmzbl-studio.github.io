#!/bin/sh
# Deploy both apps from a local Cedron Collection checkout.
set -eu
cd "$(dirname "$0")/.."
repo=${1:-../cedron-collection}
if [ ! -d "$repo" ] && [ -d ../cedron-plugins ]; then repo=../cedron-plugins; fi
repo=$(realpath "$repo")
for app in cards geometry-lab; do
  if [ "$app" = "geometry-lab" ]; then target_name=geometry; entry=geometry.cedr; else target_name=$app; entry=$app.cedr; fi
  mkdir -p "$target_name"
  if [ "$app" = "cards" ]; then webdir="$repo/assets/cards-web"; else webdir="$repo/$app/web"; fi
  cp "$webdir/"*.* "$target_name/"
  cp "$repo/$app/$entry" "$target_name/"
  target="$PWD/$target_name/$app.zip"
  (cd "$repo" && python3 -m zipfile -c "$target" "$app" LICENSE LICENSING.md)
done
for n in 192 512; do
  convert -background none cards/mark.svg -resize "${n}x${n}" "cards/icon-$n.png"
done
