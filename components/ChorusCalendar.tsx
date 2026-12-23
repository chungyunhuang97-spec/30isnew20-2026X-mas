import Link from 'next/link';
import { DAILY_LINES, FINAL_LINE } from '@/lib/config';
type Day = { date: string; md: string; line: number; done: boolean; makeup?: boolean };

/** 倒數日曆：12/22–12/25，交了就打勾，今天用燭光金框起來，12/25 是全員那格；漏掉還能補的那天點了直接去補錄 */
export default function ChorusCalendar({ days, today }: { days: Day[]; today: string }) {
  return (
    <div style={{ marginTop: 26 }}>
      <div className="row"><span className="cap">Countdown</span><span style={{ display: 'flex', gap: 14, fontSize: 11 }}><a href="/record?song=1" style={{ color: 'var(--t2)', borderBottom: '1px solid var(--hair)' }}>這首歌怎麼唱</a><span className="faint">已交 {days.filter(d => d.done && d.line <= DAILY_LINES).length} / {DAILY_LINES}</span></span></div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${days.length},1fr)`, gap: 5, marginTop: 10 }}>
        {days.map(d => {
          const isToday = d.date === today, past = d.date < today, final = d.line === FINAL_LINE;
          const border = isToday ? 'var(--candle)' : d.done ? 'rgba(242,201,138,.35)' : 'var(--hair)';
          const Cell = d.makeup ? Link : 'div';
          return (
            <Cell key={d.date} href={d.makeup ? `/record?line=${d.line}` : undefined as unknown as string} aria-label={`${d.md}${d.done ? ' 已交' : d.makeup ? ' 補錄' : ''}`}
              style={{ aspectRatio: '3 / 4', border: `1px solid ${border}`, borderRadius: 4, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0 8px', background: d.done ? 'rgba(242,201,138,.07)' : 'transparent', opacity: past && !d.done && !d.makeup ? .45 : 1 }}>
              <span style={{ fontFamily: 'var(--en)', fontSize: 10, letterSpacing: '.04em', color: isToday ? 'var(--candle)' : 'var(--t3)' }}>{d.md}</span>
              {d.done ? (
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="#F2C98A" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              ) : d.makeup ? (
                <span style={{ fontSize: 12, letterSpacing: '.06em', color: 'var(--candle)', borderBottom: '1px solid rgba(242,201,138,.45)' }}>補錄</span>
              ) : final ? (
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M8 1.8l1.7 4 4.3.4-3.3 2.8 1 4.2L8 11l-3.7 2.2 1-4.2L2 6.2l4.3-.4z" fill="none" stroke={isToday ? '#F2C98A' : 'rgba(251,239,223,.4)'} strokeWidth="1" strokeLinejoin="round" /></svg>
              ) : (
                <span className="thin" style={{ fontSize: 20, color: isToday ? 'var(--t1)' : 'var(--t3)' }}>{d.line}</span>
              )}
            </Cell>
          );
        })}
      </div>
    </div>
  );
}
