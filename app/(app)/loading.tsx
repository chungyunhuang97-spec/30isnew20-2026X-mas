/**
 * 切頁載入：多數切 tab 半秒內就好，這時什麼都不顯示（舊頁面淡出、新頁面直接淡入）；
 * 超過半秒才浮出 NEW 20 霓虹和三顆燭光金小點，避免每次切頁都閃一次載入畫面。
 */
export default function Loading() {
  return (
    <main aria-busy="true" aria-label="載入中" className="ld" style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22, paddingBottom: 'var(--nav-clear)' }}>
      <span className="neon" style={{ fontFamily: 'var(--en)', fontWeight: 300, fontSize: 34 }}>New 20</span>
      <span className="ld-dots" aria-hidden><i /><i /><i /></span>
      <style>{`.ld{opacity:0;animation:ldIn var(--dur-enter) var(--ease-enter) .5s forwards}@keyframes ldIn{to{opacity:1}}
        .ld-dots{display:flex;gap:8px}.ld-dots i{width:5px;height:5px;border-radius:99px;background:var(--candle);opacity:.25;animation:ldDot 1.2s ease-in-out infinite}
        .ld-dots i:nth-child(2){animation-delay:.2s}.ld-dots i:nth-child(3){animation-delay:.4s}
        @keyframes ldDot{30%{opacity:1;box-shadow:0 0 8px var(--candle)}}
        @media (prefers-reduced-motion:reduce){.ld-dots i{animation:none;opacity:.6}}`}</style>
    </main>
  );
}
