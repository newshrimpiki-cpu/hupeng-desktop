// 讓網站知道自己在電腦版裡（只提供版本號、檢查更新和打開內建瀏覽器，不開放其他系統功能）
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hupengDesktop', {
  version: (navigator.userAgent.match(/HupengDesktop\/([\d.]+)/) || [])[1] || '',
  openWifi: () => ipcRenderer.invoke('open-wifi'), // 打開 Wi-Fi 視窗
  openBrowser: url => ipcRenderer.invoke('open-browser', url ? String(url) : ''), // 打開內建瀏覽器
  checkUpdate: () => ipcRenderer.invoke('check-update'), // 回傳 latest、downloading、ready、dev 或 error
});
