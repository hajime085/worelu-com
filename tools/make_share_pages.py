#!/usr/bin/env python3
"""シェア用の小さなページと画像を作る。

使い方（ターミナルで）:
    python3 tools/make_share_pages.py

なぜ要るか:
    サイトは1枚のページ（index.html）なので、温泉地のリンク（https://worelu.com/#kinosaki）を
    X や LINE に貼っても、どのページでも同じ題と画像になる。しかも X は worelu.com の情報を
    前のサイトのころのまま覚えていて、古い題が出る。
    そこで温泉地・特集ごとに public/s/<id>/index.html を作る。中身は
      ・その温泉地／特集の題・説明・画像（og:* と twitter:*）
      ・開いた人をすぐ https://worelu.com/#<id> へ移す仕組み
    だけ。シェアボタンはこのアドレス（https://worelu.com/s/<id>/）を使う。

画像（public/s/og/<id>.jpg、1200×630）:
    ・温泉地の写真（public/img/<id>.jpg）があればそれを切り抜いて使う
    ・まだ写真がない温泉地は、ちょうちんのロゴと温泉地名を入れたカードを作る
    ・特集は特集の画像を切り抜いて使う
    温泉地のイラストや写真を差し替えたら、もう一度動かすこと。
"""
import html
import json
import os
import re
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, "public")
PAGE = os.path.join(PUB, "index.html")
OUT = os.path.join(PUB, "s")
OG = os.path.join(OUT, "og")
SITE = "https://worelu.com/"
NAME = "今夜の宿と一杯"
FONT_B = "/System/Library/Fonts/ヒラギノ角ゴシック W8.ttc"
FONT_M = "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc"
LOGO = os.path.join(PUB, "icon-512.png")


def load():
    js = r"""
const fs=require("fs");const h=fs.readFileSync(process.argv[2],"utf8");
function grab(v){const i=h.indexOf("var "+v);const j=h.indexOf("[",i);let d=0,k=j,q=null;
 for(;;k++){const c=h[k];if(q){if(c=="\\"){k++;continue}if(c==q)q=null;continue}
  if(c=='"'||c=="'")q=c;else if(c=="[")d++;else if(c=="]"){d--;if(!d)break}}
 return eval(h.slice(j,k+1))}
const A=grab("AREAS").map(a=>({id:a.id,name:a.name,pref:a.pref,about:a.about,img:a.img,food:a.foodName||"ラーメン"}));
const F=grab("FEATURES").map(f=>({id:f.id,title:f.title,lead:f.lead,img:f.img}));
process.stdout.write(JSON.stringify({A,F}));
"""
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
    try:
        return json.loads(subprocess.run(["node", f.name, PAGE], capture_output=True, text=True, check=True).stdout)
    finally:
        os.unlink(f.name)


def clean(s):
    return re.sub(r"[​­]", "", s or "").strip()


def short(s, n=110):
    s = clean(s)
    return s if len(s) <= n else s[:n - 1] + "…"


def crop(src, dst):
    subprocess.run(["magick", src, "-resize", "1200x630^", "-gravity", "center", "-extent", "1200x630",
                    "-strip", "-quality", "82", dst], check=True)


def card(dst, title, sub):
    """写真がまだない温泉地のカード。生成り色の地に、ちょうちんのロゴと名前。"""
    subprocess.run([
        "magick", "-size", "1200x630", "xc:#FFF6EA",
        # 下の帯
        "-fill", "#F0648C", "-draw", "rectangle 0,540 1200,630",
        "-fill", "#43302A", "-draw", "rectangle 0,532 1200,540",
        # ロゴ
        "(", LOGO, "-resize", "300x300", ")", "-gravity", "west", "-geometry", "+70-40", "-composite",
        # 名前（長い名前は枠に合わせて小さくする）
        "(", "-background", "none", "-fill", "#43302A", "-font", FONT_B, "-size", "760x150",
        "-gravity", "west", "caption:" + title, ")", "-gravity", "northwest", "-geometry", "+410+140", "-composite",
        "(", "-background", "none", "-fill", "#6B5A52", "-font", FONT_M, "-pointsize", "40", "-interline-spacing", "8", "-size", "760x",
        "-gravity", "northwest", "caption:" + sub, ")", "-gravity", "northwest", "-geometry", "+414+305", "-composite",
        "-fill", "#FFFFFF", "-font", FONT_B, "-pointsize", "38", "-gravity", "southwest",
        "-annotate", "+70+24", NAME + "　worelu.com",
        "-quality", "88", dst], check=True)


def page(path, title, desc, url_to, image):
    t, d = html.escape(title), html.escape(desc)
    share_url = SITE + path + "/"
    body = f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{t}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="{html.escape(url_to)}">
<meta name="description" content="{d}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="{NAME}">
<meta property="og:locale" content="ja_JP">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:url" content="{share_url}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{image}">
<meta http-equiv="refresh" content="0;url={html.escape(url_to)}">
<script>location.replace({json.dumps(url_to)});</script>
</head>
<body><p><a href="{html.escape(url_to)}">{t}</a></p></body>
</html>
"""
    os.makedirs(os.path.join(PUB, path), exist_ok=True)
    with open(os.path.join(PUB, path, "index.html"), "w", encoding="utf-8") as f:
        f.write(body)


def main():
    data = load()
    os.makedirs(OG, exist_ok=True)
    made = []
    for a in data["A"]:
        jpg = os.path.join(OG, a["id"] + ".jpg")
        photo = os.path.join(PUB, "img", a["id"] + ".jpg")
        if os.path.exists(photo):
            crop(photo, jpg)
        else:
            card(jpg, clean(a["name"]), "%s\n宿と、湯上がりに歩いて行ける%s" % (clean(a["pref"]), clean(a["food"])))
        title = "%s（%s）の宿と、湯上がりに歩いて行ける%s｜%s" % (clean(a["name"]), clean(a["pref"]), clean(a["food"]), NAME)
        page("s/" + a["id"], title, short(a["about"]), SITE + "#" + a["id"], SITE + "s/og/%s.jpg" % a["id"])
        made.append(a["id"])
    for f in data["F"]:
        jpg = os.path.join(OG, "tokushu-" + f["id"] + ".jpg")
        crop(os.path.join(PUB, f["img"].lstrip("/")), jpg)
        page("s/tokushu-" + f["id"], clean(f["title"]) + "｜" + NAME, short(f["lead"]),
             SITE + "#tokushu-" + f["id"], SITE + "s/og/tokushu-%s.jpg" % f["id"])
        made.append("tokushu-" + f["id"])
    # サイト全体
    jpg = os.path.join(OG, "top.jpg")
    card(jpg, NAME, "宿と、湯上がりに歩いて行けるラーメン\n温泉×ラーメンのガイド")
    page("s", NAME + "｜宿と、歩いて行けるラーメン。温泉×ラーメン特化ガイド",
         "温泉地ごとに、泊まりたい宿と、湯上がりに歩いて行けるラーメン店を紹介するガイドです。",
         SITE, SITE + "s/og/top.jpg")
    print("作ったページ:", len(made) + 1)


if __name__ == "__main__":
    main()
