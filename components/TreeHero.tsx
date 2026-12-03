'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const Tree3D = dynamic(() => import('./Tree3D'), { ssr: false });
export type TreeState = { lit: number; total: number; star: boolean; players: number };

/** 包一層：定時更新點亮數，並顯示刻度 */
export default function TreeHero({ tree, style, showTicks = false, celebrate = false, right }: { tree: TreeState; style?: React.CSSProperties; showTicks?: boolean; celebrate?: boolean; right?: string }) {
  const [t, setT] = useState(tree);
  // 剛交完影片：先少亮一顆，再點亮，讓人看到自己那顆燈亮起來
  const [shown, setShown] = useState(celebrate && tree.lit > 0 ? tree.lit - 1 : tree.lit);
  const [note, setNote] = useState(false);
  useEffect(() => {
    if (!celebrate) return;
    window.history.replaceState(null, '', window.location.pathname);
    const a = setTimeout(() => { setShown(-1); setNote(true); }, 1500);
    const b = setTimeout(() => setNote(false), 4600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [celebrate]);
  const litNow = shown < 0 ? t.lit : Math.min(shown, t.lit);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try { const r = await fetch('/api/tree', { cache: 'no-store' }); if (r.ok) setT(await r.json()); } catch { }
    }, 20000);
    return () => clearInterval(id);
  }, []);
  return (
    <div style={{ position: 'relative', ...style, ...(celebrate ? { animation: 'heroIn .9s ease both' } : null) }}>
      <Tree3D total={t.total} lit={litNow} star={t.star} className="tree-canvas" />
      {note && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 3.1s ease both', pointerEvents: 'none' }}>Light {String(t.lit).padStart(2, '0')} is yours</div>}
      <style>{`@keyframes heroIn{from{opacity:0}}@keyframes noteIn{0%{opacity:0;transform:translateY(6px)}15%,75%{opacity:1;transform:none}100%{opacity:0}}`}</style>
      <style>{`.tree-canvas{position:absolute!important;inset:0}.tree-canvas canvas{display:block;width:100%!important;height:100%!important;cursor:grab}`}</style>
      {showTicks && (
        <div className="wrap" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' }}>
          <div className="row"><span className="cap">{litNow} / {t.total} lit{t.star ? ' · Star on' : ''}</span>{right && <span className="cap">{right}</span>}</div>
        </div>
      )}
    </div>
  );
}
