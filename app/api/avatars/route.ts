import { ok } from '@/lib/http';
import { rest } from '@/lib/db';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 所有人的小人（臉是 PNG data URL） */
export async function GET() {
  const rows = await rest<{ participant_id: string; face: string; acc: string | null; updated_at: string; xmas_participants: { name: string } | null }[]>(
    'xmas_avatars?select=participant_id,face,acc,updated_at,xmas_participants(name)&order=updated_at.asc');
  return ok(rows.map(r => ({ id: r.participant_id, face: r.face, acc: r.acc || '', at: r.updated_at, name: r.xmas_participants?.name || '' })));
}
