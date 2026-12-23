import { signedUpload } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { me, canJoin, getSettings, today, canRecordLine } from '@/lib/state';

export const runtime = 'nodejs';
const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v' };

export async function POST(req: Request) {
  const p = await me();
  if (!p) return bad('請先登入', 401);
  if (!canJoin(p)) return bad('請先用 LINE 登入才能錄合唱', 403);
  const { lineNo, mime } = await body<{ lineNo?: number; mime?: string }>(req);
  const s = await getSettings();
  const t = today(s, p);
  if (!await canRecordLine(s, p, lineNo)) return bad('這一句現在不能錄');
  const base = (mime || '').split(';')[0];
  const ext = EXT[base];
  if (!ext) return bad('不支援的影片格式');
  const path = `${t.simulated ? 'test/' : ''}${p.id}/${lineNo}-${Date.now()}.${ext}`;
  return ok({ uploadUrl: await signedUpload(path), path, contentType: base });
}
