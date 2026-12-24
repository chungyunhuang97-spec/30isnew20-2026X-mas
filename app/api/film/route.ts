import { signedUrls } from '@/lib/db';
import { CUTS, RATIOS, ratioOf } from '@/lib/filmEdit';
import { ok, bad } from '@/lib/http';
import { me, getSettings, filmState } from '@/lib/state';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 大家看的合唱影片。大合唱交出去之後才給；?brief 只問目前到哪一步。total 是全部傳完會有幾支 */
export async function GET(req: Request) {
  if (!(await me())) return bad('未登入', 401);
  const s = await getSettings(), state = await filmState(s), total = CUTS.length * RATIOS.length;
  if (state !== 'ready' || new URL(req.url).searchParams.has('brief')) return ok({ state, films: [], total });
  const list = CUTS.flatMap(c => RATIOS.flatMap(r => { const f = s.films?.[`${c.id}-${r.id}`]; return f ? [{ cut: c.id as string, label: c.label as string, ratio: r.id as string, path: f.path, poster: f.poster }] : []; }));
  // 各版型還沒傳上來，但主辦有存一支完整影片：先給那支
  if (!list.length && s.film_path) list.push({ cut: 'film', label: '完整影片', ratio: ratioOf(s.film_ratio).id, path: s.film_path, poster: '' });
  const u = await signedUrls(list.flatMap(f => [f.path, f.poster]).filter(Boolean), 3600 * 6);
  return ok({ state, total: s.films ? total : list.length, films: list.filter(f => u[f.path]).map(f => ({ ...f, url: u[f.path], poster: u[f.poster] || null })) });
}
