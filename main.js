// barking 電腦版：開一個視窗載入 barking 網站，並負責自動更新、系統匣、麥克風與鏡頭權限
const { app, ipcMain, BrowserWindow, Tray, Menu, shell, session, desktopCapturer, dialog, nativeImage, net } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const browser = require('./browser');
const wifi = require('./wifi');

const SITE = process.env.HUPENG_URL || 'https://hupeng.onrender.com';
const ORIGIN = new URL(SITE).origin;
const ALLOWED = [ORIGIN, 'https://accounts.google.com'];
let win, tray, quitting = false;

// 改名後沿用原本的資料夾，已經登入的人不用重新登入
app.setPath('userData', path.join(app.getPath('appData'), '呼朋'));
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => show());
app.setAppUserModelId('com.newshrimpiki.hupeng');

function show() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// 網站剛睡醒時要等大約一分鐘：先顯示等待畫面，載入失敗就顯示重試畫面
async function load() {
  await win.loadFile(path.join(__dirname, 'pages', 'loading.html'));
  for (let i = 0; i < 8; i++) {
    try { await win.loadURL(SITE); return; } catch { await new Promise(r => setTimeout(r, 4000)); }
  }
  win.loadFile(path.join(__dirname, 'pages', 'offline.html'));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 380, minHeight: 560, title: 'barking', backgroundColor: '#EEF1FB', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
  });
  win.webContents.setUserAgent(win.webContents.getUserAgent() + ' HupengDesktop/' + app.getVersion());
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  // 關掉視窗時縮到右下角，才能繼續收到訊息和來電
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  // 只在 barking 網站裡瀏覽；其他連結用內建瀏覽器打開
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://accounts.google.com/')) return { action: 'allow' };
    if (/^https?:/.test(url)) browser.openBrowser(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:') || ALLOWED.some(o => url.startsWith(o + '/') || url === o)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) browser.openBrowser(url);
  });
  win.webContents.on('did-fail-load', (_e, code, _d, url, main) => { if (main && code !== -3 && url.startsWith(ORIGIN)) win.loadFile(path.join(__dirname, 'pages', 'offline.html')); });
  load();
}

function permissions() {
  const ok = new Set(['media', 'notifications', 'display-capture', 'clipboard-sanitized-write', 'fullscreen']);
  const fromSite = url => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(ok.has(perm) && fromSite(d.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ok.has(perm) && fromSite(origin || wc?.getURL()));
  // 分享畫面：分享整個主螢幕
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    if (!fromSite(req.frame?.url || '')) return cb({});
    desktopCapturer.getSources({ types: ['screen'] }).then(s => cb(s[0] ? { video: s[0] } : {})).catch(() => cb({}));
  });
}

function trayMenu(status) {
  return Menu.buildFromTemplate([
    { label: '打開 barking', click: show },
    { label: '打開瀏覽器', click: () => browser.openBrowser() },
    { label: 'Wi-Fi', click: openWifi },
    { label: status || `版本 ${app.getVersion()}`, enabled: false },
    { label: '檢查更新', click: () => checkUpdate(true) },
    { label: '開機時自動啟動', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: m => app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--hidden'] }) },
    { type: 'separator' },
    { label: '結束', click: () => { quitting = true; app.quit(); } },
  ]);
}

/* 自動更新：從 GitHub 下載新版，下載好就在下次重開時安裝 */
let manual = false, ready = null, downloading = null;
async function askRestart(v) {
  const r = await dialog.showMessageBox(win, { type: 'info', buttons: ['現在重新啟動', '稍後'], defaultId: 0, cancelId: 1, message: `barking 電腦版 ${v} 已經下載好了`, detail: '重新啟動後就會更新。選「稍後」的話，下次關掉 barking 時會自動更新。' });
  if (r.response === 0) { quitting = true; autoUpdater.quitAndInstall(); }
}
async function checkUpdate(byUser) {
  if (process.windowsStore) return 'store'; // Microsoft Store 版：由 Store 負責更新
  if (!app.isPackaged) { if (byUser) dialog.showMessageBox(win, { message: '開發版不會自動更新。' }); return 'dev'; }
  if (ready) { if (byUser) askRestart(ready); return 'ready'; }
  if (downloading) return 'downloading';
  manual = byUser;
  try {
    const r = await autoUpdater.checkForUpdates();
    return r?.isUpdateAvailable ? 'downloading' : 'latest';
  } catch (e) {
    if (byUser) dialog.showMessageBox(win, { type: 'warning', message: '現在無法檢查更新', detail: '請確認網路連線，稍後再試。' });
    console.error(e);
    return 'error';
  }
}
/* Wi-Fi：斷網時自動打開，列出附近的 Wi-Fi，輸入密碼就能連上 */
let wwin = null;
function openWifi() {
  if (wwin && !wwin.isDestroyed()) { wwin.show(); wwin.focus(); return; }
  wwin = new BrowserWindow({ width: 480, height: 640, minWidth: 360, minHeight: 420, title: 'Wi-Fi - barking', backgroundColor: '#EEF1FB', icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'wifi-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  wwin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  wwin.webContents.on('will-navigate', e => e.preventDefault());
  wwin.on('closed', () => { wwin = null; });
  wwin.loadFile(path.join(__dirname, 'pages', 'wifi.html'));
}
const fromWifi = e => wwin && !wwin.isDestroyed() && e.sender === wwin.webContents;
ipcMain.handle('w:scan', e => fromWifi(e) ? wifi.scan() : { error: 'error' });
ipcMain.handle('w:connect', (e, ssid, pass) => fromWifi(e) ? wifi.connect(ssid, pass) : { error: '不允許' });
ipcMain.on('w:settings', e => { if (fromWifi(e)) shell.openExternal('ms-settings:privacy-location'); });
ipcMain.on('w:done', e => { if (fromWifi(e)) setTimeout(back, 2500); }); // 連上了：如果 barking 停在「連不上」畫面，就重新載入
function back() { if (win && !win.isDestroyed() && !win.webContents.getURL().startsWith(ORIGIN)) load(); }
// 網站或「連不上」畫面裡的 Wi-Fi 按鈕
ipcMain.handle('open-wifi', e => { const u = e.senderFrame?.url || ''; if (!u.startsWith(ORIGIN + '/') && !u.startsWith('file:')) return false; openWifi(); return true; });
// 每 5 秒看一次網路：斷了就打開 Wi-Fi 視窗（只在 Windows）；恢復了就把 barking 重新載入
let online = true;
function watchNet() {
  setInterval(() => {
    const now = net.isOnline();
    if (now === online) return;
    online = now;
    if (!now && process.platform === 'win32') openWifi();
    if (now) back();
  }, 5000);
}
// 網站裡的「瀏覽器」按鈕：只接受 barking 網站本身的呼叫
ipcMain.handle('open-browser', (e, url) => { try { if (new URL(e.senderFrame.url).origin !== ORIGIN) return false; } catch { return false; } browser.openBrowser(typeof url === 'string' ? url : ''); return true; });
// 有人打來：把視窗叫出來、放在最上面，工作列閃爍；接聽、拒絕或沒接就恢復（不搶鍵盤，打字不會被打斷）
ipcMain.on('ring', (e, on) => {
  try { if (!win || win.isDestroyed() || e.sender !== win.webContents || new URL(e.senderFrame.url).origin !== ORIGIN) return; } catch { return; }
  if (on !== true) { win.setAlwaysOnTop(false); win.flashFrame(false); return; }
  if (win.isMinimized()) win.restore();
  win.showInactive(); win.setAlwaysOnTop(true); win.moveTop(); win.flashFrame(true);
});
// 網站裡的「檢查更新」按鈕：只接受 barking 網站本身的呼叫
ipcMain.handle('check-update', e => { try { if (new URL(e.senderFrame.url).origin !== ORIGIN) return 'error'; } catch { return 'error'; } return checkUpdate(true); });
function updater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', i => { downloading = i.version; tray?.setContextMenu(trayMenu(`正在下載新版 ${i.version}…`)); if (manual) dialog.showMessageBox(win, { message: `找到新版 ${i.version}`, detail: '正在背景下載，下載好會再通知你。' }); });
  autoUpdater.on('update-not-available', () => { tray?.setContextMenu(trayMenu()); if (manual) dialog.showMessageBox({ message: `已經是最新版（${app.getVersion()}）` }); });
  autoUpdater.on('update-downloaded', i => {
    ready = i.version; downloading = null;
    tray?.setContextMenu(trayMenu(`新版 ${i.version} 已下載`));
    askRestart(i.version);
  });
  autoUpdater.on('error', e => { downloading = null; console.error('update', e?.message); });
  checkUpdate(false);
  setInterval(() => checkUpdate(false), 6 * 3600e3);
}

app.whenReady().then(() => {
  permissions();
  browser.setup(path.join(__dirname, 'build', 'icon.png'));
  createWindow();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'build', 'tray.png')));
  tray.setToolTip('barking');
  tray.setContextMenu(trayMenu());
  tray.on('click', show);
  if (!process.windowsStore) updater();
  watchNet();
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => {});
