import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isAdmin } from '@/lib/session';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 合唱成片定案的聲音（木吉他加大家的人聲）。裡面是朋友的聲音，不放 public，靠 next.config 的 outputFileTracingIncludes 打包 */
export async function GET() {
  if (!(await isAdmin())) return new Response('forbidden', { status: 403 });
  const buf = await readFile(path.join(process.cwd(), 'private/film/guitar.flac'));
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'audio/flac', 'Cache-Control': 'private, no-cache' } });
}
