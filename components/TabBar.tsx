'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** 12/25 當天報到後多一個 CAMERA 分頁（第一次出現時亮一下提示） */
export default function TabBar({ eventDay = false }: { eventDay?: boolean }) {
  const path = usePathname();
  const [cam, setCam] = useState(false);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    if (!eventDay) return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch('/api/photos', { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json() as { visible: boolean };
        if (stop) return;
        setCam(j.visible);
        if (j.visible && !localStorage.getItem('xmas-cam-seen')) setFresh(true);
      } catch { /* 下次再看 */ }
    };
    check();
    const t = setInterval(() => document.visibilityState === 'visible' && check(), 8000);
    return () => { stop = true; clearInterval(t); };
  }, [eventDay, path]);

  useEffect(() => {
    if (path === '/camera' && fresh) { localStorage.setItem('xmas-cam-seen', '1'); setFresh(false); }
  }, [path, fresh]);

  const items = [
    { href: '/home', en: 'Tree' },
    { href: '/card', en: 'Card' },
    { href: '/live', en: 'Live' },
    ...(cam || path === '/camera' ? [{ href: '/camera', en: 'Camera' }] : []),
  ];
  return (
    <div className="tabs"><nav>
      {items.map(i => (
        <Link key={i.href} href={i.href} aria-current={path === i.href ? 'page' : undefined} style={{ position: 'relative' }}>
          <b>{i.en}</b>
          {i.href === '/camera' && fresh && <span aria-label="新" className="tab-dot" />}
        </Link>
      ))}
    </nav>
    {fresh && path !== '/camera' && (
      <Link href="/camera" className="cam-hint">底片相機已解鎖，每人 16 張</Link>
    )}
    <style>{`.tab-dot{position:absolute;top:18px;left:calc(50% + 34px);width:6px;height:6px;border-radius:99px;background:var(--candle);box-shadow:0 0 10px var(--candle);animation:pulse 1.4s ease-in-out infinite}
.cam-hint{position:absolute;right:12px;bottom:calc(72px + var(--safe-b));padding:10px 14px;border-radius:12px;background:rgba(28,11,15,.92);border:1px solid rgba(242,201,138,.4);color:var(--candle);font-size:12px;letter-spacing:.08em;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:popIn .3s cubic-bezier(.2,.8,.2,1)}
@keyframes popIn{from{transform:translateY(8px);opacity:0}}`}</style>
    </div>
  );
}
