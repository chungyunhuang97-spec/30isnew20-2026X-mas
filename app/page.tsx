import Link from 'next/link';
import { redirect } from 'next/navigation';
import TreeHero from '@/components/TreeHero';
import { me, getSettings, treeState } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function Landing() {
  if (await me()) redirect('/home');
  const tree = await treeState(await getSettings());
  return (
    <main style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <div className="wrap row" style={{ paddingTop: 22, fontSize: 12 }}>
        <Link href="/claim" className="faint">LINE 登不進去？手動選名字</Link>
        <Link href="/guest" className="faint">特別來賓</Link>
      </div>
      <TreeHero tree={tree} style={{ flex: 1, minHeight: 340 }} />
      <div className="wrap" style={{ paddingBottom: 'calc(28px + var(--safe-b))' }}>
        <h1 className="disp" style={{ fontSize: 'clamp(40px,12vw,56px)', margin: 0, whiteSpace: 'nowrap' }}>
          30 is the <span className="it neon">New 20</span>
        </h1>
        <p className="muted" style={{ fontSize: 13, margin: '12px 0 26px' }}>聖誕首映夜・活動前一週，每天唱一句，一起把樹點亮。</p>
        <a className="btn solid" href="/liff">用 LINE 登入</a>
      </div>
    </main>
  );
}
