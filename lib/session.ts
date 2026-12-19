import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export type Session =
  | { role: 'player' | 'guest'; pid: string; exp: number }
  | { role: 'admin'; exp: number };
export type PendingLine = { sub: string; name: string; picture?: string; exp: number };

const SESSION = 'xs';
const PENDING = 'xl';
const ADMIN = 'xa';
/** 從主畫面 App 帶來的登入交接代碼（見 lib/handoff.ts） */
const HANDOFF = 'xh';

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('SESSION_SECRET 未設定或太短');
  return s;
}
function sign(obj: object): string {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const mac = createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function verify<T extends { exp: number }>(token?: string): T | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = createHmac('sha256', secret()).update(body).digest();
  const got = Buffer.from(mac, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const obj = JSON.parse(Buffer.from(body, 'base64url').toString()) as T;
    return obj.exp > Date.now() ? obj : null;
  } catch { return null; }
}
const opts = (maxAge: number) => ({ httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/', maxAge });

const DAY = 86400;
export async function getSession() {
  const c = await cookies();
  return verify<Session & { exp: number }>(c.get(SESSION)?.value) as (Session | null);
}
export async function setSession(s: { role: 'player' | 'guest'; pid: string }) {
  const c = await cookies();
  c.set(SESSION, sign({ ...s, exp: Date.now() + 60 * DAY * 1000 }), opts(60 * DAY));
  // 這次登入是替主畫面 App（或另一個瀏覽器）登的：把身分記到交接代碼上，那邊回來就能直接進去
  const h = c.get(HANDOFF)?.value;
  if (h) {
    c.delete(HANDOFF);
    const { markHandoff } = await import('./handoff');
    await markHandoff(h, { role: s.role, pid: s.pid }).catch((e: unknown) => console.error('handoff', e));
  }
}
export async function setHandoffCookie(code: string) {
  (await cookies()).set(HANDOFF, code, opts(10 * 60));
}
export async function clearSession() {
  const c = await cookies();
  c.delete(SESSION); c.delete(PENDING);
}
export async function getPending() {
  const c = await cookies();
  return verify<PendingLine>(c.get(PENDING)?.value);
}
export async function setPending(p: Omit<PendingLine, 'exp'>) {
  const c = await cookies();
  c.set(PENDING, sign({ ...p, exp: Date.now() + 15 * 60 * 1000 }), opts(15 * 60));
}
export async function clearPending() {
  (await cookies()).delete(PENDING);
}
export async function isAdmin() {
  const c = await cookies();
  // 玩家／訪客的 session cookie 也是用同一把 key 簽的，所以除了簽章還要確認 role，
  // 否則把 xs cookie 的值貼進 xa 就能冒充管理員。
  const s = verify<{ role?: string; exp: number }>(c.get(ADMIN)?.value);
  return s?.role === 'admin';
}
export async function setAdmin() {
  const c = await cookies();
  c.set(ADMIN, sign({ role: 'admin', exp: Date.now() + 30 * DAY * 1000 }), opts(30 * DAY));
}
export async function clearAdmin() {
  (await cookies()).delete(ADMIN);
}
export function checkPassword(input: string): boolean {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return false;
  const a = createHmac('sha256', 'pw').update(input).digest();
  const b = createHmac('sha256', 'pw').update(pw).digest();
  return timingSafeEqual(a, b);
}
