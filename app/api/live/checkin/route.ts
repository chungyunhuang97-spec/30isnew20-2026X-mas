import { ok, bad } from '@/lib/http';
import { rest } from '@/lib/db';
import { me } from '@/lib/state';
import { getLive, patchLive, ping } from '@/lib/live';
export const runtime = 'nodejs';

/** 交換者按「我到了」 */
export async function POST() {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者需要報到', 403);
  const live = await getLive();
  if (live.phase !== 'checkin') return bad('主辦還沒開放報到');
  await rest('xmas_seats?on_conflict=participant_id', {
    method: 'POST', body: { participant_id: p.id, checked_in_at: new Date().toISOString() },
    prefer: 'resolution=merge-duplicates',
  });
  await patchLive({});
  await ping();
  return ok();
}
