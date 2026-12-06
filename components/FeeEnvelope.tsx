'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * 抽片酬：金馬獎式拆信封
 * sealed 封著 → open 拆封、掀蓋 → peek 卡片露出一截（往上拉或點一下）
 * → out 卡片抽出、信封退場 → flip 翻面 → done 揭曉金額
 */
type Stage = 'sealed' | 'open' | 'peek' | 'out' | 'flip' | 'done';

function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    [523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .07;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + 2.2);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 2.3);
    });
  } catch { /* ignore */ }
}

export default function FeeEnvelope({ fee, name, seen, onReveal }: { fee: number; name: string; seen: boolean; onReveal: () => void }) {
  const [stage, setStage] = useState<Stage>(seen ? 'done' : 'sealed');
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const instant = useRef(seen);
  useEffect(() => { if (seen) { instant.current = true; setStage('done'); } }, [seen]);

  const go = (s: Stage, ms: number, then?: () => void) => setTimeout(() => { setStage(s); then?.(); }, ms);
  const openSeal = () => {
    if (stage !== 'sealed') return;
    instant.current = false;
    try { navigator.vibrate?.(18); } catch { /* ignore */ }
    setStage('open');
    go('peek', 900);
  };
  const pull = () => {
    if (stage !== 'peek') return;
    setDrag(0); setStage('out');
    go('flip', 1150, () => go('done', 900, () => { chime(); try { navigator.vibrate?.([30, 60, 30]); } catch { /* ignore */ } onReveal(); }));
  };
  const down = (e: React.PointerEvent) => { if (stage !== 'peek') return; start.current = e.clientY; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (start.current == null) return; setDrag(Math.max(-90, Math.min(0, e.clientY - start.current))); };
  const up = () => { if (start.current == null) return; const d = drag; start.current = null; if (d < -36 || Math.abs(d) < 6) pull(); else setDrag(0); };

  const at = (...s: Stage[]) => s.includes(stage);
  const pulled = at('out', 'flip', 'done');
  const flipped = at('flip', 'done');
  const cardY = pulled ? 0 : at('peek') ? `calc(var(--rise-peek) + ${drag}px)` : 'var(--rise-in)';

  return (
    <div className={`fee-env ${instant.current ? 'instant' : ''}`} data-stage={stage}>
      <div className="fe-stage">
        {/* 信封 */}
        <div className="fe-env" aria-hidden={pulled}>
          <div className="fe-back" />
          <div className="fe-front">
            <span className="fe-for">For <i>{name || 'you'}</i></span>
          </div>
          <div className="fe-flap"><div className="fe-flap-in" /></div>
          <button className="fe-seal" onClick={openSeal} aria-label="拆開信封" disabled={stage !== 'sealed'}>
            <span className="fe-half l"><b>30</b></span>
            <span className="fe-half r"><b>30</b></span>
          </button>
        </div>

        {/* 卡片 */}
        <div className="fe-card-wrap" style={{ transform: pulled ? undefined : `translate(-50%, ${typeof cardY === 'string' ? cardY : cardY + 'px'})` }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className={`fe-card ${flipped ? 'flipped' : ''}`}>
            <div className="fe-face fe-cover">
              <span className="fe-mini">Premiere Night · 2026</span>
              <span className="fe-mark">30 <i>is the</i> NEW 20</span>
              <span className="fe-mini">The casting fee</span>
            </div>
            <div className="fe-face fe-reveal">
              <span className="fe-mini">The casting fee goes to</span>
              <span className="fe-name">{name}</span>
              <span className="fe-amt"><i>{fee.toLocaleString('en-US')}</i><small>萬</small></span>
              <span className="fe-mini">片酬只有你看得到</span>
              <span className="fe-sheen" />
            </div>
          </div>
        </div>
      </div>

      <div className="fe-hint cap" aria-live="polite">
        {stage === 'sealed' && 'Tap the seal'}
        {stage === 'peek' && 'Pull the card'}
        {stage === 'flip' && 'And the fee is'}
      </div>

      <style>{CSS}</style>
    </div>
  );
}

const PAPER = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='p'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .5 0'/></filter><rect width='100%' height='100%' filter='url(%23p)'/></svg>")`;
const PAPER_LIGHT = PAPER.replace("0 0 0 .5 0", "0 0 0 .16 0");
const GOLD = 'linear-gradient(115deg,#a5793c 0%,#f6dca6 22%,#c79a55 42%,#f3d396 62%,#9c7035 82%,#e7c27f 100%)';

const CSS = `
.fee-env{--w:min(330px,84vw);--h:calc(var(--w)*.66);--cw:calc(var(--w)*.9);--ch:calc(var(--h)*.9);--rise-in:0px;--rise-peek:calc(var(--h)*-.34);margin-top:30px;user-select:none;-webkit-user-select:none}
.fe-stage{position:relative;height:calc(var(--h)*1.85);perspective:1400px}
.fe-env{position:absolute;left:calc(50% - var(--w) / 2);bottom:0;width:var(--w);height:var(--h);transition:bottom .9s cubic-bezier(.6,0,.3,1),opacity .7s ease}
[data-stage=out] .fe-env,[data-stage=flip] .fe-env,[data-stage=done] .fe-env{bottom:calc(var(--h)*-.6);opacity:0;pointer-events:none}
.fe-back{position:absolute;inset:0;border-radius:6px;box-shadow:0 24px 40px rgba(0,0,0,.55);background:${PAPER},linear-gradient(180deg,#1a0609,#2a0a11);background-blend-mode:overlay}
.fe-front{position:absolute;inset:0;z-index:3;border-radius:6px;clip-path:polygon(0 0,50% 52%,100% 0,100% 100%,0 100%);background:${PAPER},linear-gradient(160deg,#4a1322 0%,#3b0e1b 55%,#2c0913 100%);background-blend-mode:overlay;box-shadow:inset 0 0 0 1px rgba(242,201,138,.18)}
.fe-front::before{content:"";position:absolute;inset:0;background:linear-gradient(32deg,transparent 49.6%,rgba(0,0,0,.28) 50%,transparent 50.6%),linear-gradient(-32deg,transparent 49.6%,rgba(0,0,0,.28) 50%,transparent 50.6%)}
.fe-front::after{content:"";position:absolute;inset:9px;border:1px solid rgba(242,201,138,.28);border-radius:3px;clip-path:polygon(0 0,50% 52%,100% 0,100% 100%,0 100%)}
.fe-for{position:absolute;left:0;right:0;bottom:9%;text-align:center;font-family:var(--en);font-size:9px;font-weight:500;letter-spacing:.34em;text-transform:uppercase;color:rgba(242,201,138,.75)}
.fe-for i{font-family:var(--it);font-size:19px;letter-spacing:0;text-transform:none;margin-left:6px;color:#f3d396}
.fe-flap{position:absolute;left:0;right:0;top:0;height:60%;z-index:4;transform-origin:50% 0;transform-style:preserve-3d;transition:transform .8s cubic-bezier(.5,0,.2,1) .25s,z-index 0s linear .6s}
.fe-flap-in{position:absolute;inset:0;clip-path:polygon(0 0,100% 0,50% 100%);background:${PAPER},linear-gradient(180deg,#56172a 0%,#3f0f1e 70%,#330c18 100%);background-blend-mode:overlay;border-radius:6px 6px 0 0;backface-visibility:visible}
.fe-flap-in::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 60%,rgba(0,0,0,.35))}
.fee-env:not([data-stage=sealed]) .fe-flap{transform:rotateX(178deg);z-index:1}
.fe-seal{all:unset;position:absolute;left:50%;top:60%;z-index:6;width:62px;height:62px;margin:-31px 0 0 -31px;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:opacity .5s ease .55s}
.fe-seal:focus-visible{outline:1px solid var(--candle);outline-offset:4px;border-radius:50%}
.fe-half{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f7dfa9,#c99a52 45%,#8a5f2a 100%);box-shadow:0 4px 12px rgba(0,0,0,.45),inset 0 0 0 3px rgba(255,236,190,.25),inset 0 -3px 6px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;transition:transform .7s cubic-bezier(.3,.7,.2,1),opacity .6s ease}
.fe-half b{font-family:var(--it);font-style:italic;font-weight:400;font-size:24px;color:#5a3a12;text-shadow:0 1px 0 rgba(255,240,200,.5);letter-spacing:0}
.fe-half.l{clip-path:polygon(0 0,54% 0,46% 38%,56% 62%,44% 100%,0 100%)}
.fe-half.r{clip-path:polygon(54% 0,100% 0,100% 100%,44% 100%,56% 62%,46% 38%)}
.fe-seal:not(:disabled) .fe-half{animation:sealPulse 2.6s ease-in-out infinite}
.fee-env:not([data-stage=sealed]) .fe-half.l{transform:translate(-26px,18px) rotate(-28deg);opacity:0}
.fee-env:not([data-stage=sealed]) .fe-half.r{transform:translate(26px,22px) rotate(24deg);opacity:0}
.fee-env:not([data-stage=sealed]) .fe-seal{opacity:0;pointer-events:none}
.fe-card-wrap{position:absolute;left:50%;bottom:calc(var(--h)*.06);width:var(--cw);height:var(--ch);z-index:2;transition:transform .5s cubic-bezier(.3,.7,.2,1),bottom 1s cubic-bezier(.5,0,.2,1);touch-action:none;perspective:1200px}
[data-stage=peek] .fe-card-wrap{cursor:grab;transition:transform .55s cubic-bezier(.3,.7,.2,1)}
[data-stage=out] .fe-card-wrap,[data-stage=flip] .fe-card-wrap,[data-stage=done] .fe-card-wrap{transform:translate(-50%,0) scale(1.08);bottom:calc(var(--h)*.42);z-index:7;transition:transform 1s cubic-bezier(.5,0,.2,1),bottom 1s cubic-bezier(.5,0,.2,1)}
.fe-card{position:absolute;inset:0;transform-style:preserve-3d;transition:transform 1s cubic-bezier(.6,0,.2,1)}
.fe-card.flipped{transform:rotateY(180deg)}
.fe-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:4px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:7% 6%;text-align:center;overflow:hidden;background:${PAPER_LIGHT},linear-gradient(170deg,#fff7ea,#f6e8d2 60%,#efdcc0);background-blend-mode:multiply;box-shadow:0 18px 40px rgba(0,0,0,.45),inset 0 0 0 1px rgba(150,110,50,.25)}
.fe-face::before{content:"";position:absolute;inset:8px;border:1px solid transparent;border-radius:2px;background:${GOLD} border-box;-webkit-mask:linear-gradient(#000 0 0) padding-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.fe-reveal{transform:rotateY(180deg)}
.fe-mini{position:relative;font-family:var(--en);font-size:8.5px;font-weight:600;letter-spacing:.34em;text-transform:uppercase;color:#8b6a3a}
.fe-mark{position:relative;font-family:var(--en);font-weight:700;font-size:calc(var(--w)*.085);letter-spacing:-.03em;color:#3b0e1b;line-height:1}
.fe-mark i{font-family:var(--it);font-weight:400;font-style:italic;color:#9c7035;letter-spacing:0;margin:0 .12em}
.fe-name{position:relative;font-family:var(--zh);font-weight:400;font-size:13px;letter-spacing:.24em;color:#3b0e1b;margin-top:-4px}
.fe-amt{position:relative;display:flex;align-items:baseline;gap:6px;color:#3b0e1b;line-height:.9}
.fe-amt i{font-family:var(--it);font-style:italic;font-weight:400;font-size:calc(var(--w)*.25);letter-spacing:-.01em;background:linear-gradient(180deg,#5b1626,#3b0e1b);-webkit-background-clip:text;background-clip:text;color:transparent}
.fe-amt small{font-family:var(--zh);font-weight:300;font-size:15px;letter-spacing:.1em;color:#6f322e}
[data-stage=done]:not(.instant) .fe-amt{animation:amtIn .9s cubic-bezier(.2,.7,.2,1) .1s both}
.fe-sheen{position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,240,205,.75) 48%,rgba(255,255,255,.0) 60%);transform:translateX(-120%);pointer-events:none;mix-blend-mode:soft-light}
[data-stage=done]:not(.instant) .fe-sheen{animation:sheen 1.6s ease .35s}
.fe-hint{text-align:center;min-height:16px;margin-top:-6px;color:var(--candle);opacity:.85}
.fe-hint:not(:empty){animation:hintIn .6s ease both}
.instant .fe-env{display:none}
.instant .fe-card-wrap,.instant .fe-card,.instant .fe-flap{transition:none!important}
@keyframes sealPulse{0%,100%{box-shadow:0 4px 12px rgba(0,0,0,.45),inset 0 0 0 3px rgba(255,236,190,.25),0 0 0 0 rgba(242,201,138,.0)}50%{box-shadow:0 4px 12px rgba(0,0,0,.45),inset 0 0 0 3px rgba(255,236,190,.25),0 0 0 9px rgba(242,201,138,.12)}}
@keyframes amtIn{from{opacity:0;transform:translateY(10px) scale(.96);filter:blur(4px)}}
@keyframes sheen{to{transform:translateX(120%)}}
@keyframes hintIn{from{opacity:0;transform:translateY(4px)}}
@media (prefers-reduced-motion:reduce){.fe-env,.fe-flap,.fe-card,.fe-card-wrap,.fe-half{transition-duration:.01s!important}}
`;
