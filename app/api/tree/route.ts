import { ok } from '@/lib/http';
import { getSettings, treeState } from '@/lib/state';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() { return ok(await treeState(await getSettings())); }
