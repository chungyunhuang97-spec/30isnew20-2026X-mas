import { rest, removeObjects, signedUrls } from '@/lib/db';
import { getLive } from '@/lib/live';
import { ok, bad } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings } from '@/lib/state';
import { ROLL } from '@/lib/camera';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 後台看每個人拍了幾張；?list=1 拿全部照片（主辦隨時能看，前台要等按「結束」沖洗） */
export async function GET(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const s = await getSettings();
  const test = !!s.sim_date;
  if (new URL(req.url).searchParams.get('list')) {
    const [people, rows, live] = await Promise.all([
      rest<{ id: string; name: string }[]>('xmas_participants?kind=eq.player&select=id,name&order=sort.asc,created_at.asc'),
      rest<{ id: string; participant_id: string; shot_no: number; storage_path: string; created_at: string }[]>(`xmas_photos?is_test=eq.${test}&uploaded=eq.true&select=id,participant_id,shot_no,storage_path,created_at&order=created_at.asc`),
      getLive(),
    ]);
    const urls = await signedUrls(rows.map(r => r.storage_path), 3600 * 6);
    const nameOf = (id: string) => people.find(p => p.id === id)?.name || '已刪除';
    return ok({
      test, developed: live.phase === 'done',
      photos: rows.filter(r => urls[r.storage_path]).map(r => ({ id: r.id, pid: r.participant_id, name: nameOf(r.participant_id), no: r.shot_no, at: r.created_at, url: urls[r.storage_path] })),
    });
  }
  const [people, shots] = await Promise.all([
    rest<{ id: string; name: string }[]>('xmas_participants?kind=eq.player&select=id,name&order=sort.asc,created_at.asc'),
    rest<{ participant_id: string; uploaded: boolean }[]>(`xmas_photos?is_test=eq.${test}&select=participant_id,uploaded`),
  ]);
  return ok({
    test, roll: ROLL,
    people: people.map(p => {
      const mine = shots.filter(x => x.participant_id === p.id);
      return { id: p.id, name: p.name, shot: mine.length, uploaded: mine.filter(x => x.uploaded).length };
    }),
  });
}

/** 清掉測試照片（模擬日期拍的） */
export async function DELETE() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const rows = await rest<{ storage_path: string }[]>('xmas_photos?is_test=eq.true&select=storage_path');
  await removeObjects(rows.map(r => r.storage_path));
  await rest('xmas_photos?is_test=eq.true', { method: 'DELETE' });
  return ok({ removed: rows.length });
}
