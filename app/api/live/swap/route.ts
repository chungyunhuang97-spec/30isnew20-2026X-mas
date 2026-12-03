import { ok, bad, body } from '@/lib/http';
import { rest, enc } from '@/lib/db';
import { me } from '@/lib/state';
import { getLive, getSeats, patchLive, ping, swapAllowed } from '@/lib/live';
export const runtime = 'nodejs';

/** 換物卡：終局時發起，對方同意才換 */
export async function POST(req: Request) {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者可以用', 403);
  const { action, target } = await body<{ action?: string; target?: string }>(req);
  const live = await getLive();
  if (live.phase !== 'endgame' || !live.endgame_ends_at) return bad('現在不是終局');
  if (Date.now() > Date.parse(live.endgame_ends_at)) return bad('時間到了');
  const seats = await getSeats();

  if (action === 'propose') {
    const mine = seats.find(s => s.participant_id === p.id);
    if (mine?.prop !== 'swap') return bad('你沒有換物卡');
    if (mine.prop_used_at) return bad('換物卡已經用過了');
    if (live.swap?.state === 'pending') return bad('正在等對方回覆');
    const why = swapAllowed(seats, p.id, String(target || ''));
    if (why) return bad(why);
    await patchLive({ swap: { from: p.id, to: String(target), state: 'pending', at: new Date().toISOString() } });
    await ping();
    return ok();
  }

  if (action === 'accept' || action === 'decline') {
    const sw = live.swap;
    if (!sw || sw.state !== 'pending' || sw.to !== p.id) return bad('沒有等你回覆的邀請');
    if (action === 'decline') {
      await patchLive({ swap: { ...sw, state: 'declined' } });
      await ping();
      return ok();
    }
    const why = swapAllowed(seats, sw.from, sw.to);
    if (why) return bad(why);
    const a = seats.find(s => s.participant_id === sw.from)!;
    const b = seats.find(s => s.participant_id === sw.to)!;
    await rest(`xmas_seats?participant_id=eq.${enc(a.participant_id)}`, { method: 'PATCH', body: { gift_owner: b.gift_owner, prop_used_at: new Date().toISOString() } });
    await rest(`xmas_seats?participant_id=eq.${enc(b.participant_id)}`, { method: 'PATCH', body: { gift_owner: a.gift_owner } });
    await patchLive({ swap: { ...sw, state: 'accepted' } });
    await ping();
    return ok();
  }
  return bad('不明的動作');
}
