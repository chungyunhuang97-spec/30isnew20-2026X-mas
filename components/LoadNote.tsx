/** 等待中的統一寫法：英文小標 Loading 配一句中文，跟其他頁的標題語氣一樣 */
export default function LoadNote({ zh, style }: { zh: string; style?: React.CSSProperties }) {
  return (
    <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center', ...style }}>
      <span className="cap ln-cap">Loading</span>
      <span className="faint" style={{ fontSize: 12, letterSpacing: '.08em' }}>{zh}</span>
      <style>{`.ln-cap{animation:lnBreath 1.6s ease-in-out infinite}@keyframes lnBreath{50%{opacity:.45}}@media (prefers-reduced-motion:reduce){.ln-cap{animation:none}}`}</style>
    </div>
  );
}
