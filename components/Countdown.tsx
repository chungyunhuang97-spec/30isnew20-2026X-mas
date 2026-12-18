'use client';
import { useEffect, useState } from 'react';

/** 倒數到某個時間：「6 天 04:12:08」。offset 是模擬日期和今天差幾毫秒（測試模式用），沒有就是 0 */
export function useLeft(to: string, offset = 0) {
  const target = Date.parse(to);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, target - (Date.now() + offset)));
    tick(); const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target, offset]);
  return left;
}

const p2 = (n: number) => String(n).padStart(2, '0');

export default function Countdown({ to, offset = 0, className, style }: { to: string; offset?: number; className?: string; style?: React.CSSProperties }) {
  const left = useLeft(to, offset);
  // 伺服器上先不算，避免和手機上的秒數對不起來
  if (left == null) return <span className={className} style={{ ...style, visibility: 'hidden' }}>0 天 00:00:00</span>;
  const s = Math.floor(left / 1000), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return (
    <span className={className} style={{ fontVariantNumeric: 'tabular-nums', ...style }}>
      {d > 0 && <>{d}<span className="cd-u"> 天 </span></>}{p2(h)}:{p2(m)}:{p2(s % 60)}
    </span>
  );
}
