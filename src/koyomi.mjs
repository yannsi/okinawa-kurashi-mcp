/* =====================================================================
   暦の計算（旧暦・六曜・日の干支・月齢・潮名・二十四節気・沖縄の行事）
   ---------------------------------------------------------------------
   旧暦の月の始まりと二十四節気は、tools/make-koyomi.py が天文計算で作った表
   （src/koyomi-data.mjs）を使う。ここでは表を引くだけで、天文計算はしない。
   日付はすべて日本時間。日付の受け渡しは 'YYYY-MM-DD' の文字列。
   ===================================================================== */
import { MONTHS, MONTHS_END, SEKKI, TERMS, PHASES } from './koyomi-data.mjs';

const DAY = 86400000;
const JST = 9 * 3600000;

// ---- 日付の道具 -------------------------------------------------------
/** 'YYYY-MM-DD' → 1970-01-01 からの日数 */
export function toDayNum(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s).normalize('NFKC').trim());
  if (!m) throw new Error(`日付「${s}」の形が読めません。2026-12-01 のように書いてください。`);
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) throw new Error(`${s} という日はありません。`);
  return t / DAY;
}
export function fromDayNum(n) {
  const d = new Date(n * DAY);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
export const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
export const youbi = (n) => WEEK[((n % 7) + 4 + 7) % 7]; // 1970-01-01 は木曜
/** 日本時間の今日 */
export const todayDayNum = (now = Date.now()) => Math.floor((now + JST) / DAY);
/** 「2026年12月1日（火）」 */
export function jpDate(n) {
  const d = new Date(n * DAY);
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${youbi(n)}）`;
}

// ---- 表を読む ----------------------------------------------------------
const num = (s, a, b) => Number(s.slice(a, b));
const ymdNum = (s) => Date.UTC(num(s, 0, 4), num(s, 4, 6) - 1, num(s, 6, 8)) / DAY;

const MONTH_ROWS = MONTHS.split(' ').map((r) => ({
  start: ymdNum(r),
  saku: Date.UTC(num(r, 0, 4), num(r, 4, 6) - 1, num(r, 6, 8), num(r, 8, 10), num(r, 10, 12)) - JST, // 新月の瞬間（UTCのミリ秒）
  year: num(r, 12, 16),
  month: num(r, 16, 18),
  leap: r[18] === '1',
}));
const END = ymdNum(MONTHS_END);
export const FIRST_DAY = MONTH_ROWS[0].start;
export const LAST_DAY = END - 1;

const TERM_ROWS = TERMS.split(' ').map((r) => ({
  at: Date.UTC(num(r, 0, 4), num(r, 4, 6) - 1, num(r, 6, 8), num(r, 8, 10), num(r, 10, 12)) - JST,
  day: ymdNum(r),
  name: SEKKI[num(r, 12, 14)],
  time: `${num(r, 8, 10)}:${r.slice(10, 12)}`,
}));

const PHASE_NAME = ['新月', '上弦', '満月', '下弦'];
const PHASE_BY_DAY = new Map(PHASES.split(' ').map((r) => [ymdNum(r), { name: PHASE_NAME[num(r, 12, 13)], time: `${num(r, 8, 10)}:${r.slice(10, 12)}` }]));
/** その日に新月・上弦・満月・下弦の瞬間があれば { name, time } */
export const moonPhaseOn = (n) => PHASE_BY_DAY.get(n) ?? null;

function checkRange(n) {
  if (n < FIRST_DAY || n > LAST_DAY) {
    throw new Error(`暦の表は ${fromDayNum(FIRST_DAY)} から ${fromDayNum(LAST_DAY)} までです。`);
  }
}
/** その日を含む旧暦の月（表の何番目か） */
function monthIndex(n) {
  let lo = 0, hi = MONTH_ROWS.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (MONTH_ROWS[mid].start <= n) lo = mid; else hi = mid - 1;
  }
  return lo;
}
const monthLength = (i) => (i + 1 < MONTH_ROWS.length ? MONTH_ROWS[i + 1].start : END) - MONTH_ROWS[i].start;

// ---- 旧暦 --------------------------------------------------------------
const KAN = '甲乙丙丁戊己庚辛壬癸';
const SHI = '子丑寅卯辰巳午未申酉戌亥';
const ETO = ['ね', 'うし', 'とら', 'う', 'たつ', 'み', 'うま', 'ひつじ', 'さる', 'とり', 'いぬ', 'い'];
const ROKUYO = ['大安', '赤口', '先勝', '友引', '先負', '仏滅'];
const KANSUJI_MONTH = ['', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

/** 旧暦の日付の言い方「旧暦7月15日」「旧暦閏6月1日」 */
export const kyurekiLabel = (k) => `旧暦${k.leap ? '閏' : ''}${k.month}月${k.day}日`;

export function kyureki(n) {
  checkRange(n);
  const i = monthIndex(n);
  const m = MONTH_ROWS[i];
  return { year: m.year, month: m.month, leap: m.leap, day: n - m.start + 1, daysInMonth: monthLength(i) };
}

/** 旧暦 → 新暦（日数）。月がない・日がないときは説明つきでエラー */
const MONTH_INDEX = new Map(MONTH_ROWS.map((m, i) => [`${m.year}-${m.month}-${m.leap ? 1 : 0}`, i]));
export function shinreki(year, month, day, leap = false) {
  const i = MONTH_INDEX.get(`${year}-${month}-${leap ? 1 : 0}`) ?? -1;
  if (i < 0) {
    if (leap) {
      const l = MONTH_ROWS.find((m) => m.year === year && m.leap);
      throw new Error(`旧暦${year}年に閏${month}月はありません。` + (l ? `この年の閏月は閏${l.month}月です。` : 'この年に閏月はありません。'));
    }
    throw new Error(`旧暦${year}年${month}月は、暦の表の範囲（${fromDayNum(FIRST_DAY)}〜${fromDayNum(LAST_DAY)}）の外です。`);
  }
  const len = monthLength(i);
  if (day < 1 || day > len) throw new Error(`旧暦${year}年${leap ? '閏' : ''}${month}月は${len}日までです（${len === 29 ? '小の月' : '大の月'}）。`);
  return MONTH_ROWS[i].start + day - 1;
}

/** 日の干支（六十干支）。2000-01-01 が戊午 */
export function dayKanshi(n) {
  const jdn = n + 2440588;
  const idx = (((jdn + 49) % 60) + 60) % 60;
  return { kanshi: KAN[idx % 10] + SHI[idx % 12], eto: ETO[idx % 12] };
}
/** 年の干支（旧暦の年で数える） */
export function yearKanshi(year) {
  const idx = (((year - 4) % 60) + 60) % 60;
  return { kanshi: KAN[idx % 10] + SHI[idx % 12], eto: ETO[idx % 12] };
}

export const rokuyo = (k) => ROKUYO[(k.month + k.day) % 6];

/** 月齢（日本時間の正午の値。小数1けた） */
export function getsurei(n) {
  const noon = n * DAY + 12 * 3600000 - JST;
  let i = monthIndex(n);
  while (i > 0 && MONTH_ROWS[i].saku > noon) i--;
  return Math.round(((noon - MONTH_ROWS[i].saku) / DAY) * 10) / 10;
}
export function tsuki(age) {
  if (age < 1.5 || age >= 28.5) return '新月のころ';
  if (age < 6) return '三日月のころ（夕方の西の空）';
  if (age < 9) return '上弦の半月のころ';
  if (age < 13) return '満月へ向かう月';
  if (age < 16.5) return '満月のころ';
  if (age < 21) return '満月を過ぎた月';
  if (age < 24) return '下弦の半月のころ';
  return '明け方の細い月';
}

/** 潮名（旧暦の日から決める昔からの目安） */
export function shiomei(kday) {
  const d = kday;
  if (d <= 3 || d >= 30 || (d >= 15 && d <= 17)) return '大潮';
  if ((d >= 4 && d <= 7) || (d >= 13 && d <= 14) || (d >= 18 && d <= 21) || (d >= 27 && d <= 29)) return '中潮';
  if ((d >= 8 && d <= 10) || (d >= 22 && d <= 24)) return '小潮';
  if (d === 11 || d === 25) return '長潮';
  return '若潮'; // 12・26
}

// ---- 二十四節気 --------------------------------------------------------
/** その日が節気の日なら { name, time }、そうでなければ null */
const TERM_BY_DAY = new Map(TERM_ROWS.map((r) => [r.day, r]));
export function sekkiOn(n) {
  const t = TERM_BY_DAY.get(n);
  return t ? { name: t.name, time: t.time } : null;
}
/** その日がどの節気の期間か（始まりの日も返す） */
export function sekkiPeriod(n) {
  let lo = 0, hi = TERM_ROWS.length - 1;
  if (TERM_ROWS[0].day > n) return null;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (TERM_ROWS[mid].day <= n) lo = mid; else hi = mid - 1; }
  const cur = TERM_ROWS[lo];
  return { name: cur.name, since: fromDayNum(cur.day) };
}
export function sekkiInYear(y) {
  return TERM_ROWS.filter((r) => new Date(r.day * DAY).getUTCFullYear() === y)
    .map((r) => ({ name: r.name, date: fromDayNum(r.day), time: r.time }));
}
function nextTermAfter(name, n) {
  return TERM_ROWS.find((r) => r.name === name && r.day >= n);
}

// ---- 沖縄の行事 --------------------------------------------------------
// 旧暦で決まる行事（閏月ではない月で数える）。地域や家で日・やり方が違うことがある。
export const KYUREKI_GYOUJI = [
  { m: 1, d: 1, name: '旧正月（ソーグヮチ）', note: '旧暦の正月。地域によって新暦の正月と両方祝う' },
  { m: 1, d: 16, name: 'ジュウルクニチー（十六日祭）', note: 'あの世の正月。お墓に重箱を供える。宮古・八重山などで盛ん' },
  { m: 3, d: 3, name: '浜下り（ハマウリ）', note: '女性が浜に下りて手足を海水で清める日。潮干狩りの季節' },
  { m: 5, d: 4, name: 'ユッカヌヒー', note: 'ハーリー（爬竜船競漕）の日。子どものおもちゃ市も' },
  { m: 7, d: 7, name: '七夕（タナバタ）', note: 'お墓の掃除をして、旧盆に先祖を迎える準備をする日' },
  { m: 7, d: 13, name: '旧盆・ウンケー（お迎え）', note: '夕方に先祖を家にお迎えする。ウンケージューシー' },
  { m: 7, d: 14, name: '旧盆・ナカヌヒー（中日）', note: '親戚の家の仏壇を回る。夜はエイサーの道じゅねー' },
  { m: 7, d: 15, name: '旧盆・ウークイ（お送り）', note: '夜、先祖をあの世へお送りする' },
  { m: 8, d: 15, name: '十五夜（ジューグヤ）', note: 'フチャギ（小豆をまぶした餅）を供える。各地で綱引きや獅子舞' },
  { m: 9, d: 7, name: 'カジマヤー', note: '数え97歳の長寿のお祝い（この日に当たる人がいる家で）' },
  { m: 12, d: 8, name: 'ムーチー（鬼餅）', note: '月桃の葉で包んだ餅を作り、子どもの健康を願う。このころの寒さがムーチービーサー' },
  { m: 12, d: 24, name: '御願解き（ウガンブトゥチ）', note: 'ヒヌカン（火の神）が天に帰る日。1年の御願のお礼をする' },
];

/** 新暦のある年に行われる沖縄の行事（日付順） */
export function okinawaGyouji(y, { tsuitachiJuugo = false } = {}) {
  const from = Date.UTC(y, 0, 1) / DAY;
  const to = Date.UTC(y + 1, 0, 1) / DAY - 1;
  checkRange(from); checkRange(to);
  const out = [];
  for (const ky of [y - 1, y]) {
    for (const g of KYUREKI_GYOUJI) {
      let n;
      try { n = shinreki(ky, g.m, g.d, false); } catch { continue; }
      if (n >= from && n <= to) out.push({ date: fromDayNum(n), n, name: g.name, kyureki: `旧暦${g.m}月${g.d}日`, note: g.note });
    }
  }
  // 清明祭：清明の日から次の穀雨の前日まで
  const seimei = nextTermAfter('清明', from);
  if (seimei && seimei.day <= to) {
    const kokuu = nextTermAfter('穀雨', seimei.day);
    out.push({ date: fromDayNum(seimei.day), n: seimei.day, name: '清明祭（シーミー）の期間の始まり',
      kyureki: '二十四節気の清明',
      until: kokuu ? fromDayNum(kokuu.day - 1) : undefined,
      note: `門中や家族でお墓に集まり、重箱を供えて先祖を供養する。この期間の都合のよい日に行う${kokuu ? `（${fromDayNum(kokuu.day - 1)}ごろまで）` : ''}` });
  }
  const touji = nextTermAfter('冬至', from);
  if (touji && touji.day <= to) {
    out.push({ date: fromDayNum(touji.day), n: touji.day, name: 'トゥンジー（冬至）', kyureki: '二十四節気の冬至',
      note: 'トゥンジージューシー（田芋などの炊き込みご飯）を仏壇やヒヌカンに供える' });
  }
  if (tsuitachiJuugo) {
    for (let n = from; n <= to; n++) {
      const k = kyureki(n);
      if (k.day === 1 || k.day === 15) {
        out.push({ date: fromDayNum(n), n, name: `旧暦${k.leap ? '閏' : ''}${k.month}月${k.day}日`, kyureki: kyurekiLabel(k),
          note: 'ヒヌカンや仏壇にお茶・お花などを供える日', minor: true });
      }
    }
  }
  return out.sort((a, b) => a.n - b.n).map(({ n, ...rest }) => ({ ...rest, youbi: youbi(n) }));
}

// 年ごとの行事の一覧は、1回作ったら覚えておく（何百日分も調べるときに同じ計算をくり返さない）
const GYOUJI_CACHE = new Map();
function gyoujiOfYear(y) {
  if (!GYOUJI_CACHE.has(y)) {
    let list;
    try { list = okinawaGyouji(y); } catch { list = []; } // 表の端の年は行事を出さない
    GYOUJI_CACHE.set(y, list);
  }
  return GYOUJI_CACHE.get(y);
}

/** その日に当たる行事（旧暦・節気） */
export function gyoujiOn(n) {
  const y = new Date(n * DAY).getUTCFullYear();
  const out = [];
  for (const g of gyoujiOfYear(y)) {
    if (g.date === fromDayNum(n)) out.push(g.name);
    else if (g.until && fromDayNum(n) > g.date && fromDayNum(n) <= g.until) out.push('清明祭（シーミー）の期間中');
  }
  return out;
}

/** 1日分の暦をまとめて返す */
export function koyomi(n) {
  const k = kyureki(n);
  const age = getsurei(n);
  const term = sekkiOn(n);
  return {
    date: fromDayNum(n),
    label: jpDate(n),
    youbi: youbi(n),
    kyureki: { ...k, label: `${kyurekiLabel(k)}（${KANSUJI_MONTH[k.month]}${k.leap ? '・閏月' : ''}、${k.daysInMonth === 30 ? '大の月' : '小の月'}）`,
      yearKanshi: yearKanshi(k.year).kanshi },
    rokuyo: rokuyo(k),
    dayKanshi: dayKanshi(n),
    getsurei: age,
    tsuki: tsuki(age),
    moonPhase: moonPhaseOn(n),
    shiomei: shiomei(k.day),
    sekki: term,
    sekkiPeriod: sekkiPeriod(n),
    gyouji: gyoujiOn(n),
  };
}
