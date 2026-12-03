import Link from 'next/link';
import TreeHero from '@/components/TreeHero';
import LogoutLink from '@/components/LogoutLink';
import ChorusCalendar from '@/components/ChorusCalendar';
import { rest, enc } from '@/lib/db';
import { SCHEDULE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
import { fmtMD } from '@/lib/time';
import { redirect } from 'next/navigation';
import { getLive } from '@/lib/live';
import { me, getSettings, treeState, today, cardLocked, type Clip, type Card } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ lit?: string }> }) {
  const celebrate = (await searchParams).lit === '1';
  const p = (await me())!;
  const s = await getSettings();
  const t = today(s);
  const live = await getLive();
  const isLive = live.phase !== 'pre';
  if (isLive && p.kind === 'guest') redirect('/live');
  const [tree, clips, cards] = await Promise.all([
    treeState(s),
    rest<Clip[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&is_test=eq.${t.simulated}&select=line_no`),
    p.kind === 'player' ? rest<Card[]>(`xmas_cards?participant_id=eq.${enc(p.id)}&select=*`) : Promise.resolve([] as Card[]),
  ]);
  const done = new Set(clips.map(c => c.line_no));
  const card = cards[0];
  const cardFilled = !!card && !!(card.kw1 && card.kw2 && card.kw3 && card.kw4 && card.line);
  const locked = cardLocked(s);
  const dayNo = t.date.slice(8);
  const line = t.line ? LINES[t.line - 1] : null;

  let status: string;
  if (t.beforeStart) status = `${fmtMD(SCHEDULE[0].date)} 開始，每天唱一句`;
  else if (t.canRecord) status = done.has(t.line!) ? '今天已經交了，想重錄也可以' : '今天換你唱';
  else if (t.line === 7) status = '最後一句今晚全員一起錄';
  else status = '倒數合唱已經結束';

  return (
    <main>
      <div className="wrap row" style={{ paddingTop: 22 }}>
        <span className="cap">Day {dayNo}{t.simulated ? ' · 模擬' : ''}</span>
        <span className="cap">{t.daysToEvent > 0 ? `${t.daysToEvent} days to go` : t.daysToEvent === 0 ? 'Tonight' : 'The end'}</span>
      </div>
      <TreeHero tree={tree} celebrate={celebrate} showTicks style={{ height: 'min(58dvh,520px)', minHeight: 330 }} />

      <div className="wrap" style={{ paddingTop: 22 }}>
        {isLive && (
          <Link href="/live" className="row" style={{ padding: '14px 0', marginBottom: 22, borderTop: '1px solid var(--candle)', borderBottom: '1px solid var(--hair)', alignItems: 'center' }}>
            <span><span className="cap" style={{ color: 'var(--candle)' }}>Live now</span><span style={{ display: 'block', fontSize: 15 }}>首映夜進行中，回到現場</span></span>
            <span className="cap">Go</span>
          </Link>
        )}
        <h1 className="disp" style={{ fontSize: 34, margin: 0 }}>Light <span className="it brick">the tree</span></h1>
        <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>12/19 起每天唱一句、錄 3 秒。每交一段，樹上就多亮一顆燈；12/25 全員錄完最後一句，星星才會亮。</p>

        <ChorusCalendar days={SCHEDULE.map(d => ({ date: d.date, md: fmtMD(d.date), line: d.line, done: done.has(d.line) }))} today={t.date} />

        <div style={{ marginTop: 18 }}>
          <span className="cap">{line ? `Line ${String(t.line).padStart(2, '0')} · ` : ''}{status}</span>
          {line && <div style={{ fontFamily: 'var(--en)', fontSize: 19, letterSpacing: '-.005em', marginTop: 6 }}>{line.text}</div>}
        </div>

        <div style={{ marginTop: 18 }}>
          {t.canRecord
            ? <Link className={`btn ${done.has(t.line!) ? 'line' : 'solid'}`} href="/record">{done.has(t.line!) ? '重錄今天這句' : '錄今天的 3 秒'}</Link>
            : <Link className="btn line" href="/record">先試錄看看</Link>}
        </div>

        {p.kind === 'player' && (
          <Link href="/card" style={{ display: 'block', marginTop: 34, padding: '16px 0', borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)' }}>
            <div className="row">
              <span className="cap">Gift card</span>
              <span className={cardFilled ? 'candle' : 'muted'} style={{ fontSize: 12 }}>{cardFilled ? '已填好' : card ? '還沒填完' : '還沒填'}</span>
            </div>
            <div style={{ fontSize: 15, marginTop: 4 }}>禮物小卡</div>
            <div className="faint" style={{ fontSize: 12 }}>{locked ? '已鎖定，內容定案' : `四個關鍵字＋一句台詞，${fmtMD(s.card_lock_at.slice(0, 10))} 晚上 ${s.card_lock_at.slice(11, 16)} 鎖定`}</div>
          </Link>
        )}

        <div className="row" style={{ marginTop: 30, fontSize: 12 }}>
          <span className="faint">{p.kind === 'guest' ? '特別來賓・' : ''}{p.name}</span>
          <LogoutLink />
        </div>
      </div>
    </main>
  );
}
