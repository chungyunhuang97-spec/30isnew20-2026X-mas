import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { rest } from '@/lib/db';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 所有人的小人造型。先只查版本，沒變就回 304 */
export async function GET(req: Request) {
  const meta = await rest<{ participant_id: string; updated_at: string }[]>('xmas_avatars?select=participant_id,updated_at&order=updated_at.asc');
  const etag = `"av2-${createHash('sha1').update(meta.map(m => m.participant_id + m.updated_at).join('|')).digest('base64url').slice(0, 20)}"`;
  const h = { ETag: etag, 'Cache-Control': 'private, no-cache' };
  if (req.headers.get('if-none-match') === etag) return new NextResponse(null, { status: 304, headers: h });
  const rows = await rest<{ participant_id: string; hair: string | null; hair_color: string | null; outfit: string | null; outfit_color: string | null; face_style: string | null; updated_at: string; xmas_participants: { name: string } | null }[]>(
    'xmas_avatars?select=participant_id,hair,hair_color,outfit,outfit_color,face_style,updated_at,xmas_participants(name)&order=updated_at.asc');
  return NextResponse.json(rows.map(r => ({ id: r.participant_id, hair: r.hair, hairColor: r.hair_color, outfit: r.outfit, outfitColor: r.outfit_color, face: r.face_style, at: r.updated_at, name: r.xmas_participants?.name || '' })), { headers: h });
}
