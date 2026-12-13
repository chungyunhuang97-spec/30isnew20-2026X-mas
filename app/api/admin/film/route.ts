import { after } from 'next/server';
import { signedUpload, signedUrls } from '@/lib/db';
import { uploadFromStorage } from '@/lib/gdrive';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings, setSetting, clearFilm } from '@/lib/state';
export const runtime = 'nodejs';

/** 自動剪好的完整影片：GET 拿最新一支，POST {mime} 拿上傳網址，POST {path} 記成最新一支 */
export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const s = await getSettings();
  if (!s.film_path) return ok({ url: null, font: s.film_font, look: s.film_look });
  const u = await signedUrls([s.film_path], 3600 * 6);
  return ok({ url: u[s.film_path] || null, path: s.film_path, font: s.film_font, look: s.film_look });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ mime?: string; path?: string; font?: string; look?: string }>(req);
  if (b.look) {
    if (!/^[a-z]{2,16}$/.test(b.look)) return bad('濾鏡不對');
    await setSetting('film_look', b.look);
    return ok();
  }
  if (b.font) {
    if (!/^[a-z]{2,16}$/.test(b.font)) return bad('字體不對');
    await setSetting('film_font', b.font);
    return ok();
  }
  if (b.path) {
    if (!/^film\/[\w-]+\.(mp4|webm)$/.test(b.path)) return bad('路徑不對');
    await setSetting('film_path', b.path);
    const stamp = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/[/:\s]/g, '');
    after(() => uploadFromStorage(b.path!, `完整合唱 ${stamp}.${b.path!.split('.').pop()}`).catch(e => console.error('drive', e)));
    const u = await signedUrls([b.path], 3600 * 6);
    return ok({ url: u[b.path] || null });
  }
  const base = (b.mime || '').split(';')[0];
  const ext = base === 'video/mp4' ? 'mp4' : base === 'video/webm' ? 'webm' : null;
  if (!ext) return bad('不支援的影片格式');
  const path = `film/chorus-${Date.now()}.${ext}`;
  return ok({ uploadUrl: await signedUpload(path), path, contentType: base });
}

/** 刪掉目前的完整影片 */
export async function DELETE() {
  if (!(await isAdmin())) return bad('未登入', 401);
  await clearFilm();
  return ok();
}
