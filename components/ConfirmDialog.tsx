'use client';
import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * 畫面內的確認視窗，取代瀏覽器內建的 confirm / prompt。
 * 有些瀏覽器（App 內建瀏覽器等）會直接擋掉內建跳出框，按了等於沒按。
 * type：要求輸入指定文字才能確認（例如「清空」）。
 */
type Ask = { title: string; body?: string; ok?: string; type?: string; danger?: boolean };
export function useConfirm() {
  const [q, setQ] = useState<(Ask & { resolve: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const ask = useCallback((a: Ask) => new Promise<boolean>(resolve => { setTyped(''); setQ({ ...a, resolve }); }), []);
  const close = (v: boolean) => { q?.resolve(v); setQ(null); };
  const ready = !q?.type || typed.trim() === q.type;
  const node = q ? (
    <div onClick={() => close(false)} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(6,6,7,.7)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <form onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); if (ready) close(true); }}
        style={{ width: 'min(420px,100%)', borderRadius: 16, padding: '20px 20px 16px', background: '#1b1b1e', border: '1px solid rgba(255,244,230,.2)', boxShadow: '0 20px 50px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,244,230,.16)', color: 'var(--t1)' }}>
        <div style={{ fontSize: 16, marginBottom: 8 }}>{q.title}</div>
        {q.body && <p style={{ fontSize: 13, color: 'var(--t2)', lineHeight: 1.7, margin: '0 0 12px' }}>{q.body}</p>}
        {q.type && <input autoFocus value={typed} onChange={e => setTyped(e.target.value)} placeholder={`輸入「${q.type}」`}
          style={{ width: '100%', boxSizing: 'border-box', font: 'inherit', fontSize: 15, color: 'var(--t1)', background: 'rgba(0,0,0,.3)', border: '1px solid rgba(255,244,230,.25)', borderRadius: 10, padding: '10px 12px', marginBottom: 14 }} />}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={() => close(false)} style={btn(false)}>取消</button>
          <button type="submit" autoFocus={!q.type} disabled={!ready} style={{ ...btn(true), opacity: ready ? 1 : .4, cursor: ready ? 'pointer' : 'default' }}>{q.ok || '確定'}</button>
        </div>
      </form>
    </div>
  ) : null;
  // 掛到 body，避免被方塊的 overflow 或層級蓋住
  return { ask, node: node && typeof document !== 'undefined' ? createPortal(node, document.body) : null };
}
const btn = (solid: boolean): React.CSSProperties => ({
  all: 'unset', cursor: 'pointer', padding: '9px 16px', borderRadius: 10, fontSize: 13,
  ...(solid ? { background: 'var(--cream)', color: '#141414' } : { border: '1px solid rgba(255,244,230,.18)', color: 'var(--t1)' }),
});
