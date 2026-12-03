'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const Tree3D = dynamic(() => import('./Tree3D'), { ssr: false });
export type TreeState = { lit: number; total: number; star: boolean; days: boolean[]; players: number };

/** 包一層：定時更新點亮狀態。celebrate = 剛錄完的那一句（第幾天），先暗著再點亮 */
export default function TreeHero({ tree, style, showTicks = false, celebrate = 0, right }: { tree: TreeState; style?: React.CSSProperties; showTicks?: boolean; celebrate?: number; right?: string }) {
  const [t, setT] = useState(tree);
  const [hold, setHold] = useState(celebrate > 0 && tree.days[celebrate - 1] ? celebrate : 0);
  const [note, setNote] = useState(false);
  useEffect(() => {
    if (!celebrate) return;
    window.history.replaceState(null, '', window.location.pathname);
    const a = setTimeout(() => { setHold(0); setNote(true); }, 1500);
    const b = setTimeout(() => setNote(false), 4600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [celebrate]);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try { const r = await fetch('/api/tree', { cache: 'no-store' }); if (r.ok) setT(await r.json()); } catch { }
    }, 20000);
    return () => clearInterval(id);
  }, []);
  const mask = t.days.map((d, i) => d && i + 1 !== hold);
  const litNow = mask.filter(Boolean).length;
  return (
    <div style={{ position: 'relative', ...style, ...(celebrate ? { animation: 'heroIn .9s ease both' } : null) }}>
      <Tree3D total={t.total} mask={mask} star={t.star} className="tree-canvas" />
      {note && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 3.1s ease both', pointerEvents: 'none' }}>Day {String(celebrate).padStart(2, '0')} · lit</div>}
      <style>{`@keyframes heroIn{from{opacity:0}}@keyframes noteIn{0%{opacity:0;transform:translateY(6px)}15%,75%{opacity:1;transform:none}100%{opacity:0}}`}</style>
      <style>{`.tree-canvas{position:absolute!important;inset:0}.tree-canvas canvas{display:block;width:100%!important;height:100%!important;cursor:grab}`}</style>
      {showTicks && (
        <div className="wrap" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' }}>
          <div className="row"><span className="cap">{litNow} / {t.total} days lit{t.star ? ' · Star on' : ''}</span>{right && <span className="cap">{right}</span>}</div>
        </div>
      )}
    </div>
  );
}
