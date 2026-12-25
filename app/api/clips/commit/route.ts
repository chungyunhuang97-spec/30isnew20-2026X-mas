import { after } from 'next/server';
import { rest, enc, removeObjects } from '@/lib/db';
import { syncClip, removeFile } from '@/lib/gdrive';
import { ok, bad, body } from '@/lib/http';
import { me, canJoin, getSettings, today, canRecordLine, setSetting, type Clip } from '@/lib/state';
import { FINAL_LINE } from '@/lib/config';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const p = await me();
  if (!p) return bad('請先登入', 401);
  if (!canJoin(p)) return bad('請先用 LINE 登入才能錄合唱', 403);
  const { lineNo, path, mime, offset } = await body<{ lineNo?: number; path?: string; mime?: string; offset?: number }>(req);
  const s = await getSettings();
  const t = today(s, p);
  if (!await canRecordLine(s, p, lineNo)) return bad('這一句現在不能錄');
  const prefix = `${t.simulated ? 'test/' : ''}${p.id}/${lineNo}-`;
  if (!path || !path.startsWith(prefix)) return bad('路徑不正確');
  const isTest = t.simulated;
  const old = await rest<(Clip & { drive_file_id: string | null })[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&line_no=eq.${lineNo}&is_test=eq.${isTest}&select=*`);
  const [row] = await rest<Clip[]>('xmas_clips?on_conflict=participant_id,line_no,is_test', {
    method: 'POST', prefer: 'resolution=merge-duplicates,return=representation',
    body: { participant_id: p.id, line_no: lineNo, storage_path: path, mime: mime || null, offset_ms: Math.max(0, Math.min(5000, Math.round(Number(offset) || 0))), is_test: isTest, created_at: new Date().toISOString(), drive_file_id: null },
  });
  const stale = old.map(o => o.storage_path).filter(x => x !== path);
  await removeObjects(stale);
  // 正式的大合唱交出去，樹頂星星就自動亮。沒點成也不影響交影片，後台「設定」還能手動點
  if (lineNo === FINAL_LINE && !isTest) await setSetting('star_lit', true).catch(e => console.error('star', e));
  // 交出去之後在背景自動存到 Google 雲端，重錄就把雲端舊的換掉
  after(async () => {
    try {
      for (const o of old) if (o.drive_file_id) await removeFile(o.drive_file_id);
      if (row) await syncClip(row, p.name);
    } catch (e) { console.error('drive', e); }
  });
  return ok({ ok: true, replaced: old.length > 0 });
}
