'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * 懸浮導覽列（Figma 2275-1013）：合唱、小卡、聖誕樹（中間凸出）、LIVE、CAMERA。
 * 玻璃 A 曜石、中間選中呼吸光暈、兩側選中燭光微暈。LIVE 與 CAMERA 開放前上鎖。
 */
export default function TabBar({ eventDay = false, liveOpen = false, guest = false }: { eventDay?: boolean; liveOpen?: boolean; guest?: boolean }) {
  const path = usePathname();
  const [cam, setCam] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [note, setNote] = useState('');
  const [tap, setTap] = useState<string | null>(null);
  // 相機解鎖提示只閃 6 秒，而且不在 LIVE 頁跳（會蓋住出價按鈕）；相機圖示的小金點會一直留到打開相機
  const [camToast, setCamToast] = useState(true);
  useEffect(() => { setTap(null); }, [path]);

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

  useEffect(() => { if (!fresh) return; const t = setTimeout(() => setCamToast(false), 6000); return () => clearTimeout(t); }, [fresh]);

  useEffect(() => {
    if (path === '/camera' && fresh) { localStorage.setItem('xmas-cam-seen', '1'); setFresh(false); }
  }, [path, fresh]);

  const activeHref = tap || (path === '/record' || path === '/film' ? '/chorus' : path);
  const say = (m: string) => { setNote(m); setTimeout(() => setNote(''), 2200); };

  type Item = { href: string; label: string; icon: React.ReactNode; locked?: boolean; lockMsg?: string };
  const left: Item[] = [
    { href: '/chorus', label: '合唱', icon: <IcChorus /> },
    ...(guest ? [] : [{ href: '/card', label: '小卡', icon: <IcGift /> }]),
  ];
  const right: Item[] = [
    { href: '/live', label: '首映夜現場', icon: <IcLive />, locked: !liveOpen, lockMsg: '12/25 中午 12:00 解鎖' },
    ...(guest ? [] : [{ href: '/camera', label: '底片相機', icon: <IcCamera />, locked: !(cam || path === '/camera'), lockMsg: '12/25 解鎖' }]),
  ];

  const tab = (i: Item) => {
    const on = activeHref === i.href;
    const inner = (<>
      <span className="ic">{i.icon}</span>
      {i.locked && <IcLock />}
      {i.href === '/camera' && fresh && !i.locked && <span className="tab-dot" aria-hidden />}
    </>);
    return i.locked
      ? <button key={i.href} type="button" className="tab" aria-label={`${i.label}（未解鎖）`} aria-disabled onClick={() => { say(i.lockMsg || '還沒解鎖'); try { navigator.vibrate?.(12); } catch { /* ignore */ } }}>{inner}</button>
      : <Link key={i.href} href={i.href} prefetch onPointerDown={() => setTap(i.href)} onClick={() => setTap(i.href)} className={`tab${on ? ' on' : ''}`} aria-label={i.label} aria-current={on ? 'page' : undefined}>{inner}</Link>;
  };
  const homeOn = activeHref === '/home';

  return (
    <div className="gtabs">
      <nav aria-label="主選單">
        <span className="glass" aria-hidden />
        <div className="side">{left.map(tab)}</div>
        <Link href="/home" prefetch onPointerDown={() => setTap('/home')} onClick={() => setTap('/home')} className={`ctr${homeOn ? ' on' : ''}`} aria-label="聖誕樹" aria-current={homeOn ? 'page' : undefined}>
          <span className="press"><span className="lift">
            <i className="halo" aria-hidden />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="off" src="/nav/tree-off.webp" alt="" draggable={false} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="onimg" src="/nav/tree-on.webp" alt="" draggable={false} />
          </span></span>
        </Link>
        <div className="side">{right.map(tab)}</div>
      </nav>
      {note && <div className="gnote" role="status">{note}</div>}
      {fresh && camToast && !['/camera', '/live', '/film'].includes(path) && !note && <Link href="/camera" className="gnote cam">底片相機已解鎖，每人 16 張</Link>}
      <style>{CSS}</style>
    </div>
  );
}

const NOISE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

const CSS = `
.gtabs{position:fixed;left:0;right:0;bottom:var(--nav-b);z-index:50;pointer-events:none;display:flex;justify-content:center}
.gtabs nav{pointer-events:auto;position:relative;isolation:isolate;width:334px;max-width:calc(100% - 16px);height:50px;border-radius:64px;display:flex;align-items:center;justify-content:space-between;padding:0 20px}

/* A 曜石：深色煙燻玻璃、上亮下暗的漸層細邊、極淡顆粒 */
.gtabs .glass{position:absolute;inset:0;z-index:-1;border-radius:inherit;
  background:linear-gradient(180deg,rgba(40,29,30,.60),rgba(11,7,8,.76));
  box-shadow:0 18px 38px rgba(0,0,0,.62),0 3px 10px rgba(0,0,0,.45),inset 0 10px 18px -12px rgba(255,238,220,.16);
  backdrop-filter:blur(30px) saturate(1.6);-webkit-backdrop-filter:blur(30px) saturate(1.6)}
.gtabs .glass::before,.gtabs .glass::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none}
.gtabs .glass::before{padding:1px;background:linear-gradient(180deg,rgba(255,240,222,.46),rgba(255,240,222,.05) 42%,rgba(255,240,222,.03) 70%,rgba(255,240,222,.16));
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.gtabs .glass::after{opacity:.11;mix-blend-mode:overlay;background:${NOISE}}

/* 兩側：未選灰、選中米白＋燭光微暈 */
.gtabs .side{width:88px;display:flex;justify-content:space-between}
.gtabs .side:has(> :only-child){justify-content:center}
.gtabs .tab{all:unset;position:relative;width:32px;height:32px;display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.gtabs .tab::after{content:'';position:absolute;inset:-9px -12px}
.gtabs .tab::before{content:'';position:absolute;inset:-9px;border-radius:50%;background:radial-gradient(closest-side,rgba(242,201,138,.30),rgba(242,201,138,0));opacity:0;transform:scale(.5);transition:opacity .3s,transform .45s var(--ease-pop)}
.gtabs .tab.on::before{opacity:1;transform:none}
.gtabs .ic{display:grid;color:rgba(172,172,172,.8);transition:color .28s}
.gtabs .ic svg{width:24px;height:24px;overflow:visible}
.gtabs .tab.on .ic{color:#FBEFDF;animation:tabPop .46s var(--ease-pop)}
.gtabs .tab:active .ic{transform:scale(.9)}
@keyframes tabPop{0%{transform:scale(.8)}60%{transform:scale(1.12)}100%{transform:scale(1)}}
.gtabs .lock{position:absolute;left:4px;top:4px;width:25px;height:25px;pointer-events:none}
.gtabs .tab-dot{position:absolute;top:0;right:-2px;width:6px;height:6px;border-radius:99px;background:var(--candle);box-shadow:0 0 10px var(--candle);animation:pulse 1.4s ease-in-out infinite}

/* 中間聖誕樹：未選略暗略小；選中回彈上浮、光暈每 5 秒呼吸 */
.gtabs .ctr{position:absolute;left:50%;top:calc(50% - 2px);width:90px;height:90px;margin:-45px 0 0 -45px;-webkit-tap-highlight-color:transparent}
.gtabs .ctr::after{content:'';position:absolute;inset:14px}
.gtabs .press,.gtabs .lift{position:absolute;inset:0}
.gtabs .press{transition:transform .14s}
.gtabs .ctr:active .press{transform:scale(.88)}
.gtabs .lift{transform:scale(.92);transition:transform .5s var(--ease-pop)}
.gtabs .ctr.on .lift{transform:translateY(-3px)}
.gtabs .ctr img{position:absolute;pointer-events:none;-webkit-user-drag:none;user-select:none}
.gtabs .off{inset:0;width:90px;height:90px;filter:brightness(.8) saturate(.85);transition:filter .4s,opacity .35s}
.gtabs .onimg{left:-10.9px;top:-10.9px;width:111.8px;height:111.8px;opacity:0;transition:opacity .35s}
.gtabs .ctr.on .off{filter:none}
.gtabs .ctr.on .onimg{opacity:1}
.gtabs .halo{position:absolute;left:17px;top:17px;width:56px;height:56px;border-radius:17px;box-shadow:0 0 22px 8px rgba(226,140,90,.55);opacity:0}
.gtabs .ctr.on .halo{animation:ctrBloom .5s ease-out,ctrBreathe 5s ease-in-out .5s infinite}
@keyframes ctrBloom{0%{opacity:0;transform:scale(.7)}60%{opacity:.9;transform:scale(1.12)}100%{opacity:.35;transform:scale(1)}}
@keyframes ctrBreathe{0%,100%{opacity:.35}50%{opacity:.85}}
@media (prefers-reduced-motion:reduce){.gtabs *{animation:none!important;transition:none!important}.gtabs .ctr.on .halo{opacity:.5}}

.gnote{pointer-events:auto;position:absolute;left:50%;bottom:108px;transform:translateX(-50%);white-space:nowrap;padding:10px 16px;border-radius:14px;background:rgba(28,11,15,.9);border:1px solid rgba(242,201,138,.35);color:var(--candle);font-size:12px;letter-spacing:.08em;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);animation:gIn .3s var(--ease-enter)}
@keyframes gIn{from{transform:translate(-50%,8px);opacity:0}}
`;

/* 以下圖示路徑取自 Figma 元件「Component 2」（2275-849） */
function IcChorus() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" d="M1.85 11.32c0-2.09 0-3.14.39-3.95.39-.84 1.07-1.51 1.9-1.91.82-.38 1.86-.38 3.96-.38s3.14 0 3.95.39c.84.4 1.51 1.07 1.91 1.9.38.81.38 1.86.38 3.95v1.36c0 2.09 0 3.14-.39 3.95-.39.84-1.07 1.51-1.9 1.91-.81.38-1.86.38-3.95.38-2.1 0-3.14 0-3.96-.39-.84-.39-1.51-1.07-1.91-1.9-.38-.81-.38-1.86-.38-3.95zM22.25 13.58v-3.1c0-1.37 0-2.06-.31-2.46-.23-.29-.53-.48-.89-.56-.5-.1-1.12.2-2.35.8-.53.25-.79.38-.99.58-.13.14-.24.31-.31.5-.1.26-.1.55-.1 1.14v3.1c0 .6 0 .9.1 1.16.08.18.19.35.33.5.29.26.63.46 1 .58 1.23.57 1.84.86 2.33.75.35-.07.67-.27.89-.55.3-.41.3-1.08.3-2.44z" /></svg>;
}
function IcGift() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M20 7h-1.21c.13-.41.21-.9.21-1.5C19 3.57 17.43 2 15.5 2c-1.62 0-2.7 1.48-3.4 3.09C11.41 3.58 10.27 2 8.5 2 6.57 2 5 3.57 5 5.5c0 .6.08 1.09.21 1.5H4c-1.1 0-2 .9-2 2s.9 2 2 2h16c1.1 0 2-.9 2-2s-.9-2-2-2zM15.5 4c.83 0 1.5.67 1.5 1.5C17 7 16.37 7 16 7h-2.48c.51-1.58 1.25-3 1.98-3zM7 5.5C7 4.67 7.67 4 8.5 4c.89 0 1.71 1.53 2.2 3H8c-.37 0-1 0-1-1.5zM5 13H4v7c0 1.1.9 2 2 2h5v-9H5zm13 0h-5v9h5c1.1 0 2-.9 2-2v-7h-2z" /></svg>;
}
function IcLive() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M23.33 11.23C22.27 5.32 19.91 3.58 18.65 3.58c-1.96 0-2.47 1.46-6.65 1.51-4.18-.05-4.68-1.51-6.65-1.51C4.09 3.58 1.72 5.32.67 11.23c-.6 3.38-1.26 8.41.3 9.02 1.94.75 2.6-1.13 4.73-2.72 2.17-1.61 3.21-1.99 6.3-1.99s4.13.38 6.3 1.99c2.13 1.59 2.79 3.47 4.73 2.72 1.56-.61.91-5.64.3-9.02zM7.2 12a2.4 2.4 0 1 1 0-4.8 2.4 2.4 0 0 1 0 4.8zm8.4 0a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4zM18 9.6a1.2 1.2 0 1 1 0-2.4 1.2 1.2 0 0 1 0 2.4z" /></svg>;
}
function IcCamera() {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M20.25 6.09h-3.19l-.76-2.12a.75.75 0 0 0-.7-.5H8.4a.75.75 0 0 0-.7.5L6.94 6.09H3.75c-1.04 0-1.88.84-1.88 1.88v10.69c0 1.03.84 1.87 1.88 1.87h16.5c1.04 0 1.88-.84 1.88-1.87V7.97c0-1.04-.84-1.88-1.88-1.88zM12 16.78a3.75 3.75 0 1 1 0-7.5 3.75 3.75 0 0 1 0 7.5zm-2.25-3.75a2.25 2.25 0 1 0 4.5 0 2.25 2.25 0 0 0-4.5 0z" /></svg>;
}
function IcLock() { // Figma 相機上鎖版的金色鎖
  return <svg className="lock" viewBox="0 0 25 25" aria-hidden>
    <defs><linearGradient id="tabLockGold" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#F6DCA6" /><stop offset="1" stopColor="#C99A52" /></linearGradient></defs>
    <rect x="12.5" y="13" width="12" height="12" rx="4.67" fill="url(#tabLockGold)" />
    <rect x="16.36" y="18.7" width="4.28" height="3.05" rx=".76" fill="#1A0A0D" stroke="#1A0A0D" strokeWidth=".8" />
    <path d="M17.28 18.69v-.91a1.22 1.22 0 0 1 2.44 0v.91" fill="none" stroke="#1A0A0D" strokeWidth=".8" strokeLinecap="round" />
  </svg>;
}
