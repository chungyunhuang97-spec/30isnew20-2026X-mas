import { after } from 'next/server';
import { removeObjects, signedUpload } from '@/lib/db';
import { CUTS, FILM_FONTS, RATIOS } from '@/lib/filmEdit';
import { uploadFromStorage } from '@/lib/gdrive';
import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { FONT_ASK, FONT_FILM, getSettings, setSetting, type SharedFilm } from '@/lib/state';
export const runtime = 'nodejs';
export const maxDuration = 60;

/** 朋友換字體的版本最多留幾支，儲存空間有限，超過就刪最舊的（再選一次會重剪） */
const KEEP_FONTS = 24;
const TAG = /^[0-9a-f]{16}$/;

/**
 * 分享給大家的成片：每個版型、每個尺寸各一支，朋友在 /film 自己挑，也能選字體請筆電重剪。
 * GET 看哪些傳過了；GET ?desk=on|hold 是筆電回報還開著，並拿等著換字體的清單。
 * POST {cut, ratio, font, ask?} 拿上傳網址；多帶 path 等資料就是記下來；{drop} 取消一個換字體。
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const s = await getSettings(), films = s.films || {}, desk = new URL(req.url).searchParams.get('desk');
  if (!desk) return ok({ tags: Object.fromEntries(Object.entries(films).map(([id, f]) => [id, f.tag])) });
  const hold = desk === 'hold';
  if (!s.filmDesk || s.filmDesk.hold !== hold || Date.now() - s.filmDesk.at > 20_000) await setSetting('filmDesk', { at: Date.now(), hold });
  const asks = Object.entries(s.fontAsks).sort((a, b) => a[1].at - b[1].at).flatMap(([id]) => {
    const [cut, ratio, font] = id.split('-'), f = films[`${cut}-${ratio}`];
    return f ? [{ id, cut, ratio, font, look: f.look, base: f.base }] : [];
  });
  return ok({ asks });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ cut?: string; ratio?: string; font?: string; look?: string; path?: string; poster?: string; tag?: string; base?: string; final?: boolean; ask?: boolean; drop?: boolean }>(req);
  const cut = CUTS.find(c => c.id === b.cut), ratio = RATIOS.find(r => r.id === b.ratio), font = FILM_FONTS.find(f => f.id === b.font);
  if (!cut || !ratio || !font) return bad('版型、尺寸或字體不對');
  const id = `${cut.id}-${ratio.id}`, askId = `${id}-${font.id}`, prefix = b.ask ? `film/font-${askId}-` : `film/share-${id}-`;
  if (b.drop) { await setSetting(`${FONT_ASK}${askId}`, null); return ok(); }
  if (!b.path) {
    const path = `${prefix}${Date.now()}.mp4`, poster = path.replace('.mp4', '.jpg');
    const [videoUrl, posterUrl] = await Promise.all([signedUpload(path), signedUpload(poster)]);
    return ok({ path, poster, videoUrl, posterUrl });
  }
  if (!b.path.startsWith(prefix) || !/^\d+\.mp4$/.test(b.path.slice(prefix.length)) || b.poster !== b.path.replace('.mp4', '.jpg')) return bad('路徑不對');
  if (!TAG.test(b.tag || '') || !TAG.test(b.base || '') || !/^[a-z]{2,16}$/.test(b.look || '')) return bad('資料不對');
  const film: SharedFilm = { path: b.path, poster: b.poster, tag: b.tag!, base: b.base!, font: font.id, look: b.look!, at: Date.now(), final: !!b.final };
  const s = await getSettings(), gone: SharedFilm[] = [];
  const dropFont = async (k: string) => { gone.push(s.fontFilms[k]); await setSetting(`${FONT_FILM}${k}`, null); };
  if (b.ask) {
    if (s.fontFilms[askId]) gone.push(s.fontFilms[askId]);
    await setSetting(`${FONT_FILM}${askId}`, film);
    await setSetting(`${FONT_ASK}${askId}`, null);
    const rest = Object.entries(s.fontFilms).filter(([k]) => k !== askId).sort((x, y) => y[1].at - x[1].at);
    for (const [k] of rest.slice(KEEP_FONTS - 1)) await dropFont(k);
  } else {
    const films = s.films || {};
    await setSetting('films', { ...films, [id]: film });
    if (films[id]) gone.push(films[id]);
    // 素材或濾鏡換過，朋友之前換字體剪的那幾支就過期了
    for (const [k, f] of Object.entries(s.fontFilms)) if (k.startsWith(`${id}-`) && f.base !== film.base) await dropFont(k);
    const stamp = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/[/:\s]/g, '');
    if (film.final) after(() => uploadFromStorage(film.path, `合唱 ${cut.label} ${ratio.id} ${stamp}.mp4`).catch(e => console.error('drive', e)));
  }
  await removeObjects(gone.filter(f => f.path !== film.path).flatMap(f => [f.path, f.poster])).catch(() => { });
  return ok();
}
