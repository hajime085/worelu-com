#!/usr/bin/env python3
"""新しい温泉地を足したあとに動かす点検。座標の確認と修正、天気予報の対応づけをまとめてやる。

使い方（ターミナルで）:
    tools/area_check.sh              … まだ点検していない地域だけ点検して、直せるものは直す
    tools/area_check.sh --dry        … 何も書き換えずに、結果だけ見る
    tools/area_check.sh --area zao   … 指定した地域（IDで指定）を点検し直す
    tools/area_check.sh --all        … 全地域を点検し直す（20分ほどかかる）

1. 天気予報
   ページの WX_AREAS（地域ごとの予報区・気温の観測点・温泉街の標高）に、まだない地域を足す。
   予報区は地域の中心の市町村から、観測点はいちばん近いものを気象庁の一覧から選ぶ。
2. 座標
   各場所（見どころ・宿・ラーメン）の位置を、次の2つと突き合わせる。
     ・OpenStreetMap にある同じ名前の施設（看板・道・公園など広いものは除く）
     ・国土地理院の住所検索（「○番○号」まで一致したときだけ使う。「○番地」は代表点がずれるので使わない）
   35m 以上ずれていて、上のどちらかで確かめられたものだけ直す。確かめられなかったものは一覧で出す。
   点検した地域は tools/area_check_done.json に記録し、次からは飛ばす。
"""
import difflib
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "public", "index.html")
DONE = os.path.join(ROOT, "tools", "area_check_done.json")
UA = {"User-Agent": "konya-area-check/1.0"}
FIX_M = 35
WIDE = ("highway/", "natural/", "landuse/", "place/", "boundary/", "waterway/", "leisure/park", "leisure/nature_reserve",
        "leisure/garden", "tourism/attraction", "water/", "landuse/reservoir", "leisure/ski", "route/", "information/", "aerialway/", "amenity/fountain")


def get(url, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:
            time.sleep(2 + k * 2)
    return None


def dist(a, b, c, d):
    R, t = 6371000, math.radians
    x = math.sin(t(c - a) / 2) ** 2 + math.cos(t(a)) * math.cos(t(c)) * math.sin(t(d - b) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))


def strip_paren(s):
    return re.sub(r"[（(].*?[)）]", "", s or "")


def nname(s):
    return re.sub(r"[\s・\-ー－　​]", "", strip_paren(s))


def load_areas(html):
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
    js = ("var AREAS=" + html[j:k + 1] + ";process.stdout.write(JSON.stringify(AREAS.map(a=>({id:a.id,name:a.name,pref:a.pref,"
          "places:[].concat(...['spots','inns','ramens'].map(kd=>(a[kd]||[]).map((s,i)=>({kind:kd,i,name:s.name,addr:s.addr||'',lat:s.lat,lng:s.lng}))))}))));")
    # 地域が増えるとコマンドの引数に入りきらないので、一時ファイルに書いてから node で読む
    import tempfile, os
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
        f.write(js)
    try:
        return json.loads(subprocess.run(["node", f.name], capture_output=True, text=True, check=True).stdout)
    finally:
        os.unlink(f.name)


# ---------------------------------------------------------------- 天気
def muni_table():
    txt = urllib.request.urlopen(urllib.request.Request("https://maps.gsi.go.jp/js/muni.js", headers=UA), timeout=25).read().decode("utf-8")
    t = {}
    for m in re.finditer(r'MUNI_ARRAY\["(\d+)"\] = \'([^\']+)\'', txt):
        t[m.group(1)] = m.group(2).split(",")[3].replace("　", "").replace(" ", "")
    return t


def center_of(a):
    pts = [(p["lat"], p["lng"]) for p in a["places"] if isinstance(p["lat"], (int, float))]
    return sorted(x[0] for x in pts)[len(pts) // 2], sorted(x[1] for x in pts)[len(pts) // 2]


def weather_entry(a, AREA, AM, cache):
    lat, lng = center_of(a)
    rv = get("https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=%f&lon=%f" % (lat, lng))
    muni = rv["results"]["muniCd"]
    # 政令市の区（例：名古屋市中区 23106）は、気象庁の区分けでは市（2310000）で持っているので、区で見つからなければ市で探す
    cands = [muni + "00"] + [k for k in AREA["class20s"] if k.startswith(muni)] + [muni[:4] + "000", muni[:3] + "0000"]
    c20 = next(k for k in cands if k in AREA["class20s"])
    c15 = AREA["class20s"][c20]["parent"]
    c10 = AREA["class15s"][c15]["parent"]
    off = AREA["class10s"][c10]["parent"]
    if off not in cache:
        cache[off] = get("https://www.jma.go.jp/bosai/forecast/data/forecast/%s.json" % off)
    d = cache[off]

    def amll(code):
        s = AM.get(code)
        return (s["lat"][0] + s["lat"][1] / 60, s["lon"][0] + s["lon"][1] / 60) if s else None

    def nearest(lst):
        best = None
        for x in lst:
            ll = amll(x["area"]["code"])
            if ll:
                dd = dist(lat, lng, *ll)
                if not best or dd < best[2]:
                    best = (x["area"]["code"], x["area"]["name"], dd)
        return best
    t3 = nearest(d[0]["timeSeries"][2]["areas"])
    tw = nearest(d[1]["timeSeries"][1]["areas"])
    wk = [x["area"]["code"] for x in d[1]["timeSeries"][0]["areas"]]
    el = get("https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=%f&lat=%f&outtype=JSON" % (lng, lat)) or {}
    elev = el.get("elevation")
    elev = round(float(elev)) if elev not in (None, "-----", "") else None
    oname, cname = AREA["offices"][off]["name"], AREA["class10s"][c10]["name"]
    label = oname + ("" if cname in oname else " " + cname)
    return [off, c10, label, c10 if c10 in wk else wk[0], t3[0], t3[1], AM[t3[0]]["alt"], tw[0], tw[1], AM[tw[0]]["alt"], elev]


def update_weather(html, areas, only, dry):
    m = re.search(r"var WX_AREAS = (\{.*?\});\n", html)
    if not m:
        print("※ ページに天気の表（WX_AREAS）がありません。天気の点検は飛ばします。")
        return html, []
    table = json.loads(m.group(1))
    todo = [a for a in areas if a["id"] not in table or a["id"] in only]
    if not todo:
        print("天気：全地域に対応づけ済み")
        return html, []
    AREA = get("https://www.jma.go.jp/bosai/common/const/area.json")
    AM = get("https://www.jma.go.jp/bosai/amedas/const/amedastable.json")
    cache, added = {}, []
    for a in todo:
        try:
            e = weather_entry(a, AREA, AM, cache)
        except Exception as ex:
            print("天気：%s を対応づけできませんでした（%s）" % (a["name"], ex))
            continue
        table[a["id"]] = e
        note = ""
        if e[10] is not None:
            dt = round((e[10] - e[6]) * 0.006)
            if abs(dt) >= 2:
                note = "・温泉街は観測点より約%d℃%s" % (abs(dt), "低め" if dt > 0 else "高め")
        added.append("  %s … 予報区「%s」、気温は%s（標高%sm）、温泉街の標高約%sm%s" % (a["name"], e[2], e[5], e[6], e[10], note))
    print("天気：%d地域を対応づけました" % len(added) if not dry else "天気：%d地域を対応づけます（--dry のため書き換えなし）" % len(added))
    print("\n".join(added))
    new = "var WX_AREAS = " + json.dumps(table, ensure_ascii=False, separators=(",", ":")) + ";\n"
    return html[:m.start()] + new + html[m.end():], added


# ---------------------------------------------------------------- 座標
def check_place(a, p, muni):
    """戻り値: (直す先 or None, 理由)"""
    d = 0.015
    vb = "%f,%f,%f,%f" % (p["lng"] - d, p["lat"] + d, p["lng"] + d, p["lat"] - d)
    q = nname(p["name"])
    res = get("https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"format": "jsonv2", "q": q, "countrycodes": "jp", "viewbox": vb, "bounded": 1, "limit": 5})) or []
    time.sleep(1.1)
    osm = []
    for r in res:
        nm = nname(r.get("name") or "")
        typ = r.get("category", "") + "/" + r.get("type", "")
        if not nm or not (nm in q or q in nm) or typ.startswith(WIDE):
            continue
        # 名前の後ろに何か付いたもの（「○○ 離れ湯」「○○ 駐車場」など）は、同じ施設の別の建物のことがあるので使わない
        if len(nm) > len(q) and nm.startswith(q):
            continue
        if re.search(r"駐車場|入口|入り口|乗り場|売店|別館|離れ|案内所|バス停", nm) and not re.search(r"駐車場|入口|入り口|乗り場|売店|別館|離れ|案内所|バス停", q):
            continue
        dd = dist(p["lat"], p["lng"], float(r["lat"]), float(r["lon"]))
        if dd <= 1500:
            osm.append((dd, float(r["lat"]), float(r["lon"]), r.get("name"), typ))
    osm.sort()
    gsi = None
    if p["addr"] and muni:
        ad = strip_paren(p["addr"]).strip()
        g = get("https://msearch.gsi.go.jp/address-search/AddressSearch?" + urllib.parse.urlencode(
            {"q": a["pref"] + ("" if muni in ad else muni) + ad})) or []
        for r in g[:3]:
            t = r["properties"]["title"]
            lng, lat = r["geometry"]["coordinates"]
            dd = dist(p["lat"], p["lng"], lat, lng)
            nums = re.findall(r"\d+", ad.translate(str.maketrans("０１２３４５６７８９", "0123456789")))
            tn = re.findall(r"\d+", t.translate(str.maketrans("０１２３４５６７８９", "0123456789")))
            if nums and "付近" not in p["addr"] and nums[0] in tn and dd <= 3000:
                gsi = (dd, lat, lng, t)
                break
    if osm:
        dd, lat, lng, nm, typ = osm[0]
        agree = gsi and dist(lat, lng, gsi[1], gsi[2]) <= 80
        return ((lat, lng, dd, "OpenStreetMap「%s」%s" % (nm, "＋住所" if agree else "")) if dd >= FIX_M else None), "ok"
    if gsi and "号" in gsi[3] and gsi[0] <= 400:
        return ((gsi[1], gsi[2], gsi[0], "住所「%s」" % gsi[3]) if gsi[0] >= FIX_M else None), "ok"
    if gsi and gsi[0] >= FIX_M:
        return None, "番地の住所とだけ %dm ずれ（確かめられないので動かさない）" % gsi[0]
    return None, "照合できる情報なし"


def apply_fix(html, area_id, p, lat, lng):
    a0 = html.find('id:"%s"' % area_id)
    k0 = html.find(p["kind"] + ":[", a0)
    p0 = html.find('name:"%s"' % p["name"], k0)
    nxt = html.find("{name:", p0 + 1)
    seg = html[p0:nxt]
    m = re.search(r"lat:\s*([-\d.]+),\s*lng:\s*([-\d.]+)", seg)
    if not m or abs(float(m.group(1)) - p["lat"]) > 1e-6:
        raise RuntimeError("座標の書き換え位置が見つからない：" + p["name"])
    seg = seg[:m.start()] + "lat:%.7f, lng:%.7f" % (lat, lng) + seg[m.end():]
    return html[:p0] + seg + html[nxt:]


def main():
    args = sys.argv[1:]
    dry = "--dry" in args
    only = set()
    if "--area" in args:
        only = {args[args.index("--area") + 1]}
    html = open(PAGE, encoding="utf-8").read()
    areas = load_areas(html)
    ids = {a["id"] for a in areas}
    if only - ids:
        sys.exit("その地域IDはありません。ある地域：" + "、".join(sorted(ids)))
    done = json.load(open(DONE, encoding="utf-8")) if os.path.exists(DONE) else {}
    html, _ = update_weather(html, areas, only, dry)
    # エリアガイドの地域カードの並び（PICKER_GROUPS）に入っていない地域を知らせる
    pg = re.search(r"var PICKER_GROUPS = \[(.*?)\];", html, re.S)
    if pg:
        listed = set(re.findall(r'"([a-z0-9]+)"', pg.group(1)))
        missing = [a["name"] + "（" + a["id"] + "）" for a in areas if a["id"] not in listed]
        if missing:
            print("※ エリアガイドの地域カードの並び（PICKER_GROUPS）に入っていない地域：" + "、".join(missing))
            print("   public/index.html の PICKER_GROUPS の地方の ids に、北から順に足してください。")

    if "--all" in args:
        targets = areas
    elif only:
        targets = [a for a in areas if a["id"] in only]
    else:
        targets = [a for a in areas if a["id"] not in done]
    if not targets:
        print("座標：点検していない地域はありません")
    else:
        print("\n座標：%d地域・%d か所を点検します（1か所2〜3秒）" % (len(targets), sum(len(a["places"]) for a in targets)))
        mt = muni_table()
        for a in targets:
            lat, lng = center_of(a)
            rv = get("https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=%f&lon=%f" % (lat, lng)) or {}
            cd = rv.get("results", {}).get("muniCd", "")
            muni = mt.get(cd) or mt.get(cd.lstrip("0"), "")
            fixed, unsure = [], []
            for p in a["places"]:
                if not isinstance(p["lat"], (int, float)):
                    unsure.append("  ・%s … 座標がありません" % p["name"])
                    continue
                fix, why = check_place(a, p, muni)
                if fix:
                    html = apply_fix(html, a["id"], p, fix[0], fix[1])
                    fixed.append("  ・%s … %dm 移動（%s）" % (p["name"], fix[2], fix[3]))
                elif why != "ok":
                    unsure.append("  ・%s … %s" % (p["name"], why))
            print("\n■ %s：%d か所を%s、確かめられなかったもの %d か所" % (a["name"], len(fixed), "直します" if dry else "直しました", len(unsure)))
            for x in fixed:
                print(x)
            if unsure:
                print("  （確かめられなかったもの）")
                for x in unsure:
                    print("  " + x)
            done[a["id"]] = {"checked": time.strftime("%Y-%m-%d"), "fixed": len(fixed), "unsure": len(unsure)}
    if dry:
        print("\n--dry のため、ページは書き換えていません。")
        return
    open(PAGE, "w", encoding="utf-8").write(html)
    json.dump(done, open(DONE, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("\nページを更新しました。サイトに出すには: git add -A && git commit -m \"地域の点検\" && git push")


if __name__ == "__main__":
    main()
