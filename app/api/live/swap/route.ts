import { ok, bad, body } from '@/lib/http';
import { rest, enc } from '@/lib/db';
import { me } from '@/lib/state';
import { getLive, getSeats, patchLive, ping, swapAllowed } from '@/lib/live';
export const runtime = 'nodejs';

/** 換物卡：終局 60 秒內發動，立刻交換 */
export async function POST(req: Request) {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者可以用', 403);
  const { action, target } = await body<{ action?: string; target?: string }>(req);
  const live = await getLive();
  if (live.phase !== 'endgame' || !live.endgame_ends_at) return bad('現在不是終局');
  if (Date.now() > Date.parse(live.endgame_ends_at)) return bad('時間到了');
  const seats = await getSeats();

  // 換物卡是強制的：發動就直接交換，對方不能拒絕
  if (action === 'use' || action === 'propose') {
    const mine = seats.find(s => s.participant_id === p.id);
    if (mine?.prop !== 'swap') return bad('你沒有換物卡');
    if (mine.prop_used_at) return bad('換物卡已經用過了');
    const to = String(target || '');
    const why = swapAllowed(seats, p.id, to);
    if (why) return bad(why);
    const b = seats.find(s => s.participant_id === to)!;
    const at = new Date().toISOString();
    await rest(`xmas_seats?participant_id=eq.${enc(p.id)}`, { method: 'PATCH', body: { gift_owner: b.gift_owner, prop_used_at: at } });
    await rest(`xmas_seats?participant_id=eq.${enc(to)}`, { method: 'PATCH', body: { gift_owner: mine.gift_owner } });
    await patchLive({ swap: { from: p.id, to, state: 'accepted', at } });
    await ping();
    return ok();
  }
  return bad('不明的動作');
}
