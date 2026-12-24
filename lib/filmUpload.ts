import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';

/** 手機上選版型用的小封面：第一句唱到 Christmas、全員都在的那格 */
async function posterOf(film: Blob): Promise<Blob> {
  const track = await new Input({ source: new BlobSource(film), formats: ALL_FORMATS }).getPrimaryVideoTrack();
  const f = track && await new CanvasSink(track, { width: 480 }).getCanvas(2.4);
  if (!f) throw new Error('封面做不出來，請再按一次');
  const c = document.createElement('canvas'); c.width = f.canvas.width; c.height = f.canvas.height; c.getContext('2d')!.drawImage(f.canvas, 0, 0);
  return new Promise((yes, no) => c.toBlob(b => b ? yes(b) : no(new Error('封面做不出來，請再按一次')), 'image/jpeg', .8));
}

export async function postFilms(body: object) {
  const r = await fetch('/api/admin/films', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
}
/** 現場網路不穩，斷掉時多試兩次 */
async function put(url: string, blob: Blob, type: string) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'true' }, body: blob }).catch(() => null);
    if (r?.ok) return;
    if (i === 2) throw new Error('上傳中斷了，再按一次會從沒傳完的那支接著傳');
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
}

export type FilmMeta = { cut: string; ratio: string; font: string; look: string; tag: string; base: string; final?: boolean; ask?: boolean };
/** 傳一支套好濾鏡的成片和封面，記下來之後朋友的手機就看得到。ask 是朋友選字體剪的那種 */
export async function uploadFilm(film: Blob, meta: FilmMeta) {
  const poster = await posterOf(film), j = await postFilms({ cut: meta.cut, ratio: meta.ratio, font: meta.font, ask: meta.ask });
  await Promise.all([put(j.videoUrl, film, 'video/mp4'), put(j.posterUrl, poster, 'image/jpeg')]);
  await postFilms({ ...meta, path: j.path, poster: j.poster });
}

/** 這台電腦傳過片，就由它負責幫朋友換字體 */
export const DESK_KEY = 'xmas-film-desk';
/** 傳片和換字體都很吃顯示卡，同一台電腦一次只做一件（開了兩個後台分頁也一樣） */
export const FILM_LOCK = 'xmas-film';
