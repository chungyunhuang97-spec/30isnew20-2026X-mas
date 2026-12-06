import Link from 'next/link';
import TreeHero from '@/components/TreeHero';
import LogoutLink from '@/components/LogoutLink';
import ChorusCalendar from '@/components/ChorusCalendar';
import { rest, enc, signedUrls } from '@/lib/db';
import MyClips from '@/components/MyClips';
import FilmSave from '@/components/FilmSave';
import { SCHEDULE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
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
  const urls = await signedUrls(clips.map(c => c.storage_path));
  const mine = clips.filter(c => urls[c.storage_path]).map(c => ({ line_no: c.line_no, url: urls[c.storage_path], md: fmtMD(SCHEDULE[c.line_no - 1].date) }));
  const dayNo = t.date.slice(8);
  const nextDay = t.line ? SCHEDULE[t.line] : null; // 明天那一句
  const litHint = !t.line ? '' : t.line === 7 ? '全員合唱錄好了，可以到後台產生完整影片。' : t.line >= 6 ? '6 天的燈全亮了。12/25 晚上大家一起錄最後一句，點亮星星。' : `明天 ${fmtMD(nextDay!.date)} 記得回來唱第 ${nextDay!.line} 句。`;
  const line = t.line ? LINES[t.line - 1] : null;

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
      <TreeHero full litHint={litHint} redo={sp.redo === '1'} giftFor={sp.gift === '1' && p.kind === 'player' ? p.id : null} tree={tree} meId={p.id} celebrate={celebrate ? (t.line ?? 0) : 0} showTicks right={t.daysToEvent > 0 ? `${t.daysToEvent} days to go` : t.daysToEvent === 0 ? 'Tonight' : 'The end'} style={{ height: p.kind === 'player' ? 'calc(100dvh - 64px - var(--safe-b) - 52px)' : 'calc(100dvh - 52px)', minHeight: 420 }} />

      <div style={{ position: 'relative', zIndex: 1, background: 'linear-gradient(180deg, rgba(16,8,10,0) 0, rgba(16,8,10,.94) 70px, rgba(22,8,12,.97) 60%, rgba(40,10,18,.98) 100%)' }}>
      <div className="wrap" style={{ paddingTop: 22 }}>
        {isLive && (
          <Link href="/live" className="row" style={{ padding: '14px 0', marginBottom: 22, borderTop: '1px solid var(--candle)', borderBottom: '1px solid var(--hair)', alignItems: 'center' }}>
            <span><span className="cap" style={{ color: 'var(--candle)' }}>Live now</span><span style={{ display: 'block', fontSize: 15 }}>首映夜進行中，回到現場</span></span>
            <span className="cap">Go</span>
          </Link>
        )}
        <FilmSave />
        <h1 className="disp" style={{ fontSize: 34, margin: 0 }}>Light <span className="it brick">the tree</span></h1>
        <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>12/19 起每天唱一句、錄 3 秒。每錄一天，你的樹就亮起一串燈，6 天全亮；12/25 大家一起錄完最後一句，星星才會亮。</p>

        <ChorusCalendar days={SCHEDULE.map(d => ({ date: d.date, md: fmtMD(d.date), line: d.line, done: done.has(d.line) }))} today={t.date} />

        <div style={{ marginTop: 18 }}>
          <span className="cap">{line ? `Line ${String(t.line).padStart(2, '0')} · ` : ''}{status}</span>
          {line && <div style={{ fontFamily: 'var(--en)', fontSize: 19, letterSpacing: '-.005em', marginTop: 6 }}>{line.text}</div>}
        </div>

        <div style={{ marginTop: 18 }}>
          {t.canRecord
            ? <Link className={`btn ${done.has(t.line!) ? 'line' : 'solid'}`} href="/record">{t.line === 7 ? (done.has(7) ? '重錄全員合唱' : '錄全員合唱') : done.has(t.line!) ? '重錄今天這句' : '錄今天的 3 秒'}</Link>
            : <Link className="btn line" href="/record">先試錄看看</Link>}
          {mine.length > 0 && <div style={{ marginTop: 10 }}><MyClips clips={mine} /></div>}
        </div>
      </div>
      </div>
    </main>
  );
}
