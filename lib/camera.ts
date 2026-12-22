import 'server-only';
import { rest, enc, signedUrls } from './db';
import { EVENT_DATE } from './config';
import { getSettings, today, type Participant } from './state';
import { getLive, type Phase } from './live';
import { labOn } from './lab';

/** 每人一捲 16 張 */
export const ROLL = 16;
/** 報到後到拆完禮物都能拍；主辦按「結束」就收捲沖洗 */
export const SHOOT_PHASES: Phase[] = ['checkin', 'draw', 'auction', 'settled', 'endgame', 'unwrap'];

export type Photo = {
  id: string; participant_id: string; shot_no: number; storage_path: string; uploaded: boolean;
  facing: string | null; flash: boolean; is_test: boolean; drive_file_id: string | null; taken_at: string;
};

/** 相機分頁要不要出現、還能不能拍 */
export async function cameraState(p: Participant | null) {
  const s = await getSettings();
  const t = today(s, p);
  const eventDay = t.date >= EVENT_DATE;
  const live = await getLive();
  // 測試底片：全站模擬日期，或主辦自己開的 /lab 測試模式
  const lab = await labOn(p, live.phase);
  const test = !!s.sim_date || lab;
  const base = { eventDay, test, lab, roll: ROLL, phase: null as Phase | null, checkedIn: false, visible: false, canShoot: false, developed: false, used: 0, left: ROLL };
  if (!p || p.kind !== 'player' || (!eventDay && !test)) return base;
  const [seat, shots] = await Promise.all([
    rest<{ checked_in_at: string | null }[]>(`xmas_seats?participant_id=eq.${enc(p.id)}&select=checked_in_at`),
    rest<{ shot_no: number }[]>(`xmas_photos?participant_id=eq.${enc(p.id)}&is_test=eq.${test}&select=shot_no`),
  ]);
  const checkedIn = !!seat[0]?.checked_in_at;
  const used = shots.length;
  const open = SHOOT_PHASES.includes(live.phase);
  // 測試模式（後台開了模擬日期）：不用報到、不看當晚流程，隨時能拍，拍完馬上看成像
  if (test) return { ...base, phase: live.phase, checkedIn, used, left: Math.max(0, ROLL - used), visible: true, canShoot: used < ROLL, developed: false };
  return {
    ...base, phase: live.phase, checkedIn, used, left: Math.max(0, ROLL - used),
    visible: checkedIn && (open || live.phase === 'done'),
    canShoot: checkedIn && open && used < ROLL,
    developed: live.phase === 'done',
  };
}
export type CameraState = Awaited<ReturnType<typeof cameraState>>;

/**
 * 回憶頁：主辦按「結束」沖洗後大家都能看；測試模式（模擬日期）與主辦隨時能預覽。
 * 只讀照片，不改任何資料。
 */
export async function memoriesFor(p: Participant | null, admin: boolean) {
  const s = await getSettings();
  const live = await getLive();
  const lab = await labOn(p, live.phase);
  const test = !!s.sim_date || lab;
  const open = admin || test || live.phase === 'done';
  if (!open || (!p && !admin)) return { open: false as const, test, lab, photos: [] as { id: string; url: string; mine: boolean; at: string }[] };
  const rows = await rest<{ id: string; participant_id: string; storage_path: string; taken_at: string }[]>(
    `xmas_photos?is_test=eq.${test}&uploaded=eq.true&select=id,participant_id,storage_path,taken_at&order=taken_at.asc`);
  const urls = await signedUrls(rows.map(r => r.storage_path), 3600 * 6);
  return {
    open: true as const, test, lab,
    photos: rows.filter(r => urls[r.storage_path]).map(r => ({ id: r.id, url: urls[r.storage_path], mine: !!p && r.participant_id === p.id, at: r.taken_at })),
  };
}
