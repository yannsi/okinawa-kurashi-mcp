/* =====================================================================
   沖縄の暮らし情報 MCP — ツールの中身
   ---------------------------------------------------------------------
   暦（旧暦・六曜・干支・月齢・潮名・二十四節気）、旧暦から新暦への変換、
   沖縄の行事、日の出・日の入り、潮の満ち引き（気象庁の潮位表）を答える。
   覚えておく情報はない（1回ごとに計算して返すだけ）。
   ===================================================================== */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker-provider.js';
import { z } from 'zod';
import {
  toDayNum, fromDayNum, todayDayNum, jpDate, youbi, koyomi, kyureki, kyurekiLabel, shinreki,
  okinawaGyouji, shiomei, getsurei, FIRST_DAY, LAST_DAY,
} from './koyomi.mjs';
import { hinode, findPlace, PLACE_NAMES } from './taiyou.mjs';
import { getShio, findStation, STATION_NAMES } from './shio.mjs';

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

/** now はテストで日付を固定するため */
export function buildServer({ fetchImpl, now } = {}) {
  const server = new McpServer(
    { name: 'okinawa-kurashi', title: '沖縄の暮らし情報（旧暦・行事・日の出入り・潮）', version: '0.1.0' },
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
      days: z.number().int().min(1).max(370).default(1).describe('何日分調べるか（1〜370）。日選びのときは広めに'),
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
    const filtered = a.rokuyo || eto || a.youbi;
    const head = a.days > 1 ? `${jpDate(start)}から${a.days}日間${filtered ? 'で条件に合う日' : ''}：${list.length}日\n` : '';
    const body = list.length ? list.slice(0, 120).map(koyomiLine).join('\n') : '条件に合う日はありませんでした。';
    const more = list.length > 120 ? `\n（ほか${list.length - 120}日。日数を短くして調べてください）` : '';
    const note = '\n※潮名は旧暦の日から決める昔からの目安。実際の潮の高さは shio（潮の満ち引き）で調べられます。';
    return ok(head + body + more + note, { days: list });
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

  return server;
}
