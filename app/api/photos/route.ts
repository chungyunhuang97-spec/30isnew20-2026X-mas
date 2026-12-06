import { ok, bad, body } from '@/lib/http';
import { rest, signedUpload, removeObjects, enc } from '@/lib/db';
import { me } from '@/lib/state';
import { cameraState, ROLL } from '@/lib/camera';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 相機狀態：分頁要不要出現、剩幾張 */
export async function GET() {
  const p = await me();
  return ok(await cameraState(p));
}

/** 按下快門：先佔一格（剩餘張數立刻扣），再回傳上傳網址 */
export async function POST(req: Request) {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者有相機', 403);
  const c = await cameraState(p);
  if (!c.canShoot) return bad(c.left <= 0 ? '這捲底片拍完了' : c.developed ? '底片已經收去沖洗了' : '現在還不能拍', 409);
  const b = await body<{ facing?: string; flash?: boolean }>(req);
  for (let attempt = 0; attempt < 4; attempt++) {
    const used = await rest<{ shot_no: number }[]>(`xmas_photos?participant_id=eq.${p.id}&is_test=eq.${c.test}&select=shot_no&order=shot_no.desc&limit=1`);
    const no = (used[0]?.shot_no || 0) + 1;
    if (no > ROLL) return bad('這捲底片拍完了', 409);
    const path = `${c.test ? 'test/' : ''}photos/${p.id}/${String(no).padStart(2, '0')}-${Date.now().toString(36)}.jpg`;
    try {
      const rows = await rest<{ id: string }[]>('xmas_photos', {
        method: 'POST', prefer: 'return=representation',
        body: { participant_id: p.id, shot_no: no, storage_path: path, facing: b.facing === 'user' ? 'user' : 'environment', flash: !!b.flash, is_test: c.test },
      });
      return ok({ id: rows[0].id, no, left: ROLL - no, path, uploadUrl: await signedUpload(path) });
    } catch (e) {
      if (!String(e).includes('23505')) throw e; // 同時按兩下撞號，再試一次
    }
  }
  return bad('太快了，再按一次', 409);
}

/** 測試模式：重裝底片（只清自己的測試照片） */
export async function DELETE() {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者有相機', 403);
  const c = await cameraState(p);
  if (!c.test) return bad('只有測試模式可以重裝底片', 403);
  const q = `xmas_photos?participant_id=eq.${enc(p.id)}&is_test=eq.true`;
  const rows = await rest<{ storage_path: string }[]>(`${q}&select=storage_path`);
  await removeObjects(rows.map(r => r.storage_path));
  await rest(q, { method: 'DELETE' });
  return ok(await cameraState(p));
}
