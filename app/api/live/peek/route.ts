import { ok, bad } from '@/lib/http';
import { rest, enc } from '@/lib/db';
import { me } from '@/lib/state';
import { getLive, ping, PEEK_CUTOFF_MS, type Seat } from '@/lib/live';
export const runtime = 'nodejs';

/** 偷看卡：看目前開標禮物的第四個關鍵字。一人一次，最後 5 秒不能用 */
export async function POST() {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者可以用', 403);
  const live = await getLive();
  if (live.phase !== 'auction' || live.lot_state !== 'open' || !live.lot_owner || !live.lot_ends_at) return bad('現在沒有開標中的禮物');
  if (Date.parse(live.lot_ends_at) - Date.now() < PEEK_CUTOFF_MS) return bad('最後 5 秒不能偷看');
  if (live.lot_owner === p.id) return bad('這份不用偷看');
  const seat = (await rest<Seat[]>(`xmas_seats?participant_id=eq.${enc(p.id)}&select=*`))[0];
  if (!seat || seat.prop !== 'peek') return bad('你沒有偷看卡');
  if (seat.prop_used_at) return bad('偷看卡已經用過了');
  if (seat.gift_owner) return bad('你已經得標了');
  // 用條件式更新防止連點用兩次
  const upd = await rest<Seat[]>(`xmas_seats?participant_id=eq.${enc(p.id)}&prop_used_at=is.null`, {
    method: 'PATCH', body: { prop_used_at: new Date().toISOString() }, prefer: 'return=representation',
  });
  if (!upd.length) return bad('偷看卡已經用過了');
  await rest('xmas_peeks', { method: 'POST', body: { bidder_id: p.id, lot_owner: live.lot_owner } });
  await ping(); // 大家的畫面跳出「有人使用了偷看卡」
  const c = await rest<{ kw4: string }[]>(`xmas_cards?participant_id=eq.${enc(live.lot_owner)}&select=kw4`);
  return ok({ kw4: c[0]?.kw4 || '（對方沒填）' });
}
