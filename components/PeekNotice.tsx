'use client';
import { useEffect, useRef, useState } from 'react';
import type { LiveState } from '@/lib/live';

const KEY = 'xmas-peeks-seen';

/** 有人用掉偷看卡時跳出通知。只知道用了幾張，不知道是誰、看了哪一份。
 *  看過的張數記在這個分頁裡，切去別頁或拍照回來也補得到 */
export default function PeekNotice({ s }: { s: LiveState | null }) {
  const [n, setN] = useState(0);
  const seen = useRef<number | null>(null);
  const used = s?.phase === 'auction' ? s.peeksUsed : s ? 0 : null;
  useEffect(() => {
    if (used === null) return;
    if (seen.current === null) {
      try { const v = sessionStorage.getItem(KEY); if (v !== null) seen.current = Number(v); } catch { /* ignore */ }
    }
    const before = seen.current ?? used;
    seen.current = used;
    try { sessionStorage.setItem(KEY, String(used)); } catch { /* ignore */ }
    if (used <= before) return;
    setN(used - before);
    try { navigator.vibrate?.([60, 60, 60]); } catch { /* ignore */ }
  }, [used]);
  // 換下一次通知時重新計時
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => setN(0), 4500);
    return () => clearTimeout(t);
  }, [n, used]);
  if (!n) return null;
  return <div key={used} className="peek-note" role="status"><i aria-hidden />{n > 1 ? `有 ${n} 個人使用了偷看卡` : '有人使用了偷看卡'}</div>;
}
