/* =====================================================================
   日の出・日の入り・南中（太陽がいちばん高くなる時刻）
   ---------------------------------------------------------------------
   アメリカ海洋大気庁（NOAA）の太陽位置の式で計算する。誤差は1分ほど。
   日の出・日の入りは、太陽の上の端が地平線に見える時刻（大気の屈折を含めて -0.833度）。
   山や建物の影は考えない。時刻は日本時間。
   ===================================================================== */
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// 沖縄のおもな場所（市町村役場あたりの緯度・経度。日の出の計算にはこの程度で十分）
export const PLACES = {
  那覇: [26.2124, 127.6792],
  名護: [26.5917, 127.9775],
  沖縄市: [26.3344, 127.8056],
  うるま: [26.3792, 127.8575],
  宜野湾: [26.2817, 127.7781],
  糸満: [26.1236, 127.6658],
  国頭: [26.7456, 128.1781],
  久米島: [26.3406, 126.8053],
  宮古島: [24.8056, 125.2811],
  石垣: [24.3406, 124.1556],
  与那国: [24.4683, 123.0044],
  南大東: [25.8289, 131.2319],
};
const ALIAS = { 那覇市: '那覇', 名護市: '名護', うるま市: 'うるま', 宜野湾市: '宜野湾', 糸満市: '糸満', 国頭村: '国頭', 辺戸岬: '国頭',
  久米島町: '久米島', 宮古島市: '宮古島', 宮古: '宮古島', 平良: '宮古島', 石垣市: '石垣', 石垣島: '石垣', 与那国町: '与那国', 与那国島: '与那国',
  南大東島: '南大東', 南大東村: '南大東', コザ: '沖縄市' };
export const PLACE_NAMES = Object.keys(PLACES);

export function findPlace(name) {
  const k = String(name ?? '那覇').normalize('NFKC').trim();
  const key = PLACES[k] ? k : ALIAS[k];
  if (!key) throw new Error(`「${name}」の場所がわかりません。使える場所：${PLACE_NAMES.join('、')}（緯度・経度を数字で渡すこともできます）`);
  return { name: key, lat: PLACES[key][0], lon: PLACES[key][1] };
}

// t：J2000.0 からのユリウス世紀
function sunAt(jd) {
  const t = (jd - 2451545) / 36525;
  const L0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const C = Math.sin(rad(M)) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * t) + Math.sin(rad(3 * M)) * 0.000289;
  const trueLon = L0 + C;
  const omega = 125.04 - 1934.136 * t;
  const lambda = trueLon - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = deg(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTime = 4 * deg(y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M))
    + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0))
    - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M))); // 分
  return { decl, eqTime };
}

/** dayNum（1970-01-01からの日数）の日の、UTCの何分に起きるか */
function eventUtcMinutes(dayNum, lat, lon, kind) {
  const jd0 = dayNum + 2440587.5; // その日の 0時（UTC）
  let min = 720 - 4 * lon; // 最初の見当
  for (let k = 0; k < 3; k++) {
    const { decl, eqTime } = sunAt(jd0 + min / 1440);
    if (kind === 'noon') { min = 720 - 4 * lon - eqTime; continue; }
    const cosH = (Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(rad(decl)))) - Math.tan(rad(lat)) * Math.tan(rad(decl));
    if (cosH > 1 || cosH < -1) return null; // 白夜・極夜（沖縄では起きない）
    const H = deg(Math.acos(cosH));
    min = 720 - 4 * (lon + (kind === 'rise' ? H : -H)) - eqTime;
  }
  return min;
}

const hm = (utcMin) => {
  let m = Math.round(utcMin + 540); // 日本時間
  m = ((m % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

export function hinode(dayNum, lat, lon) {
  // 分はその日の 0時（UTC）からの数。日本時間の 0時は UTC の前の日の15時なので、+540分で日本時間になる
  const r = eventUtcMinutes(dayNum, lat, lon, 'rise');
  const n = eventUtcMinutes(dayNum, lat, lon, 'noon');
  const s = eventUtcMinutes(dayNum, lat, lon, 'set');
  const len = s - r;
  const { decl } = sunAt(dayNum + 2440587.5 + n / 1440);
  return {
    sunrise: hm(r), noon: hm(n), sunset: hm(s),
    dayLength: `${Math.floor(len / 60)}時間${Math.round(len % 60)}分`,
    noonAltitude: Math.round((90 - Math.abs(lat - decl)) * 10) / 10,
  };
}
