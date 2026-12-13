import { rest, enc, removeObjects } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { clearFilm, type Clip } from '@/lib/state';
export const runtime = 'nodejs';

/** 刪一段影片，或 { clearTest: true } 清掉所有模擬日期錄的測試影片和已產生的完整影片 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ id?: string; clearTest?: boolean }>(req);
  const filter = b.clearTest ? 'is_test=eq.true' : b.id ? `id=eq.${enc(b.id)}` : null;
  if (!filter) return bad('缺少資料');
  const rows = await rest<Clip[]>(`xmas_clips?${filter}&select=storage_path`);
  await removeObjects(rows.map(r => r.storage_path));
  await rest(`xmas_clips?${filter}`, { method: 'DELETE' });
  if (b.clearTest) await clearFilm(); // 完整影片是用這些素材剪的，一起刪
  return ok({ removed: rows.length });
}
