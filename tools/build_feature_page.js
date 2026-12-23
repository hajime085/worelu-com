#!/usr/bin/env node
/* 特集の静的ページ生成（SEO用）。使い方: node build_feature_page.js <featureId> <outFile>
   本サイト index.html から FEATURES・AREAS・メインCSS・アイコンを取り込み、
   特集1本分の静的HTML（専用タイトル/説明文/構造化データ/エリアカード＋エリアページへのリンク）を書き出す。 */
const fs = require('fs');
const path = require('path');

const [fid, outFile] = process.argv.slice(2);
if (!fid || !outFile) { console.error('usage: node build_feature_page.js <featureId> <outFile>'); process.exit(1); }

const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const mainCss = src.match(/<style>([\s\S]*?)<\/style>/)[1];
const spStart = src.lastIndexOf('<svg width="0" height="0"', src.indexOf('id="i-logo"'));
const sprite = src.slice(spStart, src.indexOf('</svg>', spStart) + 6);

function extractArray(name) {
  const s = src.indexOf('var ' + name + ' = ');
  let i = src.indexOf('[', s), d = 0, e = -1;
  for (let j = i; j < src.length; j++) { if (src[j] === '[') d++; else if (src[j] === ']') { d--; if (!d) { e = j; break; } } }
  return eval(src.slice(i, e + 1));
}
const AREAS = extractArray('AREAS');
const FEATURES = extractArray('FEATURES');
const f = FEATURES.find(x => x.id === fid);
if (!f) { console.error('feature not found:', fid); process.exit(1); }

const SITE = 'https://worelu.com';
const pageUrl = SITE + '/feature/' + f.id + '/';
const clean = t => String(t == null ? '' : t).replace(/[\u200b\u00ad]/g, '');
const esc = t => clean(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* 長文の段落分け（2026-12-23）：本サイト index.html の splitParas と同一規則 */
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
/* 読み物（why）本文中のエリア名に、そのエリアページへのリンクを付ける（内部リンク）。
   各エリアにつき最初の1か所だけ。長い固有名詞の一部（松島湾など）は対象にしない。 */
const NAME_TAIL = /[湾島山川湖浜崎港駅橋寺宮園館谷湯場屋店通り街市町村県府都庁]/;
function linkifyWhy(html) {
  let out = html;
  for (const fa of f.areas) {
    const a = AREAS.find(x => x.id === fa.id);
    if (!a) continue;
    const url = SITE + '/onsen/' + a.id + '/';
    const variants = [a.name];
    const short = a.name.replace(/温泉郷$/, '').replace(/温泉$/, '');
    if (short && short !== a.name && short.length >= 2) variants.push(short);
    const head = a.name.split(/[ ・]/)[0];
    if (head && head.length >= 2 && !variants.includes(head)) variants.push(head);
    for (const v of variants) {
      const ev = esc(v);
      const idx = out.indexOf(ev);
      if (idx < 0) continue;
      const after = out.charAt(idx + ev.length);
      if (after && NAME_TAIL.test(after)) continue;
      out = out.slice(0, idx) + '<a href="' + url + '">' + ev + '</a>' + out.slice(idx + ev.length);
      break;
    }
  }
  return out;
}
const abs = u => u && u.startsWith('/') ? SITE + u : u;
const foodWord = a => a.foodName || 'ラーメン';
const topInn = a => a.inns.slice().sort((x, y) => (parseFloat(y.rating) || 0) - (parseFloat(x.rating) || 0))[0];

const title = clean(f.title) + '｜今夜の宿と一杯';
const desc = clean(f.lead).slice(0, 120);

const innByNo = (a, no) => a.inns.find(x => x.rt && x.rt.indexOf('HOTEL%2F' + no + '%2F') >= 0);
const areaCards = f.areas.map((fa, k) => {
  const a = AREAS.find(x => x.id === fa.id);
  if (!a) return '';
  const inn = topInn(a);
  const rm = a.ramens.find(r => r.name === fa.ramen);
  const innsHtml = (fa.inns && fa.inns.length)
    ? '<h4 class="fp-pick-label">' + esc(f.innHead || '泊まりたい宿') + '</h4><div class="fp-inns">'
      + fa.inns.map(p => {
          const pin = innByNo(a, p.no);
          if (!pin) return '';
          const meta = [
            pin.rating ? '<span class="nw">★' + esc(pin.rating) + '</span>' : '',
            pin.reviews ? '<span class="nw">口コミ' + esc(pin.reviews) + '件</span>' : '',
            pin.price ? '<span class="nw">' + esc(pin.price) + '〜</span>' : ''
          ].filter(Boolean).join('');
          return '<div class="fp-inn"><div class="fp-inn-main"><div class="fp-inn-head"><span class="tag">' + esc(p.tag) + '</span><b>' + esc(pin.name) + '</b></div>'
            + (meta ? '<div class="fp-inn-meta">' + meta + '</div>' : '')
            + '</div><a class="fp-inn-btn" href="' + esc(pin.rt) + '" target="_blank" rel="sponsored noopener">楽天で見る</a></div>';
        }).join('')
      + '</div>'
    : '';
  return '<article class="fp-area">'
    + '<div class="fp-area-media"><img src="' + abs(a.img) + '" alt="' + esc(a.imgAlt) + '" loading="lazy"><span class="fp-area-n">' + (k + 1) + '</span></div>'
    + '<div class="fp-area-body">'
    + '<h3 class="fp-area-name">' + esc(a.name) + '<span>' + esc(a.pref) + '</span></h3>'
    + '<p class="fp-area-point">' + esc(fa.point) + '</p>'
    + '<dl class="svc-dl">'
    + (inn ? '<div><dt>評価の高い宿</dt><dd>' + esc(inn.name) + '<span class="fp-sub"> <span class="nw">★' + esc(inn.rating) + '</span> <span class="nw">口コミ' + esc(inn.reviews) + '件</span> ・ <span class="nw">' + esc(inn.price) + '〜</span></span></dd></div>' : '')
    + (rm ? '<div><dt>夜の一杯</dt><dd>' + esc(rm.name) + '<span class="fp-sub"> ' + esc(rm.late) + '</span></dd></div>' : '')
    + '<div><dt>掲載</dt><dd>宿' + a.inns.length + '軒 ・ ' + esc(foodWord(a)) + a.ramens.length + '軒</dd></div>'
    + '</dl>'
    + innsHtml
    + '<a class="btn btn-pink fp-go" href="' + SITE + '/onsen/' + a.id + '/">' + esc(a.name) + 'のページを見る</a>'
    + '</div></article>';
}).join('\n');

const others = FEATURES.filter(x => x.id !== f.id).map(o =>
  '<a class="fp-other" href="' + SITE + '/feature/' + o.id + '/"><img src="' + abs(o.img) + '" alt="" loading="lazy"><span><small>' + esc(o.period) + '</small>' + esc(o.title) + '</span></a>'
).join('');

const pickCards = (f.picks || []).map(p => {
  const a = AREAS.find(x => x.id === p.area);
  if (!a) return '';
  return '<article class="fp-pick">'
    + '<h4 class="fp-pick-label">' + esc(p.label) + '</h4>'
    + '<p class="fp-pick-area">' + esc(a.name) + '<span>（' + esc(a.pref) + '）</span></p>'
    + '<p class="fp-pick-text">' + esc(p.text) + '</p>'
    + '<a class="btn btn-pink fp-go" href="' + SITE + '/onsen/' + a.id + '/">' + esc(a.name) + 'のページを見る</a>'
    + '</article>';
}).join('\n');
const picksSection = (f.picks && f.picks.length)
  ? '<h3 class="fp-h">迷ったら、この3つ</h3>\n<div class="fp-picks">\n' + pickCards + '\n</div>'
  : '';

const compareRows = f.areas.map(fa => {
  const a = AREAS.find(x => x.id === fa.id);
  if (!a) return '';
  const inn = topInn(a);
  const rm = a.ramens.find(r => r.name === fa.ramen) || a.ramens[0];
  return '<tr>'
    + '<td class="fp-cmp-area"><a href="' + SITE + '/onsen/' + a.id + '/">' + esc(a.name) + '</a><span>' + esc(a.pref) + '</span></td>'
    + '<td class="fp-cmp-n">' + a.inns.length + '軒</td>'
    + '<td>' + (inn ? esc(inn.name) + '<span class="fp-sub"> <span class="nw">' + esc(inn.price) + '〜</span> ・ <span class="nw">★' + esc(inn.rating) + '</span> <span class="nw">口コミ' + esc(inn.reviews) + '件</span></span>' : '') + '</td>'
    + '<td>' + (rm ? esc(rm.name) + '<span class="fp-sub"> ' + esc(rm.late) + '</span>' : '') + '</td>'
    + '</tr>';
}).join('\n');
const compareTable = '<h3 class="fp-h">' + f.areas.length + 'か所を比べる</h3>\n'
  + '<div class="fp-cmp-wrap"><table class="fp-cmp"><thead><tr><th>エリア</th><th class="fp-cmp-n">宿の数</th><th>評価トップの宿・目安価格</th><th>夜の一杯</th></tr></thead><tbody>' + compareRows + '</tbody></table></div>';

const FP_COUPONS = [
  { url: 'https://hb.afl.rakuten.co.jp/hgc/59fe7f69.29c8fc8a.59fe7f6a.57c752a6/_RTLink162011?pc=https%3A%2F%2Ftravel.rakuten.co.jp%2Fcamp%2F50luxday%2F', tagB: '最大20', tagS: '％OFF', name: '毎月5と0のつく日', text: '5と0のつく日から48時間、ホテル・温泉宿が最大20％OFFになるクーポン。' },
  { url: 'https://hb.afl.rakuten.co.jp/hgc/59fe7f69.29c8fc8a.59fe7f6a.57c752a6/_RTLink162011?pc=https%3A%2F%2Ftravel.rakuten.co.jp%2Fcoupon%2Fspecial%2Fmatsuri%2F', tagB: '毎月', tagS: '開催', name: 'クーポン祭', text: '毎月開催。国内宿泊・楽パック・レンタカー・バスなどに使える割引クーポン。' },
  { url: 'https://hb.afl.rakuten.co.jp/hgc/59fe7f69.29c8fc8a.59fe7f6a.57c752a6/_RTLink162011?pc=https%3A%2F%2Ftravel.rakuten.co.jp%2Fcoupon%2Fyado%2F', tagB: '宿', tagS: '限定', name: '宿クーポン', text: '宿が独自に出している割引クーポン。高額割引や枚数限定のものも。' }
];
const couponBand = '<section class="fp-coupon"><h3 class="fp-h">予約の前に、クーポンを確認</h3>'
  + '<div class="cpn-grid">'
  + FP_COUPONS.map(c => '<a class="cpn-card tkt-card" href="' + c.url + '" target="_blank" rel="sponsored noopener"><span class="tkt-tag"><b>' + c.tagB + '</b><small>' + c.tagS + '</small></span><span class="tkt-body"><h3>' + c.name + '</h3><p>' + c.text + '</p><span class="cpn-go">楽天トラベルで見る</span></span></a>').join('')
  + '</div>'
  + '<p class="fp-coupon-note">宿ごとのクーポンは各宿のカードに自動で出ます。クーポンには枚数の制限や利用の条件があり、内容や期間は変わることがあります。くわしくは楽天トラベルでご確認ください。</p></section>';

const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebPage', '@id': pageUrl, url: pageUrl, name: title, description: desc, isPartOf: { '@type': 'WebSite', name: '今夜の宿と一杯', url: SITE + '/' } },
    {
      '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'トップ', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'おすすめ特集', item: SITE + '/#features' },
        { '@type': 'ListItem', position: 3, name: clean(f.title), item: pageUrl }
      ]
    },
    {
      '@type': 'ItemList', name: clean(f.title),
      itemListElement: f.areas.map((fa, k) => {
        const a = AREAS.find(x => x.id === fa.id);
        return a ? { '@type': 'ListItem', position: k + 1, name: clean(a.name), url: SITE + '/onsen/' + a.id + '/' } : null;
      }).filter(Boolean)
    }
  ]
};

const shareText = encodeURIComponent(title);
const shareUrl = encodeURIComponent(pageUrl);

const supplementCss = `
.crumbs{max-width:1200px;margin:0 auto;padding:12px 16px 0;font-size:calc(12.5px * var(--fs));color:var(--ink-soft)}
.crumbs a{color:var(--ink-soft);text-decoration:none}
.crumbs b{color:var(--ink)}
.area-main{max-width:1200px;margin:0 auto;padding:0 16px 40px}
.fp-hero-text h1{font-family:var(--serif);font-size:calc(24px * var(--fs));line-height:1.4;margin:10px 0 10px;font-weight:700}
.area-cta{display:block;text-align:center;background:var(--pink);color:#fff;font-weight:800;border:1px solid var(--pink);box-shadow:none;border-radius:12px;padding:14px;text-decoration:none;font-size:calc(16px * var(--fs));margin:18px 0 6px}
.area-cta:active{transform:translateY(1px);box-shadow:none}
:root{--serif:"Shippori Mincho B1","Hiragino Mincho ProN","Hiragino Mincho Pro","YuMincho","Yu Mincho",serif}
.topnav{background:var(--bg);border-bottom:1px solid var(--line);box-shadow:none}
.brand-lantern{display:inline-flex;color:var(--pink);flex:none}
.brand-lantern svg{width:30px;height:30px}
.brand-name{font-family:var(--serif);font-weight:700}
.fp-hero,.fp-area,.fp-other,.fp-pick,.fp-cmp-wrap,.fp-coupon{border:1px solid var(--line);box-shadow:none;border-radius:16px}
.fp-h,.fp-area-name{font-family:var(--serif);font-weight:700}
.share-btn{border:1px solid var(--line);box-shadow:none;border-radius:12px}
.area-foot{max-width:1200px;margin:0 auto;padding:18px 16px 40px;border-top:2px solid var(--line);font-size:calc(12px * var(--fs));color:var(--ink-soft)}
.share a.share-btn{text-decoration:none}
a.fp-go{text-decoration:none}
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
<meta property="og:image" content="${abs(f.img)}">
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

<nav class="crumbs" aria-label="パンくず"><a href="${SITE}/">トップ</a> ＞ <a href="${SITE}/#features">おすすめ特集</a> ＞ <b>${esc(f.tag)}</b></nav>

<main class="area-main">
<header class="fp-hero">
<div class="fp-hero-media"><img src="${abs(f.img)}" alt="${esc(f.imgAlt)}"></div>
<div class="fp-hero-text"><span class="car-tag">${esc(f.tag)} ・ ${esc(f.period)}</span>
<h1>${esc(f.title)}</h1><p class="fp-lead">${esc(f.lead)}</p>
<div class="car-tags">${f.tags.map(t => '<span class="tag">' + esc(t) + '</span>').join('')}</div></div>
</header>

<section class="fp-why"><h3>${esc(f.whyHead || '今の季節に行く理由')}</h3>${linkifyWhy(parasHtml(f.why, ''))}</section>

${picksSection}

${compareTable}

<h3 class="fp-h">この特集の温泉地（${f.areas.length}か所）</h3>
<div class="fp-areas">
${areaCards}
</div>

${couponBand}

<p class="fp-note">宿の評価・料金・お店の営業時間は2026年11月に確かめた目安です。最新の情報は楽天トラベル・各店でご確認ください。</p>

<a class="area-cta" href="${SITE}/#tokushu-${f.id}">サイトの特集で開く（地図・絞り込みつき）</a>

<div class="share"><p class="share-l">この特集をシェア</p><div class="share-btns">
<a class="share-btn share-x" href="https://x.com/intent/post?text=${shareText}&url=${shareUrl}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-x"/></svg><span>X</span></a>
<a class="share-btn share-threads" href="https://www.threads.net/intent/post?text=${shareText}%20${shareUrl}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-threads"/></svg><span>Threads</span></a>
<a class="share-btn share-line" href="https://social-plugins.line.me/lineit/share?url=${shareUrl}" target="_blank" rel="noopener"><svg aria-hidden="true"><use href="#i-line"/></svg><span>LINE</span></a>
</div></div>

<h3 class="fp-h">ほかの特集</h3>
<div class="fp-others">${others}</div>
</main>

<footer class="area-foot">
<p>当サイトは広告を含みます。<a href="${SITE}/">今夜の宿と一杯 トップへ</a></p>
</footer>
</body>
</html>
`;

fs.writeFileSync(outFile, html);
console.log('wrote', outFile, html.length, 'bytes | areas', f.areas.length);
