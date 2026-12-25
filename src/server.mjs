/* =====================================================================
   沖縄の暮らし情報 MCP — ツールの中身
   ---------------------------------------------------------------------
   暦（旧暦・六曜・干支・月齢・潮名・二十四節気）、旧暦から新暦への変換、
   沖縄の行事、日の出・日の入り、潮の満ち引き（気象庁の潮位表）を答える。
   覚えておく情報はない（1回ごとに計算して返すだけ）。
   ===================================================================== */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker-provider.js';
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import CALENDAR_HTML from '../dist/calendar-html.mjs';
import {
  toDayNum, fromDayNum, todayDayNum, jpDate, youbi, koyomi, kyureki, kyurekiLabel, shinreki,
  okinawaGyouji, shiomei, getsurei, FIRST_DAY, LAST_DAY,
} from './koyomi.mjs';
import { hinode, findPlace, PLACE_NAMES } from './taiyou.mjs';
import { getShio, findStation, STATION_NAMES } from './shio.mjs';
import { findCity, getTenki, getKeihou, getTaifuu, CITIES, AREAS, OFFICES, SHUTTEN } from './tenki.mjs';

export const CALENDAR_URI = 'ui://okinawa-kurashi/calendar-v1.html';

/** 新暦の1か月分を、カレンダーの画面で使う形にする */
export function calendarMonth(y, m, now) {
  const first = toDayNum(`${y}-${m}-1`);
  const last = toDayNum(m === 12 ? `${y + 1}-1-1` : `${y}-${m + 1}-1`) - 1;
  if (first < FIRST_DAY || last > LAST_DAY) throw new Error(`暦の表は ${RANGE()} です。`);
  const days = [];
  for (let n = first; n <= last; n++) {
    const k = koyomi(n);
    const marks = [...k.gyouji];
    if (k.sekki && !marks.some((g) => g.includes(k.sekki.name))) marks.push(k.sekki.name); // 「トゥンジー（冬至）」と「冬至」を重ねない
    days.push({
      date: k.date, d: n - first + 1, month: m, youbi: k.youbi,
      kmonth: k.kyureki.month, kday: k.kyureki.day, kleap: k.kyureki.leap, kyureki: kyurekiLabel(k.kyureki),
      rokuyo: k.rokuyo, kanshi: `${k.dayKanshi.kanshi}（${k.dayKanshi.eto}）`, getsurei: k.getsurei, tsuki: k.tsuki,
      shiomei: k.shiomei, sekki: k.sekki ? `${k.sekki.name}（${k.sekki.time}）` : null,
      moon: k.moonPhase?.name ?? null, moonTime: k.moonPhase?.time ?? null,
      gyouji: k.gyouji, marks,
    });
  }
  const ym = (yy, mm) => ({ year: yy, month: mm });
  const prev = m === 1 ? ym(y - 1, 12) : ym(y, m - 1);
  const next = m === 12 ? ym(y + 1, 1) : ym(y, m + 1);
  const a = days[0], b = days[days.length - 1];
  return {
    year: y, month: m, firstYoubi: ['日', '月', '火', '水', '木', '金', '土'].indexOf(a.youbi), today: fromDayNum(todayDayNum(now)),
    kyurekiRange: `${a.kyureki}〜${b.kyureki.replace('旧暦', '')}`,
    prev: toDayNum(`${prev.year}-${prev.month}-1`) >= FIRST_DAY ? prev : null,
    next: toDayNum(`${next.year}-${next.month}-1`) + 30 <= LAST_DAY ? next : null,
    days,
  };
}

const RANGE = () => `${fromDayNum(FIRST_DAY)}〜${fromDayNum(LAST_DAY)}`;
const dateArg = z.string().optional().describe('日付（例：2026-12-01）。省くと今日（日本時間）');
const dayOf = (s, now) => (s ? toDayNum(s) : todayDayNum(now));

const ok = (text, structured) => ({ content: [{ type: 'text', text }], structuredContent: structured });
const ng = (e) => ({ isError: true, content: [{ type: 'text', text: e.message }] });
const guard = (fn) => async (args) => { try { return await fn(args); } catch (e) { return ng(e); } };

const SHI = '子丑寅卯辰巳午未申酉戌亥';
const ETO_KANA = ['ね', 'うし', 'とら', 'う', 'たつ', 'み', 'うま', 'ひつじ', 'さる', 'とり', 'いぬ', 'い'];
const ETO_ALIAS = { ねずみ: 'ね', うさぎ: 'う', へび: 'み', いのしし: 'い', 子: 'ね', 丑: 'うし', 寅: 'とら', 卯: 'う', 辰: 'たつ', 巳: 'み', 午: 'うま', 未: 'ひつじ', 申: 'さる', 酉: 'とり', 戌: 'いぬ', 亥: 'い' };

function koyomiLine(k) {
  const parts = [`${k.label}`, k.kyureki.label, k.rokuyo, `日の干支 ${k.dayKanshi.kanshi}（${k.dayKanshi.eto}）`,
    `月齢${k.getsurei}（${k.tsuki}）`, k.shiomei];
  if (k.sekki) parts.push(`二十四節気「${k.sekki.name}」（${k.sekki.time}）`);
  if (k.gyouji.length) parts.push(`行事：${k.gyouji.join('・')}`);
  return parts.join('／');
}

// 返事が長くなりすぎると、Claude が読むだけで会話の枠を使ってしまう（370日分で約14万文字になっていた）。
// 31日分までは詳しく、それより多いときは1日を短くまとめ、1回に120日分までにする
const KUWASHIKU = 31;
const ICHIDO = 120;

/** 1日分を短くまとめる（節気と行事は、ある日だけ） */
const mijikaku = (k) => ({
  date: k.date, youbi: k.youbi, kyureki: `${k.kyureki.leap ? '閏' : ''}${k.kyureki.month}/${k.kyureki.day}`,
  rokuyo: k.rokuyo, eto: k.dayKanshi.eto, shiomei: k.shiomei,
  ...(k.sekki ? { sekki: k.sekki.name } : {}), ...(k.gyouji.length ? { gyouji: k.gyouji } : {}),
});

/** now はテストで日付を固定するため */
export function buildServer({ fetchImpl, now } = {}) {
  const server = new McpServer(
    { name: 'okinawa-kurashi', title: '沖縄の暮らし情報（旧暦・行事・日の出入り・潮・天気・警報・台風）', version: '0.2.1' },
    { jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  );

  // ---- 1. 暦を調べる ----------------------------------------------------
  server.registerTool('koyomi', {
    title: '暦を調べる（旧暦・六曜・干支・月齢・潮名）',
    description: '新暦の日付から、旧暦（閏月も）・六曜・日の干支・月齢と月の形・潮名（大潮など）・二十四節気・沖縄の行事を答える。'
      + '何日分かまとめて調べられ、六曜・十二支・曜日で絞り込める（日選び：「来月の大安の土日」「次の寅の日」など）。'
      + `暦の表は ${RANGE()}。旧暦は天保暦の決まりで天文計算したもの（2033年は閏11月）。`
      + 'Japanese/Okinawan lunisolar calendar lookup: kyureki date, rokuyo, sexagenary day, moon age, tide name, solar terms.',
    inputSchema: {
      date: dateArg,
      days: z.number().int().min(1).max(370).default(1).describe('何日分調べるか（1〜370）。日選びのときは広めに。答えは1回に120日分まで（続きの始まりの日も返す）'),
      rokuyo: z.array(z.enum(['大安', '赤口', '先勝', '友引', '先負', '仏滅'])).optional().describe('この六曜の日だけ'),
      junishi: z.array(z.string()).optional().describe('この十二支の日だけ（例：とら、寅、うま）'),
      youbi: z.array(z.enum(['日', '月', '火', '水', '木', '金', '土'])).optional().describe('この曜日だけ'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, guard(async (a) => {
    const start = dayOf(a.date, now);
    const eto = a.junishi?.map((s) => {
      const k = String(s).normalize('NFKC').replace(/[（(].*$/, '').trim();
      const v = ETO_KANA.includes(k) ? k : ETO_ALIAS[k];
      if (!v) throw new Error(`十二支「${s}」がわかりません。${ETO_KANA.join('・')} か ${SHI.split('').join('・')} で書いてください。`);
      return v;
    });
    const list = [];
    for (let n = start; n < start + a.days; n++) {
      const k = koyomi(n);
      if (a.rokuyo && !a.rokuyo.includes(k.rokuyo)) continue;
      if (eto && !eto.includes(k.dayKanshi.eto)) continue;
      if (a.youbi && !a.youbi.includes(k.youbi)) continue;
      list.push(k);
    }
    const shown = list.slice(0, ICHIDO);
    const tsugi = list[ICHIDO];
    const tsuzuki = tsugi ? { nokori: list.length - ICHIDO, date: tsugi.date, days: start + a.days - dayOf(tsugi.date, now) } : null;
    const filtered = a.rokuyo || eto || a.youbi;
    const head = a.days > 1 ? `${jpDate(start)}から${a.days}日間${filtered ? 'で条件に合う日' : ''}：${list.length}日\n` : '';
    const body = list.length ? shown.map(koyomiLine).join('\n') : '条件に合う日はありませんでした。';
    const more = tsuzuki ? `\n（ほか${tsuzuki.nokori}日。続きは date を ${tsuzuki.date}、days を ${tsuzuki.days} にして調べてください）` : '';
    const note = '\n※潮名は旧暦の日から決める昔からの目安。実際の潮の高さは shio（潮の満ち引き）で調べられます。';
    return ok(head + body + more + note, {
      days: list.length > KUWASHIKU ? shown.map(mijikaku) : shown,
      ...(tsuzuki ? { tsuzuki } : {}),
    });
  }));

  // ---- 2. 旧暦 → 新暦 ----------------------------------------------------
  server.registerTool('kyureki_kara_shinreki', {
    title: '旧暦の日付を新暦に直す',
    description: '旧暦の年・月・日（閏月も）から新暦の日付を出す。何年分かまとめて出せる'
      + '（旧暦で数える命日・法事・生年祝い（トゥシビー）・家の御願の日を、毎年いつになるか調べるときなど）。'
      + `暦の表は ${RANGE()}。`
      + 'Convert a Japanese lunisolar (kyureki) date to the Gregorian date, optionally for several consecutive years.',
    inputSchema: {
      year: z.number().int().min(1990).max(2070).optional().describe('旧暦の年（新暦の年と同じ数字で数える）。省くと今年'),
      month: z.number().int().min(1).max(12).describe('旧暦の月'),
      day: z.number().int().min(1).max(30).describe('旧暦の日'),
      leap: z.boolean().default(false).describe('閏月なら true'),
      years: z.number().int().min(1).max(20).default(1).describe('何年分出すか（その年から続けて）'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, guard(async (a) => {
    const y0 = a.year ?? new Date(dayOf(undefined, now) * 86400000).getUTCFullYear();
    const rows = [];
    for (let y = y0; y < y0 + a.years; y++) {
      try {
        const n = shinreki(y, a.month, a.day, a.leap);
        rows.push({ kyurekiYear: y, date: fromDayNum(n), label: jpDate(n) });
      } catch (e) {
        if (a.years === 1) throw e;
        // 30日がない年（小の月）は前の日（29日）にずらす家が多いが、ここでは知らせるだけ
        rows.push({ kyurekiYear: y, date: null, label: e.message });
      }
    }
    const what = `旧暦${a.leap ? '閏' : ''}${a.month}月${a.day}日`;
    const text = rows.map((r) => `旧暦${r.kyurekiYear}年の${what} → ${r.label}`).join('\n');
    return ok(text, { kyureki: { month: a.month, day: a.day, leap: a.leap }, rows });
  }));

  // ---- 3. 沖縄の行事 -------------------------------------------------------
  server.registerTool('okinawa_gyouji', {
    title: '沖縄の年中行事の日付',
    description: '新暦のある年に行われる沖縄の旧暦行事の日付を一覧にする：旧正月、ジュウルクニチー、清明祭（シーミー）の期間、浜下り、'
      + 'ユッカヌヒー、七夕（墓掃除）、旧盆（ウンケー・ナカヌヒー・ウークイ）、十五夜、カジマヤー、ムーチー、御願解き、トゥンジー（冬至）。'
      + '毎月の旧暦1日・15日（ヒヌカンや仏壇へのお供えの日）も出せる。地域や家によって日ややり方が違うことがある。'
      + 'Okinawan traditional annual events (based on the lunar calendar) for a given Gregorian year.',
    inputSchema: {
      year: z.number().int().min(1991).max(2069).optional().describe('新暦の年。省くと今年'),
      tsuitachi_juugonichi: z.boolean().default(false).describe('毎月の旧暦1日・15日も入れる'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, guard(async (a) => {
    const y = a.year ?? new Date(dayOf(undefined, now) * 86400000).getUTCFullYear();
    const list = okinawaGyouji(y, { tsuitachiJuugo: a.tsuitachi_juugonichi });
    const md = (s) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
    const text = `${y}年の沖縄の行事\n` + list.map((g) => {
      return `${md(g.date)}（${g.youbi}）${g.name}${g.minor ? '' : `［${g.kyureki}］`}${g.until ? `〜${md(g.until)}` : ''}`
        + (g.minor ? '' : `　${g.note}`);
    }).join('\n') + '\n※地域や家によって日ややり方が違うことがあります。';
    return ok(text, { year: y, gyouji: list });
  }));

  // ---- 4. 日の出・日の入り -----------------------------------------------
  server.registerTool('hinode_hinoiri', {
    title: '日の出・日の入り',
    description: `沖縄の場所の日の出・南中（太陽がいちばん高い時刻）・日の入り・昼の長さを計算する。場所：${PLACE_NAMES.join('、')}。`
      + '緯度・経度を数字で渡せば県外でも計算できる。誤差は1分ほどで、山や建物の影は考えない。'
      + 'Sunrise, solar noon and sunset (JST) for places in Okinawa or any latitude/longitude.',
    inputSchema: {
      date: dateArg,
      days: z.number().int().min(1).max(31).default(1).describe('何日分（1〜31）'),
      place: z.string().optional().describe(`場所の名前（${PLACE_NAMES.join('・')}）。省くと那覇`),
      lat: z.number().min(-66).max(66).optional().describe('緯度（北がプラス）。place の代わりに'),
      lon: z.number().min(-180).max(180).optional().describe('経度（東がプラス）。lat と一緒に'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, guard(async (a) => {
    const p = (a.lat !== undefined && a.lon !== undefined)
      ? { name: `北緯${a.lat}度・東経${a.lon}度`, lat: a.lat, lon: a.lon } : findPlace(a.place);
    const start = dayOf(a.date, now);
    const rows = [];
    for (let n = start; n < start + a.days; n++) rows.push({ date: fromDayNum(n), label: jpDate(n), ...hinode(n, p.lat, p.lon) });
    const text = `${p.name}（日本時間）\n` + rows.map((r) =>
      `${r.label} 日の出 ${r.sunrise}／南中 ${r.noon}（高さ${r.noonAltitude}度）／日の入り ${r.sunset}／昼の長さ ${r.dayLength}`).join('\n');
    return ok(text, { place: p, rows });
  }));

  // ---- 5. 潮の満ち引き -----------------------------------------------------
  server.registerTool('shio', {
    title: '潮の満ち引き（満潮・干潮）',
    description: `気象庁の潮位表（天文潮位の予測）から、満潮・干潮の時刻と高さ（cm）を答える。潮名（大潮など）と月齢も付ける。地点：${STATION_NAMES.join('、')}`
      + '（宮古島は平良）。毎時の潮位も出せる。気圧や風による変化（台風の高潮など）は入らないので、海に出るときは気象情報も確かめること。'
      + 'High and low tide times/heights from the Japan Meteorological Agency tide tables for Okinawa stations.',
    inputSchema: {
      date: dateArg,
      days: z.number().int().min(1).max(7).default(1).describe('何日分（1〜7）'),
      place: z.string().optional().describe(`地点（${STATION_NAMES.join('・')}）。省くと那覇`),
      hourly: z.boolean().default(false).describe('毎時（0〜23時）の潮位も出す'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, guard(async (a) => {
    const st = findStation(a.place);
    const start = dayOf(a.date, now);
    const days = [];
    for (let n = start; n < start + a.days; n++) {
      const d = new Date(n * 86400000);
      const s = await getShio(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), st, fetchImpl);
      let extra = {};
      try { const k = kyureki(n); extra = { kyureki: kyurekiLabel(k), shiomei: shiomei(k.day), getsurei: getsurei(n) }; } catch { /* 表の外 */ }
      days.push({ date: fromDayNum(n), label: jpDate(n), ...extra, high: s.high, low: s.low, ...(a.hourly ? { hourly: s.hourly } : {}), source: s.source });
    }
    const fmt = (arr) => (arr.length ? arr.map((x) => `${x.time}（${x.cm}cm）`).join('、') : 'なし');
    const text = `${st.name}の潮（気象庁 潮位表）\n` + days.map((d) => {
      let t = `${d.label}${d.shiomei ? ` ${d.shiomei}・月齢${d.getsurei}` : ''}\n  満潮 ${fmt(d.high)}\n  干潮 ${fmt(d.low)}`;
      if (d.hourly) t += `\n  毎時 ${d.hourly.map((v, h) => `${h}時${v}`).join(' ')}`;
      return t;
    }).join('\n') + '\n※潮位はその地点の潮位表基準面からの高さ。気圧や風による変化は入りません。';
    return ok(text, { station: st, days });
  }));

  // ---- 6. 天気予報 -------------------------------------------------------------
  server.registerTool('tenki', {
    title: '天気予報（気象庁）',
    description: '気象庁の天気予報から、今日・明日・あさっての天気・風・波・降水確率・気温と、7日先までの週間予報、天気概況を答える。'
      + '沖縄県の市町村名で指定する（宮古島・石垣・与那国・久米島・南大東なども）。気象庁の発表をそのまま伝えるもので、独自の予報はしない。'
      + 'Weather forecast for Okinawa municipalities from the Japan Meteorological Agency.',
    inputSchema: {
      place: z.string().optional().describe('沖縄県の市町村名（例：那覇市、名護、宮古島、石垣）。省くと那覇市'),
      gaikyou: z.boolean().default(false).describe('気象台が書いた天気概況（文章）も付ける'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, guard(async (a) => {
    const city = findCity(a.place);
    const t = await getTenki(city, fetchImpl);
    const lines = [`${t.place}（${t.area}）の天気　${t.office}・${t.reportDatetime.slice(5, 16).replace('T', ' ').replace('-', '/')} 発表`];
    for (const d of t.days) {
      const temp = [d.tempMin !== null ? `最低${d.tempMin}℃` : '', d.tempMax !== null ? `最高${d.tempMax}℃` : ''].filter(Boolean).join('・');
      const pop = d.pops.length ? `降水確率 ${d.pops.map((p) => `${p.from}〜 ${p.pct}%`).join('／')}`
        : (d.popDay !== undefined ? `降水確率 ${d.popDay}%（1日）` : '');
      lines.push(`■${d.label} ${d.weather}${temp ? `（${temp}${t.point ? `、${t.point}` : ''}）` : ''}`);
      if (pop) lines.push(`  ${pop}`);
      if (d.wind || d.wave) lines.push(`  風 ${d.wind || '—'}／波 ${d.wave || '—'}`);
    }
    const ahead = t.weekly.filter((w) => !t.days.some((d) => d.date === w.date));
    if (ahead.length) {
      lines.push('■その先（週間予報）');
      for (const w of ahead) {
        lines.push(`  ${w.label} ${w.weather ?? '—'}${w.pop !== null ? `・降水確率${w.pop}%` : ''}`
          + `${w.tempMin !== null || w.tempMax !== null ? `・${w.tempMin ?? '—'}〜${w.tempMax ?? '—'}℃` : ''}${w.reliability ? `（信頼度${w.reliability}）` : ''}`);
      }
    }
    if (a.gaikyou && t.gaikyou) lines.push('■天気概況', t.gaikyou);
    lines.push(SHUTTEN);
    return ok(lines.join('\n'), t);
  }));

  // ---- 7. 警報・注意報 ---------------------------------------------------------
  server.registerTool('keihou', {
    title: '警報・注意報（気象庁）',
    description: '沖縄県の市町村に、いま出ている気象の警報・注意報（2026年5月からの新しい防災気象情報：レベル２〜５の大雨・土砂災害・高潮、'
      + '暴風・波浪・雷など）を気象庁から読んで答える。市町村を省くと那覇市。「本島全部」のように地方ごとにも調べられる。'
      + '避難の判断は、気象庁の発表と市町村の避難情報で行うこと。Current JMA weather warnings/advisories for Okinawa municipalities.',
    inputSchema: {
      place: z.string().optional().describe('沖縄県の市町村名（例：那覇市、うるま、宮古島）。省くと那覇市'),
      chihou: z.enum(['沖縄本島地方', '大東島地方', '宮古島地方', '八重山地方']).optional().describe('地方ごとにまとめて調べる（place の代わりに）'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, guard(async (a) => {
    let cities;
    if (a.chihou) {
      const office = Object.keys(OFFICES).find((k) => OFFICES[k] === a.chihou);
      cities = Object.keys(CITIES).filter((c) => AREAS[CITIES[c][1]][1] === office).map((c) => findCity(CITIES[c][0]));
    } else cities = [findCity(a.place)];
    const k = await getKeihou(cities, fetchImpl);
    const lines = [`${a.chihou ?? cities[0].cityName}の警報・注意報（${k.office}、いちばん新しい発表 ${k.latest ? k.latest.slice(5, 16).replace('T', ' ').replace('-', '/') : '—'}）`];
    const on = k.cities.filter((c) => c.active.length);
    if (!on.length) lines.push('いま出ている警報・注意報はありません。');
    for (const c of on) {
      lines.push(`■${c.city}：${c.active.map((e) => `${e.name}${e.additions.length ? `（${e.additions.join('・')}）` : ''}`).join('、')}`);
    }
    if (a.chihou && on.length && on.length < k.cities.length) lines.push(`（ほかの${k.cities.length - on.length}市町村は出ていません）`);
    const unk = k.cities.flatMap((c) => c.unknown.map((e) => `${c.city} ${e.name}（${e.status}）`));
    if (unk.length) lines.push(`※読み方がわからない項目がありました：${unk.join('、')}。気象庁のページで確かめてください。`);
    if (k.headlines.length) lines.push('見出し：' + k.headlines.join(' '));
    lines.push('避難の判断は、気象庁の発表と市町村の避難情報で行ってください。', SHUTTEN);
    return ok(lines.join('\n'), k);
  }));

  // ---- 8. 台風 -------------------------------------------------------------------
  server.registerTool('taifuu', {
    title: '台風情報（気象庁）',
    description: '気象庁が情報を出している台風・発達する熱帯低気圧の、いまの位置・中心気圧・最大風速・暴風域・強風域・進路予報を答える。'
      + '沖縄の場所（既定は那覇）からの距離と方角も付ける。Active tropical cyclones from JMA with distance from a place in Okinawa.',
    inputSchema: {
      place: z.string().optional().describe(`距離を測る場所（${PLACE_NAMES.join('・')}）。省くと那覇`),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, guard(async (a) => {
    const p = findPlace(a.place);
    const t = await getTaifuu({ lat: p.lat, lon: p.lon }, fetchImpl);
    if (!t.storms.length) return ok(`いま気象庁が情報を出している台風・熱帯低気圧はありません。\n${SHUTTEN}`, { ...t, place: p.name });
    const lines = [];
    for (const s of t.storms) {
      const n = s.now;
      lines.push(`■${s.number}${s.name ? `（${s.name}）` : ''}　${s.issue ? s.issue.slice(5, 16).replace('T', ' ').replace('-', '/') + ' 発表' : ''}`);
      if (n) {
        lines.push(`  いま：${[n.scale, n.intensity].filter(Boolean).join('・') || '—'}　${n.location ?? ''}`
          + `${n.fromHere ? `（${p.name}の${n.fromHere.houi}約${n.fromHere.km}km）` : ''}`);
        lines.push(`  ${[n.course && `${n.course}へ`, n.speed, n.pressure && `中心気圧${n.pressure}`, n.wind && `最大風速${n.wind}`, n.gust && `最大瞬間${n.gust}`].filter(Boolean).join('・')}`);
        if (n.storm || n.gale) lines.push(`  ${n.storm ? `暴風域 ${n.storm}` : '暴風域なし'}／${n.gale ? `強風域 ${n.gale}` : '強風域なし'}`);
      }
      for (const f of s.forecasts) {
        lines.push(`  ${f.part}（${f.validtime ? f.validtime.slice(5, 16).replace('T', ' ').replace('-', '/') : ''}）：`
          + `${f.fromHere ? `${p.name}の${f.fromHere.houi}約${f.fromHere.km}km` : f.location ?? ''}`
          + `${f.pressure ? `・${f.pressure}` : ''}${f.circle ? `・予報円 半径${f.circle}` : ''}${f.storm ? `・暴風警戒域 ${f.storm}` : ''}`);
      }
    }
    lines.push('距離は台風の中心までの目安です。最新の情報は気象庁で確かめてください。', SHUTTEN);
    return ok(lines.join('\n'), { ...t, place: p.name });
  }));

  // ---- 9. カレンダーの画面 -------------------------------------------------------
  registerAppTool(server, 'koyomi_calendar', {
    title: '暦のカレンダー（画面）',
    description: '新暦の1か月を、旧暦・六曜・月の満ち欠け・沖縄の行事・二十四節気入りのカレンダーとして、会話の中に画面で出す。'
      + '画面の「‹」「›」で前後の月に移れ、日をおすと干支・月齢・潮名も見られる。「今月の暦を見せて」「来年2月のカレンダー」などで使う。'
      + 'Show a monthly calendar with lunar dates, rokuyo, moon phases and Okinawan events as an interactive view.',
    inputSchema: {
      year: z.number().int().min(1990).max(2070).optional().describe('新暦の年。省くと今年'),
      month: z.number().int().min(1).max(12).optional().describe('新暦の月。省くと今月'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: CALENDAR_URI } },
  }, guard(async (a) => {
    const t = new Date(todayDayNum(now) * 86400000);
    const y = a.year ?? t.getUTCFullYear();
    const m = a.month ?? (a.year ? 1 : t.getUTCMonth() + 1);
    const c = calendarMonth(y, m, now);
    const notable = c.days.filter((d) => d.marks.length || d.moon || d.kday === 1 || d.kday === 15)
      .map((d) => `${d.d}日（${d.youbi}）${d.kyureki}・${d.rokuyo}${d.moon ? `・${d.moon}` : ''}${d.marks.length ? `・${d.marks.join('・')}` : ''}`);
    const text = `${y}年${m}月の暦（${c.kyurekiRange}）\n${notable.join('\n')}\n（会話の中にカレンダーの画面を出しました）`;
    return ok(text, c);
  }));
  registerAppResource(server, '暦のカレンダーの画面', CALENDAR_URI,
    { description: '旧暦・六曜・月の満ち欠け・沖縄の行事入りの月のカレンダー' },
    async () => ({ contents: [{ uri: CALENDAR_URI, mimeType: RESOURCE_MIME_TYPE, text: CALENDAR_HTML }] }));

  return server;
}
