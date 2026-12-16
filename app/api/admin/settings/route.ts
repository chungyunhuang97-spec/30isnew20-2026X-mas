import { ok, bad, body } from '@/lib/http';
import { isAdmin } from '@/lib/session';
import { setSetting, type Settings } from '@/lib/state';
export const runtime = 'nodejs';

const ALLOWED: (keyof Settings)[] = ['card_lock_at', 'card_locked_manual', 'manual_login', 'sim_date', 'star_lit', 'max_people'];

export async function POST(req: Request) {
  if (!(await isAdmin())) return bad('未登入', 401);
  const b = await body<{ key?: keyof Settings; value?: unknown }>(req);
  if (!b.key || !ALLOWED.includes(b.key)) return bad('不能改這個設定');
  if (b.key === 'sim_date' && b.value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.value))) return bad('日期格式不對');
  if (b.key === 'card_lock_at' && isNaN(Date.parse(String(b.value)))) return bad('時間格式不對');
  if (b.key === 'max_people' && !(Number.isInteger(b.value) && (b.value as number) >= 1 && (b.value as number) <= 60)) return bad('人數要是 1 到 60');
  await setSetting(b.key, b.value ?? null);
  return ok();
}
