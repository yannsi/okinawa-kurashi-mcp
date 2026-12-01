/* =====================================================================
   潮の満ち引き（満潮・干潮の時刻と高さ）
   ---------------------------------------------------------------------
   気象庁の「潮位表」（天文潮位の予測値）のテキスト版を、その場で読みに行く。
     https://www.data.jma.go.jp/kaiyou/data/db/tide/suisan/txt/{年}/{地点記号}.txt
   1行が1日。桁の位置（気象庁の説明ページのとおり）
     1〜72桁   毎時の潮位（3桁×24時間、0時〜23時、cm）
     73〜78桁  年月日（2桁×3）
     79〜80桁  地点記号
     81〜108桁 満潮の時刻（4桁）・潮位（3桁）×4
     109〜136桁 干潮の時刻（4桁）・潮位（3桁）×4
   ない満潮・干潮は、時刻 9999・潮位 999。
   潮位は、その地点の「潮位表基準面」からの高さ（cm）。気圧や風による変化（高潮など）は入らない。
   ===================================================================== */

// 沖縄県内の掲載地点（気象庁「潮位表掲載地点一覧表」）
export const STATIONS = {
  那覇: 'NH',
  中城湾港: 'NK',
  沖縄: 'ZO',
  南大東: 'DJ',
  平良: 'R1',
  石垣: 'IS',
  西表: 'IJ',
  与那国: 'YJ',
};
const ALIAS = {
  那覇市: '那覇', 那覇港: '那覇', 宮古: '平良', 宮古島: '平良', 宮古島市: '平良', 石垣島: '石垣', 石垣市: '石垣',
  西表島: '西表', 与那国島: '与那国', 南大東島: '南大東', 中城湾: '中城湾港', 沖縄市: '沖縄', うるま: '中城湾港', うるま市: '中城湾港',
};
export const STATION_NAMES = Object.keys(STATIONS);

export function findStation(name) {
  const k = String(name ?? '那覇').normalize('NFKC').trim();
  const key = STATIONS[k] ? k : ALIAS[k];
  if (!key) throw new Error(`「${name}」の潮位表はありません。使える地点：${STATION_NAMES.join('、')}`);
  return { name: key, code: STATIONS[key] };
}

export const urlOf = (year, code) => `https://www.data.jma.go.jp/kaiyou/data/db/tide/suisan/txt/${year}/${code}.txt`;

const hhmm = (t) => {
  const s = t.trim().padStart(4, '0');
  return `${Number(s.slice(0, 2))}:${s.slice(2)}`;
};

/** 1行を読む（テストでも使う） */
export function parseLine(line) {
  const hourly = [];
  for (let h = 0; h < 24; h++) hourly.push(Number(line.slice(h * 3, h * 3 + 3)));
  const yy = Number(line.slice(72, 74)), mm = Number(line.slice(74, 76)), dd = Number(line.slice(76, 78));
  const code = line.slice(78, 80);
  const pairs = (from) => {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const p = from + i * 7;
      const t = line.slice(p, p + 4), cm = line.slice(p + 4, p + 7);
      if (t.trim() === '9999' || cm.trim() === '999' || !t.trim()) continue;
      out.push({ time: hhmm(t), cm: Number(cm) });
    }
    return out;
  };
  return { yy, mm, dd, code, hourly, high: pairs(80), low: pairs(108) };
}

/**
 * その日の潮を気象庁から取ってくる。
 * fetchImpl はテストで差しかえるため（ふだんは Cloudflare の fetch。1日覚えておく）
 */
export async function getShio(y, m, d, station, fetchImpl = fetch) {
  const url = urlOf(y, station.code);
  let res;
  try {
    res = await fetchImpl(url, { cf: { cacheTtl: 86400, cacheEverything: true } });
  } catch (e) {
    throw new Error(`気象庁の潮位表を読めませんでした（${e.message}）。少しあとでもう一度試してください。`);
  }
  if (res.status === 404) throw new Error(`${y}年の${station.name}の潮位表は、まだ気象庁に出ていないか、もう置かれていません。`);
  if (!res.ok) throw new Error(`気象庁の潮位表を読めませんでした（${res.status}）。`);
  const text = await res.text();
  const want = `${String(y % 100).padStart(2, ' ')}${String(m).padStart(2, ' ')}${String(d).padStart(2, ' ')}${station.code}`;
  const line = text.split('\n').find((l) => l.slice(72, 80) === want);
  if (!line) throw new Error(`${y}年${m}月${d}日の行が潮位表に見つかりませんでした。`);
  const p = parseLine(line);
  return { station: station.name, code: station.code, high: p.high, low: p.low, hourly: p.hourly, source: url };
}
