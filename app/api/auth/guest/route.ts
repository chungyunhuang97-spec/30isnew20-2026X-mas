import { rest } from '@/lib/db';
import { ok, bad, body, clean } from '@/lib/http';
import { setSession } from '@/lib/session';
import { peopleFull, FULL_MSG, type Participant } from '@/lib/state';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const b = await body<{ nickname?: string }>(req);
  const name = clean(b.nickname, 16);
  if (!name) return bad('請輸入暱稱');
  if (await peopleFull()) return bad(FULL_MSG, 403);
  const [p] = await rest<Participant[]>('xmas_participants', {
    method: 'POST', body: { kind: 'guest', name, last_seen_at: new Date().toISOString() }, prefer: 'return=representation',
  });
  await setSession({ role: 'guest', pid: p.id });
  return ok({ next: '/home' });
}
