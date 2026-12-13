import { rest, signedUpload } from '@/lib/db';
import { ok, bad } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { DAILY_LINES } from '@/lib/config';
export const runtime = 'nodejs';
export const maxDuration = 60;

// 只放前 3 句（每人各自錄的那幾句）
const FILES = 'A1 A3 A4 A6 A7 B1 B3 B4 B5 C1 C4 C5 D3 D4 D5 E1 E4 E5 E6'.split(' ').filter(f => Number(f[1]) <= DAILY_LINES);

/**
 * 預覽用假影片（測試A 到 E，全部標成測試影片，「清除測試」一鍵刪，也不會傳到雲端）
 * 檔案由後台瀏覽器自己從 /seed 抓再直接上傳：
 *   POST {}            回傳每個檔案的上傳網址
 *   POST { done: [...] } 上傳完寫進資料庫
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await req.json().catch(() => ({})) as { done?: { file: string; path: string }[] };
  const people = await rest<{ id: string; name: string }[]>('xmas_participants?kind=eq.player&select=id,name');
  const byLetter: Record<string, string> = {};
  for (const p of people) { const m = /^測試\s*([A-E])$/.exec(p.name.trim()); if (m) byLetter[m[1]] = p.id; }
  if (b.done) {
    const rows = b.done.filter(d => FILES.includes(d.file) && byLetter[d.file[0]] && d.path === `test/seed/${byLetter[d.file[0]]}/${d.file[1]}.mp4`)
      .map(d => ({ participant_id: byLetter[d.file[0]], line_no: Number(d.file[1]), storage_path: d.path, mime: 'video/mp4', offset_ms: 0, is_test: true, created_at: new Date().toISOString(), drive_file_id: 'seed' }));
    if (!rows.length) return bad('沒有可以寫入的影片');
    await rest('xmas_clips?on_conflict=participant_id,line_no,is_test', { method: 'POST', prefer: 'resolution=merge-duplicates', body: rows });
    return ok({ added: rows.length });
  }
  const list = FILES.filter(f => byLetter[f[0]]);
  if (!list.length) return bad('名單裡找不到 測試A 到 E');
  const uploads = await Promise.all(list.map(async f => {
    const path = `test/seed/${byLetter[f[0]]}/${f[1]}.mp4`;
    return { file: f, path, uploadUrl: await signedUpload(path) };
  }));
  return ok({ uploads });
}
