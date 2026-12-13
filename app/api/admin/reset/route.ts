import { rest, removeObjects } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { setSetting, clearFilm, type Clip } from '@/lib/state';
import { resetLive } from '@/lib/live';
export const runtime = 'nodejs';

/** 正式開放前清空測試資料：刪掉所有影片（含完整影片）、小卡、來賓，解除 LINE 綁定，只保留交換者名單 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const { confirm } = await body<{ confirm?: string }>(req);
  if (confirm !== '清空') return bad('確認字不對');
  const clips = await rest<Clip[]>('xmas_clips?select=storage_path');
  await removeObjects(clips.map(c => c.storage_path));
  await rest('xmas_clips?id=not.is.null', { method: 'DELETE' });
  const photos = await rest<{ storage_path: string }[]>('xmas_photos?select=storage_path');
  await removeObjects(photos.map(p => p.storage_path));
  await rest('xmas_photos?id=not.is.null', { method: 'DELETE' });
  await rest('xmas_cards?participant_id=not.is.null', { method: 'DELETE' });
  await rest('xmas_avatars?participant_id=not.is.null', { method: 'DELETE' });
  await rest('xmas_participants?kind=eq.guest', { method: 'DELETE' });
  await rest('xmas_participants?kind=eq.player', { method: 'PATCH', body: { line_user_id: null, line_name: null, avatar_url: null, last_seen_at: null } });
  await clearFilm();
  await setSetting('sim_date', null);
  await setSetting('star_lit', false);
  await resetLive();
  return ok({ removedClips: clips.length });
}
