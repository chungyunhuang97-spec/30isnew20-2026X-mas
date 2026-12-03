import { rest } from '@/lib/db';
import { ok, bad, body, clean } from '@/lib/http';
import { me, getSettings, cardLocked } from '@/lib/state';

export const runtime = 'nodejs';

export async function PUT(req: Request) {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者可以填小卡', 401);
  const s = await getSettings();
  if (cardLocked(s)) return bad('小卡已經鎖定，不能再修改', 423);
  const b = await body<Record<string, string>>(req);
  const card = {
    participant_id: p.id,
    kw1: clean(b.kw1, 10), kw2: clean(b.kw2, 10), kw3: clean(b.kw3, 10), kw4: clean(b.kw4, 10),
    line: clean(b.line, 40), updated_at: new Date().toISOString(),
  };
  await rest('xmas_cards?on_conflict=participant_id', { method: 'POST', body: card, prefer: 'resolution=merge-duplicates' });
  return ok({ ok: true, card });
}
