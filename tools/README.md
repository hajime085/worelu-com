# 道具の使い方（今夜の宿と一杯）

ターミナルで `~/Desktop/worelu-com-new` に移動してから使います。

## 新しい温泉地を足したあと：`tools/area_check.sh`

新しい地域を `public/index.html` に足したら、公開する前に1回動かします。

- 天気予報：その地域の予報区・気温の観測点・温泉街の標高を調べて、天気の表（WX_AREAS）に足します。これをしないと新しい地域では天気が出ません。
- 座標：見どころ・宿・ラーメン店の位置を OpenStreetMap と国土地理院の住所検索で確かめ、35m 以上ずれていて確かめられたものだけ直します。確かめられなかったものは一覧で出るので、気になるものは手で直します。
- 点検した地域は `tools/area_check_done.json` に記録され、次からは飛ばします。

```
tools/area_check.sh          # まだ点検していない地域だけ（1地域 1分ほど）
tools/area_check.sh --dry    # 書き換えずに結果だけ見る
tools/area_check.sh --area zao   # 地域を指定して点検し直す
```

## ラーメン店の写真・イラスト：`tools/ramen_photos.sh`

- 自分で撮った写真 → `photos/ramen/店名.jpg`（2枚目以降は `店名-2.jpg`、説明を付けるなら `店名_説明.jpg`、店名のフォルダにまとめても可）
- イメージイラスト → `photos/ramen-illust/店名.png`（サイトでは「イメージ」の札と「実際の商品とは異なります」が付く）
- イラストを作るときの指示文は `photos/ramen-illust/プロンプト一覧.md`
- `photos/` は公開されません（.gitignore）。変換した画像だけが `public/img/ramen/` に入ります。撮影場所などの情報は消えます。

```
tools/ramen_photos.sh --list    # 写真を付けられる店の名前の一覧
tools/ramen_photos.sh --check   # どの写真がどの店に付くかだけ見る
tools/ramen_photos.sh           # 変換してページに反映
```

## 公開

```
git add -A
git commit -m "変更の内容"
git push
```

## シェア用ページ（tools/make_share_pages.py）

    python3 tools/make_share_pages.py

温泉地・特集ごとに `public/s/<id>/index.html`（題・説明・画像つきで、開くと `/#<id>` へ移るページ）と、
`public/s/og/<id>.jpg`（1200×630 のシェア画像）を作る。サイトのシェアボタンはこのアドレスを使う。
温泉地や特集を足したとき、温泉地の写真（public/img/<id>.jpg）を足したり差し替えたりしたときは、もう一度動かす。
写真がまだない温泉地は、ちょうちんのロゴと温泉地名のカードになる。
