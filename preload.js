// 讓網站知道自己在電腦版裡（只提供版本號，不開放其他系統功能）
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hupengDesktop', {
  version: (navigator.userAgent.match(/HupengDesktop\/([\d.]+)/) || [])[1] || '',
  checkUpdate: () => ipcRenderer.invoke('check-update'), // 回傳 latest、downloading、ready、dev 或 error
});
