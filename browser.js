// barking 內建瀏覽器：一個視窗，上面是分頁列和網址列（pages/browser.html），下面每個分頁是一個獨立的網頁畫面
// 網頁在自己的儲存空間（persist:browser）裡執行，拿不到 barking 的登入，也沒有任何系統權限
const { BrowserWindow, WebContentsView, ipcMain, session, Menu, clipboard } = require('electron');
const path = require('node:path');

const TOP = 86, HOME = 'https://www.google.com/';
let win = null, tabs = [], active = null, seq = 0, icon;

// 輸入的文字 → 網址：有網址的樣子就打開，不然用 Google 搜尋
function toUrl(t) {
  t = String(t || '').trim();
  if (!t) return HOME;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(t)) return 'http://' + t;
  if (/^[^\s]+\.[a-z]{2,}(?::\d+)?(\/.*)?$/i.test(t)) return 'https://' + t;
  return 'https://www.google.com/search?q=' + encodeURIComponent(t);
}
const safe = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };

function state() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('state', {
    active: active?.id ?? null,
    tabs: tabs.map(t => { const w = t.view.webContents; return { id: t.id, title: w.getTitle() || '新分頁', url: w.getURL(), icon: t.icon || '', loading: w.isLoading(), back: w.navigationHistory.canGoBack(), fwd: w.navigationHistory.canGoForward() }; }),
  });
}
function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  for (const t of tabs) { t.view.setBounds({ x: 0, y: TOP, width: w, height: Math.max(0, h - TOP) }); t.view.setVisible(t === active); }
}
function select(id) { const t = tabs.find(x => x.id === id); if (!t) return; active = t; layout(); t.view.webContents.focus(); state(); }

function keys(e, i) {
  if (i.type !== 'keyDown') return;
  const c = i.control || i.meta, k = i.key.toLowerCase();
  const w = active?.view.webContents;
  if (c && k === 't') add(HOME);
  else if (c && k === 'w') { if (active) close(active.id); }
  else if (c && k === 'l') { win.webContents.focus(); win.webContents.send('focus-url'); }
  else if (k === 'f5' || (c && k === 'r')) w?.reload();
  else if (i.alt && k === 'arrowleft') w?.navigationHistory.goBack();
  else if (i.alt && k === 'arrowright') w?.navigationHistory.goForward();
  else if (c && k === 'tab' && tabs.length > 1) { const n = tabs.indexOf(active); select(tabs[(n + (i.shift ? -1 : 1) + tabs.length) % tabs.length].id); }
  else return;
  e.preventDefault();
}

function add(url, bg) {
  const view = new WebContentsView({ webPreferences: { partition: 'persist:browser', sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  const t = { id: ++seq, view, icon: '' };
  tabs.push(t);
  win.contentView.addChildView(view);
  const w = view.webContents;
  w.setWindowOpenHandler(({ url: u }) => { if (safe(u)) add(u); return { action: 'deny' }; }); // 網頁要開新視窗：改開新分頁
  w.on('will-navigate', (e, u) => { if (!safe(u)) e.preventDefault(); });
  for (const ev of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']) w.on(ev, state);
  w.on('page-favicon-updated', (_e, f) => { t.icon = f.find(x => /^https:/.test(x)) || ''; state(); });
  w.on('before-input-event', keys);
  w.on('context-menu', (_e, p) => Menu.buildFromTemplate([
    ...(p.linkURL && safe(p.linkURL) ? [{ label: '在新分頁開啟連結', click: () => add(p.linkURL) }, { label: '複製連結', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' }] : []),
    { label: '上一頁', enabled: w.navigationHistory.canGoBack(), click: () => w.navigationHistory.goBack() }, { label: '重新整理', click: () => w.reload() },
    ...(p.selectionText ? [{ label: '複製', role: 'copy' }] : []), ...(p.isEditable ? [{ label: '貼上', role: 'paste' }] : []),
  ]).popup());
  w.loadURL(safe(url) ? url : HOME).catch(() => {});
  if (!bg || !active) active = t;
  layout(); state();
  return t;
}
function close(id) {
  const t = tabs.find(x => x.id === id); if (!t) return;
  const n = tabs.indexOf(t);
  tabs.splice(n, 1);
  win.contentView.removeChildView(t.view);
  t.view.webContents.close();
  if (!tabs.length) return win.close();
  if (active === t) active = tabs[Math.min(n, tabs.length - 1)];
  layout(); state();
}

function setup(appIcon) {
  icon = appIcon;
  // 內建瀏覽器的網頁：不給鏡頭、麥克風、位置、通知等權限
  const s = session.fromPartition('persist:browser');
  const ok = new Set(['fullscreen', 'clipboard-sanitized-write']);
  s.setPermissionRequestHandler((_wc, p, cb) => cb(ok.has(p)));
  s.setPermissionCheckHandler((_wc, p) => ok.has(p));
  const from = e => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.on('b:go', (e, u) => { if (from(e) && active) active.view.webContents.loadURL(toUrl(u)).catch(() => {}); });
  ipcMain.on('b:new', e => { if (from(e)) add(HOME); });
  ipcMain.on('b:close', (e, id) => { if (from(e)) close(id); });
  ipcMain.on('b:select', (e, id) => { if (from(e)) select(id); });
  ipcMain.on('b:cmd', (e, c) => {
    if (!from(e) || !active) return;
    const w = active.view.webContents;
    if (c === 'back') w.navigationHistory.goBack(); else if (c === 'fwd') w.navigationHistory.goForward();
    else if (c === 'reload') w.reload(); else if (c === 'stop') w.stop(); else if (c === 'home') w.loadURL(HOME).catch(() => {});
  });
  ipcMain.on('b:ready', e => { if (from(e)) state(); });
}

// 打開瀏覽器（已經開著就加一個分頁）
function openBrowser(url) {
  const u = url && safe(url) ? url : HOME;
  if (win && !win.isDestroyed()) { if (url || !tabs.length) add(u); if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 1200, height: 820, minWidth: 480, minHeight: 400, title: 'barking 瀏覽器', backgroundColor: '#FFFFFF', icon, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'browser-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.on('before-input-event', keys);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('resize', layout);
  win.on('closed', () => { for (const t of tabs) try { t.view.webContents.close(); } catch {} tabs = []; active = null; win = null; });
  win.loadFile(path.join(__dirname, 'pages', 'browser.html'));
  add(u);
}

module.exports = { setup, openBrowser, toUrl };
