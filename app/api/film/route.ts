import { signedUrls } from '@/lib/db';
import { ok, bad } from '@/lib/http';
import { me, getSettings, today } from '@/lib/state';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 大家拿完整合唱影片：12/25（或後台模擬日期到 12/25）之後、後台已產生影片才給 */
export async function GET() {
  const p = await me(); if (!p) return bad('未登入', 401);
  const s = await getSettings();
  if (!s.film_path || today(s, p).date < '2026-12-25') return ok({ url: null });
  const u = await signedUrls([s.film_path], 3600 * 6);
  return ok({ url: u[s.film_path] || null, ext: s.film_path.split('.').pop() });
}
