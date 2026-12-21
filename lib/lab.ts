import 'server-only';
import { cookies } from 'next/headers';
import { isFinalRecorder, type Participant } from './state';
import type { Phase } from './live';

/**
 * 主辦個人測試模式（/lab）：只有主辦自己的帳號、在自己的手機上，
 * 相機與回憶頁改用測試底片（is_test=true），不影響其他人，也不用開全站的模擬日期。
 * 當晚主辦一開始報到（phase 不是 pre）就自動失效，避免真的拍照時還在測試底片上。
 */
export const LAB_COOKIE = 'xlab';
export const LAB_HOURS = 12;

export const canLab = (p: Participant | null) => isFinalRecorder(p);

export async function labCookie() {
  return (await cookies()).get(LAB_COOKIE)?.value === '1';
}

export async function labOn(p: Participant | null, phase: Phase) {
  return canLab(p) && phase === 'pre' && await labCookie();
}
