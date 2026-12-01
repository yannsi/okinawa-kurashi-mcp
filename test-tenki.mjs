// 天気・警報・台風の確認。気象庁の JSON と同じ形の見本（2026年12月1日・11月下旬に実物を見て形を写したもの）を渡す。
// ネットにはつながない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './src/worker.mjs';
import { summarizeKeihou, kyori, telop, findCity } from './src/tenki.mjs';

const FORECAST_471000 = [
  {
    publishingOffice: '沖縄気象台', reportDatetime: '2026-12-01T05:00:00+09:00',
    timeSeries: [
      { timeDefines: ['2026-12-01T05:00:00+09:00', '2026-12-02T00:00:00+09:00'],
        areas: [
          { area: { name: '本島中南部', code: '471010' }, weatherCodes: ['101', '201'],
            weathers: ['晴れ　時々　くもり', 'くもり　時々　晴れ'], winds: ['東の風　後　やや強く', '北東の風'],
            waves: ['１．５メートル　後　２メートル　うねり　を伴う', '２メートル'] },
          { area: { name: '本島北部', code: '471020' }, weatherCodes: ['101', '201'],
            weathers: ['晴れ　時々　くもり', 'くもり'], winds: ['東の風', '北東の風'], waves: ['２メートル', '２メートル'] },
          { area: { name: '久米島', code: '471030' }, weatherCodes: ['101', '201'],
            weathers: ['晴れ', 'くもり'], winds: ['東の風', '北東の風'], waves: ['２メートル', '２メートル'] },
        ] },
      { timeDefines: ['2026-12-01T06:00:00+09:00', '2026-12-01T12:00:00+09:00', '2026-12-01T18:00:00+09:00',
        '2026-12-02T00:00:00+09:00', '2026-12-02T06:00:00+09:00', '2026-12-02T12:00:00+09:00', '2026-12-02T18:00:00+09:00'],
        areas: [
          { area: { name: '本島中南部', code: '471010' }, pops: ['10', '10', '10', '10', '20', '20', '20'] },
          { area: { name: '本島北部', code: '471020' }, pops: ['10', '10', '10', '10', '20', '20', '20'] },
          { area: { name: '久米島', code: '471030' }, pops: ['0', '10', '10', '10', '20', '20', '20'] },
        ] },
      { timeDefines: ['2026-12-01T09:00:00+09:00', '2026-12-01T00:00:00+09:00', '2026-12-02T00:00:00+09:00', '2026-12-02T09:00:00+09:00'],
        areas: [
          { area: { name: '那覇', code: '91197' }, temps: ['26', '26', '22', '27'] },
          { area: { name: '名護', code: '91107' }, temps: ['25', '25', '20', '26'] },
          { area: { name: '久米島', code: '91146' }, temps: ['25', '25', '21', '26'] },
        ] },
    ],
  },
  {
    publishingOffice: '沖縄気象台', reportDatetime: '2026-11-30T17:00:00+09:00',
    timeSeries: [
      { timeDefines: ['2026-12-01T00:00:00+09:00', '2026-12-02T00:00:00+09:00', '2026-12-03T00:00:00+09:00', '2026-12-04T00:00:00+09:00',
        '2026-12-05T00:00:00+09:00', '2026-12-06T00:00:00+09:00', '2026-12-07T00:00:00+09:00'],
        areas: [{ area: { name: '沖縄本島地方', code: '471000' }, weatherCodes: ['110', '201', '200', '201', '101', '101', '101'],
          pops: ['', '20', '30', '20', '10', '10', '10'], reliabilities: ['', '', 'B', 'A', 'A', 'A', 'A'] }] },
      { timeDefines: ['2026-12-01T00:00:00+09:00', '2026-12-02T00:00:00+09:00', '2026-12-03T00:00:00+09:00', '2026-12-04T00:00:00+09:00',
        '2026-12-05T00:00:00+09:00', '2026-12-06T00:00:00+09:00', '2026-12-07T00:00:00+09:00'],
        areas: [{ area: { name: '那覇', code: '91197' }, tempsMin: ['', '21', '21', '20', '19', '19', '20'],
          tempsMax: ['', '26', '27', '25', '24', '25', '25'] }] },
    ],
  },
];
const OVERVIEW_471000 = { publishingOffice: '沖縄気象台', reportDatetime: '2026-12-01T04:37:00+09:00',
  targetArea: '沖縄本島地方', text: '【沖縄本島地方】　沖縄本島地方は、高気圧に覆われて晴れています。' };

const R8_471000 = [
  { dataTypeCode: 'VPWW55', reportDatetime: '2026-11-27T13:47:00+09:00', headlineText: '注意報を解除します。',
    warning: { class10Items: [], class20Items: [{ areaCode: '4720100', kinds: [{ status: '発表警報・注意報はなし' }] }] } },
  { dataTypeCode: 'VPWW58', reportDatetime: '2026-12-01T07:02:00+09:00', headlineText: '本島中南部では、強風に注意してください。',
    warning: { class20Items: [
      { areaCode: '4720100', kinds: [{ code: '15', status: '発表' }] },
      { areaCode: '4721300', kinds: [{ code: '15', status: '継続' }] },
    ] } },
  { dataTypeCode: 'VPWW59', reportDatetime: '2026-11-30T04:05:00+09:00', headlineText: '注意報を解除します。',
    warning: { class20Items: [{ areaCode: '4720100', kinds: [{ code: '16', status: '解除' }] }] } },
  { dataTypeCode: 'VPWW55', reportDatetime: '2026-12-01T08:00:00+09:00', headlineText: '本島北部では、土砂災害に警戒してください。',
    warning: { class20Items: [{ areaCode: '4720900', kinds: [{ code: '03', status: '発表' }, { code: '10', status: '解除' }] }] } },
];

const TARGET_TC = [{ tropicalCyclone: 'TC2630', typhoonNumber: '2627', category: 'TY', issue: '2026-10-20T15:45:00+09:00' }];
const SPEC_TC2630 = [
  { part: 'title', issue: { JST: '2026-10-20T15:45:00+09:00', UTC: '2026-10-20T06:45:00Z' }, typhoonNumber: '2627',
    name: { jp: 'ミトク', en: 'Mitoku' }, category: { jp: '台風', en: 'TY' } },
  { part: { jp: '実況' }, category: { jp: '台風', en: 'TY' }, scale: '大型', intensity: '強い', location: '沖縄の南',
    course: '北北西', speed: { 'km/h': '15', kt: '8' }, pressure: '965',
    position: { deg: [22.5, 128.6] }, maximumWind: { sustained: { 'm/s': '35', kt: '70' }, gust: { 'm/s': '50', kt: '100' } },
    stormWarning: [{ area: { jp: '全域' }, range: { km: '150', nm: '80' } }],
    galeWarning: [{ area: { jp: '南東側' }, range: { km: '500', nm: '270' } }, { area: { jp: '北西側' }, range: { km: '390', nm: '210' } }],
    advancedHours: 0, validtime: { JST: '2026-10-20T15:00:00+09:00' } },
  { part: { jp: '予報 24時間後' }, category: { jp: '台風', en: 'TY' }, intensity: '強い', pressure: '960',
    position: { deg: [25.0, 127.5] }, probabilityCircleRadius: { km: '110', nm: '60' },
    stormWarning: [{ area: { jp: '全域' }, range: { km: '260', nm: '140' } }], advancedHours: 24,
    validtime: { JST: '2026-10-21T15:00:00+09:00' } },
];

const urls = [];
function makeFetch({ noTyphoon = false } = {}) {
  return async (url) => {
    urls.push(url);
    const j = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/forecast/data/forecast/471000.json')) return j(FORECAST_471000);
    if (url.endsWith('/forecast/data/overview_forecast/471000.json')) return j(OVERVIEW_471000);
    if (url.endsWith('/warning/data/r8/471000.json')) return j(R8_471000);
    if (url.endsWith('/typhoon/data/targetTc.json')) return j(noTyphoon ? [] : TARGET_TC);
    if (url.endsWith('/typhoon/data/TC2630/specifications.json')) return j(SPEC_TC2630);
    return new Response('not found', { status: 404 });
  };
}

let id = 0;
async function call(name, args, opts) {
  const res = await handle(new Request('http://localhost/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } }),
  }), { fetchImpl: makeFetch(opts), now: Date.UTC(2026, 11, 1, 3) });
  return (await res.json()).result;
}

test('場所の名前：別名も読める', () => {
  assert.equal(findCity('那覇').cityCode, '4720100');
  assert.equal(findCity('宮古島').office, '473000');
  assert.equal(findCity('西表島').cityName, '竹富町');
  assert.throws(() => findCity('東京'));
});

test('天気：那覇の今日・明日と週間予報', async () => {
  const r = await call('tenki', { gaikyou: true });
  const t = r.structuredContent;
  assert.equal(t.place, '那覇市');
  assert.equal(t.days[0].weather, '晴れ 時々 くもり');
  assert.equal(t.days[0].tempMax, 26);
  assert.equal(t.days[0].tempMin, null, '発表した日の朝の最低は出さない');
  assert.deepEqual([t.days[1].tempMin, t.days[1].tempMax], [22, 27]);
  assert.deepEqual(t.days[0].pops.map((p) => p.pct), [10, 10, 10]);
  assert.equal(t.weekly[2].weather, 'くもり');
  // 詳しい予報が2日分のときは、週間予報で補うのは「なかった値」だけ
  assert.equal(t.days[1].tempMin, 22, '詳しい予報の値を週間予報で上書きしない');
  assert.equal(t.weekly[2].reliability, 'B');
  assert.match(r.content[0].text, /天気概況/);
  assert.match(r.content[0].text, /気象庁ホームページ/);
});

test('天気：名護は本島北部・気温も名護', async () => {
  const r = await call('tenki', { place: '名護' });
  assert.equal(r.structuredContent.area, '本島北部');
  assert.equal(r.structuredContent.point, '名護');
  assert.equal(r.structuredContent.days[1].tempMin, 20);
});

test('天気：週間予報の番号を言葉に', () => {
  assert.equal(telop('201'), 'くもり時々晴れ');
  assert.equal(telop('124'), '晴れが中心');
});

test('警報：那覇は強風注意報（解除されたものは出さない）', async () => {
  const r = await call('keihou', {});
  const c = r.structuredContent.cities[0];
  assert.deepEqual(c.active.map((e) => e.name), ['強風注意報']);
  assert.deepEqual(c.cancelled.map((e) => e.name), ['波浪注意報']);
  assert.match(r.content[0].text, /那覇市：強風注意報/);
});

test('警報：本島全部をまとめて（重いものが先）', async () => {
  const r = await call('keihou', { chihou: '沖縄本島地方' });
  const nago = r.structuredContent.cities.find((c) => c.city === '名護市');
  assert.deepEqual(nago.active.map((e) => e.name), ['レベル３大雨警報']);
  assert.equal(r.structuredContent.cities.length, 34); // 本島地方の市町村（大東2・宮古2・八重山3を除く41−7）
  assert.match(r.content[0].text, /うるま市：強風注意報/);
});

test('警報：知らない番号は「わからない」と言う', () => {
  const s = summarizeKeihou([{ reportDatetime: 'x', warning: { class20Items: [{ areaCode: '4720100', kinds: [{ code: '99', status: '発表' }] }] } }], ['4720100']);
  assert.equal(s.byCity['4720100'].unknown.length, 1);
  assert.equal(s.byCity['4720100'].active.length, 0);
});

test('警報：形が違うときはエラー', () => {
  assert.throws(() => summarizeKeihou({ not: 'array' }, ['4720100']));
});

test('台風：位置と那覇からの距離', async () => {
  const r = await call('taifuu', {});
  const s = r.structuredContent.storms[0];
  assert.equal(s.number, '台風27号');
  assert.equal(s.name, 'ミトク');
  assert.equal(s.now.pressure, '965hPa');
  assert.equal(s.now.storm, '全域150km');
  assert.equal(s.now.fromHere.houi, '南南東');
  assert.ok(s.now.fromHere.km > 400 && s.now.fromHere.km < 450, String(s.now.fromHere.km));
  assert.equal(s.forecasts.length, 1);
  assert.match(r.content[0].text, /予報 24時間後/);
});

test('台風：ないときはないと言う', async () => {
  const r = await call('taifuu', {}, { noTyphoon: true });
  assert.match(r.content[0].text, /台風・熱帯低気圧はありません/);
});

test('距離と方角', () => {
  const k = kyori(26.2124, 127.6792, 24.3406, 124.1556); // 那覇 → 石垣
  assert.equal(k.houi, '西南西');
  assert.ok(k.km > 400 && k.km < 420, String(k.km));
});

test('警報は新しい r8 のアドレスを読む', () => {
  assert.ok(urls.some((u) => u.includes('/warning/data/r8/471000.json')));
  assert.ok(!urls.some((u) => u.includes('/warning/data/warning/')));
});
