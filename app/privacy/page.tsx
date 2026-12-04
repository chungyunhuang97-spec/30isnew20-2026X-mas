export const metadata = { title: '隱私權政策 · 30 is the New 20' };

const S = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <section style={{ margin: '28px 0' }}>
    <h2 style={{ fontSize: 15, fontWeight: 500, margin: '0 0 8px' }}>{t}</h2>
    <div className="muted" style={{ fontSize: 13, lineHeight: 1.9 }}>{children}</div>
  </section>
);

export default function Privacy() {
  return (
    <main className="wrap" style={{ minHeight: '100dvh', paddingTop: 48, paddingBottom: 64, maxWidth: 640 }}>
      <span className="cap">Privacy</span>
      <h1 className="disp" style={{ fontSize: 36, margin: '14px 0 6px' }}>隱私權政策</h1>
      <p className="faint" style={{ fontSize: 12 }}>更新日期 2026 年 12 月 4 日</p>
      <S t="這個網站是什麼">「30 is the New 20」是朋友之間 2026 年聖誕交換禮物活動的私人網站，只給受邀的朋友使用，不對外營運，也沒有廣告。</S>
      <S t="我們收集的資料">
        使用 LINE 登入時取得的顯示名稱與 LINE 使用者識別碼，用來認出你是誰；你在網站上畫的小人、選的配件、填的禮物小卡；你錄的倒數合唱短片；活動當天的出價與底片照片。
      </S>
      <S t="資料怎麼使用">只用在這次活動：顯示聖誕樹與小人、進行現場競標、把短片剪成合唱影片、活動後整理回憶頁。不會賣給或分享給活動以外的任何人。</S>
      <S t="Google 雲端">主辦人授權後，網站會把短片與剪好的完整影片存到主辦人自己的 Google 雲端資料夾。網站只申請「只能存取它自己建立的檔案」的權限，看不到也不會動主辦人雲端裡的其他檔案。</S>
      <S t="保存與刪除">資料存放在 Supabase 與 Vercel。活動結束後主辦人會清除網站資料，雲端資料夾裡的影片由主辦人保管。想提早刪除自己的資料，直接告訴主辦人即可。</S>
      <S t="聯絡">有任何問題請聯絡活動主辦人 Joe。</S>
    </main>
  );
}
