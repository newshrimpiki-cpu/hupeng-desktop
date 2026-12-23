// 分頁列和網址列（不碰網頁內容，只送指令給主程式）
const $ = id => document.getElementById(id), tabsEl = $('tabs'), url = $('url');
let S = { tabs: [], active: null }, editing = false;
const el = (t, a = {}, ...c) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v); e.append(...c); return e; };
function draw() {
  tabsEl.replaceChildren(...S.tabs.map(t => {
    const ico = t.icon && /^https:/.test(t.icon) ? el('img', { src: t.icon, alt: '' }) : el('i', { class: 'dot' });
    ico.onerror = () => ico.replaceWith(el('i', { class: 'dot' }));
    return el('div', { class: 'tab' + (t.loading ? ' loading' : ''), role: 'tab', 'aria-selected': String(t.id === S.active), title: t.title, onclick: () => b.select(t.id), onauxclick: e => { if (e.button === 1) b.close(t.id); } },
      ico, el('span', {}, t.title), el('button', { class: 'x', type: 'button', 'aria-label': '關閉分頁', title: '關閉分頁 (Ctrl+W)', onclick: e => { e.stopPropagation(); b.close(t.id); } }, '×'));
  }), el('button', { id: 'new', type: 'button', 'aria-label': '新分頁', title: '新分頁 (Ctrl+T)', onclick: () => b.add() }, '+'));
  const a = S.tabs.find(t => t.id === S.active);
  $('back').disabled = !a?.back; $('fwd').disabled = !a?.fwd;
  $('reload').textContent = a?.loading ? '×' : '⟳'; $('reload').setAttribute('aria-label', a?.loading ? '停止' : '重新整理');
  if (!editing) url.value = a?.url || '';
  document.title = (a?.title || '新分頁') + ' - barking 瀏覽器';
}
b.onState(s => { S = s; draw(); });
b.onFocusUrl(() => { url.focus(); url.select(); });
$('back').onclick = () => b.cmd('back'); $('fwd').onclick = () => b.cmd('fwd'); $('home').onclick = () => b.cmd('home');
$('reload').onclick = () => b.cmd(S.tabs.find(t => t.id === S.active)?.loading ? 'stop' : 'reload');
url.onfocus = () => { editing = true; url.select(); }; url.onblur = () => { editing = false; draw(); };
$('bar').onsubmit = e => { e.preventDefault(); if (url.value.trim()) b.go(url.value); editing = false; url.blur(); };
url.onkeydown = e => { if (e.key === 'Escape') { editing = false; url.blur(); } };
b.ready();
