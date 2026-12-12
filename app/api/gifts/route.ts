import { ok } from '@/lib/http';
import { rest } from '@/lib/db';
import { giftColorOf } from '@/lib/giftColor';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 填完小卡的交換者：樹下會出現他的禮物（不公開內容，只給 id） */
export async function GET() {
  const rows = await rest<{ participant_id: string; kw1: string; kw2: string; kw3: string; kw4: string; line: string; updated_at: string }[]>(
    'xmas_cards?select=participant_id,kw1,kw2,kw3,kw4,line,updated_at&order=updated_at.asc');
  const order = (await rest<{ id: string }[]>('xmas_participants?kind=eq.player&select=id&order=sort.asc,created_at.asc')).map(p => p.id);
  return ok(rows.filter(r => r.kw1 && r.kw2 && r.kw3 && r.kw4 && r.line).map(r => ({ id: r.participant_id, color: giftColorOf(r.participant_id, order) })));
}
