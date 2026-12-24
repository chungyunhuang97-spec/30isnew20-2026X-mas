import { signedUrls } from '@/lib/db';
import { CUTS, FILM_FONTS, RATIOS, ratioOf } from '@/lib/filmEdit';
import { ok, bad, body } from '@/lib/http';
import { FONT_ASK, me, getSettings, setSetting, filmPreview, filmState } from '@/lib/state';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 一個人最多同時等幾支換字體 */
const MAX_ASKS = 2;

/**
 * 大家看的合唱影片。大合唱交出去之後才給；?brief 只問目前到哪一步。total 是全部傳完會有幾支。
 * 大合唱交出去之前，主辦自己的帳號可以先試看（preview）。
 * main 是主辦選的字體，其他是朋友請筆電換過字體的；asks 是還在等的，照先後排。
 */
export async function GET(req: Request) {
  const p = await me(); if (!p) return bad('未登入', 401);
  const s = await getSettings(), preview = await filmPreview(s, p), state = preview ? 'ready' : await filmState(s), total = CUTS.length * RATIOS.length;
  if (state !== 'ready' || new URL(req.url).searchParams.has('brief')) return ok({ state, films: [], total, fonts: [], asks: [], desk: 'off' });
  const list = CUTS.flatMap(c => RATIOS.flatMap(r => {
    const id = `${c.id}-${r.id}`, main = s.films?.[id]; if (!main || (!main.final && !preview)) return [];
    const more = FILM_FONTS.flatMap(f => { const x = s.fontFilms[`${id}-${f.id}`]; return x && f.id !== main.font && x.base === main.base ? [x] : []; });
    return [main, ...more].map(f => ({ cut: c.id as string, label: c.label as string, ratio: r.id as string, font: f.font, main: f === main, path: f.path, poster: f.poster }));
  }));
  // 各版型還沒傳上來，但主辦有存一支完整影片：先給那支
  const alone = !preview && !list.length && !!s.film_path;
  if (alone) list.push({ cut: 'film', label: '完整影片', ratio: ratioOf(s.film_ratio).id, font: '', main: true, path: s.film_path!, poster: '' });
  const u = await signedUrls(list.flatMap(f => [f.path, f.poster]).filter(Boolean), 3600 * 6);
  const d = s.filmDesk;
  return ok({
    state, preview, total: alone ? 1 : total, films: list.filter(f => u[f.path]).map(f => ({ ...f, url: u[f.path], poster: u[f.poster] || null })),
    fonts: alone ? [] : FILM_FONTS.map(f => ({ id: f.id, label: f.label, family: f.family, style: f.style, weight: f.weight })),
    asks: Object.entries(s.fontAsks).sort((a, b) => a[1].at - b[1].at).map(([id]) => id),
    desk: !d || Date.now() - d.at > 90_000 ? 'off' : d.hold ? 'hold' : 'on',
  });
}

/** 選一個還沒剪過的字體，排隊等主辦的筆電剪 */
export async function POST(req: Request) {
  const p = await me(); if (!p) return bad('未登入', 401);
  const b = await body<{ cut?: string; ratio?: string; font?: string }>(req), s = await getSettings();
  const id = `${b.cut}-${b.ratio}`, main = s.films?.[id], font = FILM_FONTS.find(f => f.id === b.font);
  const open = await filmPreview(s, p) || (main?.final && await filmState(s) === 'ready');
  if (!main || !font || !open) return bad('這支現在不能換字體');
  const ask = `${id}-${font.id}`;
  if (main.font === font.id || s.fontFilms[ask]?.base === main.base || s.fontAsks[ask]) return ok();
  if (Object.values(s.fontAsks).filter(a => a.by === p.id).length >= MAX_ASKS) return bad(`你已經有 ${MAX_ASKS} 支在等，剪好再選下一支`);
  await setSetting(`${FONT_ASK}${ask}`, { by: p.id, at: Date.now() });
  return ok();
}
