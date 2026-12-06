import { ok, bad, body } from '@/lib/http';
import { rest, enc } from '@/lib/db';
import { me } from '@/lib/state';
export const runtime = 'nodejs';

/** 照片傳完了 */
export async function POST(req: Request) {
  const p = await me();
  if (!p) return bad('未登入', 401);
  const { id } = await body<{ id?: string }>(req);
  if (!id) return bad('少了照片編號');
  await rest(`xmas_photos?id=eq.${enc(id)}&participant_id=eq.${enc(p.id)}`, { method: 'PATCH', body: { uploaded: true } });
  return ok();
}
