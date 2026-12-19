/** 主畫面 App 這一側的登入交接代碼（見 lib/handoff.ts），存在 localStorage，10 分鐘內有效 */
const KEY = 'xmas-handoff';
const TTL = 9 * 60 * 1000;

export function storedHandoff(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as { c: string; t: number } | null;
    return v && Date.now() - v.t < TTL ? v.c : null;
  } catch { return null; }
}
export function newHandoff(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  const c = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  try { localStorage.setItem(KEY, JSON.stringify({ c, t: Date.now() })); } catch { }
  return c;
}
export function clearHandoff() { try { localStorage.removeItem(KEY); } catch { } }

/** 問伺服器 LINE 那邊登好了沒；登好了回傳下一頁 */
export async function pollHandoff(code: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/auth/handoff?c=${encodeURIComponent(code)}`, { cache: 'no-store' });
    const j = await r.json() as { next?: string };
    if (j.next) { clearHandoff(); return j.next; }
  } catch { }
  return null;
}
