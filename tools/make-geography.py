"""Build map geometry from the MIT-licensed PA4KEV/japan-vector-map.
Run with the original japan-prefectures.svg as the first argument.
The output is used by the existing region selector (the site's own region groupings).
"""
import sys, json, xml.etree.ElementTree as ET
from pathlib import Path
N="{http://www.w3.org/2000/svg}"
L="{http://www.inkscape.org/namespaces/inkscape}label"
GROUPS = {
 "hokkaido": "hokkaido rishirishima rebunshima okushirishima",
 "tohoku": "iwate aomori akita yamagata miyagi fukushima",
 "hokuriku": "nigata toyama ishikawa fukui sado",
 "kanto": "nagano gunma tochigi ibaraki saitama chiba tokyo kanagawa yamanashi oshima-kanto",
 "tokai": "gifu shizuoka aichi mie",
 "kinki": "kyoto shiga hyogo osaka nara wakayama awaji",
 "chugoku": "hiroshima tottori shimane okayama yamaguchi okinoshima nishinoshima",
 "shikoku": "ehime tokushima kochi kagawa shodoshima",
 "kyushu": "kumamoto fukuoka saga nagasaki oita miyazaki kagoshima tsushima oshima-kyuushuu shimoshima yakushima tanegashima shimokoshikijima nakadorishima nagashima kamikoshikijima ikishima fukueshima toshima tokunoshima okinawa",
}
# The main map is cropped to populated travel regions; outlying Okinawa islands
# use a labelled inset. Region lines/prefecture paths retain the source geometry.
# Point coordinates are in the original SVG viewBox after its parent translation.
LABELS = {
 "hokkaido": [1090, 220, 1090, 220, "北海道"],
 "tohoku": [1130, 590, 965, 620, "東北"],
 "hokuriku": [630, 665, 759, 771, "北陸"],
 "kanto": [1110, 895, 850, 900, "関東甲信"],
 "tokai": [832, 1150, 705, 1001, "東海"],
 "kinki": [640, 1240, 559, 1033, "近畿"],
 "chugoku": [340, 880, 365, 1006, "中国"],
 "shikoku": [420, 1290, 421, 1123, "四国"],
 "kyushu": [145, 1450, 219, 1260, "九州・沖縄"],
}
r=ET.parse(sys.argv[1]).getroot()
ps={g.get(L):[p.attrib["d"] for p in g.findall(N+"path")] for g in r.iter(N+"g") if g.findall(N+"path")}
out={}
for region, names in GROUPS.items():
    missing=[n for n in names.split() if n not in ps]
    assert not missing, missing
    out[region]={"paths":[{"d":d,"inset":name in ["okinawa","tokunoshima","oshima-kyuushuu"]} for name in names.split() for d in ps[name]],"label":LABELS[region]}
dest=Path("public/assets/worelu-design/geography.js")
dest.write_text("/* Derived from PA4KEV/japan-vector-map (MIT); see geography-LICENSE.txt. */\nwindow.WoreluGeography = "+json.dumps(out,ensure_ascii=False,separators=(",",":"))+";\n")
print("Regions",len(out),"paths",sum(len(g["paths"]) for g in out.values()),"bytes",dest.stat().st_size)
