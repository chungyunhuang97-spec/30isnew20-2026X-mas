import { rest, signedUrls } from '@/lib/db';
import { ok, bad } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { getSettings, today, treeState, cardLocked, type Participant, type Card, type Clip } from '@/lib/state';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await isAdmin())) return bad('未登入', 401);
  const [people, cards, clips, settings] = await Promise.all([
    rest<Participant[]>('xmas_participants?select=*&order=kind.desc,sort.asc,created_at.asc'),
    rest<Card[]>('xmas_cards?select=*'),
    rest<Clip[]>('xmas_clips?select=*&order=line_no.asc,created_at.asc'),
    getSettings(),
  ]);
  const urls = await signedUrls(clips.map(c => c.storage_path));
  return ok({
    people, cards, settings,
    clips: clips.map(c => ({ ...c, url: urls[c.storage_path] || null })),
    today: today(settings), tree: await treeState(settings), locked: cardLocked(settings),
  });
}
