# MMBCU GARAGE PWA

白銀夜行機甲 JDM 風格的私人機車保養、加油、提醒與統計 PWA。

## 目前狀態

- PWA App Shell、Manifest、Service Worker、離線頁面已建立。
- 首頁、紀錄、提醒、統計、保養新增與加油新增已完成第一版。
- IndexedDB 快取、草稿與待同步佇列已建立。
- Google Sheets API 介面已建立，但 `dist/config.js` 的 `googleClientId` 尚待 Google OAuth 用戶端建立後填入。
- 在 OAuth 完成前，網站使用不含正式私人資料的預覽資料。
- 現有 Apps Script v4 保持不動，可繼續作為備用。

## 資料目標

- 測試試算表：`MMBCU GARAGE_APP測試版_2026-10-23`
- 試算表 ID 已寫入 `dist/config.js`。
- 正式資料不會打包進靜態網站原始碼。

## 本機預覽

在此目錄執行靜態 HTTP 伺服器，將根目錄指向 `dist/`。Service Worker 必須透過 HTTP/HTTPS 才能測試。

## 安全原則

- Google OAuth 存取權只保存在記憶體，不寫入 localStorage 或 IndexedDB。
- 離線快取只保存 App 資料與等待同步內容。
- 每個離線寫入有唯一 ID，重新同步時避免重複提交。
- 日常刪除採封存，不直接刪除試算表資料。
