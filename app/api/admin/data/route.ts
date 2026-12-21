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
  // 主辦也是交換者：後台只回「填好了沒」，不回關鍵字與台詞內容，避免主辦先看到別人的小卡
  const cardStatus = cards.map(c => ({ participant_id: c.participant_id, updated_at: c.updated_at, done: !!(c.kw1 && c.kw2 && c.kw3 && c.kw4 && c.line) }));
  return ok({
    people, cards: cardStatus, settings,
    clips: clips.map(c => ({ ...c, url: urls[c.storage_path] || null })),
    today: today(settings), tree: await treeState(settings), locked: cardLocked(settings),
  });
}
