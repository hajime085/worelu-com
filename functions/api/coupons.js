// 楽天トラベルの宿ごとのクーポン（RaCoupon）を読み取って返す。Cloudflare Pages Functions（/api/coupons）。
// 使い方: /api/coupons?ids=13429,166325   （楽天トラベルの施設番号。1回に16軒まで）
// 返すもの: { checked: "読み取った時刻", hotels: { "13429": [ {name, off, book, stay, limit, cond, plan, url}, ... ] } }
// 宿ごとの結果は6時間ためておく（楽天に何度も読みに行かないように）。
const TTL = 6 * 60 * 60;
const UA = 'Mozilla/5.0 (compatible; konya-yado-ippai/1.0; +https://worelu.com/)';

const strip = (s) => s.replace(/<[^>]+>/g, '|').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s*\|[\s|]*/g, '|');
const after = (t, label) => {   // 「ラベル：|値|」の値（同じラベルが2回あるときは後ろ）
  const i = t.lastIndexOf(label);
  if (i < 0) return '';
  const rest = t.slice(i + label.length).replace(/^\|/, '');
  return rest.split('|')[0].trim();
};

function parse(html, id) {
  const a = html.indexOf('id="hotelCouponBox"');
  if (a < 0) return [];
  let b = html.indexOf('coupon_end', a);
  if (b < 0) b = a + 60000;
  const box = html.slice(a, b);
  const blocks = box.split('class="cuponBox').slice(1);
  const out = [];
  for (const blk of blocks) {
    const name = (blk.match(/class="cuponNm">([\s\S]*?)<\/h3>/) || [])[1] || '';
    const t = strip(blk);
    const offM = t.match(/合計から\|([\d,]+)\s*\|?\s*(円|％|%)/);
    if (!offM) continue;
    const key = (blk.match(/coupon\/hotel\/\d+\/([A-Z0-9-]{8,})\//) || [])[1] || '';
    out.push({
      name: strip(name).replace(/\|/g, '').trim(),
      off: offM[1] + (offM[2] === '円' ? '円' : '％'),
      book: after(t, '予約可能期間：'),
      stay: after(t, '宿泊可能期間：'),
      limit: after(t, '枚数制限：'),
      cond: after(t, '利用条件：'),
      plan: /全ての宿泊プランでご利用できます/.test(t) ? 'all' : 'some',
      url: 'https://coupon.travel.rakuten.co.jp/coupon/hotel/' + id + '/' + (key ? key + '/' : ''),
    });
  }
  // 割引額の大きい順（円が先、同じ単位は数の大きい順）
  out.sort((x, y) => (x.off.endsWith('円') === y.off.endsWith('円') ? parseInt(y.off.replace(/,/g, '')) - parseInt(x.off.replace(/,/g, '')) : (x.off.endsWith('円') ? -1 : 1)));
  // 割引・期限・枚数・条件がまったく同じものは1つにまとめる（楽天側に同じクーポンが2枚出ていることがある）
  const seen = new Set();
  return out.filter((c) => { const k = [c.off, c.book, c.stay, c.limit, c.cond, c.plan].join('|'); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
}

async function one(id, ctx) {
  const cache = caches.default;
  const key = new Request('https://cache.worelu.com/coupons/' + id);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  let data = {checked: new Date().toISOString(), list: []};
  try {
    const r = await fetch('https://coupon.travel.rakuten.co.jp/coupon/hotel/' + id + '/', {headers: {'User-Agent': UA, 'Accept-Language': 'ja'}});
    if (r.ok) data.list = parse(await r.text(), id);
    else data.error = r.status;
  } catch (e) {
    data.error = 'fetch';
  }
  if (!data.error) ctx.waitUntil(cache.put(key, new Response(JSON.stringify(data), {headers: {'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + TTL}})));
  return data;
}

export async function onRequestGet(ctx) {
  const url = new URL(ctx.request.url);
  const ids = [...new Set((url.searchParams.get('ids') || '').split(',').filter((x) => /^\d{1,7}$/.test(x)))].slice(0, 16);
  const hotels = {};
  let checked = '';
  const res = await Promise.all(ids.map((id) => one(id, ctx)));
  ids.forEach((id, i) => {
    hotels[id] = res[i].list || [];
    if (res[i].checked && (!checked || res[i].checked < checked)) checked = res[i].checked;
  });
  return new Response(JSON.stringify({checked, hotels}), {
    headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600'},
  });
}
