import { rest, signedUpload } from '@/lib/db';
import { ok, bad } from '@/lib/http';
import { isAdmin } from '@/lib/session';
export const runtime = 'nodejs';
export const maxDuration = 60;

const FILES = 'A1 A3 A4 A6 A7 B1 B3 B4 B5 C1 C4 C5 D3 D4 D5 E1 E4 E5 E6'.split(' ');

/** 預覽用：把 /seed 的假影片塞給 測試A 到 E，全部標成測試影片（後台「清除測試」一鍵刪，也不會傳到雲端） */
export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const people = await rest<{ id: string; name: string }[]>(`xmas_participants?name=like.${encodeURIComponent('測試*')}&select=id,name`);
  const byLetter = Object.fromEntries(people.map(p => [p.name.replace('測試', ''), p.id]));
  const origin = new URL(req.url).origin;
  let n = 0;
  await Promise.all(FILES.map(async f => {
    const pid = byLetter[f[0]]; if (!pid) return;
    const line = Number(f[1]), sp = `test/seed/${pid}/${line}.mp4`;
    const src = await fetch(`${origin}/seed/${f}.mp4`); if (!src.ok) return;
    const up = await fetch(await signedUpload(sp), { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true' }, body: await src.arrayBuffer() });
    if (!up.ok) return;
    await rest('xmas_clips?on_conflict=participant_id,line_no,is_test', {
      method: 'POST', prefer: 'resolution=merge-duplicates',
      body: { participant_id: pid, line_no: line, storage_path: sp, mime: 'video/mp4', offset_ms: 0, is_test: true, created_at: new Date().toISOString(), drive_file_id: 'seed' },
    });
    n++;
  }));
  if (!n) return bad('沒有放進任何影片，請確認名單裡還有 測試A 到 E');
  return ok({ added: n });
}
