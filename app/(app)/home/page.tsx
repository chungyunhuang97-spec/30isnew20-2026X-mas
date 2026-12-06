import Link from 'next/link';
import TreeHero from '@/components/TreeHero';
import LogoutLink from '@/components/LogoutLink';
import { rest, enc } from '@/lib/db';
import { SCHEDULE } from '@/lib/config';
import { fmtMD } from '@/lib/time';
import { redirect } from 'next/navigation';
import { getLive } from '@/lib/live';
import { me, getSettings, treeState, today, type Clip } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ lit?: string; gift?: string; redo?: string }> }) {
  const sp = await searchParams, celebrate = sp.lit === '1';
  const p = (await me())!;
  const [s, live] = await Promise.all([getSettings(), getLive()]);
  const t = today(s, p);
  const isLive = live.phase !== 'pre';
  if (isLive && p.kind === 'guest') redirect('/live');
  const [tree, clips] = await Promise.all([
    treeState(s, p.id),
    rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&is_test=eq.${t.simulated}&select=line_no,storage_path&order=line_no.asc`),
  ]);
  const done = new Set(clips.map(c => c.line_no));
  const dayNo = t.date.slice(8);
  const nextDay = t.line ? SCHEDULE[t.line] : null; // 明天那一句
  const litHint = !t.line ? '' : t.line === 7 ? '全員合唱錄好了，可以到後台產生完整影片。' : t.line >= 6 ? '6 天的燈全亮了。12/25 晚上大家一起錄最後一句，點亮星星。' : `明天 ${fmtMD(nextDay!.date)} 記得回來唱第 ${nextDay!.line} 句。`;

  let status: string;
  if (t.beforeStart) status = `${fmtMD(SCHEDULE[0].date)} 開始，每天唱一句`;
  else if (t.canRecord && t.line === 7) status = done.has(7) ? '全員合唱已經錄好，想重錄也可以' : '今晚由你的手機錄全員合唱';
  else if (t.canRecord) status = done.has(t.line!) ? '今天已經交了，想重錄也可以' : '今天換你唱';
  else if (t.line === 7) status = '最後一句今晚全員一起錄';
  else status = '倒數合唱已經結束';

  return (
    <main>
      <div className="wrap row" style={{ paddingTop: 22, alignItems: 'center' }}>
        <span className="cap">Day {dayNo}{t.simulated ? ' · 模擬' : ''}{p.kind === 'guest' ? ` · ${p.name}` : ''}</span>
        <LogoutLink />
      </div>
      <TreeHero full litHint={litHint} redo={sp.redo === '1'} giftFor={sp.gift === '1' && p.kind === 'player' ? p.id : null} tree={tree} meId={p.id} celebrate={celebrate ? (t.line ?? 0) : 0} showTicks right={t.daysToEvent > 0 ? `${t.daysToEvent} days to go` : t.daysToEvent === 0 ? 'Tonight' : 'The end'} style={{ height: p.kind === 'player' ? 'calc(100dvh - 76px - var(--safe-b) - 52px)' : 'calc(100dvh - 52px)', minHeight: 420 }} />

      <div style={{ position: 'relative', zIndex: 1, background: 'linear-gradient(180deg, rgba(16,8,10,0) 0, rgba(16,8,10,.94) 70px, rgba(22,8,12,.97) 60%, rgba(40,10,18,.98) 100%)' }}>
      <div className="wrap" style={{ paddingTop: 22 }}>
        {isLive && (
          <Link href="/live" className="row" style={{ padding: '14px 0', marginBottom: 22, borderTop: '1px solid var(--candle)', borderBottom: '1px solid var(--hair)', alignItems: 'center' }}>
            <span><span className="cap" style={{ color: 'var(--candle)' }}>Live now</span><span style={{ display: 'block', fontSize: 15 }}>首映夜進行中，回到現場</span></span>
            <span className="cap">Go</span>
          </Link>
        )}
        {p.kind === 'player' ? (
          <Link href="/chorus" className="row" style={{ padding: '14px 0', borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)', alignItems: 'center' }}>
            <span><span className="cap" style={{ color: t.canRecord && !done.has(t.line!) ? 'var(--candle)' : undefined }}>Chorus</span><span style={{ display: 'block', fontSize: 15 }}>{status}</span></span>
            <span className="cap">Go</span>
          </Link>
        ) : (
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>交換者每天錄一句合唱，樹就會亮起一串燈。</p>
        )}
      </div>
      </div>
    </main>
  );
}
