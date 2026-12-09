'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

/** 懸浮玻璃導覽列：合唱、小卡、聖誕樹（中間）、LIVE、CAMERA。LIVE 與 CAMERA 開放前鎖住 */
export default function TabBar({ eventDay = false, liveOpen = false }: { eventDay?: boolean; liveOpen?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [cam, setCam] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [note, setNote] = useState('');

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

  // 液態指示：兩顆水滴，前緣先到、後緣慢慢跟上並融合
  const navRef = useRef<HTMLElement>(null);
  const [tap, setTap] = useState<string | null>(null);
  useEffect(() => { setTap(null); }, [path]);
  const [pos, setPos] = useState<{ x: number; dir: number } | null>(null);
  const activeHref = tap || (path === '/record' ? '/chorus' : path);
  useLayoutEffect(() => {
    const nav = navRef.current; if (!nav) return;
    const el = nav.querySelector<HTMLElement>(`[data-href="${activeHref}"]`);
    if (!el) { setPos(null); return; }
    const x = el.offsetLeft + el.offsetWidth / 2;
    setPos(p => ({ x, dir: p ? Math.sign(x - p.x) : 0 }));
  }, [activeHref]);

  const say = (m: string) => { setNote(m); setTimeout(() => setNote(''), 2200); };
  const items: { href: string; label: string; icon: React.ReactNode; locked?: boolean; lockMsg?: string; center?: boolean }[] = [
    { href: '/chorus', label: '合唱', icon: <IcChorus /> },
    { href: '/card', label: '小卡', icon: <IcCard /> },
    { href: '/home', label: '聖誕樹', icon: <IcTree />, center: true },
    { href: '/live', label: '首映夜現場', icon: <IcLive />, locked: !liveOpen, lockMsg: '12/25 首映夜開場後解鎖' },
    { href: '/camera', label: '底片相機', icon: <IcCamera />, locked: !(cam || path === '/camera'), lockMsg: '12/25 報到後解鎖，每人 16 張' },
  ];

  return (
    <div className="gtabs">
      <nav aria-label="主選單" ref={navRef}>
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden><filter id="goo"><feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b" /><feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" /></filter></svg>
        {pos && <div className="goo" aria-hidden data-dir={pos.dir}>
          {[0, 1, 2, 3, 4, 5].map(k => <i key={k} className={`drop d${k}`} style={{ transform: `translateX(${pos.x}px)` }} />)}
        </div>}
        {items.map(i => {
          const on = activeHref === i.href;
          const cls = `${i.center ? 'ctr' : ''} ${i.locked ? 'lk' : ''}`;
          const inner = (<>
            <span className="ic">{i.icon}</span>
            {i.locked && <span className="lock" aria-hidden><IcLock /></span>}
            {i.href === '/camera' && fresh && !i.locked && <span className="tab-dot" aria-hidden />}
          </>);
          return i.locked
            ? <button key={i.href} data-href={i.href} type="button" className={cls} aria-label={`${i.label}（未解鎖）`} aria-disabled onClick={() => { say(i.lockMsg || '還沒解鎖'); try { navigator.vibrate?.(12); } catch { /* ignore */ } }}>{inner}</button>
            : <Link key={i.href} data-href={i.href} href={i.href} onClick={() => setTap(i.href)} className={cls} aria-label={i.label} aria-current={on ? 'page' : undefined} onMouseEnter={() => router.prefetch(i.href)}>{inner}</Link>;
        })}
      </nav>
      {note && <div className="gnote" role="status">{note}</div>}
      {fresh && path !== '/camera' && !note && <Link href="/camera" className="gnote cam">底片相機已解鎖，每人 16 張</Link>}
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.gtabs{position:fixed;left:8px;right:8px;bottom:calc(8px + var(--safe-b));z-index:50;pointer-events:none}
.gtabs nav{pointer-events:auto;max-width:464px;margin:0 auto;height:64px;display:flex;align-items:center;justify-content:space-around;padding:0 6px;border-radius:24px;
  background:linear-gradient(180deg,rgba(251,239,223,.13),rgba(251,239,223,.05));
  border:1px solid rgba(251,239,223,.18);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -1px 0 rgba(255,255,255,.04),0 12px 32px rgba(0,0,0,.45),0 2px 6px rgba(0,0,0,.25);
  backdrop-filter:blur(22px) saturate(1.7);-webkit-backdrop-filter:blur(22px) saturate(1.7)}
.gtabs nav>a,.gtabs nav>button{all:unset;position:relative;z-index:1;flex:1;height:100%;display:grid;place-items:center;cursor:pointer;color:rgba(251,239,223,.55);-webkit-tap-highlight-color:transparent;transition:color .2s}
.gtabs .ic{display:grid;place-items:center;width:44px;height:44px;border-radius:16px;transition:background .25s,transform .2s}
.gtabs nav>a:active .ic,.gtabs nav>button:active .ic{transform:scale(.92)}
.gtabs nav>a[aria-current=page]{color:var(--candle)}
.gtabs nav{position:relative}
.gtabs nav>a,.gtabs nav>button{z-index:1}
.gtabs .goo{position:absolute;inset:0;filter:url(#goo);opacity:.2;pointer-events:none}
.gtabs .drop{position:absolute;left:-26px;top:calc(50% - 26px);width:52px;height:52px;border-radius:50%;background:var(--candle)}
.gtabs .drop.d0{width:52px;height:52px;left:-26.0px;top:calc(50% - 26.0px);transition:transform 0.46s cubic-bezier(.3,1.3,.5,1) 0.000s}
.gtabs .drop.d1{width:47px;height:47px;left:-23.5px;top:calc(50% - 23.5px);transition:transform 0.53s cubic-bezier(.55,0,.25,1) 0.035s}
.gtabs .drop.d2{width:42px;height:42px;left:-21.0px;top:calc(50% - 21.0px);transition:transform 0.60s cubic-bezier(.55,0,.25,1) 0.070s}
.gtabs .drop.d3{width:37px;height:37px;left:-18.5px;top:calc(50% - 18.5px);transition:transform 0.67s cubic-bezier(.55,0,.25,1) 0.105s}
.gtabs .drop.d4{width:32px;height:32px;left:-16.0px;top:calc(50% - 16.0px);transition:transform 0.74s cubic-bezier(.55,0,.25,1) 0.140s}
.gtabs .drop.d5{width:27px;height:27px;left:-13.5px;top:calc(50% - 13.5px);transition:transform 0.81s cubic-bezier(.55,0,.25,1) 0.175s}
.gtabs nav>a[aria-current=page] .ic{color:var(--candle)}
@media (prefers-reduced-motion:reduce){.gtabs .drop{transition:none!important}}
.gtabs .ctr .ic{width:50px;height:50px;border-radius:18px}
.gtabs .ctr .ic svg{width:30px;height:30px}
.gtabs .ic svg{width:25px;height:25px}
.gtabs .lk{color:rgba(251,239,223,.26)}
.gtabs .lock{position:absolute;left:calc(50% + 6px);top:calc(50% - 2px);width:18px;height:18px;border-radius:7px;display:grid;place-items:center;color:#1a0a0d;background:linear-gradient(180deg,#f6dca6,#c99a52);box-shadow:0 2px 6px rgba(0,0,0,.45),0 0 0 2px rgba(20,8,10,.85)}
.gtabs .tab-dot{position:absolute;top:12px;left:calc(50% + 12px);width:6px;height:6px;border-radius:99px;background:var(--candle);box-shadow:0 0 10px var(--candle);animation:pulse 1.4s ease-in-out infinite}
.gnote{pointer-events:auto;position:absolute;left:50%;bottom:76px;transform:translateX(-50%);white-space:nowrap;padding:10px 16px;border-radius:14px;background:rgba(28,11,15,.86);border:1px solid rgba(242,201,138,.35);color:var(--candle);font-size:12px;letter-spacing:.08em;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);animation:gIn .3s cubic-bezier(.2,.8,.2,1)}
@keyframes gIn{from{transform:translate(-50%,8px);opacity:0}}
`;

const S = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
function IcChorus() { // 麥克風加聲波
  return <svg {...S}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0" /><path d="M12 17.5V21M9 21h6" /></svg>;
}
function IcCard() { // 小卡
  return <svg {...S}><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="M7 10h6M7 13.5h10" /><path d="M16 8.6l.5 1 1.1.2-.8.8.2 1.1-1-.5-1 .5.2-1.1-.8-.8 1.1-.2z" strokeWidth="1" /></svg>;
}
function IcTree() { // 聖誕樹與星星
  return <svg {...S}><path d="M12 2.6l.8 1.6 1.7.3-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.3z" strokeWidth="1.2" /><path d="M12 8l-4 5h2.2L7 17.5h10L13.8 13H16z" /><path d="M12 17.5V21" /></svg>;
}
function IcLive() { // 首映夜票根
  return <svg {...S}><path d="M3.5 8.5V7a1.5 1.5 0 0 1 1.5-1.5h14A1.5 1.5 0 0 1 20.5 7v1.5a2.5 2.5 0 0 0 0 5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17v-1.5a2.5 2.5 0 0 0 0-5z" /><path d="M15 6v2M15 10.5v3M15 16v2" strokeDasharray="0" /><path d="M7.5 10.5h4M7.5 13.5h3" /></svg>;
}
function IcCamera() { // 底片相機
  return <svg {...S}><rect x="3" y="7" width="18" height="12.5" rx="2.5" /><path d="M8.5 7l1.2-2.2h4.6L15.5 7" /><circle cx="12" cy="13.2" r="3.4" /><path d="M17.6 10h.01" strokeWidth="2" /></svg>;
}
function IcLock() {
  return <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
}
