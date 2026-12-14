import { ok, bad, body } from '@/lib/http';
import { rest, enc } from '@/lib/db';
import { isAdmin } from '@/lib/session';
import { drawFees, getLive, getSeats, openNext, patchLive, ping, settle, closeIfDue, resetLive, ENDGAME_SECONDS, startBidding } from '@/lib/live';
export const runtime = 'nodejs';

/** 主辦控制台的所有動作 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ action?: string; pid?: string; seconds?: number }>(req);
  try {
    const live = await getLive();
    switch (b.action) {
      case 'open-checkin':
        if (!['pre', 'checkin'].includes(live.phase)) return bad('已經開始了，要重來請按重設');
        await patchLive({ phase: 'checkin' });
        break;
      case 'checkin-for': {
        if (!b.pid) return bad('缺少人');
        await rest('xmas_seats?on_conflict=participant_id', {
          method: 'POST', body: { participant_id: b.pid, checked_in_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates',
        });
        await patchLive({});
        break;
      }
      case 'uncheck': {
        if (live.phase !== 'checkin') return bad('只有報到階段可以取消');
        await rest(`xmas_seats?participant_id=eq.${enc(String(b.pid))}`, { method: 'DELETE' });
        await patchLive({});
        break;
      }
      case 'draw': {
        if (live.phase !== 'checkin') return bad('報到階段才能抽片酬');
        const seats = await getSeats();
        const ids = seats.filter(s => s.checked_in_at).map(s => s.participant_id);
        await rest(`xmas_seats?checked_in_at=is.null`, { method: 'DELETE' });
        await drawFees(ids);
        await patchLive({ phase: 'draw', lot_no: 0, lot_owner: null, lot_state: 'idle', next_owner: null, last_result: null, swap: null });
        break;
      }
      case 'open':
        await openNext();
        break;
      case 'start':
        await startBidding();
        break;
      case 'close-now':
        if (live.lot_state !== 'open') return bad('沒有競標中的禮物');
        await rest('xmas_live?id=eq.1', { method: 'PATCH', body: { lot_ends_at: new Date(Date.now() - 1000).toISOString() } });
        await closeIfDue({ ...live, lot_ends_at: new Date(Date.now() - 1000).toISOString() });
        break;
      case 'add-time': {
        if (live.lot_state !== 'open' || !live.lot_ends_at) return bad('沒有競標中的禮物');
        const s = Math.min(60, Math.max(5, Number(b.seconds) || 10));
        await patchLive({ lot_ends_at: new Date(Math.max(Date.now(), Date.parse(live.lot_ends_at)) + s * 1000).toISOString() });
        break;
      }
      case 'settle':
        if (live.phase !== 'auction' || live.lot_state === 'open') return bad('競標還沒結束');
        await settle();
        break;
      case 'endgame': {
        if (live.phase !== 'settled') return bad('先完成分配');
        await patchLive({ phase: 'endgame', swap: null, endgame_ends_at: new Date(Date.now() + ENDGAME_SECONDS * 1000).toISOString() });
        break;
      }
      case 'unwrap':
        if (live.phase !== 'endgame' && live.phase !== 'settled') return bad('先進入終局');
        if (live.swap?.state === 'pending') await patchLive({ swap: { ...live.swap, state: 'expired' } }, false);
        await patchLive({ phase: 'unwrap' });
        break;
      case 'done':
        await patchLive({ phase: 'done' });
        break;
      case 'reset':
        await resetLive();
        break;
      default:
        return bad('不明的動作');
    }
    await ping();
    return ok();
  } catch (e) {
    return bad((e as Error).message || '失敗了', 409);
  }
}

