import { ok } from '@/lib/http';
import { clearAdmin } from '@/lib/session';
export const runtime = 'nodejs';
export async function POST() { await clearAdmin(); return ok(); }
