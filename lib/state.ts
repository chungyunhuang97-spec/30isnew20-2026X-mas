import 'server-only';
import { cache } from 'react';
import { rest, enc } from './db';
import { DAILY_LINES, FINAL_LINE, SCHEDULE, EVENT_DATE } from './config';
import { taipeiDate, lineForDate, daysBetween, taipeiHour } from './time';
/** 當天幾點起 LIVE 分頁可以先進去看說明 */
const LIVE_OPEN_HOUR = 12;
import { getSession } from './session';

export type Participant = {
  id: string; kind: 'player' | 'guest'; name: string; line_user_id: string | null;
  line_name: string | null; avatar_url: string | null; sort: number; created_at: string; last_seen_at: string | null;
};
export type Card = { participant_id: string; kw1: string; kw2: string; kw3: string; kw4: string; line: string; updated_at: string };
export type Clip = { id: string; participant_id: string; line_no: number; storage_path: string; mime: string | null; is_test: boolean; created_at: string; offset_ms?: number };
/** 分享給大家的一支成片（某個版型的某個尺寸，已套濾鏡）。tag 是內容加濾鏡的指紋，後台用來判斷要不要重傳；
 *  base 是不算字體的指紋，朋友選字體剪出來的那支要跟主辦傳的同一個 base 才算數。
 *  final 是有沒有剪進大合唱：沒有的是主辦先傳來自己試看的，朋友永遠看不到 */
export type SharedFilm = { path: string; poster: string; tag: string; base: string; font: string; look: string; at: number; final: boolean };
/** 朋友在手機上選的字體，等主辦的筆電剪 */
export type FontAsk = { by: string; at: number };
export type Settings = {
  card_lock_at: string; card_locked_manual: boolean | null; manual_login: boolean; sim_date: string | null; star_lit: boolean; film_path: string | null; film_raw_path: string | null; film_font: string | null; film_fonts: Record<string, string> | null; film_look: string | null; film_ratio: string | null; films: Record<string, SharedFilm> | null; fontFilms: Record<string, SharedFilm>; fontAsks: Record<string, FontAsk>; filmDesk: { at: number; hold: boolean } | null; max_people: number;
};

export const FONT_FILM = 'fontfilm:', FONT_ASK = 'fontask:';
export const getSettings = cache(async function getSettings(): Promise<Settings> {
  const rows = await rest<{ key: string; value: unknown }[]>('xmas_settings?select=key,value');
  const m = Object.fromEntries(rows.map(r => [r.key, r.value]));
  // 每支各存一筆，好幾支手機同時選字體才不會互相蓋掉。id 是「版型-尺寸-字體」
  const under = <T,>(p: string) => Object.fromEntries(rows.filter(r => r.key.startsWith(p)).map(r => [r.key.slice(p.length), r.value as T]));
  return {
    fontFilms: under<SharedFilm>(FONT_FILM), fontAsks: under<FontAsk>(FONT_ASK),
    filmDesk: (m.filmDesk as Settings['filmDesk']) ?? null,
    card_lock_at: (m.card_lock_at as string) || '2026-12-24T23:59:00+08:00',
    card_locked_manual: (m.card_locked_manual as boolean | null) ?? null,
    manual_login: !!m.manual_login,
    sim_date: (m.sim_date as string | null) ?? null,
    star_lit: !!m.star_lit,
    film_path: (m.film_path as string | null) ?? null,
    film_raw_path: (m.film_raw_path as string | null) ?? null,
    film_font: (m.film_font as string | null) ?? null,
    film_fonts: (m.film_fonts as Record<string, string> | null) ?? null,
    film_ratio: (m.film_ratio as string | null) ?? null,
    films: (m.films as Record<string, SharedFilm> | null) ?? null,
    film_look: (m.film_look as string | null) ?? null,
    max_people: Number(m.max_people) > 0 ? Number(m.max_people) : 15,
  };
});
export async function setSetting(key: keyof Settings | `fontfilm:${string}` | `fontask:${string}`, value: unknown) {
  // value 欄位不允許空值：要「清掉」就刪除那筆，讀取時會回到預設值（例如關閉模擬日期、小卡鎖定改回自動）
  if (value === null || value === undefined) { await rest(`xmas_settings?key=eq.${enc(key)}`, { method: 'DELETE' }); return; }
  await rest(`xmas_settings?on_conflict=key`, {
    method: 'POST', body: { key, value, updated_at: new Date().toISOString() },
    prefer: 'resolution=merge-duplicates',
  });
}

/** 刪掉已產生的完整影片和試濾鏡用的不調色版（檔案和記錄都刪）。影片素材被清掉時要一起刪，不然會留著舊的成片。
 *  keepShared：留著分享給大家挑的各版型 */
export async function clearFilm(keepShared = false) {
  const s = await getSettings();
  const paths = [s.film_path, s.film_raw_path, ...(keepShared ? [] : [...Object.values(s.films || {}), ...Object.values(s.fontFilms)]).flatMap(f => [f.path, f.poster])].filter(Boolean) as string[];
  if (paths.length) { const { removeObjects } = await import('./db'); await removeObjects(paths).catch(() => {}); }
  await setSetting('film_path', null);
  await setSetting('film_raw_path', null);
  if (keepShared) return;
  await setSetting('films', null);
  for (const p of [FONT_FILM, FONT_ASK]) await rest(`xmas_settings?key=like.${enc(p + '*')}`, { method: 'DELETE' });
}

export type FilmState = 'none' | 'cutting' | 'ready';
/** 大家看不看得到合唱影片：現場大合唱（最後一句）交出去才出現；成片還沒傳上來時是 cutting */
export async function filmState(s: Settings): Promise<FilmState> {
  const t = today(s);
  if (t.date < EVENT_DATE) return 'none';
  const last = await rest<{ id: string }[]>(`xmas_clips?line_no=eq.${FINAL_LINE}&is_test=eq.${t.simulated}&select=id&limit=1`);
  if (!last.length) return 'none';
  return s.film_path || hasFinalFilms(s) ? 'ready' : 'cutting';
}
/** 有沒有傳過剪進大合唱的版型 */
const hasFinalFilms = (s: Settings) => Object.values(s.films || {}).some(f => f.final);
/** 主辦試看：大合唱交出去之前，傳上來的版型只有主辦自己的帳號看得到 */
export async function filmPreview(s: Settings, p: Participant | null) {
  return isFinalRecorder(p) && Object.keys(s.films || {}).length > 0 && await filmState(s) === 'none';
}

export function cardLocked(s: Settings, now = Date.now()): boolean {
  if (s.card_locked_manual !== null) return s.card_locked_manual;
  return now >= Date.parse(s.card_lock_at);
}

/** 12/25 最後一句（現場全員合唱）只有主辦的帳號能錄。名單上主辦叫「崇耘」，舊名「Joe」也認 */
export const FINAL_RECORDERS = ['崇耘', 'joe'];
/** 能錄合唱、設定小人：交換者，或用 LINE 登入的來賓（暱稱進場的備案來賓不行，認不出是誰） */
export const canJoin = (p?: { kind: string; line_user_id: string | null } | null) => !!p && (p.kind === 'player' || !!p.line_user_id);

export const isFinalRecorder = (p?: { kind: string; name: string } | null) => !!p && p.kind === 'player' && FINAL_RECORDERS.includes(p.name.trim().toLowerCase());

export function today(s: Settings, p?: { kind: string; name: string } | null) {
  const date = s.sim_date || taipeiDate();
  const line = lineForDate(date);
  return {
    date, line, simulated: !!s.sim_date,
    canRecord: line !== null && (line <= DAILY_LINES || (line === FINAL_LINE && isFinalRecorder(p))),
    daysToEvent: daysBetween(date, EVENT_DATE),
    beforeStart: date < SCHEDULE[0].date,
  };
}

/** 還能補錄的句子：前幾天各自錄的那幾句裡漏掉的。還沒到的不行；12/25 完整影片存好、或過了 12/25 就關閉。
 *  日期跟著 today()，所以模擬日期時補的一樣存成測試影片 */
export function makeupLines(s: Settings, done: Set<number>): number[] {
  const { date } = today(s);
  if (date > EVENT_DATE || (date === EVENT_DATE && (s.film_path || hasFinalFilms(s)))) return [];
  return SCHEDULE.filter(d => d.line <= DAILY_LINES && d.date < date && !done.has(d.line)).map(d => d.line);
}

/** 這個人現在能不能錄第 lineNo 句：今天那句（可重錄），或之前漏掉的 */
export async function canRecordLine(s: Settings, p: Participant, lineNo?: number): Promise<boolean> {
  const t = today(s, p);
  if (!lineNo) return false;
  if (t.canRecord && t.line === lineNo) return true;
  const had = await rest<Pick<Clip, 'line_no'>[]>(`xmas_clips?participant_id=eq.${enc(p.id)}&is_test=eq.${t.simulated}&select=line_no`);
  return makeupLines(s, new Set(had.map(c => c.line_no))).includes(lineNo);
}

/** 當晚功能（LIVE 分頁、首頁 Live now）要「日期到 12/25（含模擬日期）」而且主辦已開放報到才出現。
 *  只看 phase 的話，之前測試跑完的流程會讓模擬錄影期間時前台也顯示交換完禮物。 */
export function liveOpenFor(phase: string, s: Settings, p?: { kind: string; name: string } | null) {
  // 12/25 中午 12 點起就能進 LIVE 先看玩法說明；主辦開場（報到）前停在開場前頁
  return today(s, p).date >= EVENT_DATE && (phase !== 'pre' || taipeiHour() >= LIVE_OPEN_HOUR);
}

export async function getParticipant(id: string): Promise<Participant | null> {
  const r = await rest<Participant[]>(`xmas_participants?id=eq.${enc(id)}&select=*`);
  return r[0] || null;
}
/** 總人數（交換者＋來賓）是否已到後台設的上限 */
export async function peopleFull(): Promise<boolean> {
  const [s, all] = await Promise.all([getSettings(), rest<{ id: string }[]>('xmas_participants?select=id')]);
  return all.length >= s.max_people;
}
export const FULL_MSG = '今晚的名額已經滿了，請跟 Joe 說一聲';

export async function players(): Promise<Participant[]> {
  return rest<Participant[]>('xmas_participants?kind=eq.player&select=*&order=sort.asc,created_at.asc');
}

/** 目前登入者（交換者或來賓）。沒登入回 null */
export const me = cache(async function me(): Promise<Participant | null> {
  const s = await getSession();
  if (!s || s.role === 'admin') return null;
  const p = await getParticipant(s.pid);
  if (p && (!p.last_seen_at || Date.now() - Date.parse(p.last_seen_at) > 5 * 60_000))
    rest(`xmas_participants?id=eq.${enc(p.id)}`, { method: 'PATCH', body: { last_seen_at: new Date().toISOString() } }).catch(() => {});
  return p;
});

/** 聖誕樹狀態：days 對應 12/22–12/24 每人錄的那幾天，看「這個人」那天有沒有錄；沒登入時看那天有沒有人錄。星星 12/25 亮 */
export async function treeState(s: Settings, viewerId?: string | null) {
  const useTest = !!s.sim_date;
  const q = viewerId
    ? `xmas_clips?select=line_no&participant_id=eq.${enc(viewerId)}&is_test=eq.${useTest}&line_no=lte.${DAILY_LINES}`
    : `xmas_clips?select=line_no&is_test=eq.${useTest}&line_no=lte.${DAILY_LINES}`;
  const clips = await rest<Pick<Clip, 'line_no'>[]>(q);
  const have = new Set(clips.map(c => c.line_no));
  const days = Array.from({ length: DAILY_LINES }, (_, i) => have.has(i + 1));
  return { lit: days.filter(Boolean).length, total: DAILY_LINES, star: s.star_lit, days, players: 0 };
}
