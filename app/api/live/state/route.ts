import { ok, bad } from '@/lib/http';
import { me } from '@/lib/state';
import { isAdmin } from '@/lib/session';
import { buildState } from '@/lib/live';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const asAdmin = new URL(req.url).searchParams.get('as') === 'admin';
  if (asAdmin) {
    if (!(await isAdmin())) return bad('未登入', 401);
    return ok(await buildState({ id: null, kind: 'admin' }));
  }
  const p = await me();
  if (!p) return bad('未登入', 401);
  return ok(await buildState({ id: p.id, kind: p.kind }));
}
