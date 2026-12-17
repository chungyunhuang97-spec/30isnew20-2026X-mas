import Link from 'next/link';
import LogoutLink from '@/components/LogoutLink';
import ChorusCalendar from '@/components/ChorusCalendar';
import { rest, enc, signedUrls } from '@/lib/db';
import MyClips from '@/components/MyClips';
import FilmSave from '@/components/FilmSave';
import { SCHEDULE, DAILY_LINES, FINAL_LINE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
import { fmtMD } from '@/lib/time';
import { redirect } from 'next/navigation';
import { me, canJoin, getSettings, today, type Clip } from '@/lib/state';

export const dynamic = 'force-dynamic';

/** 合唱：倒數日曆、今天這句、錄影（從首頁拆出來） */
export default async function Chorus() {
  const p = await me();
  if (!p) redirect('/'); // 帳號被刪或解綁時，版面和頁面同時渲染，這裡要自己擋
  if (!canJoin(p)) redirect('/home');
  const s = await getSettings();
  const t = today(s, p);
  const clips = await rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&is_test=eq.${t.simulated}&select=line_no,storage_path&order=line_no.asc`);
  const done = new Set(clips.map(c => c.line_no));
  const urls = await signedUrls(clips.map(c => c.storage_path));
  // 舊版 7 句時期留下的測試影片略過
  const mine = clips.filter(c => urls[c.storage_path] && SCHEDULE[c.line_no - 1]).map(c => ({ line_no: c.line_no, url: urls[c.storage_path], md: fmtMD(SCHEDULE[c.line_no - 1].date) }));
  const dayNo = t.date.slice(8);
  const line = t.line ? LINES[t.line - 1] : null;

  let status: string;
  if (t.beforeStart) status = `${fmtMD(SCHEDULE[0].date)} 開始，每天唱一句`;
  else if (t.canRecord && t.line === FINAL_LINE) status = done.has(FINAL_LINE) ? '全員合唱已經錄好，想重錄也可以' : '今晚由你的手機錄全員合唱';
  else if (t.canRecord) status = done.has(t.line!) ? '今天已經交了，想重錄也可以' : '今天換你唱';
  else if (t.line === FINAL_LINE) status = '最後一句今晚全員一起錄';
  else status = '倒數合唱已經結束';

  return (
    <main className="ch-fix">
      <style>{`.ch-fix{position:fixed;inset:0;height:100dvh;overflow:hidden;overscroll-behavior:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:var(--nav-clear)}
html:has(main.ch-fix),body:has(main.ch-fix){overflow:hidden;overscroll-behavior:none;height:100%}
.page:has(> main.ch-fix){padding-bottom:0}
@media (max-height:720px){.ch-fix .wrap{padding-top:12px!important}.ch-fix h1{font-size:28px!important}}`}</style>
      <div className="wrap row" style={{ paddingTop: 22, alignItems: 'center' }}>
        <span className="cap">Chorus · Day {dayNo}{t.simulated ? ' · 模擬' : ''}</span>
        <LogoutLink />
      </div>
      <div className="wrap" style={{ paddingTop: 26 }}>
        <FilmSave />
        <h1 className="disp" style={{ fontSize: 34, margin: 0 }}>Light <span className="it brick">the tree</span></h1>
        <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>{`${fmtMD(SCHEDULE[0].date)} 起每天唱一句、錄 3 秒。每錄一天，你的樹就亮起兩串燈，${DAILY_LINES} 天全亮；12/25 晚上大家一起錄完最後一句，星星才會亮。`}</p>

        <ChorusCalendar days={SCHEDULE.map(d => ({ date: d.date, md: fmtMD(d.date), line: d.line, done: done.has(d.line) }))} today={t.date} />

        <div style={{ marginTop: 18 }}>
          <span className="cap">{line ? `Line ${String(t.line).padStart(2, '0')} · ` : ''}{status}</span>
          {line && <div style={{ fontFamily: 'var(--en)', fontSize: 19, letterSpacing: '-.005em', marginTop: 6 }}>{line.text}</div>}
        </div>

        <div style={{ marginTop: 18 }}>
          {t.canRecord
            ? <Link className={`btn ${done.has(t.line!) ? 'line' : 'solid'}`} href="/record">{t.line === FINAL_LINE ? (done.has(FINAL_LINE) ? '重錄全員合唱' : '錄全員合唱') : done.has(t.line!) ? '重錄今天這句' : '錄今天的 3 秒'}</Link>
            : <Link className="btn line" href="/record">先試錄看看</Link>}
          {mine.length > 0 && <div style={{ marginTop: 10 }}><MyClips clips={mine} /></div>}
        </div>
      </div>
    </main>
  );
}
