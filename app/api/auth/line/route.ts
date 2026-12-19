import { LINE_CHANNEL_ID } from '@/lib/config';
import { rest, enc } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { setSession, setPending, setHandoffCookie } from '@/lib/session';
import { validHandoff } from '@/lib/handoff';
import type { Participant } from '@/lib/state';

export const runtime = 'nodejs';

/** LIFF 拿到的 ID token 交給 LINE 驗證（只需要 Channel ID，不需要 channel secret） */
export async function POST(req: Request) {
  const { idToken, handoff } = await body<{ idToken?: string; handoff?: string }>(req);
  if (!idToken) return bad('缺少 idToken');
  const res = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: LINE_CHANNEL_ID }),
  });
  if (!res.ok) {
    console.error('LINE verify failed', res.status, await res.text().catch(() => ''));
    return bad('LINE 驗證失敗，請重新登入', 401);
  }
  // 從主畫面 App 帶代碼過來登入：先記下來，等身分確定（包含第一次選名字）時一起交接
  const ho = validHandoff(handoff);
  if (ho && handoff) await setHandoffCookie(handoff);
  const v = await res.json() as { sub: string; name?: string; picture?: string };
  const found = await rest<Participant[]>(`xmas_participants?line_user_id=eq.${enc(v.sub)}&select=*`);
  if (found[0]) {
    await rest(`xmas_participants?id=eq.${enc(found[0].id)}`, {
      method: 'PATCH', body: { line_name: v.name ?? null, avatar_url: v.picture ?? null, last_seen_at: new Date().toISOString() },
    });
    await setSession({ role: found[0].kind, pid: found[0].id });
    return ok({ next: '/home', handoff: ho });
  }
  await setPending({ sub: v.sub, name: v.name || '', picture: v.picture });
  return ok({ next: '/claim', handoff: ho });
}
