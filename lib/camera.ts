import 'server-only';
import { rest, enc } from './db';
import { EVENT_DATE } from './config';
import { getSettings, today, type Participant } from './state';
import { getLive, type Phase } from './live';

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
  const test = !!s.sim_date;
  const base = { eventDay, test, roll: ROLL, phase: null as Phase | null, checkedIn: false, visible: false, canShoot: false, developed: false, used: 0, left: ROLL };
  if (!p || p.kind !== 'player' || (!eventDay && !test)) return base;
  const [live, seat, shots] = await Promise.all([
    getLive(),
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
