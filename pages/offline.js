// 「連不上」畫面：打開 Wi-Fi 視窗
const w = document.getElementById('wifi');
if (window.hupengDesktop?.openWifi) w.onclick = e => { e.preventDefault(); window.hupengDesktop.openWifi(); }; else w.remove();
