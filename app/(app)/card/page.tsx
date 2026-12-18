import { redirect } from 'next/navigation';
import CardEditor from './CardEditor';
import { rest, enc } from '@/lib/db';
import { fmtMD } from '@/lib/time';
import { me, getSettings, cardLocked, type Card } from '@/lib/state';
import { giftColorOf } from '@/lib/giftColor';

export const dynamic = 'force-dynamic';

export default async function CardPage() {
  const p = await me();
  if (!p) redirect('/'); // 帳號被刪或解綁時，版面和頁面同時渲染，這裡要自己擋
  if (p.kind !== 'player') redirect('/home');
  const s = await getSettings();
  const [card] = await rest<Card[]>(`xmas_cards?participant_id=eq.${enc(p.id)}&select=*`);
  const lockText = `${fmtMD(s.card_lock_at.slice(0, 10))} ${s.card_lock_at.slice(11, 16)}`;
  const order = (await rest<{ id: string }[]>('xmas_participants?kind=eq.player&select=id&order=sort.asc,created_at.asc')).map(x => x.id);
  // 一頁放完不捲動：上面是自己顏色的禮物盒，下面填寫或顯示小卡
  return (
    <main className="card-page">
      <CardEditor initial={card ? { kw1: card.kw1, kw2: card.kw2, kw3: card.kw3, kw4: card.kw4, line: card.line } : null}
        updatedAt={card?.updated_at || null} locked={cardLocked(s)} lockText={lockText} lockAt={s.card_lock_at} color={giftColorOf(p.id, order)} />
    </main>
  );
}
