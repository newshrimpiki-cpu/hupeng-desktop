// 讓網站知道自己在電腦版裡（只提供版本號，不開放其他系統功能）
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('hupengDesktop', { version: (navigator.userAgent.match(/HupengDesktop\/([\d.]+)/) || [])[1] || '' });
