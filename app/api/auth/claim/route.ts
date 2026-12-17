import { rest, enc } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { getPending, clearPending, setSession } from '@/lib/session';
import { getParticipant, getSettings } from '@/lib/state';

export const runtime = 'nodejs';

/** 第一次 LINE 登入：對應主辦建好的名字。沒有 LINE 時的手動選名字也走這裡 */
export async function POST(req: Request) {
  const { participantId } = await body<{ participantId?: string }>(req);
  if (!participantId) return bad('請選一個名字');
  const p = await getParticipant(participantId);
  if (!p || p.kind !== 'player') return bad('找不到這個名字');
  const pending = await getPending();

  if (pending) {
    if (p.line_user_id && p.line_user_id !== pending.sub) return bad('這個名字已經被另一個 LINE 帳號綁定，請找主辦處理');
    await rest(`xmas_participants?id=eq.${enc(p.id)}`, {
      method: 'PATCH',
      body: { line_user_id: pending.sub, line_name: pending.name || null, avatar_url: pending.picture || null, last_seen_at: new Date().toISOString() },
    });
    await clearPending();
    await setSession({ role: 'player', pid: p.id });
    return ok({ next: '/home' });
  }

  // 備案：手動選名字。只有主辦在後台打開「手動登入」時才能用，平常一律走 LINE
  const s = await getSettings();
  if (!s.manual_login) return bad('請用 LINE 登入', 403);
  await setSession({ role: 'player', pid: p.id });
  return ok({ next: '/home' });
}
