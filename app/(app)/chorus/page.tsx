import Link from 'next/link';
import LogoutLink from '@/components/LogoutLink';
import ChorusCalendar from '@/components/ChorusCalendar';
import { rest, enc, signedUrls } from '@/lib/db';
import MyClips from '@/components/MyClips';
import FilmLink from '@/components/FilmLink';
import { SCHEDULE, DAILY_LINES, FINAL_LINE, EVENT_DATE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
import { fmtMD } from '@/lib/time';
import { redirect } from 'next/navigation';
import { me, canJoin, getSettings, today, makeupLines, filmPreview, filmState, type Clip } from '@/lib/state';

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

  const isFinal = t.line === FINAL_LINE;
  // 今天這句已經交了：打勾、可以回看，錄影按鈕退成「重錄」
  const doneToday = t.canRecord && done.has(t.line!);

  const missing = makeupLines(s, done); // 之前漏掉、現在還能補錄的

  const film = await filmState(s); // 大合唱交出去後，這頁的主角換成合唱影片
  const preview = await filmPreview(s, p); // 主辦先試看，朋友沒有這顆按鈕

  let status: string;
  if (t.beforeStart) status = `${fmtMD(SCHEDULE[0].date)} 開始，每天唱一句`;
  else if (t.canRecord && t.line === FINAL_LINE) status = doneToday ? '全員合唱錄好了' : '今晚由你的手機錄全員合唱';
  else if (t.canRecord) status = doneToday ? '今天的 3 秒錄好了' : '今天換你唱';
  else if (film !== 'none') status = '全員合唱錄好了';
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
        <h1 className="disp" style={{ fontSize: 34, margin: 0 }}>Light <span className="it brick">the tree</span></h1>
        <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>{`${fmtMD(SCHEDULE[0].date)} 起每天唱一句、錄 3 秒。每錄一天，你的樹就亮起兩串燈，${DAILY_LINES} 天全亮；12/25 晚上大家一起錄完最後一句，星星才會亮。`}</p>

        <ChorusCalendar days={SCHEDULE.map(d => ({ date: d.date, md: fmtMD(d.date), line: d.line, done: done.has(d.line), makeup: missing.includes(d.line) }))} today={t.date} />

        <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 14 }}>
          {doneToday && (
            <span aria-hidden style={{ flex: 'none', width: 40, height: 40, borderRadius: '50%', background: 'var(--candle)', display: 'grid', placeItems: 'center' }}>
              <svg width="20" height="20" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="#0B0708" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
          )}
          <div>
            <span className="cap" style={doneToday ? { color: 'var(--candle)' } : undefined}>{line ? `Line ${String(t.line).padStart(2, '0')} · ` : ''}{status}</span>
            {line && <div style={{ fontFamily: 'var(--en)', fontSize: 19, letterSpacing: '-.005em', marginTop: doneToday ? 0 : 6 }}>{line.text}</div>}
          </div>
        </div>

        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {preview && <Link className="btn line" href="/film">試看合唱影片，只有你看得到</Link>}
          <FilmLink state={film} watch={t.date >= EVENT_DATE} />
          {doneToday && <MyClips clips={mine} openLine={t.line!} label={isFinal ? '看全員合唱' : '看今天錄的'} primary={film === 'none'} />}
          {/* 今天錄完又有漏的：重錄和補錄並排，小螢幕才不會被導覽列蓋到 */}
          {(t.canRecord || missing.length > 0 || film === 'none') && <div style={{ display: 'grid', gridTemplateColumns: doneToday && missing.length ? '1fr 1fr' : '1fr', gap: 10 }}>
            {t.canRecord
              ? <Link className={`btn ${doneToday ? 'line' : 'solid'}`} href="/record">{doneToday && missing.length ? '重錄今天' : `${doneToday ? '重錄' : '錄'}${isFinal ? '全員合唱' : '今天的 3 秒'}`}</Link>
              : !missing.length && film === 'none' && <Link className="btn line" href="/record">先試錄看看</Link>}
            {missing.length > 0 && <Link className={`btn ${t.canRecord || film !== 'none' ? 'line' : 'solid'}`} href={`/record?line=${missing[0]}`}>{`補錄 ${fmtMD(SCHEDULE[missing[0] - 1].date)}${doneToday ? '' : ` 第 ${missing[0]} 句`}`}</Link>}
          </div>}
          {!doneToday && <MyClips clips={mine} />}
        </div>
      </div>
    </main>
  );
}
