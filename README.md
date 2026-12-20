# 呼朋電腦版（Windows）

打開後會連到 https://hupeng.onrender.com 。網站的功能更新不用重裝；這個程式本身有新版時，會自動下載，下次重開就裝好。

## 發布新版

1. 改 `package.json` 的 `version`，例如 `1.0.1`。
2. 推送標籤：`git tag v1.0.1 && git push origin v1.0.1`。
3. GitHub Actions 會打包 `Hupeng-Setup.exe` 並放到 Releases。

下載網址固定是 https://github.com/newshrimpiki-cpu/hupeng-desktop/releases/latest/download/Hupeng-Setup.exe

## 注意

- 安裝檔沒有付費的程式碼簽章，第一次安裝時 Windows 會顯示「Windows 已保護您的電腦」，按「其他資訊」→「仍要執行」。
- 電腦版不能用說的叫小呼AI（Electron 沒有語音辨識），請在通話面板打字問。
- 關掉視窗會縮到右下角繼續收訊息和來電；要完全關閉，請在右下角圖示按右鍵選「結束」。
