// 確認（npm test）。Claude と同じやり方（JSON-RPC）でサーバーに話しかけ、答えが合っているかを確かめる。
// 正解の出どころ：旧正月（2026-02-17）・ムーチー（2026-01-26＝旧12月8日）・十五夜・冬至は公開の暦と同じ日、旧盆は沖縄の新聞・お店の告知（2026年8月25〜27日）、
// 閏月は 2020閏4月・2023閏2月・2025閏6月・2033閏11月（2033年問題の推奨案）。
// 潮は、気象庁の潮位表（那覇 2026年1月1日）の数字を、テキスト版の形に並べた1行で確かめる（ネットにはつながない）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './src/worker.mjs';
import { parseLine } from './src/shio.mjs';

// 気象庁の潮位表（那覇・2026年1月1日）をテキスト版の桁に並べたもの
const HOURLY = [14, 38, 72, 108, 139, 159, 163, 155, 137, 116, 98, 90, 94, 110, 134, 160, 180, 188, 178, 151, 112, 67, 26, -2];
const p3 = (n) => String(n).padStart(3, ' ');
const p4 = (n) => String(n).padStart(4, ' ');
const pair = (t, cm) => p4(t) + p3(cm);
const NH_LINE = HOURLY.map(p3).join('') + '26 1 1NH'
  + pair(550, 164) + pair(1657, 188) + pair(9999, 999) + pair(9999, 999)
  + pair(1112, 90) + pair(2358, -12) + pair(9999, 999) + pair(9999, 999);
const fakeFetch = async (url) => {
  if (url.endsWith('/2026/NH.txt')) return new Response(NH_LINE + '\n', { status: 200 });
  return new Response('', { status: 404 });
};

const NOW = Date.UTC(2026, 11, 1, 3, 0); // 2026-12-01 12:00（日本時間）
let id = 0;
async function rpc(method, params = {}) {
  const res = await handle(new Request('http://localhost/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  }), { fetchImpl: fakeFetch, now: NOW });
  assert.equal(res.status, 200);
  return (await res.json()).result;
}
const call = (name, args) => rpc('tools/call', { name, arguments: args });

test('ツールが9つある', async () => {
  const { tools } = await rpc('tools/list');
  assert.deepEqual(tools.map((t) => t.name).sort(),
    ['hinode_hinoiri', 'keihou', 'koyomi', 'koyomi_calendar', 'kyureki_kara_shinreki', 'okinawa_gyouji', 'shio', 'taifuu', 'tenki']);
});

test('カレンダー：画面を指していて、画面は外から何も読み込まない', async () => {
  const { tools } = await rpc('tools/list');
  const uri = tools.find((t) => t.name === 'koyomi_calendar')._meta.ui.resourceUri;
  const { contents } = await rpc('resources/read', { uri });
  assert.equal(contents[0].mimeType, 'text/html;profile=mcp-app');
  const html = contents[0].text;
  assert.ok(!/<script[^>]+src=/i.test(html));
  assert.ok(!/<link[^>]+href=/i.test(html));
  assert.ok(html.includes('BIZ UDPGothic'));
});

test('カレンダー：2026年8月（旧盆・満月・前後の月）', async () => {
  const r = await call('koyomi_calendar', { year: 2026, month: 8 });
  const c = r.structuredContent;
  assert.equal(c.days.length, 31);
  assert.equal(c.firstYoubi, 6); // 2026-08-01 は土曜
  const d27 = c.days[26];
  assert.ok(d27.marks.includes('旧盆・ウークイ（お送り）'));
  assert.equal(c.days[12].moon, '新月'); // 8月13日は旧7月1日
  assert.equal(c.days[12].kday, 1);
  assert.deepEqual(c.prev, { year: 2026, month: 7 });
  assert.deepEqual(c.next, { year: 2026, month: 9 });
});

test('カレンダー：冬至は行事と節気を重ねて出さない', async () => {
  const r = await call('koyomi_calendar', { year: 2026, month: 12 });
  assert.deepEqual(r.structuredContent.days[21].marks, ['トゥンジー（冬至）']);
});

test('カレンダー：省くと今月', async () => {
  const r = await call('koyomi_calendar', {});
  assert.equal(r.structuredContent.month, 12);
  assert.equal(r.structuredContent.today, '2026-12-01');
});

test('暦：旧正月・十五夜・閏月・2033年', async () => {
  const one = async (date) => (await call('koyomi', { date })).structuredContent.days[0];
  let k = await one('2026-02-17');
  assert.equal(k.kyureki.label.startsWith('旧暦1月1日'), true);
  assert.equal(k.rokuyo, '先勝');
  assert.equal(k.shiomei, '大潮');
  assert.ok(k.gyouji.includes('旧正月（ソーグヮチ）'));
  k = await one('2026-09-25');
  assert.equal(k.kyureki.month, 8); assert.equal(k.kyureki.day, 15);
  k = await one('2025-07-25');
  assert.equal(k.kyureki.leap, true); assert.equal(k.kyureki.month, 6); assert.equal(k.kyureki.day, 1);
  k = await one('2033-12-22');
  assert.equal(k.kyureki.leap, true); assert.equal(k.kyureki.month, 11);
  k = await one('2000-01-01');
  assert.equal(k.dayKanshi.kanshi, '戊午');
  k = await one('2026-12-22');
  assert.equal(k.sekki.name, '冬至');
});

test('暦：省くと今日（日本時間）', async () => {
  const r = await call('koyomi', {});
  assert.equal(r.structuredContent.days[0].date, '2026-12-01');
});

test('日選び：2027年1月の大安の土日', async () => {
  const r = await call('koyomi', { date: '2027-01-01', days: 31, rokuyo: ['大安'], youbi: ['土', '日'] });
  for (const d of r.structuredContent.days) {
    assert.equal(d.rokuyo, '大安'); assert.ok(['土', '日'].includes(d.youbi));
  }
});

test('暦：1年分頼んでも返事が長くなりすぎず、続きをたどると全部の日がそろう', async () => {
  const seen = [];
  let arg = { date: '2027-01-01', days: 370 };
  while (arg) {
    const r = await call('koyomi', arg);
    const s = r.structuredContent;
    assert.ok(JSON.stringify(r).length < 30000, `長さ ${JSON.stringify(r).length}`);
    assert.ok(s.days.length <= 120);
    seen.push(...s.days.map((d) => d.date));
    if (s.tsuzuki) assert.ok(r.content[0].text.includes(s.tsuzuki.date));
    arg = s.tsuzuki ? { date: s.tsuzuki.date, days: s.tsuzuki.days } : null;
  }
  assert.equal(seen.length, 370);
  assert.equal(new Set(seen).size, 370);
  assert.equal(seen[369], '2028-01-05');
});

test('暦：短くまとめた日も、詳しい日と中身が同じ', async () => {
  const many = (await call('koyomi', { date: '2025-07-01', days: 60 })).structuredContent.days;
  assert.equal(many.length, 60);
  const obon = many.find((d) => d.date === '2025-08-23'); // 閏6月の終わり・旧7月1日
  assert.equal(obon.kyureki, '7/1');
  assert.equal(many.find((d) => d.date === '2025-07-25').kyureki, '閏6/1');
  assert.equal(many.find((d) => d.date === '2025-08-07').sekki, '立秋');
  const full = (await call('koyomi', { date: '2025-07-01', days: 31 })).structuredContent.days;
  full.forEach((f, i) => assert.deepEqual([many[i].date, many[i].rokuyo, many[i].eto, many[i].shiomei, many[i].gyouji ?? []],
    [f.date, f.rokuyo, f.dayKanshi.eto, f.shiomei, f.gyouji]));
});

test('日選び：十二支は漢字でも読める', async () => {
  const r = await call('koyomi', { date: '2026-12-01', days: 12, junishi: ['寅'] });
  assert.equal(r.structuredContent.days.length, 1);
  assert.equal(r.structuredContent.days[0].dayKanshi.eto, 'とら');
});

test('旧暦→新暦：旧盆のウークイを3年分', async () => {
  const r = await call('kyureki_kara_shinreki', { year: 2026, month: 7, day: 15, years: 3 });
  assert.equal(r.structuredContent.rows[0].date, '2026-08-27');
  assert.equal(r.structuredContent.rows.length, 3);
});

test('旧暦→新暦：ない閏月は教えてくれる', async () => {
  const r = await call('kyureki_kara_shinreki', { year: 2026, month: 6, day: 1, leap: true });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /閏6月はありません/);
});

test('行事：2026年の旧盆・清明・ムーチー', async () => {
  const r = await call('okinawa_gyouji', { year: 2026 });
  const g = Object.fromEntries(r.structuredContent.gyouji.map((x) => [x.name, x.date]));
  assert.equal(g['旧盆・ウンケー（お迎え）'], '2026-08-25');
  assert.equal(g['旧盆・ウークイ（お送り）'], '2026-08-27');
  assert.equal(g['清明祭（シーミー）の期間の始まり'], '2026-04-05');
  assert.equal(g['ムーチー（鬼餅）'], '2026-01-26');
  assert.equal(g['トゥンジー（冬至）'], '2026-12-22');
});

test('行事：旧暦1日・15日も出せる', async () => {
  const r = await call('okinawa_gyouji', { year: 2026, tsuitachi_juugonichi: true });
  assert.ok(r.structuredContent.gyouji.filter((x) => x.minor).length >= 24);
});

// 国立天文台「日の出入り 那覇」（緯度26.2167° 経度127.6667°）2026年の表と1分以内
test('日の出：国立天文台の那覇の表と1分以内', async () => {
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const naoj = [
    ['2026-04-01', '6:21', '12:33', '18:46'],
    ['2026-05-15', '5:43', '12:26', '19:09'],
    ['2026-06-01', '5:37', '12:27', '19:17'],
    ['2026-06-15', '5:37', '12:30', '19:23'],
  ];
  for (const [date, rise, noon, set] of naoj) {
    const r = await call('hinode_hinoiri', { date, lat: 26.2167, lon: 127.6667 });
    const d = r.structuredContent.rows[0];
    assert.ok(Math.abs(toMin(d.sunrise) - toMin(rise)) <= 1, `${date} 日の出 ${d.sunrise}`);
    assert.ok(Math.abs(toMin(d.noon) - toMin(noon)) <= 1, `${date} 南中 ${d.noon}`);
    assert.ok(Math.abs(toMin(d.sunset) - toMin(set)) <= 1, `${date} 日の入り ${d.sunset}`);
  }
});

test('日の出：場所の別名と、知らない場所', async () => {
  const r = await call('hinode_hinoiri', { date: '2026-12-01', place: '宮古島市' });
  assert.equal(r.structuredContent.place.name, '宮古島');
  const bad = await call('hinode_hinoiri', { place: '東京' });
  assert.equal(bad.isError, true);
});

test('潮：気象庁の行を正しく読む', () => {
  const p = parseLine(NH_LINE);
  assert.deepEqual([p.yy, p.mm, p.dd, p.code], [26, 1, 1, 'NH']);
  assert.deepEqual(p.high, [{ time: '5:50', cm: 164 }, { time: '16:57', cm: 188 }]);
  assert.deepEqual(p.low, [{ time: '11:12', cm: 90 }, { time: '23:58', cm: -12 }]);
  assert.equal(p.hourly[23], -2);
});

test('潮：ツールから那覇の満潮・干潮', async () => {
  const r = await call('shio', { date: '2026-01-01', hourly: true });
  const d = r.structuredContent.days[0];
  assert.equal(d.high[0].time, '5:50');
  assert.equal(d.low[1].cm, -12);
  assert.equal(d.hourly.length, 24);
  assert.match(r.content[0].text, /満潮 5:50（164cm）、16:57（188cm）/);
});

test('潮：まだ出ていない年は説明つきでエラー', async () => {
  const r = await call('shio', { date: '2030-01-01' });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /まだ気象庁に出ていない/);
});
