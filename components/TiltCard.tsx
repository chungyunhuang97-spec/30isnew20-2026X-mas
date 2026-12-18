'use client';
import { useEffect, useRef } from 'react';

/**
 * 讓裡面的小卡像拿在手上：平常慢慢漂浮、微微轉角度；手指拖曳可以轉到各個角度看，放開後彈回去。
 * 只用 CSS 的平面透視（不用 preserve-3d），iPhone Safari 的毛玻璃才不會壞掉。
 */
export default function TiltCard({ children, className }: { children: React.ReactNode; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const glare = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current, c = card.current, g = glare.current; if (!el || !c || !g) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rx = 0, ry = 0, vx = 0, vy = 0; // 目前角度與速度（度）
    let drag: { x: number; y: number; rx: number; ry: number; id: number } | null = null;
    let tx = 0, ty = 0; // 拖曳時的目標角度
    let raf = 0, last = performance.now();
    const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));

    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, rx, ry, id: e.pointerId };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      ty = clamp(drag.ry + (e.clientX - drag.x) * .32, 48);
      tx = clamp(drag.rx - (e.clientY - drag.y) * .28, 34);
    };
    const up = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) drag = null; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);

    const frame = (now: number) => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const t = now / 1000;
      // 沒拖的時候目標是緩慢漂浮的小角度
      const fx = still ? 0 : Math.sin(t * .7) * 4 + Math.sin(t * 1.3) * 1.2;
      const fy = still ? 0 : Math.sin(t * .5 + 1) * 7;
      const gx = drag ? tx : fx, gy = drag ? ty : fy;
      // 彈簧：拖曳時跟手（硬一點），放開時帶一點回彈
      const k = drag ? 260 : 60, damp = drag ? 30 : 9;
      vx += ((gx - rx) * k - vx * damp) * dt; vy += ((gy - ry) * k - vy * damp) * dt;
      rx += vx * dt; ry += vy * dt;
      const lift = still ? 0 : Math.sin(t * .9) * 4;
      c.style.transform = `perspective(900px) translateY(${lift.toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      // 反光跟著角度滑過卡面
      g.style.backgroundPosition = `${(50 - ry * 1.6).toFixed(1)}% ${(50 + rx * 1.6).toFixed(1)}%`;
      g.style.opacity = String(Math.min(1, .35 + (Math.abs(rx) + Math.abs(ry)) / 40));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
    };
  }, []);

  return (
    <div ref={host} className={className} style={{ touchAction: 'none', cursor: 'grab', userSelect: 'none', WebkitUserSelect: 'none' }}>
      <div ref={card} style={{ position: 'relative', willChange: 'transform' }}>
        {children}
        <div ref={glare} aria-hidden style={{ position: 'absolute', inset: '18px 6px 22px', borderRadius: 16, pointerEvents: 'none', mixBlendMode: 'screen',
          background: 'linear-gradient(115deg,rgba(255,255,255,0) 35%,rgba(255,246,232,.16) 48%,rgba(242,201,138,.10) 54%,rgba(255,255,255,0) 66%) 50% 50%/250% 250% no-repeat' }} />
      </div>
    </div>
  );
}
