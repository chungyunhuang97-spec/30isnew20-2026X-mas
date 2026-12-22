import { NextResponse } from 'next/server';
import { me } from '@/lib/state';
import { canLab, LAB_COOKIE, LAB_HOURS } from '@/lib/lab';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 開關主辦個人測試模式：/api/lab?on=1 開、?on=0 關，做完回 /lab */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const p = await me();
  const res = NextResponse.redirect(new URL('/lab', url));
  if (!canLab(p)) return res;
  if (url.searchParams.get('on') === '0') res.cookies.delete(LAB_COOKIE);
  else res.cookies.set(LAB_COOKIE, '1', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: LAB_HOURS * 3600 });
  return res;
}
