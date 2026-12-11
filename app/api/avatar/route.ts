import { ok, bad, body } from '@/lib/http';
import { rest } from '@/lib/db';
import { me } from '@/lib/state';
import { ping } from '@/lib/live';
export const runtime = 'nodejs';

const HAIR = ['300', '301', '302', '303', '304', '305', '306', '308'];
const OUTFIT = ['307', '309', '310', '311', '312', '313', '314', '315'];
const FACE = ['bean', 'sparkle', 'wry', 'sleepy', 'berry', 'curious'];
const pick = (v: unknown, list: string[]) => typeof v === 'string' && list.includes(v) ? v : null;

/** 存自己的造型：髮型、髮色、衣服、五官 */
export async function PUT(req: Request) {
  const p = await me();
  if (!p) return bad('未登入', 401);
  const b = await body<{ hair?: string; hairColor?: string; outfit?: string; face?: string }>(req);
  const hair_color = typeof b.hairColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.hairColor) ? b.hairColor.toLowerCase() : null;
  await rest('xmas_avatars?on_conflict=participant_id', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: { participant_id: p.id, face: '', acc: null, hair: pick(b.hair, HAIR), hair_color, outfit: pick(b.outfit, OUTFIT), face_style: pick(b.face, FACE), updated_at: new Date().toISOString() },
  });
  await ping();
  return ok();
}
