import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isAdmin } from '@/lib/session';
import { me } from '@/lib/state';
import { canLab } from '@/lib/lab';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 濾鏡設定器的範例照（Joe 12/22 給的戶外閃光照）。照片是朋友的，不放 public，
 * 只給主辦（後台登入或主辦的 LINE 帳號）讀。檔案在 private/tuner/，靠 next.config 的 outputFileTracingIncludes 打包。
 */
// 12/25 第一張改成 DOMANI 現場開閃光照（Joe 給的）
const FILES = ['venue-1.jpg', 'flash-1.jpg', 'flash-2.jpg'];

export async function GET(req: Request) {
  if (!(await isAdmin()) && !canLab(await me())) return new Response('forbidden', { status: 403 });
  const n = Number(new URL(req.url).searchParams.get('n') || 1);
  const f = FILES[n - 1];
  if (!f) return new Response('not found', { status: 404 });
  const buf = await readFile(path.join(process.cwd(), 'private/tuner', f));
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } });
}
