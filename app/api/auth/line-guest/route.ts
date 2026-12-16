import { rest, enc } from '@/lib/db';
import { ok, bad, clean } from '@/lib/http';
import { getPending, clearPending, setSession } from '@/lib/session';
import { peopleFull, FULL_MSG, type Participant } from '@/lib/state';

export const runtime = 'nodejs';

/** LINE 登入後選「我是來賓」：用 LINE 名稱建立來賓，之後自動帶入 */
export async function POST() {
  const pending = await getPending();
  if (!pending) return bad('請先用 LINE 登入', 401);
  const found = await rest<Participant[]>(`xmas_participants?line_user_id=eq.${enc(pending.sub)}&select=*`);
  let p = found[0];
  if (!p) {
    if (await peopleFull()) return bad(FULL_MSG, 403);
    const name = clean(pending.name, 16) || '來賓';
    [p] = await rest<Participant[]>('xmas_participants', {
      method: 'POST', prefer: 'return=representation',
      body: { kind: 'guest', name, line_user_id: pending.sub, line_name: pending.name || null, avatar_url: pending.picture || null, last_seen_at: new Date().toISOString() },
    });
  }
  await clearPending();
  await setSession({ role: p.kind, pid: p.id });
  return ok({ next: '/home' });
}
