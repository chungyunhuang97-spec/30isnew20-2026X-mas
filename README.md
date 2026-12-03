# 30 is the New 20 · 2026 聖誕首映夜

聖誕交換禮物活動網站。Next.js（App Router）部署在 Vercel，資料放 Supabase（共用 wat-app 專案，所有資料表與儲存空間都是 `xmas_` / `xmas-` 開頭）。

## 第一階段：活動前（12/18 – 12/24）

| 功能 | 路徑 |
|---|---|
| 首頁、LINE 登入入口 | `/` |
| LIFF endpoint（LINE 登入） | `/liff` |
| 第一次登入對應名字、手動選名字備案 | `/claim` |
| 特別來賓暱稱入場（QR 指到這裡） | `/guest` |
| 聖誕樹（每段影片點亮一顆燈） | `/home` |
| 禮物小卡（四個關鍵字＋一句台詞） | `/card` |
| 每日 3 秒合唱錄影（4:3，KTV 歌詞） | `/record` |
| 主辦後台（隱藏網址＋密碼） | `/greenroom` |

## 環境變數（只填在 Vercel，不進 git）

| Key | 說明 |
|---|---|
| `SUPABASE_SECRET_KEY` | Supabase → wat-app → Project Settings → API Keys → secret key |
| `ADMIN_PASSWORD` | 主辦後台密碼 |
| `SESSION_SECRET` | 任意 32 字以上亂數字串，用來簽登入 cookie |
| `NEXT_PUBLIC_LIFF_ID` | 選填，LIFF ID（程式內也可直接寫死） |

LINE Login 不需要 channel secret：前端用 LIFF 取得 ID token，伺服器以 Channel ID 呼叫 `https://api.line.me/oauth2/v2.1/verify` 驗證。

## 資料表

- `xmas_participants`：交換者（player）與特別來賓（guest），LINE user id 綁定
- `xmas_cards`：小卡，kw4 是藏起來的第四個關鍵字
- `xmas_clips`：每日合唱影片（line_no 1–7），`is_test` 為模擬日期錄的測試片
- `xmas_settings`：小卡鎖定時間、手動鎖定、手動登入備案、模擬日期、星星
- Storage bucket `xmas-clips`（private），上傳用 signed upload URL

所有表都開 RLS 且沒有公開 policy，只有伺服器用 secret key 存取。

## 第二階段預留：即時競標

- 用 Supabase Realtime 的 Broadcast channel 推送開標、出價、倒數延長、進入終局；Postgres 為唯一真相（出價寫入 `xmas_bids`，由 RPC 判斷級距與延長）。
- 前端訂閱需要 Supabase JWT：屆時由伺服器用專案 JWT secret 簽短效 token（帶 participant id），或改走伺服器轉發的 SSE。
- 終局全員震動／閃屏也走同一個 channel。

## 開發

```bash
npm install
cp .env.example .env.local   # 填入三個秘密
npm run dev
```
