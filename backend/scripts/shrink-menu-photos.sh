#!/usr/bin/env bash
# Make small copies of the bulk-imported menu photos.
#
# The photos in uploads/Foods and uploads/Drinks were imported at 1024x1024
# (often ~2 MB PNGs), but the app never shows a menu photo bigger than 88x88
# CSS pixels. Every diner's phone was downloading them at full size, which is
# what was running up the hosting bill's network egress.
#
# This writes a resized copy of every photo over THRESHOLD_KB into
# backend/menu-photos/<Foods|Drinks>/ under the SAME name, format and
# transparency. server.js serves that folder ahead of the uploads volume, so the
# menu's image addresses (and the database) stay exactly as they are. The
# originals are never touched.
#
# macOS only (uses the built-in `sips`). Run from anywhere:
#   bash backend/scripts/shrink-menu-photos.sh
# Re-running it is safe: it rebuilds the copies from the originals.
set -euo pipefail

BACKEND_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC_DIR="${UPLOADS_DIR:-$BACKEND_DIR/uploads}"
OUT_DIR="$BACKEND_DIR/menu-photos"
# 88 CSS px on screen x 3 for high-density phone screens, rounded up.
MAX_PX="${MAX_PX:-300}"
THRESHOLD_KB="${THRESHOLD_KB:-300}"

command -v sips >/dev/null || { echo "sips not found (this script needs macOS)" >&2; exit 1; }

made=0; skipped=0; before=0; after=0
for folder in Foods Drinks; do
  [ -d "$SRC_DIR/$folder" ] || continue
  mkdir -p "$OUT_DIR/$folder"
  while IFS= read -r -d '' src; do
    name="$(basename "$src")"
    out="$OUT_DIR/$folder/$name"
    tmp="$OUT_DIR/$folder/.tmp-$name"
    rm -f "$tmp"
    # -Z keeps the aspect ratio and only ever shrinks the longest side.
    if ! sips -Z "$MAX_PX" "$src" --out "$tmp" >/dev/null 2>&1 || [ ! -s "$tmp" ]; then
      rm -f "$tmp"; skipped=$((skipped + 1))
      echo "skip  $folder/$name (could not resize)"
      continue
    fi
    src_b=$(stat -f %z "$src"); out_b=$(stat -f %z "$tmp")
    if [ "$out_b" -ge "$src_b" ]; then
      # No saving — leave this one to the original.
      rm -f "$tmp" "$out"; skipped=$((skipped + 1))
      continue
    fi
    mv "$tmp" "$out"
    made=$((made + 1)); before=$((before + src_b)); after=$((after + out_b))
    printf '%6d KB -> %4d KB  %s/%s\n' $((src_b / 1024)) $((out_b / 1024)) "$folder" "$name"
  done < <(find "$SRC_DIR/$folder" -maxdepth 1 -type f -size +"${THRESHOLD_KB}"k \
             \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' \) -print0)
done

echo
echo "Made $made small copies, skipped $skipped."
echo "Those photos: $((before / 1024 / 1024)) MB -> $((after / 1024)) KB"
