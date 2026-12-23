// Wi-Fi 視窗的畫面
const $ = id => document.getElementById(id), list = $('list'), msg = $('msg'), status = $('status');
const el = (t, a = {}, ...c) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v === true ? e.setAttribute(k, '') : v !== false && v != null && e.setAttribute(k, v); e.append(...c.filter(x => x != null && x !== false)); return e; };
const svg = (cls, d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`; return s; };
let current = '', open = null, busy = false;
const say = (t, ok) => { msg.textContent = t; msg.className = ok ? 'ok' : ''; msg.hidden = !t; };
function net() { status.textContent = navigator.onLine ? (current ? `已連上「${current}」，網路正常` : '網路正常') : '網路斷了，選一個 Wi-Fi 連線'; status.className = navigator.onLine ? 'on' : 'off'; }
function bars(sig) { const n = sig >= 75 ? 4 : sig >= 50 ? 3 : sig >= 25 ? 2 : 1; return el('span', { class: 'bars', title: `訊號 ${sig}%` }, ...[1, 2, 3, 4].map(i => { const b = el('i', { class: i <= n ? 'y' : '' }); b.style.height = 4 + i * 3.5 + 'px'; return b; })); }
const ERR = { platform: '只有 Windows 電腦版可以搜尋 Wi-Fi。', nowifi: '這台電腦找不到 Wi-Fi 網卡，或 Wi-Fi 沒有開。請打開 Wi-Fi 再搜尋。', location: 'Windows 要先開啟「位置」權限，才能列出附近的 Wi-Fi。', error: '現在沒辦法搜尋 Wi-Fi，請稍後再試。' };
let last = [], err = null;
async function load() {
  $('scan').disabled = true; $('scan').textContent = '搜尋中…';
  try { const r = await wifi.scan().catch(() => ({ error: 'error' })); err = r.error || null; last = r.networks || []; current = r.current || ''; }
  finally { $('scan').disabled = false; $('scan').textContent = '重新搜尋'; }
  draw();
}
function draw() {
  net();
  if (err) { say(ERR[err] || ERR.error); list.replaceChildren(...(err === 'location' ? [el('li', { class: 'empty' }, el('button', { class: 'go', type: 'button', onclick: () => wifi.settings() }, '打開「位置」設定'))] : [])); return; }
  if (!msg.classList.contains('ok') && msg.textContent && !busy && !open) say('');
  list.replaceChildren(...(last.length ? last.map(item) : [el('li', { class: 'empty' }, '附近沒有找到 Wi-Fi。請確認 Wi-Fi 有開，再按「重新搜尋」。')]));
}
function item(n) {
  const li = el('li');
  const head = el('button', { class: 'net', type: 'button', 'aria-expanded': String(open === n.ssid), onclick: () => { if (n.ssid === current) return; open = open === n.ssid ? null : n.ssid; draw(); } },
    bars(n.signal), el('strong', {}, n.ssid), n.secure ? svg('lock', 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3') : el('small', {}, '不用密碼'), n.ssid === current ? el('span', { class: 'cur' }, '已連線') : null);
  li.append(head);
  if (open === n.ssid && n.ssid !== current) {
    const pw = n.secure ? el('input', { type: 'password', autocomplete: 'off', placeholder: 'Wi-Fi 密碼', 'aria-label': `「${n.ssid}」的密碼`, maxlength: '63' }) : null;
    const go = el('button', { class: 'go', type: 'submit' }, '連線');
    const f = el('form', { onsubmit: async e => {
      e.preventDefault(); if (busy) return; busy = true; go.disabled = true; go.textContent = '連線中…'; say('');
      try { const r = await wifi.connect(n.ssid, pw ? pw.value : null); if (r.ok) { open = null; say(`已連上「${r.ssid}」`, true); wifi.done(); setTimeout(load, 1500); } else say(r.error); }
      finally { busy = false; go.disabled = false; go.textContent = '連線'; }
    } }, pw, go, pw && el('label', {}, el('input', { type: 'checkbox', onchange: e => { pw.type = e.target.checked ? 'text' : 'password'; } }), '顯示密碼'));
    li.append(f); setTimeout(() => (pw || go).focus(), 0);
  }
  return li;
}
window.addEventListener('online', net); window.addEventListener('offline', net);
$('scan').onclick = () => { open = null; say(''); load(); };
load(); setInterval(() => { if (!open && !busy) load(); }, 15000);
