'use client';
import { useEffect } from 'react';

/** 底部彈出的面板。open=false 時不渲染 */
export default function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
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
