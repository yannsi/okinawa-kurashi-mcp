/* 暦のカレンダーの画面の動き（build.mjs が1つにまとめて calendar.html に埋め込む）
   月の中身はサーバーの koyomi_calendar がすべて計算して渡す（画面では暦の計算をしない）。 */
import { App, applyDocumentTheme } from '@modelcontextprotocol/ext-apps';
import { render, current } from './calendar-view.js';

const $ = (id) => document.getElementById(id);
const app = new App({ name: '沖縄の暦', version: '0.1.0' }, {}, { autoResize: true });
let busy = false;

async function go(ym) {
  if (!ym || busy) return;
  busy = true; $('status').textContent = '読み込んでいます…';
  try {
    const res = await app.callServerTool({ name: 'koyomi_calendar', arguments: ym });
    if (res.isError) $('status').textContent = res.content?.[0]?.text || '表示できませんでした';
    else render(res.structuredContent);
  } catch (e) {
    $('status').textContent = '読み込めませんでした（' + (e?.message || e) + '）';
  } finally { busy = false; }
}
$('prev').onclick = () => go(current()?.prev);
$('next').onclick = () => go(current()?.next);

function useHost(ctx) { if (ctx?.theme) applyDocumentTheme(ctx.theme); }
app.onhostcontextchanged = useHost;
app.ontoolresult = (res) => {
  if (res.isError) { $('status').textContent = res.content?.[0]?.text || '表示できませんでした'; return; }
  render(res.structuredContent);
};
await app.connect();
useHost(app.getHostContext());
