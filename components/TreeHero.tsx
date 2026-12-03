'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const Tree3D = dynamic(() => import('./Tree3D'), { ssr: false });
export type TreeState = { lit: number; total: number; star: boolean; players: number };

/** 包一層：定時更新點亮數，並顯示刻度 */
export default function TreeHero({ tree, style, showTicks = false }: { tree: TreeState; style?: React.CSSProperties; showTicks?: boolean }) {
  const [t, setT] = useState(tree);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try { const r = await fetch('/api/tree', { cache: 'no-store' }); if (r.ok) setT(await r.json()); } catch { }
    }, 20000);
    return () => clearInterval(id);
  }, []);
  return (
    <div style={{ position: 'relative', ...style }}>
      <Tree3D total={t.total} lit={t.lit} star={t.star} className="tree-canvas" />
      <style>{`.tree-canvas{position:absolute!important;inset:0}.tree-canvas canvas{display:block;width:100%!important;height:100%!important;cursor:grab}`}</style>
      <span className="cap" style={{ position: 'absolute', right: 24, top: 8, pointerEvents: 'none' }}>Drag · 360°</span>
      {showTicks && (
        <div className="wrap" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' }}>
          <div className="ticks">{Array.from({ length: t.total }, (_, i) => <i key={i} className={i < t.lit ? 'on' : ''} />)}</div>
          <div className="cap" style={{ marginTop: 8 }}>{t.lit} / {t.total} lit{t.star ? ' · Star on' : ''}</div>
        </div>
      )}
    </div>
  );
}
