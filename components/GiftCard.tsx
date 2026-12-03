/** 毛玻璃小卡（信用卡比例）。競標時大家看到的：前三個關鍵字＋台詞 */
export default function GiftCard({ kws, line, owner = "主人不公開", no }: { kws: string[]; line: string; owner?: string; no?: number | null }) {
  const empty = ['關鍵字一', '關鍵字二', '關鍵字三'];
  return (
    <div style={{ position: 'relative', padding: '18px 6px 22px' }}>
      {/* 卡片後面的光，讓毛玻璃有東西可以透 */}
      <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <div className="gc-glow" style={{ width: '70%', aspectRatio: '1', left: '-6%', top: '-4%', background: 'radial-gradient(circle,rgba(176,52,64,1) 0%,rgba(160,46,58,.55) 40%,rgba(150,46,56,0) 70%)', animation: 'drift1 26s ease-in-out infinite alternate' }} />
        <div className="gc-glow" style={{ width: '60%', aspectRatio: '1', right: '-6%', bottom: '-14%', background: 'radial-gradient(circle,rgba(242,201,138,.85) 0%,rgba(242,201,138,.35) 40%,rgba(242,201,138,0) 70%)', animation: 'drift2 31s ease-in-out infinite alternate' }} />
        <div className="gc-glow" style={{ width: '46%', aspectRatio: '1', right: '22%', top: '-8%', background: 'radial-gradient(circle,rgba(251,239,223,.34) 0%,rgba(251,239,223,.12) 40%,rgba(251,239,223,0) 70%)', animation: 'drift3 23s ease-in-out infinite alternate' }} />
      </div>
      <div style={{
        position: 'relative', aspectRatio: '1.586 / 1', borderRadius: 16, padding: '18px 20px',
        background: 'linear-gradient(135deg,rgba(251,239,223,.16),rgba(251,239,223,.05) 55%,rgba(251,239,223,.09))',
        backdropFilter: 'blur(18px) saturate(140%)', WebkitBackdropFilter: 'blur(18px) saturate(140%)',
        border: '1px solid rgba(251,239,223,.22)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.18), 0 24px 50px -24px rgba(0,0,0,.8)',
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(115deg,rgba(255,255,255,0) 30%,rgba(255,255,255,.07) 45%,rgba(255,255,255,0) 60%)', pointerEvents: 'none' }} />
        <div className="row">
          <span className="cap" style={{ color: 'rgba(251,239,223,.6)' }}>Lot No.{no ? String(no).padStart(2, "0") : "??"}</span>
          <span style={{ fontFamily: 'var(--en)', fontWeight: 700, fontSize: 11, letterSpacing: '-.01em', color: 'rgba(251,239,223,.75)' }}>30 is the <span className="it" style={{ fontWeight: 400 }}>NEW 20</span></span>
        </div>
        <div style={{ marginTop: 'auto', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' }}>
          {[0, 1, 2].map(i => (
            <span key={i} style={{ fontSize: 'clamp(15px,4.6vw,19px)', letterSpacing: '.1em', color: kws[i] ? 'var(--t1)' : 'rgba(251,239,223,.3)' }}>#{kws[i] || empty[i]}</span>
          ))}
        </div>
        <div style={{ marginTop: 8, fontSize: 12.5, lineHeight: 1.6, letterSpacing: '.05em', color: line ? 'var(--t2)' : 'rgba(251,239,223,.3)', minHeight: 40 }}>「{line || '一句不破題的推銷台詞'}」</div>
        <div className="row" style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(251,239,223,.14)' }}>
          <span style={{ fontFamily: 'var(--en)', fontSize: 9.5, letterSpacing: '.24em', color: 'rgba(251,239,223,.45)' }}>2026.12.25 · DOMANI</span>
          <span style={{ fontSize: 10, letterSpacing: '.12em', color: 'rgba(251,239,223,.45)' }}>{owner}</span>
        </div>
      </div>
    </div>
  );
}
