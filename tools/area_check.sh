#!/bin/bash
# 新しい温泉地を足したあとの点検（座標の確認と修正・天気予報の対応づけ）。使い方は tools/area_check.py の先頭を参照
cd "$(dirname "$0")/.." || exit 1
exec python3 tools/area_check.py "$@"
