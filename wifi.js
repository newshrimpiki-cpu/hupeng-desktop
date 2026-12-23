// Wi-Fi 偵測和連線（Windows）：用系統內建的 netsh 列出附近的 Wi-Fi，輸入密碼後建立連線設定並連上
// 指令都是直接執行 netsh（不經過命令列），SSID 會先檢查，密碼只寫進暫存的設定檔，用完立刻刪掉
const { execFile } = require('node:child_process');
const { writeFile, rm, mkdtemp } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const FAKE = process.env.HUPENG_FAKE_WIFI; // 測試用：假的 Wi-Fi 清單
const run = args => new Promise(ok => execFile('netsh', args, { windowsHide: true, windowsVerbatimArguments: true, timeout: 15000, encoding: 'buffer' }, (err, out, errOut) => {
  const text = b => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('big5').decode(b); } }; // 中文 Windows 有時是 Big5
  ok({ ok: !err, out: text(out || Buffer.alloc(0)) + text(errOut || Buffer.alloc(0)) });
}));

// 解析「netsh wlan show networks mode=bssid」：SSID 這個字每種語言都一樣，其他欄位用值來判斷
function parseNetworks(out) {
  const list = [];
  let cur = null;
  for (const line of out.split(/\r?\n/)) {
    const s = /^SSID \d+\s*:\s?(.*)$/.exec(line.trim());
    if (s) { cur = { ssid: s[1].trim(), signal: 0, auth: '', secure: true }; if (cur.ssid) list.push(cur); continue; }
    if (!cur) continue;
    const v = line.split(/\s:\s/).slice(1).join(' : ').trim();
    if (!cur.auth && /^(Open|開放|開啟|开放|WPA|WEP|OWE|SAE)/i.test(v)) { cur.auth = v; cur.secure = !/^(Open|開放|開啟|开放)/i.test(v); }
    const p = /^(\d{1,3})%$/.exec(v); if (p) cur.signal = Math.max(cur.signal, +p[1]);
  }
  const best = new Map(); // 同名的只留訊號最強的
  for (const n of list) if (!best.has(n.ssid) || best.get(n.ssid).signal < n.signal) best.set(n.ssid, n);
  return [...best.values()].sort((a, b) => b.signal - a.signal);
}
// 解析「netsh wlan show interfaces」：有 SSID 那一行就是有連上
const parseCurrent = out => /^\s*SSID\s*:\s?(.+)$/m.exec(out)?.[1].trim() || '';

const hint = out => /location|位置|定位/i.test(out) ? 'location' : /wlansvc|WLAN AutoConfig|無線|没有.*无线|There is no wireless interface|沒有.*介面/i.test(out) ? 'nowifi' : 'error';
async function scan() {
  if (FAKE) return { current: '', networks: [{ ssid: '家裡的 Wi-Fi', signal: 92, auth: 'WPA2-Personal', secure: true }, { ssid: '7-ELEVEN Free', signal: 64, auth: 'Open', secure: false }, { ssid: '隔壁', signal: 30, auth: 'WPA3-Personal', secure: true }] };
  if (process.platform !== 'win32') return { error: 'platform' };
  const [n, i] = await Promise.all([run(['wlan', 'show', 'networks', 'mode=bssid']), run(['wlan', 'show', 'interfaces'])]);
  const networks = parseNetworks(n.out);
  if (!networks.length && !n.ok) return { error: hint(n.out) };
  return { current: parseCurrent(i.out), networks };
}

const xml = s => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
function profile(ssid, auth, pass) {
  const hex = Buffer.from(ssid, 'utf8').toString('hex').toUpperCase();
  const [a, e] = !pass ? ['open', 'none'] : /WPA3|SAE/i.test(auth) ? ['WPA3SAE', 'AES'] : /WPA2/i.test(auth) ? ['WPA2PSK', 'AES'] : ['WPAPSK', /TKIP/i.test(auth) ? 'TKIP' : 'AES'];
  return `<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1"><name>${xml(ssid)}</name>
<SSIDConfig><SSID><hex>${hex}</hex><name>${xml(ssid)}</name></SSID></SSIDConfig><connectionType>ESS</connectionType><connectionMode>auto</connectionMode>
<MSM><security><authEncryption><authentication>${a}</authentication><encryption>${e}</encryption><useOneX>false</useOneX></authEncryption>${pass ? `<sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>${xml(pass)}</keyMaterial></sharedKey>` : ''}</security></MSM></WLANProfile>`;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function connect(ssid, pass) {
  ssid = String(ssid || ''); pass = pass == null ? '' : String(pass);
  if (!ssid || ssid.length > 32 || /["\x00-\x1f]/.test(ssid)) return { error: '這個 Wi-Fi 名稱沒辦法從這裡連線，請用 Windows 右下角的 Wi-Fi 圖示連線' };
  if (FAKE && pass && (pass.length < 8 || pass.length > 63)) return { error: 'Wi-Fi 密碼要 8～63 個字' };
  if (FAKE) return pass === 'wrongpass' ? { error: '連不上，密碼可能不對，請再試一次' } : { ok: true, ssid };
  if (process.platform !== 'win32') return { error: '只有 Windows 版可以連 Wi-Fi' };
  const n = (await scan()).networks?.find(x => x.ssid === ssid);
  if (!n) return { error: '找不到這個 Wi-Fi，請重新搜尋' };
  if (/Enterprise|802\.1X|企業/i.test(n.auth)) return { error: '這個 Wi-Fi 要用公司或學校帳號登入，請用 Windows 右下角的 Wi-Fi 圖示連線' };
  if (/WEP/i.test(n.auth)) return { error: '這個 Wi-Fi 用的是很舊的加密方式（WEP），請用 Windows 的 Wi-Fi 設定連線' };
  if (n.secure && (pass.length < 8 || pass.length > 63)) return { error: 'Wi-Fi 密碼要 8～63 個字' };
  const name = `name="${ssid}"`;
  const had = (await run(['wlan', 'show', 'profiles', name])).ok;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'barking-wifi-')), file = path.join(dir, 'wifi.xml');
  try {
    await writeFile(file, profile(ssid, n.auth, n.secure ? pass : ''), { mode: 0o600 });
    const add = await run(['wlan', 'add', 'profile', `filename="${file}"`, 'user=current']);
    if (!add.ok) return { error: '無法建立 Wi-Fi 設定，請用 Windows 的 Wi-Fi 圖示連線' };
  } finally { await rm(dir, { recursive: true, force: true }); } // 有密碼的暫存檔：馬上刪掉
  await run(['wlan', 'connect', name, `ssid="${ssid}"`]);
  for (let i = 0; i < 20; i++) { await sleep(1000); if (parseCurrent((await run(['wlan', 'show', 'interfaces'])).out) === ssid) return { ok: true, ssid }; }
  if (!had) await run(['wlan', 'delete', 'profile', name]); // 連不上就不留下錯的密碼
  return { error: n.secure ? '連不上，密碼可能不對，請再試一次' : '連不上這個 Wi-Fi，請靠近一點再試一次' };
}

module.exports = { scan, connect, parseNetworks, parseCurrent, profile };
