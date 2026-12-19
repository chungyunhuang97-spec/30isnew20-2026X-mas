import 'server-only';
import { rest, enc } from './db';

/**
 * 跨瀏覽器登入交接。
 * iPhone「加到主畫面」的 App 和 Safari、LINE 各自有一份 cookie，在主畫面 App 裡呼叫 LINE 登入，
 * 登入完成會落在 LINE 或 Safari，主畫面 App 永遠拿不到登入狀態，就會一直重來。
 * 改成：主畫面 App 先產生一組一次性代碼，帶著代碼到 LINE App 裡登入，
 * LINE 那邊登入成功就把身分記在這組代碼上，主畫面 App 回來時用代碼換到自己的登入狀態。
 * 代碼存在 xmas_settings（只有伺服器讀得到），10 分鐘過期、換過一次就刪。
 */
const PREFIX = 'handoff:';
const TTL = 10 * 60 * 1000;

export const validHandoff = (c: unknown): c is string => typeof c === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(c);

export async function markHandoff(code: string, s: { role: 'player' | 'guest'; pid: string }) {
  if (!validHandoff(code)) return;
  await rest('xmas_settings?on_conflict=key', {
    method: 'POST', prefer: 'resolution=merge-duplicates',
    body: { key: PREFIX + code, value: { ...s, exp: Date.now() + TTL }, updated_at: new Date().toISOString() },
  });
  // 順手清掉過期沒人領的代碼
  const old = new Date(Date.now() - TTL).toISOString();
  rest(`xmas_settings?key=like.${enc(PREFIX + '*')}&updated_at=lt.${enc(old)}`, { method: 'DELETE' }).catch(() => {});
}

export async function takeHandoff(code: string): Promise<{ role: 'player' | 'guest'; pid: string } | null> {
  if (!validHandoff(code)) return null;
  const key = enc(PREFIX + code);
  const rows = await rest<{ value: { role: 'player' | 'guest'; pid: string; exp: number } }[]>(`xmas_settings?key=eq.${key}&select=value`);
  const v = rows[0]?.value;
  if (!v) return null;
  await rest(`xmas_settings?key=eq.${key}`, { method: 'DELETE' });
  if (!v.pid || v.exp < Date.now()) return null;
  return { role: v.role, pid: v.pid };
}
