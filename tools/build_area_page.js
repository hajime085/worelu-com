#!/usr/bin/env node
/* エリア別静的ページ生成 v2（SEO用・本サイトのデザイン部品を再利用）。
   使い方: node build_area_page.js <areaId> <outFile> [pageUrl]
   本サイト index.html から AREAS・メインCSS・アイコン・見どころ写真JSONを取り込み、
   エリア1件分の静的HTML（専用タイトル/説明文/構造化データ/実コンテンツ）を書き出す。 */
const fs = require('fs');
const path = require('path');

const [areaId, outFile, pageUrlArg] = process.argv.slice(2);
if (!areaId || !outFile) { console.error('usage: node build_area_page.js <areaId> <outFile> [pageUrl]'); process.exit(1); }

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

/* --- 本サイトの部品を抽出 --- */
const mainCss = src.match(/<style>([\s\S]*?)<\/style>/)[1];
const spStart = src.lastIndexOf('<svg width="0" height="0"', src.indexOf('id="i-logo"'));
const sprite = src.slice(spStart, src.indexOf('</svg>', spStart) + 6);
let SPOT_PHOTOS = {};
try {
  const m = src.match(/<script type="application\/json" id="spotPhotos">([\s\S]*?)<\/script>/);
  if (m) SPOT_PHOTOS = JSON.parse(m[1]);
} catch (e) { /* 写真なしで続行 */ }

const s = src.indexOf('var AREAS = ');
let i = src.indexOf('[', s), d = 0, e = -1;
for (let j = i; j < src.length; j++) { if (src[j] === '[') d++; else if (src[j] === ']') { d--; if (!d) { e = j; break; } } }
const AREAS = eval(src.slice(i, e + 1));
let FEATURES = [];
try {
  const fs2 = src.indexOf('var FEATURES = ');
  let fi = src.indexOf('[', fs2), fd = 0, fe = -1;
  for (let j = fi; j < src.length; j++) { if (src[j] === '[') fd++; else if (src[j] === ']') { fd--; if (!fd) { fe = j; break; } } }
  FEATURES = eval(src.slice(fi, fe + 1));
} catch (err) { /* 特集リンクなしで続行 */ }
const a = AREAS.find(x => x.id === areaId);
if (!a) { console.error('area not found:', areaId); process.exit(1); }

const SITE = 'https://worelu.com';
const pageUrl = pageUrlArg || (SITE + '/onsen/' + a.id + '/');
const clean = t => String(t == null ? '' : t).replace(/[\u200b\u00ad]/g, '');
const esc = t => clean(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* 長文の段落分け（2026-12-23）：本サイト index.html の splitParas と同一規則。
   150字超を文単位で2文ずつ段落に分ける。入れるのは段落だけで文言は変えない。 */
function splitParas(text) {
  const t = String(text == null ? '' : text);
  if (t.length <= 150) return [t];
  const sents = t.match(/[^。！？]*[。！？]+[」』）〉】]?|[^。！？]+$/g) || [t];
  const paras = [];
  for (let i = 0; i < sents.length; i += 2) paras.push(sents.slice(i, i + 2).join(''));
  if (paras.length > 2) {
    const lastSents = (paras[paras.length - 1].match(/。|！|？/g) || []).length;
    if (lastSents === 1) paras[paras.length - 2] += paras.pop();
  }
  return paras;
}
const parasHtml = (text, cls) => splitParas(text).map(p => cls ? '<p class="' + cls + '">' + esc(p) + '</p>' : '<p>' + esc(p) + '</p>').join('\n');
const abs = u => u && u.startsWith('/') ? SITE + u : u;
const heroImg = abs(a.img);
const regionName = { hokkaido: '北海道', tohoku: '東北', kanto: '関東', chubu: '中部', hokuriku: '北陸', kinki: '近畿', chugoku: '中国', shikoku: '四国', kyushu: '九州', okinawa: '沖縄' }[a.region] || '';
const foodWord = a.foodName || 'ラーメン';

const title = a.name + '（' + a.pref + '）の宿と、湯上がりに歩いて行ける' + foodWord + '｜今夜の宿と一杯';
const desc = clean(a.about).slice(0, 110) + ' 宿' + a.inns.length + '軒・' + foodWord + a.ramens.length + '店・見どころ' + a.spots.length + '件を、距離と徒歩時間つきで紹介します。';

/* --- 距離計算（本サイト nearRamenLine と同じ方式） --- */
function distM(p, q) {
  if (typeof p.lat !== 'number' || typeof q.lat !== 'number') return null;
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (q.lat - p.lat) * rad, dLng = (q.lng - p.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const walkMin = m => Math.max(1, Math.round(m / 80));
const carMin = m => Math.max(3, Math.round(m / 1000 * 1.5));
const fmtDist = m => m < 1000 ? Math.round(m) + 'm' : (m / 1000).toFixed(1).replace(/\.0$/, '') + 'km';
function nearLine(inn) {
  let best = null;
  for (const r of a.ramens) { const dd = distM(inn, r); if (dd != null && (!best || dd < best.dist)) best = { item: r, dist: dd }; }
  if (!best) return '';
  const far = best.dist > 2000;
  return '<p class="near-line near-big"><span class="near-top"><svg aria-hidden="true"><use href="#i-bowl"/></svg><span class="near-label">' +
    (a.foodName ? '一番近い夜の一杯：' : '一番近いラーメン：') + '</span></span><b class="near-name">' + esc(best.item.name) + '</b><span class="near-dist">まで' +
    (far ? '車で約' + carMin(best.dist) + '分<span class="nw">（直線距離' + fmtDist(best.dist) + '・車換算の目安）</span>'
         : '徒歩約' + walkMin(best.dist) + '分<span class="nw">（直線距離' + fmtDist(best.dist) + '・徒歩換算の目安）</span>') + '</span></p>';
}

/* --- カード群（本サイトの innCard / ramenCard / spotCard と同じ部品） --- */
function innPhoto(inn) {
  const m = /HOTEL%2F(\d+)/.exec(inn.rt || '');
  if (!m) return '';
  const u = 'https://img.travel.rakuten.co.jp/share/HOTEL/' + m[1] + '/' + m[1] + '.jpg';
  return '<a class="iphoto" href="' + esc(inn.rt) + '" target="_blank" rel="sponsored noopener" aria-label="' + esc(inn.name) + 'を楽天トラベルで見る">' +
    '<img src="' + u + '" alt="' + esc(inn.name) + 'の写真" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.remove()">' +
    '<span class="iphoto-src">写真：楽天トラベル</span></a>';
}
const innCards = a.inns.map(inn =>
  '<article class="card">' + innPhoto(inn) +
  '<div class="inn-head"><div class="inn-head-main"><div class="card-top"><h4>' + esc(inn.name) + '</h4></div>' +
  (inn.threads ? '<div class="badges"><span class="badge threads">Threadsで紹介</span></div>' : '') + '</div>' +
  (inn.rating ? '<p class="rate-line"><span class="rate-star" aria-hidden="true">★</span>' + esc(inn.rating) + ' <span>口コミ ' + esc(inn.reviews) + '件（楽天トラベル・2026年11月確認）</span></p>' : '') + '</div>' +
  '<p class="inn-state">' + esc(inn.state) + '</p>' +
  nearLine(inn) +
  '<div class="price-row"><span class="price">' + esc(inn.price) + '<small> 〜／1名（2名1室・目安）</small></span></div>' +
  parasHtml(inn.text, '') +
  '<span class="watch-note">' + esc(inn.note) + '</span>' +
  '<div class="card-foot inn-foot"><a class="btn btn-pink inn-cta" href="' + esc(inn.rt) + '" target="_blank" rel="sponsored noopener">楽天トラベルで空室を見る</a>' +
  '<a class="inn-detail-link" href="' + SITE + '/#' + a.id + '">宿の詳細・周辺情報を見る</a></div>' +
  '</article>'
).join('\n');

const ramenCards = a.ramens.map(r =>
  '<article class="card">' +
  '<div class="card-top"><h4><svg style="color:var(--coral)" aria-hidden="true"><use href="#i-bowl"/></svg>' + esc(r.name) + '</h4></div>' +
  ((r.threads || r.night) ? '<div class="rc-tags">' +
    (r.night ? '<span class="rc-night"><svg aria-hidden="true"><use href="#i-moon"/></svg>夜21時以降も営業</span>' : '') +
    (r.threads ? '<span class="badge threads">Threadsで紹介</span>' : '') + '</div>' : '') +
  '<div class="rc-sig"><span class="rc-sig-l">看板の一杯</span><span class="rc-sig-v">' + esc(r.signature) + '</span></div>' +
  '<dl class="rc-info">' +
  '<div class="rc-walk"><dt><svg aria-hidden="true"><use href="#i-walk"/></svg>歩いて</dt><dd>' + esc(r.walk).replace(/(徒歩約?[0-9]+分)/g, '<span class="nw">$1</span>') + '</dd></div>' +
  '<div class="rc-time"><dt><svg aria-hidden="true"><use href="#i-clock"/></svg>営業</dt><dd>' + esc(r.late) + '</dd></div>' +
  '</dl>' +
  parasHtml(r.text, 'rc-text') + '</article>'
).join('\n');

function spotPhoto(sp) {
  const ph = SPOT_PHOTOS[a.id + '|' + sp.name];
  if (!ph || !ph.length) return '';
  const p = ph[0];
  return '<div class="rphoto"><img src="' + abs(p.src) + '" alt="' + esc(p.alt || sp.name) + '" loading="lazy" decoding="async"></div>' +
    '<p class="photo-cap">写真：写真AC</p>';
}
const spotCards = a.spots.map(sp =>
  '<article class="card">' + spotPhoto(sp) +
  '<div class="card-top"><h4>' + esc(sp.name) + '</h4></div>' +
  (sp.threads ? '<div class="badges"><span class="badge threads">Threadsで紹介</span></div>' : '') +
  '<p class="spot-meta">' + esc(sp.meta + (sp.addr ? ' ・ ' + sp.addr : '')) + '</p>' +
  parasHtml(sp.text, '') + '</article>'
).join('\n');

const escRich = s => esc(s).replace(/&lt;b&gt;/g, '<b>').replace(/&lt;\/b&gt;/g, '</b>');
const courseItems = (a.course || []).map(c => '<li><time>' + esc(c.t) + '</time><span>' + escRich(c.w) + '</span></li>').join('\n');

/* --- 構造化データ --- */
const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebPage', '@id': pageUrl, url: pageUrl, name: title, description: desc, isPartOf: { '@type': 'WebSite', name: '今夜の宿と一杯', url: SITE + '/' } },
    {
      '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'トップ', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: regionName + 'の温泉地', item: SITE + '/' },
        { '@type': 'ListItem', position: 3, name: a.name, item: pageUrl }
      ]
    },
    {
      '@type': 'ItemList', name: a.name + 'の宿',
      itemListElement: a.inns.map((inn, k) => {
        const rv = parseFloat(inn.rating);
        const rc = parseInt(String(inn.reviews).replace(/[^0-9]/g, ''), 10);
        return {
        '@type': 'ListItem', position: k + 1,
        item: {
          '@type': 'LodgingBusiness', name: clean(inn.name), url: inn.rt,
          address: { '@type': 'PostalAddress', addressCountry: 'JP', addressRegion: a.pref, streetAddress: clean(inn.addr) },
          ...(Number.isFinite(rv) && Number.isFinite(rc) ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rv, reviewCount: rc } } : {}),
          priceRange: clean(inn.price) + '〜'
        }
        };
      })
    },
    {
      '@type': 'ItemList', name: a.name + 'の' + foodWord + '店',
      itemListElement: a.ramens.map((r, k) => ({
        '@type': 'ListItem', position: k + 1,
        item: {
          '@type': 'Restaurant', name: clean(r.name), servesCuisine: foodWord,
          address: { '@type': 'PostalAddress', addressCountry: 'JP', addressRegion: a.pref, streetAddress: clean(r.addr) }
        }
      }))
    }
  ]
};

const shareText = encodeURIComponent(title);
const shareUrl = encodeURIComponent(pageUrl);

const areaFeatures = FEATURES.filter(f => (f.areas || []).some(fa => fa.id === a.id));

/* 同じ地域の他エリアへのリンク（内部リンク）。同県のエリアを先に並べる */
const siblings = AREAS.filter(x => x.region === a.region && x.id !== a.id)
  .sort((x, y) => (y.pref === a.pref ? 1 : 0) - (x.pref === a.pref ? 1 : 0))
  .slice(0, 10);
const siblingLinks = siblings.map(x =>
  '<a class="sib" href="' + SITE + '/onsen/' + x.id + '/">' + esc(x.name) + '<small>' + esc(x.pref) + '</small></a>'
).join('');

const supplementCss = `
.crumbs{max-width:1200px;margin:0 auto;padding:12px 16px 0;font-size:calc(12.5px * var(--fs));color:var(--ink-soft)}
.crumbs a{color:var(--ink-soft);text-decoration:none}
.crumbs b{color:var(--ink)}
.area-main{max-width:1200px;margin:0 auto;padding:0 18px 40px}
.area-h1{font-size:calc(22px * var(--fs));font-weight:800;line-height:1.5;margin:10px 0 12px}
.area-cta{display:block;text-align:center;background:var(--pink);color:#fff;font-weight:800;border:1px solid var(--pink);box-shadow:none;padding:14px;border-radius:12px;text-decoration:none;font-size:calc(16px * var(--fs));margin:18px 0 6px}
.area-cta:active{transform:translateY(1px);box-shadow:none}
.course-list{list-style:none;margin:0;padding:0}
.course-list li{display:flex;gap:10px;padding:8px 2px;border-bottom:2px dashed var(--line)}
.course-list time{font-weight:800;color:var(--pink);flex:none;min-width:52px}
.course-list li>span{flex:1;min-width:0}
.photo-cap{font-size:calc(11px * var(--fs));color:var(--ink-soft);margin:4px 0 0;text-align:right}
.area-foot{max-width:1200px;margin:0 auto;padding:18px 16px 40px;border-top:2px solid var(--line);font-size:calc(12px * var(--fs));color:var(--ink-soft)}
.share a.share-btn{text-decoration:none}
.sibs{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}
.sib{display:inline-flex;flex-direction:column;border:1px solid var(--line);background:var(--surface);box-shadow:none;border-radius:12px;padding:7px 12px;text-decoration:none;color:var(--ink);font-weight:800;font-size:calc(13.5px * var(--fs));line-height:1.35}
.sib small{font-weight:700;color:var(--ink-soft);font-size:calc(11px * var(--fs))}
.btn-pink{background:var(--pink);border:1px solid var(--pink);box-shadow:none;border-radius:12px}
.btn-pink:active{transform:translateY(1px);box-shadow:none}
.area-cta{border:1px solid var(--pink);box-shadow:none}
.area-cta:active{transform:translateY(1px);box-shadow:none}
:root{--serif:"Shippori Mincho B1","Hiragino Mincho ProN","Hiragino Mincho Pro","YuMincho","Yu Mincho",serif;--cream-band:#FBF3DF;--cream-line:#EAD9AE}
.topnav{background:var(--bg);border-bottom:1px solid var(--line);box-shadow:none}
.brand-lantern{display:inline-flex;color:var(--pink);flex:none}
.brand-lantern svg{width:30px;height:30px}
.brand-name{font-family:var(--serif);font-weight:700}
.area-h1{font-family:var(--serif);font-weight:700}
.guide-hero .cap{font-family:var(--serif);font-weight:700}
h3.sub{font-family:var(--serif);font-weight:700}
.card{border:1px solid var(--line);box-shadow:none;border-radius:16px}
.card h4{font-family:var(--serif);font-weight:700}
.iphoto{border-bottom:1px solid var(--line)}
.inn-head{display:flex;align-items:flex-start;gap:10px}
.inn-head-main{flex:1;min-width:0}
.inn-head .rate-line{flex:none;text-align:right;margin:2px 0 0}
.inn-head .rate-line svg{color:var(--gold)}
.inn-head .rate-line span{display:block;font-size:calc(11px * var(--fs))}
.inn-state{font-size:calc(13.5px * var(--fs));color:var(--ink-soft);margin:2px 0 0}
.near-big{display:block;background:var(--cream-band);border:1px solid var(--cream-line);border-radius:12px;padding:10px 12px;margin:10px 0}
.near-big svg{width:24px;height:24px;color:var(--pink);flex:none}
.near-big b{color:var(--pink)}
.near-top{display:flex;align-items:center;gap:8px}
.near-big .near-name{display:block;font-size:calc(15px * var(--fs));word-break:keep-all;overflow-wrap:anywhere}
.near-dist{display:block;margin-top:2px}
.inn-foot{display:flex;flex-direction:column;margin-top:10px}
.inn-cta{width:100%;justify-content:center}
.inn-cta::after{content:"↗";margin-left:6px;font-weight:800}
.inn-detail-link{align-self:center;color:var(--ink);font-weight:700;font-size:calc(14px * var(--fs));padding:12px 8px 2px;text-decoration:none}
.inn-detail-link::after{content:"›";margin-left:5px;font-weight:800}
.guide-panel{border:1px solid var(--line);box-shadow:none;border-radius:18px}
.fact-chips{border:1px solid var(--line);box-shadow:none;border-radius:14px;overflow:hidden}
.fact{border:none}
.share-btn{border:1px solid var(--line);box-shadow:none;border-radius:12px}
.area-h1{letter-spacing:.02em}
`;

const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${pageUrl}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="今夜の宿と一杯">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${pageUrl}">
<meta property="og:image" content="${heroImg}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>${mainCss}</style>
<style>${supplementCss}</style>
<link rel="stylesheet" href="/assets/worelu-design/editorial.css?v=13"><script defer src="/assets/worelu-design/geography.js?v=1"></script><script defer src="/assets/worelu-design/editorial.js?v=10"></script></head>
<body>
${sprite}
<header class="topnav">
  <div class="topnav-in">
    <a class="brand" href="${SITE}/">
      <span class="brand-lantern" aria-hidden="true"><svg><use href="#i-lantern"/></svg></span>
      <span class="brand-name">今夜の<wbr>宿と<wbr>一杯<small>YADO × RAMEN GUIDE</small></span>
    </a>
    <nav class="navlinks" aria-label="サイト内メニュー">
      <a href="${SITE}/">ホーム</a>
      <a href="${SITE}/#search">温泉地から<wbr>探す</a>
      <a href="${SITE}/#features">おすすめ特集</a>
      <a href="${SITE}/#coupon">クーポン</a>
    </nav>
  </div>
</header>

<nav class="crumbs" aria-label="パンくず"><a href="${SITE}/">トップ</a> ＞ <a href="${SITE}/">${esc(regionName)}の温泉地</a> ＞ <b>${esc(a.name)}</b></nav>

<main class="area-main">
<h1 class="area-h1">${esc(a.name)}の宿と、湯上がりに歩いて行ける${esc(foodWord)}</h1>
<div class="guide-hero"><img src="${heroImg}" alt="${esc(a.imgAlt)}">
<span class="cap"><svg class="ic" aria-hidden="true"><use href="#i-onsen"/></svg> ${esc(a.name)}（${esc(a.pref)}）</span></div>
${parasHtml(a.about, 'guide-about')}
<div class="fact-chips">${a.facts.map(f => '<div class="fact ' + esc(f.cls) + '"><span class="fact-label">' + esc(f.label) + '</span><span class="fact-val">' + esc(f.val) + '</span></div>').join('')}</div>

<a class="area-cta" href="${SITE}/#${a.id}">地図・絞り込みつきのガイドで見る</a>

<h3 class="sub c-pink">泊まる宿<span class="h3-note">${a.inns.length}軒</span></h3>
<div class="cards">
${innCards}
</div>

<h3 class="sub c-sun">湯上がりの一杯<span class="h3-note">${esc(foodWord)} ${a.ramens.length}店</span></h3>
<div class="cards">
${ramenCards}
</div>

<h3 class="sub c-sky">見どころ<span class="h3-note">${a.spots.length}件</span></h3>
<div class="cards">
${spotCards}
</div>

${courseItems ? '<h3 class="sub c-mint">モデルコース</h3>\n<ol class="course-list">\n' + courseItems + '\n</ol>' : ''}

<a class="area-cta" href="${SITE}/#${a.id}">地図・絞り込みつきのガイドで見る</a>

${siblings.length ? '<h3 class="sub c-sky">' + esc(regionName) + 'のほかの温泉地</h3>\n<div class="sibs">' + siblingLinks + '</div>' : ''}

${areaFeatures.length ? '<h3 class="sub c-pink">この温泉地が載っている特集</h3>\n<div class="sibs">' + areaFeatures.map(f => '<a class="sib" href="' + SITE + '/feature/' + f.id + '/">' + esc(f.tag) + '<small>' + esc(f.period) + '</small></a>').join('') + '</div>' : ''}

<div class="share"><p class="share-l">この温泉地をシェア</p><div class="share-btns">
<a class="share-btn share-x" href="https://x.com/intent/post?text=${shareText}&url=${shareUrl}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-x"/></svg><span>X</span></a>
<a class="share-btn share-threads" href="https://www.threads.net/intent/post?text=${shareText}%20${shareUrl}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-threads"/></svg><span>Threads</span></a>
<a class="share-btn share-line" href="https://social-plugins.line.me/lineit/share?url=${shareUrl}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-line"/></svg><span>LINE</span></a>
</div></div>
</main>

<footer class="area-foot">
<p>宿の評価・料金は楽天トラベルの掲載情報をもとに2026年11月に確認した目安です。最新の情報は各宿・各店でご確認ください。</p>
<p>当サイトは広告を含みます。<a href="${SITE}/">今夜の宿と一杯 トップへ</a></p>
</footer>
</body>
</html>
`;

fs.writeFileSync(outFile, html);
console.log('wrote', outFile, html.length, 'bytes | inns', a.inns.length, 'ramens', a.ramens.length, 'spots', a.spots.length);
