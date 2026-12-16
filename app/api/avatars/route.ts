import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { rest } from '@/lib/db';
import { listAvatars } from '@/lib/avatars';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 所有人的小人造型。先只查版本，沒變就回 304 */
export async function GET(req: Request) {
  const meta = await rest<{ participant_id: string; updated_at: string }[]>('xmas_avatars?select=participant_id,updated_at&order=updated_at.asc');
  const etag = `"av2-${createHash('sha1').update(meta.map(m => m.participant_id + m.updated_at).join('|')).digest('base64url').slice(0, 20)}"`;
  const h = { ETag: etag, 'Cache-Control': 'private, no-cache' };
  if (req.headers.get('if-none-match') === etag) return new NextResponse(null, { status: 304, headers: h });
  return NextResponse.json(await listAvatars(), { headers: h });
}
