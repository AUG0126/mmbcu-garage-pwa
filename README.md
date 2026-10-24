# MMBCU GARAGE PWA

白銀夜行機甲 JDM 風格的私人機車保養、加油、提醒與統計 PWA。

## 目前狀態

- PWA App Shell、Manifest、Service Worker、離線頁面已建立。
- 首頁、紀錄、提醒、統計、保養新增與加油新增已完成正式版。
- v1.0.1 提供 Android／Pixel 的 APP 內安裝入口，公開 App Shell 供 WebAPK 取得安裝素材。
- v1.1.2 可由歷史紀錄詳細頁編輯或補充資料，並更新原紀錄而不建立重複項目。
- v1.1.3 修正歷史修改後的成功提示、列表即時更新、同步失敗保留本機修改，以及舊資料日期與列號相容性。
- v1.2.0 新增其他支出、保險明細、日期型提醒與完整持有成本統計。
- v1.2.1 讓試算表總覽納入其他支出，並將保險提醒收斂為各險種最新一期。
- v1.2.2 新增工作表容量檢查，寫入前會自動擴充列數，避免新增或修改項目同步失敗。
- v1.3.0 新增可同步的常用項目管理，並在開啟 APP、恢復網路或返回 APP 時自動同步。
- IndexedDB 快取、草稿與待同步佇列已建立。
- Google Sheets API 與 OAuth 網頁用戶端已完成設定；正式站可由測試使用者授權連接試算表。
- 未登入且沒有本機快取時顯示空白狀態，不打包任何車況或紀錄；Google 存取權杖不會持久化保存。
- 現有 Apps Script v4 保持不動，可繼續作為備用。

## 資料目標

- 測試試算表：`MMBCU GARAGE_APP測試版_2026-10-23`
- 試算表 ID 已寫入 `dist/config.js`。
- Google Cloud 專案：`mmbcu-garage-pwa-20261023`。
- 正式 PWA App Shell：`https://mmbcu-garage-pwa.aware-chick-0240.chatgpt.site`。
- 正式資料不會打包進靜態網站原始碼。

## 本機預覽

在此目錄執行靜態 HTTP 伺服器，將根目錄指向 `dist/`。Service Worker 必須透過 HTTP/HTTPS 才能測試。

## 安全原則

- Google OAuth 存取權只保存在記憶體，不寫入 localStorage 或 IndexedDB。
- 已授權的使用者再次連線時沿用既有同意，不主動重複要求完整授權畫面。
- 離線快取只保存 App 資料與等待同步內容。
- 每個離線寫入有唯一 ID，重新同步時避免重複提交。
- 日常刪除採封存，不直接刪除試算表資料。
