import Link from 'next/link';
import TreeHero from '@/components/TreeHero';
import LogoutLink from '@/components/LogoutLink';
import { rest, enc } from '@/lib/db';
import { SCHEDULE, DAILY_LINES, FINAL_LINE } from '@/lib/config';
import { fmtMD } from '@/lib/time';
import { redirect } from 'next/navigation';
import { getLive } from '@/lib/live';
import { preload } from 'react-dom';
import { listAvatars } from '@/lib/avatars';
import { lookFiles, versioned } from '@/lib/modelUrl';
import { me, canJoin, getSettings, treeState, today, liveOpenFor, type Clip } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ lit?: string; gift?: string; redo?: string }> }) {
  const sp = await searchParams, celebrate = sp.lit === '1';
  const p = await me();
  if (!p) redirect('/'); // 帳號被刪或解綁時，版面和頁面同時渲染，這裡要自己擋
  const [s, live] = await Promise.all([getSettings(), getLive()]);
  const t = today(s, p);
  const isLive = liveOpenFor(live.phase, s, p);
  if (isLive && p.kind === 'guest') redirect('/live');
  const [tree, clips, avatars] = await Promise.all([
    treeState(s, p.id),
    rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&is_test=eq.${t.simulated}&select=line_no,storage_path&order=line_no.asc`),
    listAvatars().catch(() => null),
  ]);
  // 小人的衣服、頭髮在 HTML 一到就開始下載，不用等 3D 程式載完再去抓
  if (avatars) for (const u of new Set(avatars.flatMap(lookFiles))) preload(versioned(u), { as: 'fetch', crossOrigin: 'anonymous' });
  const done = new Set(clips.map(c => c.line_no));
  const dayNo = t.date.slice(8);
  const nextDay = t.line ? SCHEDULE[t.line] : null; // 明天那一句
  const litHint = !t.line ? '' : t.line === FINAL_LINE ? '全員合唱錄好了，可以到後台產生完整影片。' : t.line >= DAILY_LINES ? `${DAILY_LINES} 天的燈全亮了。12/25 晚上大家一起錄最後一句，點亮星星。` : `明天 ${fmtMD(nextDay!.date)} 記得回來唱第 ${nextDay!.line} 句。`;

  let status: string;
  if (t.beforeStart) status = `${fmtMD(SCHEDULE[0].date)} 開始，每天唱一句`;
  else if (t.canRecord && t.line === FINAL_LINE) status = done.has(FINAL_LINE) ? '全員合唱已經錄好，想重錄也可以' : '今晚由你的手機錄全員合唱';
  else if (t.canRecord) status = done.has(t.line!) ? '今天已經交了，想重錄也可以' : '今天換你唱';
  else if (t.line === FINAL_LINE) status = '最後一句今晚全員一起錄';
  else status = '倒數合唱已經結束';

  const join = canJoin(p);
  const bar = join ? 'var(--nav-clear)' : 'calc(16px + var(--safe-b))';
  return (
    <main className="home-fixed">
      {/* 這頁整頁固定：只轉樹，不上下捲 */}
      <style>{`html,body{overflow:hidden;overscroll-behavior:none;height:100%}.page{padding-bottom:0!important}.home-fixed{position:fixed;inset:0;overflow:hidden;touch-action:none}`}</style>
      <div style={{ position: 'relative', zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, background: 'linear-gradient(180deg,#000 0%,rgba(0,0,0,.55) 55%,rgba(0,0,0,0) 100%)', paddingBottom: 6 }}>
        <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}><div style={{ width: '100%', maxWidth: 480, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', padding: '16px 16px 8px', gap: 12 }}>
          {(t.simulated || p.kind === 'guest') && <span style={{ marginRight: 'auto', fontSize: 12, color: '#808080', letterSpacing: '.6px' }}>{t.simulated ? `模擬 ${dayNo} 日` : ''}{p.kind === 'guest' ? `${t.simulated ? ' · ' : ''}${p.name}` : ''}</span>}
          <LogoutLink />
        </div></div>
        <div style={{ width: '100%', maxWidth: 480, padding: '0 17px', display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--en)', fontWeight: 500, fontSize: 10, lineHeight: '18.5px', letterSpacing: '3.2px', textTransform: 'uppercase', color: 'rgba(251,239,223,.88)', whiteSpace: 'nowrap' }}>
          <span>{tree.days.filter(Boolean).length} / {tree.total} days lit{tree.star ? ' · Star on' : ''}</span>
          <span>{t.daysToEvent > 0 ? `${t.daysToEvent} days to go` : t.daysToEvent === 0 ? 'Tonight' : 'The end'}</span>
        </div>
      </div>
      <TreeHero initialAvatars={avatars ?? undefined} litHint={litHint} redo={sp.redo === '1'} giftFor={sp.gift === '1' && p.kind === 'player' ? p.id : null} tree={tree} meId={join ? p.id : undefined} celebrate={celebrate ? (t.line ?? 0) : 0}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: bar }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: `calc(${bar} + 14px)`, zIndex: 3, display: 'flex', justifyContent: 'center', gap: 8, padding: '0 16px', pointerEvents: 'none' }}>
        {isLive && <Link href="/live" className="pill hot">Live now · 回到現場</Link>}
        {join && !isLive && <Link href="/chorus" className={`pill ${t.canRecord && !done.has(t.line!) ? 'hot' : ''}`}>{status}</Link>}
      </div>
      <style>{`.pill{pointer-events:auto;display:inline-flex;align-items:center;height:38px;padding:0 16px;border-radius:99px;font-size:12.5px;letter-spacing:.08em;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;
        background:linear-gradient(180deg,rgba(251,239,223,.14),rgba(251,239,223,.05));border:1px solid rgba(251,239,223,.2);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 6px 18px rgba(0,0,0,.3);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4)}
        .pill.hot{color:var(--candle);border-color:rgba(242,201,138,.45)}`}</style>
    </main>
  );
}
