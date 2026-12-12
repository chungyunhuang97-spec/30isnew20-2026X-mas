import { redirect } from 'next/navigation';
import CardEditor from './CardEditor';
import { rest, enc } from '@/lib/db';
import { fmtMD } from '@/lib/time';
import { me, getSettings, cardLocked, type Card } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function CardPage() {
  const p = await me();
  if (!p) redirect('/'); // 帳號被刪或解綁時，版面和頁面同時渲染，這裡要自己擋
  if (p.kind !== 'player') redirect('/home');
  const s = await getSettings();
  const [card] = await rest<Card[]>(`xmas_cards?participant_id=eq.${enc(p.id)}&select=*`);
  const lockText = `${fmtMD(s.card_lock_at.slice(0, 10))} ${s.card_lock_at.slice(11, 16)}`;
  return (
    <main className="wrap" style={{ paddingTop: 22 }}>
      <div className="row"><span className="cap">Gift card</span><span className="cap">{cardLocked(s) ? 'Locked' : `Lock ${lockText}`}</span></div>
      <h1 className="disp" style={{ fontSize: 34, margin: '16px 0 0' }}>Pitch <span className="it brick">your gift</span></h1>
      {cardLocked(s) && <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>小卡已經鎖定，內容就是當天大家看到的樣子。</p>}
      <CardEditor initial={card ? { kw1: card.kw1, kw2: card.kw2, kw3: card.kw3, kw4: card.kw4, line: card.line } : null}
        updatedAt={card?.updated_at || null} locked={cardLocked(s)} lockText={lockText} />
    </main>
  );
}
