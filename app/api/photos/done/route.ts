import { after } from 'next/server';
import { ok, bad, body } from '@/lib/http';
import { rest, enc } from '@/lib/db';
import { me } from '@/lib/state';
import { syncPhoto } from '@/lib/gdrive';
export const runtime = 'nodejs';

/** 照片傳完了：記下來，回應之後再轉存到 Google 雲端的「底片相機」資料夾 */
export async function POST(req: Request) {
  const p = await me();
  if (!p) return bad('未登入', 401);
  const { id } = await body<{ id?: string }>(req);
  if (!id) return bad('少了照片編號');
  const rows = await rest<{ id: string; shot_no: number; storage_path: string; is_test: boolean; taken_at: string; drive_file_id: string | null }[]>(
    `xmas_photos?id=eq.${enc(id)}&participant_id=eq.${enc(p.id)}`, { method: 'PATCH', prefer: 'return=representation', body: { uploaded: true } });
  const row = rows[0];
  if (row && !row.drive_file_id) after(async () => { try { await syncPhoto(row, p.name); } catch { /* 之後可在後台補傳 */ } });
  return ok();
}
