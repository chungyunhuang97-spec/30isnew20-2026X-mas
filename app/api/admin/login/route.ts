import { ok, bad, body } from '@/lib/http';
import { checkPassword, setAdmin } from '@/lib/session';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  const { password } = await body<{ password?: string }>(req);
  await new Promise(r => setTimeout(r, 400));
  if (!password || !checkPassword(password)) return bad('密碼不對', 401);
  await setAdmin();
  return ok();
}
