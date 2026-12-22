import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Curtain } from '../error';
import { me } from '@/lib/state';
import { getLive } from '@/lib/live';
import { canLab, labCookie, LAB_HOURS } from '@/lib/lab';
import { rest, enc } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Lab · 30 is the New 20', robots: { index: false, follow: false } };

/**
 * 主辦個人測試頁：只測底片相機與回憶頁。
 * 只有主辦自己的 LINE 帳號看得到；用的是測試底片（is_test=true），朋友的資料與畫面都不受影響。
 */
export default async function Lab() {
  const p = await me();
  if (!p) redirect('/');
  // 不是主辦：寫出目前登入的是誰，方便判斷是不是登錯帳號
  if (!canLab(p)) return <Curtain title="Host only" en="這頁只給主辦" body={`你目前登入的是「${p.name}」（${p.kind === 'player' ? '交換者' : '來賓'}）。這頁只有主辦崇耘的帳號能開。`} action={<Link className="btn solid" href="/">回到首頁</Link>} />;
  const [live, cookie, shots] = await Promise.all([
    getLive(), labCookie(),
    rest<{ id: string }[]>(`xmas_photos?is_test=eq.true&uploaded=eq.true&select=id`),
  ]);
  const mine = await rest<{ id: string }[]>(`xmas_photos?participant_id=eq.${enc(p.id)}&is_test=eq.true&select=id`);
  const started = live.phase !== 'pre';
  const on = cookie && !started;

  return (
    <main className="wrap" style={{ minHeight: '100dvh', paddingTop: 'calc(env(safe-area-inset-top,0px) + 40px)', paddingBottom: 48, maxWidth: 480 }}>
      <span className="cap">Lab · Host only</span>
      <h1 className="disp" style={{ fontSize: 36, margin: '14px 0 10px' }}>Test <span className="it" style={{ color: 'var(--candle)' }}>roll.</span></h1>
      <p className="muted" style={{ fontSize: 13, lineHeight: 1.9, margin: 0 }}>
        只有你的帳號能開。開啟後，你這支手機的底片相機與回憶頁會改用測試底片：隨時能拍、拍完馬上看成像、可以重裝底片，回憶頁也馬上能排。朋友看到的網站完全不變，全站模擬日期也不用開。
      </p>

      <div style={{ margin: '28px 0 18px', padding: '14px 16px', border: '1px solid var(--hair)', borderRadius: 14, fontSize: 13, lineHeight: 1.9 }}>
        <div>狀態　<b style={{ color: on ? 'var(--candle)' : undefined }}>{started ? '活動已開始，測試模式自動停用' : on ? '測試模式開啟中' : '未開啟'}</b></div>
        <div className="faint">測試底片　你拍了 {mine.length} 張，回憶頁可用 {shots.length} 張</div>
        {on && <div className="faint">{LAB_HOURS} 小時後自動關閉；當晚主辦一開始報到也會自動停用</div>}
      </div>

      {started ? null : on ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <a className="btn solid" href="/camera">開底片相機</a>
          <a className="btn line" href="/memories">開回憶頁</a>
          <a className="btn line" href="/greenroom/tuner">濾鏡設定器（上傳自己的照片調）</a>
          <a className="btn line" href="/api/lab?on=0" style={{ marginTop: 18, opacity: .7 }}>關閉測試模式</a>
        </div>
      ) : (
        <a className="btn solid" href="/api/lab?on=1">開啟測試模式</a>
      )}
    </main>
  );
}
