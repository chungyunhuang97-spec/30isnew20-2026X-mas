import { after } from 'next/server';
import { removeObjects, signedUpload } from '@/lib/db';
import { CUTS, RATIOS } from '@/lib/filmEdit';
import { uploadFromStorage } from '@/lib/gdrive';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings, setSetting } from '@/lib/state';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * 分享給大家的成片：每個版型、每個尺寸各一支，朋友在 /film 自己挑。
 * GET 看哪些傳過了；POST {cut, ratio} 拿影片和封面的上傳網址；POST {cut, ratio, path, poster, tag} 記下來。
 */
export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const { films } = await getSettings();
  return ok({ tags: Object.fromEntries(Object.entries(films || {}).map(([id, f]) => [id, f.tag])) });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ cut?: string; ratio?: string; path?: string; poster?: string; tag?: string }>(req);
  const cut = CUTS.find(c => c.id === b.cut), ratio = RATIOS.find(r => r.id === b.ratio);
  if (!cut || !ratio) return bad('版型或尺寸不對');
  const id = `${cut.id}-${ratio.id}`, base = `film/share-${id}-`;
  if (!b.path) {
    const path = `${base}${Date.now()}.mp4`, poster = path.replace('.mp4', '.jpg');
    const [videoUrl, posterUrl] = await Promise.all([signedUpload(path), signedUpload(poster)]);
    return ok({ path, poster, videoUrl, posterUrl });
  }
  if (!b.path.startsWith(base) || !/^\d+\.mp4$/.test(b.path.slice(base.length)) || b.poster !== b.path.replace('.mp4', '.jpg') || !/^[0-9a-f]{16}$/.test(b.tag || '')) return bad('路徑不對');
  const films = (await getSettings()).films || {}, old = films[id];
  await setSetting('films', { ...films, [id]: { path: b.path, poster: b.poster, tag: b.tag, at: Date.now() } });
  if (old && old.path !== b.path) await removeObjects([old.path, old.poster]).catch(() => { });
  const stamp = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/[/:\s]/g, '');
  after(() => uploadFromStorage(b.path!, `合唱 ${cut.label} ${ratio.id} ${stamp}.mp4`).catch(e => console.error('drive', e)));
  return ok();
}
