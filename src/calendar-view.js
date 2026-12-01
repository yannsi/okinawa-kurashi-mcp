/* 暦のカレンダーの画面の見た目（calendar.js から使う。テストの見本表示でも使う） */
const $ = (id) => document.getElementById(id);
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
export let cur = null; // いま表示している月のデータ

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

const MOON_SYM = { 新月: '●', 上弦: '◐', 満月: '○', 下弦: '◑' };
function moonMark(d) {
  const s = el('span', 'moon');
  if (!d.moon) return s;
  s.append(el('span', 'sym', MOON_SYM[d.moon] ?? ''), el('span', 't', d.moon));
  s.title = d.moon;
  return s;
}

export function render(data) {
  if (!data?.days) return;
  cur = data;
  $('title').firstChild.textContent = `${data.year}年${data.month}月`;
  $('sub').textContent = data.kyurekiRange;
  const grid = $('grid');
  grid.replaceChildren(...WEEK.map((w, i) => el('div', `wk${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`, w)));
  for (let i = 0; i < data.firstYoubi; i++) grid.appendChild(el('div', 'day blank'));
  data.days.forEach((d) => {
    const yi = WEEK.indexOf(d.youbi);
    const b = el('button', `day${yi === 0 ? ' sun' : yi === 6 ? ' sat' : ''}${d.date === data.today ? ' today' : ''}`);
    b.type = 'button';
    b.setAttribute('aria-label', `${d.month}月${d.d}日 ${d.kyureki}`);
    const n = el('div', 'n'); n.append(el('b', '', String(d.d)), moonMark(d)); b.appendChild(n);
    const k = el('div', `k${d.kday === 1 || d.kday === 15 ? ' one' : ''}`, d.kday === 1 ? `旧${d.kleap ? '閏' : ''}${d.kmonth}月` : `旧${d.kmonth}/${d.kday}`);
    b.appendChild(k);
    b.appendChild(el('div', 'r', d.rokuyo));
    for (const g of d.marks.slice(0, 2)) b.appendChild(el('div', 'g', g));
    b.onclick = () => showDetail(d, b);
    grid.appendChild(b);
  });
  // 月の行事の一覧
  const list = $('list');
  list.replaceChildren();
  const notable = data.days.filter((d) => d.marks.length);
  if (notable.length) {
    list.appendChild(el('div', '', 'この月の行事・節気'));
    for (const d of notable) {
      const row = el('div'); row.append(el('b', '', `${d.d}日（${d.youbi}）`), document.createTextNode(d.marks.join('・')));
      list.appendChild(row);
    }
  }
  $('detail').hidden = true;
  $('status').textContent = '';
  $('prev').disabled = !data.prev; $('next').disabled = !data.next;
  const today = data.days.find((d) => d.date === data.today);
  if (today) showDetail(today, [...grid.querySelectorAll('.day')].find((x) => x.classList.contains('today')));
}

function showDetail(d, btn) {
  document.querySelectorAll('.day.sel').forEach((x) => x.classList.remove('sel'));
  if (btn) btn.classList.add('sel');
  const box = $('detail');
  box.hidden = false;
  box.replaceChildren(el('h2', '', `${d.month}月${d.d}日（${d.youbi}）`));
  const dl = el('dl');
  const add = (a, b) => { if (b) dl.append(el('dt', '', a), el('dd', '', b)); };
  add('旧暦', d.kyureki);
  add('六曜', d.rokuyo);
  add('日の干支', d.kanshi);
  add('月齢', `${d.getsurei}（${d.tsuki}）`);
  if (d.moon) add('月', `${d.moon}（${d.moonTime}）`);
  add('潮', d.shiomei);
  add('節気', d.sekki);
  add('行事', d.gyouji.join('・'));
  box.appendChild(dl);
}

export const current = () => cur;
