import { ok, bad } from '@/lib/http';
import { setSession } from '@/lib/session';
import { takeHandoff, validHandoff } from '@/lib/handoff';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 主畫面 App 回來時用代碼換登入狀態；LINE 那邊還沒登完就回 waiting，前端會再問 */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get('c');
  if (!validHandoff(code)) return bad('代碼不正確');
  const s = await takeHandoff(code);
  if (!s) return ok({ waiting: true });
  await setSession(s);
  return ok({ next: '/home' });
}
