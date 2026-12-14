import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { rest, enc } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { authUrl, REDIRECT, configured, getConn, saveConn, syncClip, syncPhoto } from '@/lib/gdrive';
import type { Clip } from '@/lib/state';
export const runtime = 'nodejs';
export const maxDuration = 60;

/** GET：跳去 Google 授權頁 */
export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  if (!configured()) return bad('還沒設定 Google 金鑰');
  const state = randomBytes(16).toString('hex');
  (await cookies()).set('xg', state, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  return NextResponse.redirect(authUrl(REDIRECT, state));
}

/** POST {action}: status 狀態、sync 補傳還沒上雲端的、disconnect 中斷連結 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const { action } = await body<{ action?: string }>(req);
  if (action === 'disconnect') { await saveConn(null); return ok(); }
  const conn = await getConn();
  const pending = await rest<(Clip & { drive_file_id: string | null })[]>('xmas_clips?drive_file_id=is.null&select=*&order=created_at.asc');
  const photos = await rest<{ id: string; participant_id: string; shot_no: number; storage_path: string; is_test: boolean; taken_at: string }[]>('xmas_photos?drive_file_id=is.null&uploaded=is.true&select=id,participant_id,shot_no,storage_path,is_test,taken_at&order=taken_at.asc');
  if (action === 'sync') {
    if (!conn) return bad('還沒連結 Google 雲端');
    const people = await rest<{ id: string; name: string }[]>(`xmas_participants?select=id,name`);
    const nameOf = (id: string) => people.find(p => p.id === id)?.name || '來賓';
    const t0 = Date.now(); let done = 0;
    for (const c of pending) {
      if (Date.now() - t0 > 45000) break;
      try { if (await syncClip(c, nameOf(c.participant_id))) done++; } catch (e) { return bad(`${done} 個已上傳，之後失敗：${e instanceof Error ? e.message : ''}`); }
    }
    for (const ph of photos) {
      if (Date.now() - t0 > 45000) break;
      try { if (await syncPhoto(ph, nameOf(ph.participant_id))) done++; } catch (e) { return bad(`${done} 個已上傳，之後失敗：${e instanceof Error ? e.message : ''}`); }
    }
    return ok({ done, left: pending.length + photos.length - done });
  }
  return ok({
    configured: configured(), connected: !!conn, email: conn?.email || null,
    folderUrl: conn ? `https://drive.google.com/drive/folders/${enc(conn.folder_id)}` : null,
    pending: pending.length + photos.length,
  });
}
