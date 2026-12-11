'use client';
import { useEffect } from 'react';

/** 底部彈出的面板。open=false 時不渲染 */
export default function Sheet({ open, onClose, children, label, center = false, padBottom }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string; center?: boolean; padBottom?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  if (center) return (
    <div role="dialog" aria-modal="true" aria-label={label} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(5,3,4,.66)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', paddingBottom: padBottom || '16px', animation: 'fadeIn .18s ease-out' }}>
      <div onClick={e => e.stopPropagation()}
        style={{ position: 'relative', width: '100%', maxWidth: 440, maxHeight: padBottom ? `calc(100dvh - 16px - ${padBottom})` : 'calc(100dvh - 32px)', overflowY: 'auto', background: 'linear-gradient(180deg,#1c0b0f,#2a0b13)', border: '1px solid var(--hair)', borderRadius: 22, padding: '22px 22px 22px', boxShadow: '0 30px 80px rgba(0,0,0,.55)', animation: 'popIn .28s cubic-bezier(.2,.8,.2,1)' }}>
        <button onClick={onClose} aria-label="關閉" style={{ all: 'unset', position: 'absolute', right: 14, top: 14, width: 32, height: 32, borderRadius: 99, display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'var(--t2)', background: 'rgba(251,239,223,.06)', zIndex: 2 }}>
          <svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" /></svg>
        </button>
        {children}
      </div>
      <style>{`@keyframes fadeIn{from{opacity:0}}@keyframes popIn{from{transform:scale(.94) translateY(8px);opacity:0}}`}</style>
    </div>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label={label} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(5,3,4,.62)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', animation: 'fadeIn .18s ease-out' }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '88dvh', overflowY: 'auto', background: 'linear-gradient(180deg,#1a0a0d,#2a0b13)', borderTop: '1px solid var(--hair)', borderRadius: '18px 18px 0 0', padding: '10px 24px calc(24px + var(--safe-b))', animation: 'sheetUp .26s cubic-bezier(.2,.8,.2,1)' }}>
        <div style={{ width: 36, height: 3, borderRadius: 3, background: 'var(--hair)', margin: '0 auto 18px' }} />
        {children}
      </div>
      <style>{`@keyframes fadeIn{from{opacity:0}}@keyframes sheetUp{from{transform:translateY(40px);opacity:.4}}`}</style>
    </div>
  );
}
