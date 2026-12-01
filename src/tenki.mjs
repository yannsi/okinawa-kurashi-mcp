/* =====================================================================
   天気予報・警報注意報・台風（気象庁ホームページの JSON を、その場で読みに行く）
   ---------------------------------------------------------------------
   どれも気象庁ホームページの画面が読み込んでいる JSON で、公式の API ではない。
   予告なく形やアドレスが変わることがあるので、形が違うときは推測せずにエラーにする。
     天気予報  https://www.jma.go.jp/bosai/forecast/data/forecast/{府県予報区}.json
     天気概況  https://www.jma.go.jp/bosai/forecast/data/overview_forecast/{府県予報区}.json
     警報注意報 https://www.jma.go.jp/bosai/warning/data/r8/{府県予報区}.json
               （2026年5月29日からの新しい防災気象情報。旧 data/warning/ は5月28日で止まっている）
     台風      https://www.jma.go.jp/bosai/typhoon/data/targetTc.json → {TC番号}/specifications.json
   出典の書き方：「気象庁ホームページ（…）を加工して作成」
   ===================================================================== */

const BASE = 'https://www.jma.go.jp/bosai';
export const SHUTTEN = '出典：気象庁ホームページ（https://www.jma.go.jp/bosai/）を加工して作成';

// ---- 地域（気象庁 area.json の沖縄県の部分） ----------------------------
// 市町村（二次細分区域）コード → [名前, 一次細分区域（予報の区域）]
export const CITIES = {
  4720100: ['那覇市', '471010'], 4720500: ['宜野湾市', '471010'], 4720700: ['石垣市', '474010'], 4720800: ['浦添市', '471010'],
  4720900: ['名護市', '471020'], 4721000: ['糸満市', '471010'], 4721100: ['沖縄市', '471010'], 4721200: ['豊見城市', '471010'],
  4721300: ['うるま市', '471010'], 4721400: ['宮古島市', '473000'], 4721500: ['南城市', '471010'],
  4730100: ['国頭村', '471020'], 4730200: ['大宜味村', '471020'], 4730300: ['東村', '471020'], 4730600: ['今帰仁村', '471020'],
  4730800: ['本部町', '471020'], 4731100: ['恩納村', '471020'], 4731300: ['宜野座村', '471020'], 4731400: ['金武町', '471020'],
  4731500: ['伊江村', '471020'], 4732400: ['読谷村', '471010'], 4732500: ['嘉手納町', '471010'], 4732600: ['北谷町', '471010'],
  4732700: ['北中城村', '471010'], 4732800: ['中城村', '471010'], 4732900: ['西原町', '471010'], 4734800: ['与那原町', '471010'],
  4735000: ['南風原町', '471010'], 4735300: ['渡嘉敷村', '471010'], 4735400: ['座間味村', '471010'], 4735500: ['粟国村', '471010'],
  4735600: ['渡名喜村', '471010'], 4735700: ['南大東村', '472000'], 4735800: ['北大東村', '472000'], 4735900: ['伊平屋村', '471020'],
  4736000: ['伊是名村', '471020'], 4736100: ['久米島町', '471030'], 4736200: ['八重瀬町', '471010'], 4737500: ['多良間村', '473000'],
  4738100: ['竹富町', '474010'], 4738200: ['与那国町', '474020'],
};
// 一次細分区域 → [名前, 府県予報区, 気温を見る地点の名前（候補順）]
export const AREAS = {
  471010: ['本島中南部', '471000', ['那覇']],
  471020: ['本島北部', '471000', ['名護']],
  471030: ['久米島', '471000', ['久米島']],
  472000: ['大東島地方', '472000', ['南大東']],
  473000: ['宮古島地方', '473000', ['宮古島']],
  474010: ['石垣島地方', '474000', ['石垣島', '石垣']],
  474020: ['与那国島地方', '474000', ['与那国島', '与那国']],
};
export const OFFICES = { 471000: '沖縄本島地方', 472000: '大東島地方', 473000: '宮古島地方', 474000: '八重山地方' };

const PLACE_ALIAS = {
  那覇: '那覇市', 宜野湾: '宜野湾市', 石垣: '石垣市', 石垣島: '石垣市', 浦添: '浦添市', 名護: '名護市', 糸満: '糸満市', コザ: '沖縄市',
  豊見城: '豊見城市', うるま: 'うるま市', 宮古: '宮古島市', 宮古島: '宮古島市', 南城: '南城市', 国頭: '国頭村', 本部: '本部町',
  恩納: '恩納村', 読谷: '読谷村', 北谷: '北谷町', 西原: '西原町', 与那原: '与那原町', 南風原: '南風原町', 南大東: '南大東村',
  北大東: '北大東村', 久米島: '久米島町', 八重瀬: '八重瀬町', 多良間: '多良間村', 竹富: '竹富町', 西表: '竹富町', 西表島: '竹富町',
  与那国: '与那国町', 与那国島: '与那国町', 伊江島: '伊江村', 渡嘉敷: '渡嘉敷村', 座間味: '座間味村', 本島中南部: '那覇市',
  本島北部: '名護市', 大東島: '南大東村',
};
export const CITY_NAMES = Object.values(CITIES).map((c) => c[0]);

/** 場所の名前 → { cityCode, cityName, class10, areaName, office, officeName } */
export function findCity(name) {
  const k0 = String(name ?? '那覇市').normalize('NFKC').trim();
  const k = PLACE_ALIAS[k0] ?? k0;
  const hit = Object.entries(CITIES).find(([, v]) => v[0] === k);
  if (!hit) throw new Error(`「${name}」は沖縄県の市町村として見つかりません。例：${CITY_NAMES.slice(0, 12).join('、')} など`);
  const [code, [cityName, class10]] = hit;
  const [areaName, office] = AREAS[class10];
  return { cityCode: code, cityName, class10, areaName, office, officeName: OFFICES[office] };
}

// ---- 取りに行く ---------------------------------------------------------
async function getJson(url, ttl, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(url, { cf: { cacheTtl: ttl, cacheEverything: true }, headers: { accept: 'application/json' } });
  } catch (e) {
    throw new Error(`気象庁のデータを読めませんでした（${e.message}）。少しあとでもう一度試してください。`);
  }
  if (!res.ok) throw new Error(`気象庁のデータを読めませんでした（${res.status}）。アドレスや形が変わった可能性があります。`);
  try { return await res.json(); } catch { throw new Error('気象庁のデータの形が思っていたものと違いました（JSONではない）。'); }
}

// 日時「2026-12-01T05:00:00+09:00」→ 日付と時刻
const ymd = (s) => String(s).slice(0, 10);
const hhmm = (s) => String(s).slice(11, 16).replace(/^0/, '');
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const md = (d) => { const t = new Date(`${d}T00:00:00Z`); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}（${WEEK[t.getUTCDay()]}）`; };
const clean = (s) => String(s ?? '').replace(/　/g, ' ').replace(/\s+/g, ' ').trim();

// 週間予報の天気の番号 → 言葉（沖縄でよく出るものだけ。ないものは大まかに言う）
const TELOP = {
  100: '晴れ', 101: '晴れ時々くもり', 102: '晴れ一時雨', 103: '晴れ時々雨', 110: '晴れ後時々くもり', 111: '晴れ後くもり',
  112: '晴れ後一時雨', 113: '晴れ後時々雨', 114: '晴れ後雨',
  200: 'くもり', 201: 'くもり時々晴れ', 202: 'くもり一時雨', 203: 'くもり時々雨', 210: 'くもり後時々晴れ', 211: 'くもり後晴れ',
  212: 'くもり後一時雨', 213: 'くもり後時々雨', 214: 'くもり後雨',
  300: '雨', 301: '雨時々晴れ', 302: '雨時々止む', 311: '雨後晴れ', 313: '雨後くもり', 350: '雨で雷を伴う',
};
export function telop(code) {
  if (TELOP[code]) return TELOP[code];
  const head = { 1: '晴れ', 2: 'くもり', 3: '雨', 4: '雪' }[String(code)[0]];
  return head ? `${head}が中心` : `（天気の番号 ${code}）`;
}

// ---- 天気予報 -------------------------------------------------------------
export async function getTenki(city, fetchImpl = fetch) {
  const url = `${BASE}/forecast/data/forecast/${city.office}.json`;
  const data = await getJson(url, 600, fetchImpl);
  if (!Array.isArray(data) || !data[0]?.timeSeries) throw new Error('天気予報の形が思っていたものと違いました。');
  const [near, week] = data;
  const ts = near.timeSeries;
  const area10 = (t) => t?.areas?.find((a) => a.area?.code === city.class10) ?? t?.areas?.[0];
  const want = AREAS[city.class10][2];
  const pickPoint = (areas) => areas?.find((a) => want.some((w) => a.area?.name?.includes(w))) ?? areas?.[0];

  // 今日・明日・あさって（天気・風・波）
  const w0 = area10(ts[0]);
  const days = (ts[0]?.timeDefines ?? []).map((t, i) => ({
    date: ymd(t), label: md(ymd(t)),
    weather: clean(w0?.weathers?.[i]), wind: clean(w0?.winds?.[i]), wave: clean(w0?.waves?.[i]),
    pops: [], tempMin: null, tempMax: null,
  }));
  const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
  // 降水確率（6時間ごと）
  const p = area10(ts[1]);
  (ts[1]?.timeDefines ?? []).forEach((t, i) => {
    const d = byDate[ymd(t)]; const v = p?.pops?.[i];
    if (d && v !== undefined && v !== '') d.pops.push({ from: hhmm(t), pct: Number(v) });
  });
  // 気温（0時の値＝朝の最低、9時の値＝日中の最高。発表した日の朝の最低はもう過ぎているので出さない）
  const tp = pickPoint(ts[2]?.areas);
  const reportDay = ymd(near.reportDatetime);
  (ts[2]?.timeDefines ?? []).forEach((t, i) => {
    const d = byDate[ymd(t)]; const v = tp?.temps?.[i];
    if (!d || v === undefined || v === '') return;
    if (hhmm(t) === '9:00') d.tempMax = Number(v);
    else if (ymd(t) !== reportDay) d.tempMin = Number(v);
  });

  // 週間予報
  const weekly = [];
  if (week?.timeSeries) {
    const wa = week.timeSeries[0]?.areas?.find((a) => a.area?.code === city.class10) ?? week.timeSeries[0]?.areas?.[0];
    const wt = pickPoint(week.timeSeries[1]?.areas);
    (week.timeSeries[0]?.timeDefines ?? []).forEach((t, i) => {
      const code = wa?.weatherCodes?.[i];
      const v = (arr) => (arr?.[i] === undefined || arr[i] === '' ? null : Number(arr[i]));
      weekly.push({
        date: ymd(t), label: md(ymd(t)), weather: code ? telop(code) : null, code: code ?? null,
        pop: v(wa?.pops), tempMin: v(wt?.tempsMin), tempMax: v(wt?.tempsMax), reliability: wa?.reliabilities?.[i] || null,
      });
    });
  }

  // 3日目など、詳しい予報に気温・降水確率がない日は、週間予報の値で補う
  for (const d of days) {
    const w = weekly.find((x) => x.date === d.date);
    if (!w) continue;
    if (d.tempMin === null && w.tempMin !== null) d.tempMin = w.tempMin;
    if (d.tempMax === null && w.tempMax !== null && d.date !== reportDay) d.tempMax = w.tempMax;
    if (!d.pops.length && w.pop !== null) d.popDay = w.pop;
  }

  // 天気概況（失敗しても予報は返す）
  let gaikyou = null;
  try {
    const o = await getJson(`${BASE}/forecast/data/overview_forecast/${city.office}.json`, 600, fetchImpl);
    gaikyou = clean(o?.text).replace(/ ?【/g, '\n【') || null;
  } catch { /* 概況はおまけ */ }

  return {
    place: city.cityName, area: city.areaName, office: city.officeName, reportDatetime: near.reportDatetime,
    point: tp?.area?.name ?? null, days, weekly, gaikyou, source: url,
  };
}

// ---- 警報・注意報（令和8年からの新しい体系） ------------------------------
export const KEIHOU_CODES = {
  10: ['レベル２大雨注意報', '注意報', 2], 29: ['レベル２土砂災害注意報', '注意報', 2], 19: ['レベル２高潮注意報', '注意報', 2],
  15: ['強風注意報', '注意報'], 13: ['風雪注意報', '注意報'], 12: ['大雪注意報', '注意報'], 16: ['波浪注意報', '注意報'],
  14: ['雷注意報', '注意報'], 17: ['融雪注意報', '注意報'], 20: ['濃霧注意報', '注意報'], 21: ['乾燥注意報', '注意報'],
  22: ['なだれ注意報', '注意報'], 23: ['低温注意報', '注意報'], 24: ['霜注意報', '注意報'], 25: ['着氷注意報', '注意報'],
  26: ['着雪注意報', '注意報'],
  '03': ['レベル３大雨警報', '警報', 3], '09': ['レベル３土砂災害警報', '警報', 3], '08': ['レベル３高潮警報', '警報', 3],
  '05': ['暴風警報', '警報'], '02': ['暴風雪警報', '警報'], '06': ['大雪警報', '警報'], '07': ['波浪警報', '警報'],
  43: ['レベル４大雨危険警報', '危険警報', 4], 49: ['レベル４土砂災害危険警報', '危険警報', 4], 48: ['レベル４高潮危険警報', '危険警報', 4],
  33: ['レベル５大雨特別警報', '特別警報', 5], 39: ['レベル５土砂災害特別警報', '特別警報', 5], 38: ['レベル５高潮特別警報', '特別警報', 5],
  35: ['暴風特別警報', '特別警報'], 32: ['暴風雪特別警報', '特別警報'], 36: ['大雪特別警報', '特別警報'], 37: ['波浪特別警報', '特別警報'],
};
const RANK = { 特別警報: 4, 危険警報: 3, 警報: 2, 注意報: 1 };

/** 府県予報区の報の配列から、市町村ごとの「いま出ているもの」をまとめる */
export function summarizeKeihou(reports, cityCodes) {
  if (!Array.isArray(reports)) throw new Error('警報・注意報のデータの形が思っていたものと違いました（報の配列ではない）。');
  const out = Object.fromEntries(cityCodes.map((c) => [c, { active: [], cancelled: [], unknown: [] }]));
  const headlines = [];
  let latest = null;
  for (const r of reports) {
    if (!latest || r.reportDatetime > latest) latest = r.reportDatetime;
    let any = false;
    for (const item of r.warning?.class20Items ?? []) {
      const box = out[item.areaCode];
      if (!box) continue;
      if (!Array.isArray(item.kinds)) throw new Error('警報・注意報のデータの形が思っていたものと違いました（kinds がない）。');
      for (const k of item.kinds) {
        if (!k.code) continue; // 「発表警報・注意報はなし」
        const info = KEIHOU_CODES[k.code] ?? KEIHOU_CODES[Number(k.code)];
        const e = { code: k.code, name: info?.[0] ?? `（番号 ${k.code}）`, kind: info?.[1] ?? null, level: info?.[2] ?? null,
          status: k.status, additions: k.additions ?? [], reportDatetime: r.reportDatetime };
        if (!info) box.unknown.push(e);
        else if (k.status === '発表' || k.status === '継続') { box.active.push(e); any = true; } else if (k.status === '解除') box.cancelled.push(e);
        else box.unknown.push(e);
      }
    }
    if (any && r.headlineText) headlines.push(clean(r.headlineText));
  }
  for (const c of cityCodes) out[c].active.sort((a, b) => (RANK[b.kind] ?? 0) - (RANK[a.kind] ?? 0));
  return { byCity: out, headlines: [...new Set(headlines)], latest };
}

export async function getKeihou(cities, fetchImpl = fetch) {
  const office = cities[0].office;
  const url = `${BASE}/warning/data/r8/${office}.json`;
  const reports = await getJson(url, 60, fetchImpl);
  const s = summarizeKeihou(reports, cities.map((c) => c.cityCode));
  return { office: OFFICES[office], latest: s.latest, headlines: s.headlines,
    cities: cities.map((c) => ({ city: c.cityName, ...s.byCity[c.cityCode] })), source: url };
}

// ---- 台風 -------------------------------------------------------------------
const R = 6371;
const toRad = (d) => (d * Math.PI) / 180;
export function kyori(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(a));
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const brg = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  const DIR = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
  return { km: Math.round(km), houi: DIR[Math.round(brg / 22.5) % 16] };
}

const jp = (v) => (v && typeof v === 'object' ? v.jp ?? '' : v ?? '');
function readPoint(p, from) {
  const deg = p.position?.deg;
  const sp = p.speed ?? {};
  const out = {
    part: jp(p.part), validtime: p.validtime?.JST ?? null, category: jp(p.category), scale: p.scale ?? null, intensity: p.intensity ?? null,
    location: p.location ?? null, course: p.course ?? null,
    speed: sp['km/h'] ? `${sp['km/h']}km/h` : (sp.note ?? null),
    pressure: p.pressure ? `${p.pressure}hPa` : null,
    wind: p.maximumWind?.sustained?.['m/s'] ? `${p.maximumWind.sustained['m/s']}m/s` : null,
    gust: p.maximumWind?.gust?.['m/s'] ? `${p.maximumWind.gust['m/s']}m/s` : null,
    storm: (p.stormWarning ?? []).map((s) => `${jp(s.area)}${s.range?.km ?? '?'}km`).join('・') || null,
    gale: (p.galeWarning ?? []).map((s) => `${jp(s.area)}${s.range?.km ?? '?'}km`).join('・') || null,
    circle: p.probabilityCircleRadius?.km ? `${p.probabilityCircleRadius.km}km` : null,
    lat: Array.isArray(deg) ? deg[0] : null, lon: Array.isArray(deg) ? deg[1] : null,
  };
  if (from && out.lat !== null) out.fromHere = kyori(from.lat, from.lon, out.lat, out.lon);
  return out;
}

export async function getTaifuu(from, fetchImpl = fetch) {
  const list = await getJson(`${BASE}/typhoon/data/targetTc.json`, 300, fetchImpl);
  if (!Array.isArray(list)) throw new Error('台風のデータの形が思っていたものと違いました。');
  const storms = [];
  for (const tc of list.slice(0, 6)) {
    const id = tc.tropicalCyclone;
    if (!/^TC\d+$/.test(String(id))) continue;
    const spec = await getJson(`${BASE}/typhoon/data/${id}/specifications.json`, 300, fetchImpl);
    if (!Array.isArray(spec) || !spec.length) continue;
    const title = spec.find((s) => s.part === 'title') ?? {};
    const points = spec.filter((s) => s.part !== 'title').map((p) => readPoint(p, from));
    const now = points.find((p) => p.part.startsWith('実況')) ?? points[0];
    const num = String(title.typhoonNumber ?? tc.typhoonNumber ?? '');
    storms.push({
      id, number: /^\d{4}$/.test(num) ? `台風${Number(num.slice(2))}号` : '熱帯低気圧',
      name: jp(title.name) || null, category: jp(title.category) || null, issue: title.issue?.JST ?? tc.issue ?? null,
      now, forecasts: points.filter((p) => p.part.startsWith('予報')),
    });
  }
  return { storms, source: `${BASE}/typhoon/data/targetTc.json` };
}
