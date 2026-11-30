#!/bin/bash
# ラーメン店の写真をサイトに載せる（使い方は tools/ramen_photos.py の先頭を参照）
cd "$(dirname "$0")/.." || exit 1
if [ ! -x tools/.venv/bin/python ]; then
  echo "はじめての準備をしています（画像処理の道具を入れます）…"
  python3 -m venv tools/.venv && tools/.venv/bin/pip install -q pillow pillow-heif || exit 1
fi
exec tools/.venv/bin/python tools/ramen_photos.py "$@"
