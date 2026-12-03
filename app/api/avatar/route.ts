import { ok, bad, body } from '@/lib/http';
import { rest } from '@/lib/db';
import { me } from '@/lib/state';
import { ping } from '@/lib/live';
export const runtime = 'nodejs';

/** 存自己畫的臉 */
export async function PUT(req: Request) {
  const p = await me();
  if (!p) return bad('未登入', 401);
  const { face, acc } = await body<{ face?: string; acc?: string }>(req);
  const ACC = ['', 'hat', 'antler', 'scarf', 'bell', 'holly'];
  if (!face || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(face)) return bad('圖片格式不對');
  if (face.length > 300_000) return bad('圖片太大');
  await rest('xmas_avatars?on_conflict=participant_id', {
    method: 'POST', body: { participant_id: p.id, face, acc: ACC.includes(acc || '') ? (acc || null) : null, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates',
  });
  await ping();
  return ok();
}
