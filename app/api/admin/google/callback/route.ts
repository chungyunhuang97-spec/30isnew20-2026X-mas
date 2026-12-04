import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isAdmin } from '@/lib/session';
import { connect } from '@/lib/gdrive';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const u = new URL(req.url), back = (q: string) => NextResponse.redirect(`${u.origin}/greenroom?drive=${q}`);
  if (!(await isAdmin())) return back('login');
  const jar = await cookies(), state = jar.get('xg')?.value; jar.delete('xg');
  if (!state || state !== u.searchParams.get('state')) return back('state');
  const code = u.searchParams.get('code'); if (!code) return back('cancel');
  try { await connect(code, `${u.origin}/api/admin/google/callback`); return back('ok'); }
  catch (e) { console.error(e); return back('fail'); }
}
