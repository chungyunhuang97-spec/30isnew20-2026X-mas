'use client';
import { useEffect, useState } from 'react';

/**
 * 首映夜導覽：報到時第一次打開 LIVE 跳出的置中彈窗，4 步（片酬、出價、道具卡、終局）。
 * 最後一步的按鈕就是「我到了」報到；開標中才第一次進來的人只看「怎麼出價」那一張。
 */
export const TOUR_STEPS = [
  { en: ['Your', 'fee'], zh: '你會抽到一筆片酬', d: '這是你今晚的出價預算，只有你自己看得到。每一輪沒標到，片酬再加 100 萬。' },
  { en: ['How to', 'bid'], zh: '每件禮物 30 秒', d: '一次加 50 萬，最後 5 秒有人出價就延長。標不到不扣錢，自己準備的禮物不能標。' },
  { en: ['Prop', 'card'], zh: '每人一張道具卡，不要說出去', d: '抽片酬時會一起翻開，怎麼用卡片上會寫。拿到什麼請保密，別讓任何人知道你手上握著什麼。' },
  { en: ['Final', 'call'], zh: '最後 60 秒', d: '禮物分完後還有最後 60 秒，這段時間任何事都可能發生。時間到就拆禮物，公開是誰準備的。' },
];

function Visual({ i }: { i: number }) {
  if (i === 0) return (
    <div style={{ border: '1px solid rgba(242,201,138,.4)', borderRadius: 16, padding: '18px 20px', width: 220, margin: '0 auto', background: 'linear-gradient(135deg,rgba(251,239,223,.08),rgba(251,239,223,.02))' }}>
      <div className="row"><span className="cap">Casting fee</span><span className="cap" style={{ color: 'var(--candle)' }}>Private</span></div>
      <div className="thin" style={{ fontSize: 54, marginTop: 10 }}>600<span style={{ fontSize: 16, marginLeft: 6 }}>萬</span></div>
      <div className="cap" style={{ marginTop: 8 }}>+100 每輪沒標到</div>
    </div>);
  if (i === 1) { const R = 46, L = 2 * Math.PI * R; return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
      <div style={{ position: 'relative', width: 108, height: 108 }}>
        <svg width="108" height="108" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}><circle cx="54" cy="54" r={R} fill="none" stroke="rgba(251,239,223,.1)" strokeWidth="2" /><circle cx="54" cy="54" r={R} fill="none" stroke="var(--candle)" strokeWidth="2" strokeDasharray={L} strokeDashoffset={L * .83} strokeLinecap="round" /></svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}><span className="thin" style={{ fontSize: 36, color: 'var(--candle)' }}>05</span><span className="cap" style={{ fontSize: 9 }}>+3 sec</span></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ border: '1px solid rgba(251,239,223,.32)', borderRadius: 99, padding: '4px 14px', fontFamily: 'var(--en)', fontSize: 13 }}>+ 50</span>
        <span style={{ background: 'var(--cream)', color: 'var(--black)', borderRadius: 99, padding: '6px 14px', fontSize: 12, letterSpacing: '.2em' }}>出價 700 萬</span>
      </div>
    </div>); }
  if (i === 2) return (
    <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
      {[0, 1].map(k => (
        <div key={k} style={{ width: 120, height: 158, borderRadius: 14, border: `1px solid ${k ? 'rgba(251,239,223,.2)' : 'rgba(242,201,138,.45)'}`, padding: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `rotate(${k ? 5 : -5}deg)`, background: 'repeating-linear-gradient(135deg,rgba(251,239,223,.05) 0 1px,transparent 1px 9px),linear-gradient(135deg,rgba(251,239,223,.08),rgba(251,239,223,.02))' }}>
          <span className="thin" style={{ fontSize: 54, color: k ? 'var(--t3)' : 'var(--candle)' }}>?</span>
          <span className="cap" style={{ marginTop: 8 }}>Prop card</span>
        </div>))}
    </div>);
  return (
    <div style={{ textAlign: 'center' }}>
      <span className="cap">Final call</span>
      <div className="thin" style={{ fontSize: 96, lineHeight: 1, color: 'var(--candle)' }}>60</div>
    </div>);
}


export const TOUR_KEY = 'xmas-live-tour-1';

export default function LiveTour({ open, steps, last, onClose, onLast }: { open: boolean; steps: number[]; last: string; onClose: () => void; onLast: () => void }) {
  const [k, setK] = useState(0);
  useEffect(() => { if (open) setK(0); }, [open]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  const [x0, setX0] = useState<number | null>(null);
  if (!open || !steps.length) return null;
  const i = steps[Math.min(k, steps.length - 1)], s = TOUR_STEPS[i], end = k >= steps.length - 1;
  const next = () => (end ? onLast() : setK(k + 1));
  const back = () => setK(Math.max(0, k - 1));
  return (
    <div role="dialog" aria-modal="true" aria-label="今晚怎麼玩"
      style={{ position: 'fixed', inset: 0, zIndex: 75, background: 'rgba(5,3,4,.66)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, animation: 'tourFade .2s ease-out' }}>
      <div onPointerDown={e => setX0(e.clientX)} onPointerUp={e => { if (x0 === null) return; const dx = e.clientX - x0; setX0(null); if (dx < -50) next(); else if (dx > 50) back(); }}
        style={{ position: 'relative', width: '100%', maxWidth: 400, maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', background: 'linear-gradient(180deg,#1c0b0f,#2a0b13)', border: '1px solid var(--hair)', borderRadius: 24, padding: '20px 22px 20px', boxShadow: '0 30px 80px rgba(0,0,0,.55)', animation: 'tourPop .3s cubic-bezier(.2,.8,.2,1)', touchAction: 'pan-y' }}>
        <div className="row" style={{ alignItems: 'center' }}>
          <span className="cap">{steps.length > 1 ? `How tonight works · ${String(k + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')}` : 'How to bid'}</span>
          <button onClick={onClose} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: 'var(--t3)', letterSpacing: '.12em', padding: '4px 0 4px 12px' }}>略過</button>
        </div>
        <div key={i} style={{ animation: 'tourIn .35s cubic-bezier(.2,.8,.2,1)' }}>
          <div style={{ padding: '26px 0 22px', height: 196, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Visual i={i} /></div>
          <h2 className="disp" style={{ fontSize: 34, margin: 0 }}>{s.en[0]} <span className="it" style={{ fontWeight: 400 }}>{s.en[1]}</span></h2>
          <p style={{ fontSize: 16, margin: '12px 0 2px' }}>{s.zh}</p>
          <p className="muted" style={{ fontSize: 13, margin: 0, minHeight: 66 }}>{s.d}</p>
        </div>
        {steps.length > 1 && <div style={{ display: 'flex', gap: 6, margin: '14px 0 0' }}>{steps.map((_, n) => <i key={n} style={{ width: n === k ? 18 : 6, height: 2, background: n === k ? 'var(--cream)' : 'var(--hair)', transition: 'width .3s' }} />)}</div>}
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          {k > 0 && <button className="btn line" style={{ flex: '0 0 auto', width: 'auto', padding: '0 20px' }} onClick={back}>上一步</button>}
          <button className="btn solid" onClick={next}>{end ? last : '下一步'}</button>
        </div>
      </div>
      <style>{`@keyframes tourFade{from{opacity:0}}@keyframes tourPop{from{transform:scale(.94) translateY(8px);opacity:0}}@keyframes tourIn{from{opacity:0;transform:translateX(14px)}}`}</style>
    </div>
  );
}
