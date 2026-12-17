'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * 可以放大看細節的照片：兩指縮放、放大後一指拖曳、點兩下放大或還原。
 * 沒放大時，外面的左右滑換張照常可用（外層用 onZoom 知道現在有沒有放大）。
 */
export default function ZoomImage({ src, alt, className, onZoom, resetKey }: { src: string; alt: string; className?: string; onZoom?: (zoomed: boolean) => void; /** 這個值變了才回到原尺寸（沒給就是換 src 時） */ resetKey?: string | number }) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const tr = useRef(t); tr.current = t;
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ s: number; x: number; y: number; d: number; cx: number; cy: number } | null>(null);
  const lastTap = useRef(0);
  const [anim, setAnim] = useState(false);

  useEffect(() => { setT({ s: 1, x: 0, y: 0 }); }, [resetKey ?? src]);
  useEffect(() => { onZoom?.(t.s > 1.01); }, [t.s > 1.01]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 拖曳範圍：放大後照片邊緣不能拖進畫面裡 */
  const clamp = (s: number, x: number, y: number) => {
    const b = box.current?.getBoundingClientRect(), i = img.current;
    if (!b || !i) return { s, x, y };
    const w = i.offsetWidth * s, h = i.offsetHeight * s;
    const mx = Math.max(0, (w - b.width) / 2), my = Math.max(0, (h - b.height) / 2);
    return { s, x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };
  const center = (e: { clientX: number; clientY: number }) => {
    const b = box.current!.getBoundingClientRect();
    return { x: e.clientX - b.left - b.width / 2, y: e.clientY - b.top - b.height / 2 };
  };
  /** 以 (px, py) 為中心縮放到 s */
  const zoomAt = (s: number, px: number, py: number, from = tr.current) => {
    s = Math.min(5, Math.max(1, s));
    const k = s / from.s;
    return clamp(s, px - (px - from.x) * k, py - (py - from.y) * k);
  };

  const down = (e: React.PointerEvent) => {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setAnim(false);
    const p = [...pts.current.values()];
    if (p.length === 2) {
      const c = center({ clientX: (p[0].x + p[1].x) / 2, clientY: (p[0].y + p[1].y) / 2 });
      start.current = { ...tr.current, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx: c.x, cy: c.y };
    } else if (p.length === 1) {
      const now = Date.now();
      if (now - lastTap.current < 280) { // 點兩下
        const c = center(e);
        setAnim(true);
        setT(tr.current.s > 1.01 ? { s: 1, x: 0, y: 0 } : zoomAt(2.5, c.x, c.y));
        lastTap.current = 0; start.current = null; return;
      }
      lastTap.current = now;
      start.current = { ...tr.current, d: 0, cx: e.clientX, cy: e.clientY };
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.current.values()], st = start.current; if (!st) return;
    if (p.length >= 2 && st.d) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const c = center({ clientX: (p[0].x + p[1].x) / 2, clientY: (p[0].y + p[1].y) / 2 });
      const z = zoomAt(st.s * d / st.d, st.cx, st.cy, st);
      setT(clamp(z.s, z.x + c.x - st.cx, z.y + c.y - st.cy));
    } else if (p.length === 1 && tr.current.s > 1.01) {
      setT(clamp(st.s, st.x + e.clientX - st.cx, st.y + e.clientY - st.cy));
    }
  };
  const up = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    const p = [...pts.current.values()];
    if (p.length === 1) start.current = { ...tr.current, d: 0, cx: p[0].x, cy: p[0].y };
    else if (!p.length) { start.current = null; if (tr.current.s < 1.05) { setAnim(true); setT({ s: 1, x: 0, y: 0 }); } }
  };
  const wheel = (e: React.WheelEvent) => { const c = center(e); setAnim(false); setT(zoomAt(tr.current.s * Math.exp(-e.deltaY / 300), c.x, c.y)); };

  const zoomed = t.s > 1.01;
  return (
    <div ref={box} className={className} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
      style={{ touchAction: 'none', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
      <img ref={img} src={src} alt={alt} draggable={false}
        style={{ transform: `translate(${t.x}px,${t.y}px) scale(${t.s})`, transformOrigin: 'center', transition: anim ? 'transform .25s ease' : 'none', willChange: 'transform' }} />
    </div>
  );
}
