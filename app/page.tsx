import Link from 'next/link';
import { redirect } from 'next/navigation';
import TreeHero from '@/components/TreeHero';
import HandoffResume from '@/components/HandoffResume';
import { me, getSettings, treeState } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function Landing() {
  if (await me()) redirect('/home');
  const s = await getSettings();
  const tree = await treeState(s);
  return (
    <main style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', background: '#0b0708' }}>
      <HandoffResume />
      <header style={{ minHeight: 41, padding: 'calc(env(safe-area-inset-top,0px) + 12px) 12px 12px', borderBottom: '1px solid var(--hair)', background: '#0b0708', position: 'relative', zIndex: 3 }}>
        <span style={{ fontFamily: 'var(--en)', fontWeight: 400, fontSize: 10, lineHeight: '18.5px', letterSpacing: '3.2px', textTransform: 'uppercase', color: 'rgba(251,239,223,.38)' }}>2026 Xmas Premiere</span>
      </header>
      <div style={{ position: 'relative', flex: 1, minHeight: 340 }}>
        <TreeHero tree={tree} style={{ position: 'absolute', inset: 0 }} />
        <h1 style={{ position: 'absolute', left: 24, bottom: 6, margin: 0, display: 'flex', flexDirection: 'column', gap: 20, fontSize: 'clamp(44px, 14.4vw, 57px)', whiteSpace: 'nowrap', zIndex: 2, pointerEvents: 'none' }}>
          <span style={{ fontFamily: 'var(--syne)', fontWeight: 700, lineHeight: .6, letterSpacing: '-.022em', color: 'rgba(251,239,223,.92)' }}>30 is the</span>
          <span style={{ fontFamily: 'var(--en)', fontWeight: 400, lineHeight: .68, letterSpacing: '-.0068em', color: 'var(--candle)' }}>New 20</span>
        </h1>
      </div>
      <div style={{ background: 'linear-gradient(180deg,#0b0708 0%,#140809 45%,#2a0b13 78%,#3b0e1b 100%)', padding: '20px 24px calc(20px + var(--safe-b))', display: 'flex', flexDirection: 'column', alignItems: 'center', minHeight: 246, justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: 432 }}>
          <p style={{ fontSize: 13, lineHeight: '24.05px', letterSpacing: '.6px', color: 'rgba(251,239,223,.62)', margin: 0 }}>聖誕首映夜・活動前一週，每天唱一句，一起把樹點亮。交換者和來賓都用 LINE 登入。</p>
          <a className="btn solid" href="/liff" style={{ marginTop: 26 }}>用 LINE 登入</a>
          {/* 手動選名字只在主辦後台打開「手動登入備案」時出現，平常一律用 LINE，避免名字被別人先選走 */}
          {s.manual_login && <div style={{ textAlign: 'center', marginTop: 16, fontSize: 12, letterSpacing: '.6px' }}>
            <Link href="/claim" className="faint" style={{ borderBottom: '1px solid var(--hair)', paddingBottom: 2 }}>LINE 登不進去？手動選名字</Link>
          </div>}
        </div>
      </div>
    </main>
  );
}
