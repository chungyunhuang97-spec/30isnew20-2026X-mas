import { after } from 'next/server';
import { signedUpload, signedUrls } from '@/lib/db';
import { uploadFromStorage } from '@/lib/gdrive';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings, setSetting, clearFilm } from '@/lib/state';
export const runtime = 'nodejs';

/**
 * 完整影片分兩支：raw 是不調色版（後台試濾鏡用，不給大家看），film_path 是套好濾鏡、大家看到的那支。
 * GET 拿兩支；POST {mime, raw?} 拿上傳網址；POST {path, raw?, look?} 記下來。
 */
export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const s = await getSettings();
  const paths = [s.film_path, s.film_raw_path].filter(Boolean) as string[];
  const u = paths.length ? await signedUrls(paths, 3600 * 6) : {};
  return ok({ url: s.film_path ? u[s.film_path] || null : null, raw: s.film_raw_path ? u[s.film_raw_path] || null : null, path: s.film_path, font: s.film_font, look: s.film_look, ratio: s.film_ratio, rawMeta: s.film_raw_meta });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ mime?: string; path?: string; font?: string; look?: string; raw?: boolean; ratio?: string; meta?: string }>(req);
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
    await setSetting('film_font', b.font);
    return ok();
  }
  if (b.path) {
    if (!/^film\/[\w-]+\.(mp4|webm)$/.test(b.path)) return bad('路徑不對');
    const s = await getSettings();
    const old = b.raw ? s.film_raw_path : s.film_path;
    if (old && old !== b.path) { const { removeObjects } = await import('@/lib/db'); await removeObjects([old]).catch(() => {}); }
    if (b.raw) {
      await setSetting('film_raw_path', b.path);
      if (b.meta && /^[a-z]{2,16}\|(16x9|9x16)$/.test(b.meta)) await setSetting('film_raw_meta', b.meta);
      const u = await signedUrls([b.path], 3600 * 6);
      return ok({ url: u[b.path] || null });
    }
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
  const path = `film/${b.raw ? 'raw' : 'chorus'}-${Date.now()}.${ext}`;
  return ok({ uploadUrl: await signedUpload(path), path, contentType: base });
}

/** 刪掉目前的完整影片 */
export async function DELETE() {
  if (!(await isAdmin())) return bad('未登入', 401);
  await clearFilm();
  return ok();
}
