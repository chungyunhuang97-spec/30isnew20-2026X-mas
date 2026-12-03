import 'server-only';
import { cache } from 'react';
import { rest, enc } from './db';
import { DAILY_LINES, SCHEDULE, EVENT_DATE } from './config';
import { taipeiDate, lineForDate, daysBetween } from './time';
import { getSession } from './session';

export type Participant = {
  id: string; kind: 'player' | 'guest'; name: string; line_user_id: string | null;
  line_name: string | null; avatar_url: string | null; sort: number; created_at: string; last_seen_at: string | null;
};
export type Card = { participant_id: string; kw1: string; kw2: string; kw3: string; kw4: string; line: string; updated_at: string };
export type Clip = { id: string; participant_id: string; line_no: number; storage_path: string; mime: string | null; is_test: boolean; created_at: string };
export type Settings = {
  card_lock_at: string; card_locked_manual: boolean | null; manual_login: boolean; sim_date: string | null; star_lit: boolean;
};

export const getSettings = cache(async function getSettings(): Promise<Settings> {
  const rows = await rest<{ key: string; value: unknown }[]>('xmas_settings?select=key,value');
  const m = Object.fromEntries(rows.map(r => [r.key, r.value]));
  return {
    card_lock_at: (m.card_lock_at as string) || '2026-12-24T23:59:00+08:00',
    card_locked_manual: (m.card_locked_manual as boolean | null) ?? null,
    manual_login: !!m.manual_login,
    sim_date: (m.sim_date as string | null) ?? null,
    star_lit: !!m.star_lit,
  };
});
export async function setSetting(key: keyof Settings, value: unknown) {
  await rest(`xmas_settings?on_conflict=key`, {
    method: 'POST', body: { key, value, updated_at: new Date().toISOString() },
    prefer: 'resolution=merge-duplicates',
  });
}

export function cardLocked(s: Settings, now = Date.now()): boolean {
  if (s.card_locked_manual !== null) return s.card_locked_manual;
  return now >= Date.parse(s.card_lock_at);
}

export function today(s: Settings) {
  const date = s.sim_date || taipeiDate();
  const line = lineForDate(date);
  return {
    date, line, simulated: !!s.sim_date,
    canRecord: line !== null && line <= DAILY_LINES,
    daysToEvent: daysBetween(date, EVENT_DATE),
    beforeStart: date < SCHEDULE[0].date,
  };
}

export async function getParticipant(id: string): Promise<Participant | null> {
  const r = await rest<Participant[]>(`xmas_participants?id=eq.${enc(id)}&select=*`);
  return r[0] || null;
}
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

/** 聖誕樹狀態：每位交換者每天一段，共 人數 x 6 顆球 */
export async function treeState(s: Settings) {
  const [ps, clips] = await Promise.all([
    players(),
    rest<Pick<Clip, 'participant_id' | 'line_no' | 'is_test'>[]>('xmas_clips?select=participant_id,line_no,is_test&line_no=lte.6'),
  ]);
  const ids = new Set(ps.map(p => p.id));
  const useTest = !!s.sim_date;
  const lit = clips.filter(c => ids.has(c.participant_id) && (useTest || !c.is_test)).length;
  const total = Math.max(DAILY_LINES, ps.length * DAILY_LINES);
  return { lit: Math.min(lit, total), total, star: s.star_lit, players: ps.length };
}
