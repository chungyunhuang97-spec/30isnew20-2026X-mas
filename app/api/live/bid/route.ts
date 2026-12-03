import { ok, bad, body } from '@/lib/http';
import { rest } from '@/lib/db';
import { me } from '@/lib/state';
import { ping } from '@/lib/live';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const p = await me();
  if (!p || p.kind !== 'player') return bad('只有交換者可以出價', 403);
  const { amount } = await body<{ amount?: number }>(req);
  const n = Math.round(Number(amount));
  if (!Number.isFinite(n) || n <= 0) return bad('金額不對');
  const r = await rest<{ ok?: boolean; error?: string; extended?: number }>('rpc/xmas_place_bid', {
    method: 'POST', body: { p_bidder: p.id, p_amount: n },
  });
  if (r?.error) return bad(r.error, 409);
  await ping();
  return ok(r);
}
