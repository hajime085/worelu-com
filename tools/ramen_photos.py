#!/usr/bin/env python3
"""ラーメン店の写真をサイトに載せる。

使い方（ターミナルで）:
    tools/ramen_photos.sh            … 写真を変換して、ページの写真一覧を書き換える
    tools/ramen_photos.sh --list     … 写真を付けられる店の名前を一覧で出す
    tools/ramen_photos.sh --check    … 何も書き換えずに、どの写真がどの店に付くかだけ見る

写真の置き方（photos/ramen/ に入れる。このフォルダは公開されない）:
    photos/ramen/麺屋 煮川.jpg
    photos/ramen/麺屋 煮川-2.jpg                    … 2枚目以降は「-2」「-3」…
    photos/ramen/麺屋 煮川_和風だしの醤油らーめん.jpg  … 「_」のあとは写真の説明（画像の代替テキストと拡大時の説明になる）
    photos/ramen/麺屋 煮川/IMG_1234.HEIC              … 店名のフォルダにまとめて入れてもよい
  店名はサイトに載っている名前と同じにする（空白の有無や全角・半角の違いは気にしなくてよい）。
  iPhone の HEIC もそのまま使える。

イメージイラストは photos/ramen-illust/ に、同じ名前の付け方で入れる。
  photos/ramen-illust/麺屋 煮川.png
  サイトでは画像の上に「イメージ」と出し、拡大時に「実際の商品とは異なります」と書き添える。
  同じ店に自分の写真もあるときは、写真を先に、イラストを後ろに並べる。

やること:
  - 写真の向きを直し、長い辺 1280px と 640px の2つの大きさの WebP に変換して public/img/ramen/ に置く
  - 撮影場所（GPS）などの情報はすべて消す
  - public/index.html の写真一覧（id="ramenPhotos"）を書き換える
  - 使われなくなった変換済み画像を消す
"""
import difflib
import hashlib
import json
import os
import re
import subprocess
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "public", "index.html")
SRC_DIR = os.path.join(ROOT, "photos", "ramen")
ILL_DIR = os.path.join(ROOT, "photos", "ramen-illust")
OUT_DIR = os.path.join(ROOT, "public", "img", "ramen")
URL_DIR = "/img/ramen/"
EXTS = (".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp")
BIG, SMALL, QUALITY = 1280, 640, 80


def norm(s):
    s = unicodedata.normalize("NFKC", str(s)).lower()
    return re.sub(r"[\s​・\-ー－‐（）()「」『』]", "", s)


def load_shops():
    """ページのデータ（AREAS）から、エリアごとのラーメン店の名前を取り出す。"""
    html = open(PAGE, encoding="utf-8").read()
    i = html.index("var AREAS")
    j = html.index("[", i)
    depth, k, q = 0, j, None
    while True:
        c = html[k]
        if q:
            if c == "\\":
                k += 2
                continue
            if c == q:
                q = None
        elif c in "\"'":
            q = c
        elif c == "[":
            depth += 1
        elif c == "]":
            depth -= 1
            if depth == 0:
                break
        k += 1
    js = "var AREAS=" + html[j:k + 1] + ";process.stdout.write(JSON.stringify(AREAS.map(a=>({id:a.id,name:a.name,ramens:(a.ramens||[]).map(r=>({name:r.name,signature:r.signature||''}))}))));"
    out = subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout
    shops = []
    for a in json.loads(out):
        for idx, r in enumerate(a["ramens"]):
            shops.append({"area": a["id"], "areaName": a["name"], "idx": idx, "name": r["name"], "signature": r["signature"]})
    return html, shops


def find_shop(label, shops):
    n = norm(label)
    exact = [s for s in shops if norm(s["name"]) == n]
    if len(exact) == 1:
        return exact[0], None
    part = [s for s in shops if n and (n in norm(s["name"]) or norm(s["name"]) in n)]
    if len(part) == 1:
        return part[0], None
    cands = exact or part
    if len(cands) > 1:
        return None, "店名が複数の店に当てはまります：" + "、".join("%s（%s）" % (s["name"], s["areaName"]) for s in cands)
    near = difflib.get_close_matches(n, [norm(s["name"]) for s in shops], n=3, cutoff=0.4)
    names = ["%s（%s）" % (s["name"], s["areaName"]) for s in shops if norm(s["name"]) in near]
    return None, "この名前の店が見つかりません" + ("。近い名前：" + "、".join(names) if names else "")


def collect():
    """photos/ramen/ と photos/ramen-illust/ の画像を (店の名前, 説明, 並び順のキー, パス, 種類) にする。"""
    items = []
    for kind, top in (("own", SRC_DIR), ("illust", ILL_DIR)):
        items += collect_dir(top, kind)
    return items


def collect_dir(SRC_DIR, kind):
    items = []
    if not os.path.isdir(SRC_DIR):
        return items
    for dirpath, _, files in os.walk(SRC_DIR):
        for f in sorted(files):
            if not f.lower().endswith(EXTS) or f.startswith("."):
                continue
            path = os.path.join(dirpath, f)
            stem = os.path.splitext(f)[0]
            rel = os.path.relpath(dirpath, SRC_DIR)
            if rel != ".":
                shop = rel.split(os.sep)[0]
                desc = "" if re.match(r"^(IMG|DSC|PXL|P|DSCN|image)[_\-]?\d+", stem, re.I) else stem
                desc = desc.split("_", 1)[1] if "_" in desc else desc
            else:
                shop, _, desc = stem.partition("_")
            shop = re.sub(r"(\s*[\-－]\s*\d+|\s*[（(]\d+[)）])$", "", shop).strip()
            desc = re.sub(r"(\s*[\-－]\s*\d+|\s*[（(]\d+[)）])$", "", desc).strip()
            rel_name = ("イラスト/" if kind == "illust" else "") + unicodedata.normalize("NFC", os.path.relpath(path, SRC_DIR))
            items.append((shop, desc, ("1" if kind == "illust" else "0") + rel_name, path, kind))
    return items


def convert(path, shop, n):
    from PIL import Image, ImageOps
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    raw = open(path, "rb").read()
    h = hashlib.sha1(raw + str(QUALITY).encode()).hexdigest()[:10]
    base = "%s-r%d-%d-%s" % (shop["area"], shop["idx"], n, h)
    big_p, small_p = os.path.join(OUT_DIR, base + ".webp"), os.path.join(OUT_DIR, base + "-s.webp")
    if os.path.exists(big_p) and os.path.exists(small_p):
        with Image.open(big_p) as im:
            return base, im.size
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        big = im.copy()
        big.thumbnail((BIG, BIG), Image.LANCZOS)
        small = im.copy()
        small.thumbnail((SMALL, SMALL), Image.LANCZOS)
        # exif を渡さないので、撮影場所などの情報は書き出さない
        big.save(big_p, "WEBP", quality=QUALITY, method=6)
        small.save(small_p, "WEBP", quality=QUALITY, method=6)
        return base, big.size


def main():
    args = sys.argv[1:]
    html, shops = load_shops()
    if "--list" in args:
        cur = None
        for s in shops:
            if s["areaName"] != cur:
                cur = s["areaName"]
                print("\n■ " + cur)
            print("  " + s["name"])
        return
    check = "--check" in args
    items = collect()
    if not items:
        print("photos/ramen/ と photos/ramen-illust/ に画像がありません。")
    os.makedirs(OUT_DIR, exist_ok=True)
    manifest, errors, done, used = {}, [], {}, set()
    for shop_label, desc, sortkey, path, kind in sorted(items, key=lambda x: x[2]):
        rel = sortkey[1:]
        shop, err = find_shop(shop_label, shops)
        if err:
            errors.append("  ・%s … %s" % (rel, err))
            continue
        key = shop["area"] + "|" + shop["name"]
        n = len(manifest.get(key, [])) + 1
        if check:
            manifest.setdefault(key, []).append(rel)
            done.setdefault((shop["areaName"], shop["name"]), []).append(rel + (" 〔説明：%s〕" % desc if desc else ""))
            continue
        try:
            base, (w, h) = convert(path, shop, n)
        except Exception as e:  # 壊れた画像など
            errors.append("  ・%s … 画像を開けませんでした（%s）" % (rel, e))
            continue
        used.update({base + ".webp", base + "-s.webp"})
        if kind == "illust":
            alt = shop["name"] + "の" + (desc or shop["signature"] or "ラーメン") + "（イメージイラスト）"
        else:
            alt = shop["name"] + "の" + (desc or "ラーメン")
        manifest.setdefault(key, []).append({"src": URL_DIR + base + ".webp", "th": URL_DIR + base + "-s.webp",
                                             "w": w, "h": h, "alt": alt, "cap": desc, "kind": kind})
        done.setdefault((shop["areaName"], shop["name"]), []).append(rel)
    print("【写真を付けた店】" if not check else "【写真が付く予定の店（まだ書き換えていません）】")
    for (area, name), files in sorted(done.items()):
        print("  %s（%s）… %d枚" % (name, area, len(files)))
        for f in files:
            print("      " + f)
    if not done:
        print("  なし")
    if errors:
        print("\n【付けられなかった写真】ファイル名の店名を、サイトの店名に合わせてください（--list で一覧）")
        print("\n".join(errors))
    if check:
        return
    data = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    new_html, k = re.subn(r'(<script type="application/json" id="ramenPhotos">)(.*?)(</script>)',
                          lambda m: m.group(1) + data + m.group(3), html, count=1, flags=re.S)
    if k != 1:
        sys.exit("NG ページに写真一覧の置き場（id=\"ramenPhotos\"）がありません")
    if new_html != html:
        open(PAGE, "w", encoding="utf-8").write(new_html)
    removed = 0
    for f in os.listdir(OUT_DIR):
        if f.endswith(".webp") and f not in used:
            os.remove(os.path.join(OUT_DIR, f))
            removed += 1
    total = sum(len(v) for v in manifest.values())
    print("\n写真一覧を更新しました：%d店・%d枚%s" % (len(manifest), total, "（使われなくなった画像 %d 個を削除）" % removed if removed else ""))
    print("サイトに出すには: git add -A && git commit -m \"ラーメンの写真を追加\" && git push")


if __name__ == "__main__":
    main()
