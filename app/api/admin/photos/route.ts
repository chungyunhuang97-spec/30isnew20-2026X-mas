import { rest, removeObjects } from '@/lib/db';
import { ok, bad } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings } from '@/lib/state';
import { ROLL } from '@/lib/camera';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 後台看每個人拍了幾張（只看張數，照片要等沖洗） */
export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const s = await getSettings();
  const test = !!s.sim_date;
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
