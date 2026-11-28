# 雪伴 Snowcrew

一日雪團、位置分享、集合點與個人滑行日誌。手機 App 使用 Expo / React Native，以本機 WebView 顯示繁體中文介面；背景定位和軌跡儲存由原生模組處理。手機瀏覽器也能加入團並在前景分享位置。

Snowcrew is a self-hostable web and Expo app for coordinating small ski groups. It combines opt-in live location sharing, shared meetup points and a private ride log. The interface is currently in Traditional Chinese.

- [野澤示範團](https://snowcrew.vercel.app/?demo=nozawa) · [藏王示範團](https://snowcrew.vercel.app/?demo=zao)
- [貢獻指南（Contributing）](CONTRIBUTING.md) · [安全與隱私（Security）](SECURITY.md) · [第三方圖資](THIRD_PARTY_NOTICES.md) · [版本紀錄](CHANGELOG.md)

## Quick start / 快速開始

使用 Node.js 24，在 repo 根目錄執行以下指令。網頁和本機 SQLite 服務可直接啟動，無需安裝 npm 相依套件、申請 API key 或連接雲端資料庫。

```sh
npm start
```

在瀏覽器開啟 [http://localhost:4173/?demo=nozawa](http://localhost:4173/?demo=nozawa) 體驗內建範例。要測試多人同步，從 [http://localhost:4173/](http://localhost:4173/) 建立一個雪團，再用無痕視窗開啟邀請連結。

## 先玩示範團

開啟 snowcrew.html 即可體驗野澤示範團。服務啟動後可從 /?demo=nozawa 與 /?demo=zao 直接進入兩個雪場的示範。雪場導覽隨程式提供，顯示經選取的雪道、區域與纜車，為自行繪製的非等比例示意。點路線可看介紹，有實際座標的車站可直接設定集合點。隊友在車站 200 公尺範圍內才會出現附近標記。點「官方全圖」可直接查看雪場圖庫的完整圖片，放大後可捲動查看細節。圖版本以雪場公告為準。

隊友 GPS 顯示實際座標。野澤和藏王隨程式提供離線雪道。若使用 Overpass 取得圖資，請求以雪場範圍為限，成功後儲存在裝置。請求僅含固定雪場範圍；位置服務與 OSM 圖資彼此獨立。首次離線時仍可看地標、隊友和集合點。未收錄的其他雪場沿用 GPS 座標視圖。地圖不含即時開放狀態。

雪場示意依據 https://nozawaski.com/winter/course/map/ 與 https://zaomountainresort.com/gerende/ ，藏王雪道銜接參考 https://www.zaochuoropeway.co.jp/jp/winter/zange.php 。GPS 雪道資料為 © OpenStreetMap contributors，依 ODbL 提供：https://www.openstreetmap.org/copyright 。離線地標參考 MapFan 野澤與藏王車站資料。

## 啟動真正的雪團服務

電腦開啟 http://localhost:4173 即可建立雪團，可用兩個獨立瀏覽器測試邀請。服務將資料寫入啟動目錄的 snowcrew.sqlite。可設定 PORT、DB_FILE。邀請連結攜帶隨機團碼；取得連結的人可加入當天雪團。個人軌跡留在自己的裝置，服務儲存雪團名稱、暱稱、成員憑證、各人最後分享的位置與時間，以及集合和回覆資料。超過建立時設定的期限，伺服器拒絕讀寫，並定期清除過期雪團。暱稱免註冊，重複暱稱視為不同成員。

兩支手機實測需要能連到同一個 HTTPS 服務。將此服務放在有 HTTPS 反向代理的主機，或在開發機用自己的 HTTPS 開發通道連到 4173；使用該網址開啟網頁、產生邀請。localhost 在每支手機上都代表該手機本身。公開部署時請使用持久磁碟存放 SQLite，採單實例，用代理限制建立／加入頻率。

### Vercel / Turso

代管版本使用 Vercel 的 `api/crew.mjs` 和 Turso，不使用本機 SQLite 檔。在自己的 Vercel 專案設定 Node.js 24，以及下列伺服器端環境變數。

| 變數 | 用途 |
| --- | --- |
| `TURSO_DATABASE_URL` | 自己的 Turso 資料庫 URL，支援 `libsql://` 或 `https://` |
| `TURSO_AUTH_TOKEN` | 有權讀寫該資料庫的權杖 |
| `CRON_SECRET` | 授權 `vercel.json` 中排程的過期雪團清理 |

資料表會在服務首次使用時建立。請使用各自的開發與正式資料庫，並把權杖留在部署環境設定。服務在雪團到期後拒絕讀寫，實際刪除由清理排程執行。

## 安裝 iPhone / Android 測試版

套件含原始碼與已產生的本機介面。需要有網路的 Node/npm 開發環境。iOS 本機建置使用 macOS、Xcode 和開發簽署；Android 使用 Android SDK、JDK 17 和已開啟 USB 偵錯的測試手機。此包未含簽署好的安裝檔。

1. App 預設連線至 `https://snowcrew.vercel.app`。如需切換伺服器，可在 mobile 目錄的 .env.local 設定 `EXPO_PUBLIC_SNOWCREW_URL=https://你的服務網域`，並重新建置。
2. 在 mobile 目錄執行 `npm install`，接著執行 `npx expo install --check` 核對 SDK 相依版本。
3. Android 執行 `npm run android -- --device`；iPhone 在 Mac 執行 `npm run ios -- --device`。開發版在連接 Metro 的環境試用。離開開發機前請產生包含 JS bundle 的 Release 組態，例如 Android 使用 `npm run android -- --variant release --device`，iOS 使用 `npm run ios -- --configuration Release --device`。
4. 首次啟用位置分享或記錄時允許定位及背景使用；Android 會在持續定位時顯示通知。需要原生 build 測試背景功能。

進入野澤示範團或實際雪團後，在「雪道＋隊友 GPS」點「開啟原生地圖」。原生地圖內可拖曳、雙指縮放、點隊友查看更新時間、長按設定集合點。原生地圖使用 MapLibre，需要開發或 Release 建置。
5. 建立雪團後點「邀請朋友」傳到 LINE。朋友從邀請頁點「用已安裝的雪伴 App 加入」，或將連結貼入 App 的「加入雪團」。

## 雙機驗收

- 建團、加入，先確認尚未分享時隊友看不到位置。兩邊開啟分享，鎖屏各走 30 分鐘；記下背景更新間隔、電量與定位缺口。
- 一支手機斷網，另一支應看到更新時間變舊。超過兩分鐘的點轉灰；重新連線並移動後應顯示新的位置。
- 開啟個人記錄，暫停分享；確認另一支手機看不到自己的點，而個人軌跡繼續增加。離線暫停時立即停止傳送，隊友暫時保有最後位置，回線後清除。
- 長按地圖約集合、指定時間、另一人回覆，確認兩人看見相同地點和回覆。距離為直線距離。
- 結束今天後從日誌查看路線。記錄時長包含搭纜車及休息。超過 45 秒未收到有效定位會把軌跡分段。強制終止 App、權限變更或系統省電可能中斷採樣；重開後保留已寫入的資料並嘗試恢復。
- 截止時間後再嘗試分享，確認服務拒絕並結束活動。瀏覽器背景分頁、作業系統終止及山區訊號應另外在目標機型實測。

## 滑行分析

在「滑行日誌」開啟「分析回顧」可查看移動及估算下滑距離、速度、海拔、累計下降、下滑趟數和時間。選一個路段可在軌跡上高亮，拖動時間滑桿會同步移動標點。上升段以移動與海拔變化推估，可能包含纜車及其他上坡活動。舊紀錄缺少海拔時仍可查看軌跡、距離與速度。位置分享只同步隊友定位所需的座標；軌跡、速度及海拔留在裝置。

## 開發與測試

在此目錄執行 `npm test` 可重跑多人同步、離線圖資、原生定位、權限及滑行分析測試。原生測試使用 SQLite 和模擬感測器、系統權限與網路。使用 Chrome 執行 `node browser-test.mjs` 可測雙人邀請、集合回覆、弱網、GPS 標記及軌跡回放。不在現場時使用模擬座標，鎖屏定位及耗電另需手機實測。

screen.template.html 為介面，ui.js 為互動邏輯，mobile/tracking.js 為原生 GPS 與 SQLite 邏輯。編輯介面後執行 `node bundle.mjs`，會更新 snowcrew.html 與 mobile/screen.generated.json。伺服器整合測試為 `node --test test.mjs`；已安裝 Chrome 的環境可執行 `node browser-test.mjs`，必要時設定 CHROME_PATH。自動化測試使用隔離的資料庫。


## 離線 GPS 雪道資料

野澤與藏王的 `ski-pistes.json` 為 OpenSkiData 的 runs 和 lifts GeoJSON 地區節錄，依兩座雪場範圍篩選並轉為地圖渲染格式。資料採 ODbL 1.0，可從專案中的 JSON 取得。© OpenStreetMap contributors、OpenSkiMap.org。線路與開放狀況以雪場現場公告為準。

- https://www.openskidata.org/#downloads
- https://www.openstreetmap.org/copyright
- https://opendatacommons.org/licenses/odbl/1-0/

### 地形陰影

野澤與藏王的地形底圖由日本國土地理院「陰影起伏図」z14 圖磚拼接並轉為 JPEG。來源：https://maps.gsi.go.jp/development/ichiran.html 。檔案 `ski-terrain.json` 內嵌底圖及其 Web Mercator 圖磚範圍。

## License / 授權

Snowcrew 原創程式碼與文件採 [MIT License](LICENSE)。第三方雪道資料、地形底圖和外部圖資保留各自的授權與使用條款，詳見 [第三方圖資](THIRD_PARTY_NOTICES.md)。
