import { ok } from '@/lib/http';
import { getSettings, treeState, me } from '@/lib/state';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() { const p = await me(); return ok(await treeState(await getSettings(), p?.id)); }
