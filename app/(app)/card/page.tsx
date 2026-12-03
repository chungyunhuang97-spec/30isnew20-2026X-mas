import { redirect } from 'next/navigation';
import CardEditor from './CardEditor';
import { rest, enc } from '@/lib/db';
import { fmtMD } from '@/lib/time';
import { me, getSettings, cardLocked, type Card } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function CardPage() {
  const p = (await me())!;
  if (p.kind !== 'player') redirect('/home');
  const s = await getSettings();
  const [card] = await rest<Card[]>(`xmas_cards?participant_id=eq.${enc(p.id)}&select=*`);
  const lockText = `${fmtMD(s.card_lock_at.slice(0, 10))} ${s.card_lock_at.slice(11, 16)}`;
  return (
    <main className="wrap" style={{ paddingTop: 22 }}>
      <div className="row"><span className="cap">Gift card</span><span className="cap">{cardLocked(s) ? 'Locked' : `Lock ${lockText}`}</span></div>
      <h1 className="disp" style={{ fontSize: 38, margin: '18px 0 8px' }}>Pitch <span className="it brick">your gift</span></h1>
      <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>
        寫四個關鍵字和一句不破題的推銷台詞，讓大家猜猜看是什麼。{cardLocked(s) ? '小卡已經鎖定，內容就是當天看到的樣子。' : `${lockText} 之後就不能再改。`}
      </p>
      <CardEditor initial={card ? { kw1: card.kw1, kw2: card.kw2, kw3: card.kw3, kw4: card.kw4, line: card.line } : null}
        updatedAt={card?.updated_at || null} locked={cardLocked(s)} />
    </main>
  );
}
