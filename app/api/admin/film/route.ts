import { after } from 'next/server';
import { signedUpload, signedUrls } from '@/lib/db';
import { uploadFromStorage } from '@/lib/gdrive';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings, setSetting, clearFilm } from '@/lib/state';
export const runtime = 'nodejs';

/**
 * 大家看到的完整影片。各版型的暫存版只存在主辦電腦的瀏覽器裡，不上傳。
 * GET 拿目前這支；POST {mime} 拿上傳網址；POST {path, look?} 記下來。
 */
export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const s = await getSettings();
  const u = s.film_path ? await signedUrls([s.film_path], 3600 * 6) : {};
  return ok({ url: s.film_path ? u[s.film_path] || null : null, font: s.film_font, fonts: s.film_fonts, look: s.film_look, ratio: s.film_ratio });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ mime?: string; path?: string; font?: string; cut?: string; look?: string; ratio?: string }>(req);
  if (b.ratio) {
    if (!['16x9', '9x16'].includes(b.ratio)) return bad('比例不對');
    await setSetting('film_ratio', b.ratio);
    return ok();
  }
  if (b.look && !b.path) {
    if (!/^[a-z]{2,16}$/.test(b.look)) return bad('濾鏡不對');
    await setSetting('film_look', b.look);
    return ok();
  }
  if (b.font) {
    if (!/^[a-z]{2,16}$/.test(b.font)) return bad('字體不對');
    if (!b.cut || !/^[a-z]{2,16}$/.test(b.cut)) return bad('版型不對');
    // 每個版型各自的字體。film_font 是以前全部共用的那個，留著當預設
    await setSetting('film_fonts', { ...(await getSettings()).film_fonts, [b.cut]: b.font });
    return ok();
  }
  if (b.path) {
    if (!/^film\/[\w-]+\.(mp4|webm)$/.test(b.path)) return bad('路徑不對');
    const s = await getSettings();
    const old = s.film_path;
    if (old && old !== b.path) { const { removeObjects } = await import('@/lib/db'); await removeObjects([old]).catch(() => {}); }
    if (b.look && /^[a-z]{2,16}$/.test(b.look)) await setSetting('film_look', b.look);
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
  await clearFilm(true);
  return ok();
}
