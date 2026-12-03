'use client';
import { useState } from 'react';

export default function ClaimList({ list, guest = false }: { list: { id: string; name: string; disabled: boolean; bound: boolean }[]; guest?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  async function pick(id: string) {
    setBusy(id); setErr('');
    const r = await fetch('/api/auth/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ participantId: id }) });
    const j = await r.json();
    if (!r.ok) { setErr(j.error || '失敗了'); setBusy(null); return; }
    window.location.replace(j.next);
  }
  async function asGuest() {
    setBusy('guest'); setErr('');
    const r = await fetch('/api/auth/line-guest', { method: 'POST' });
    const j = await r.json();
    if (!r.ok) { setErr(j.error || '失敗了'); setBusy(null); return; }
    window.location.replace(j.next);
  }
  return (<>
    <div style={{ borderTop: '1px solid var(--hair)' }}>
      {list.map((p, i) => (
        <button key={p.id} disabled={p.disabled || !!busy} onClick={() => pick(p.id)}
          style={{ all: 'unset', boxSizing: 'border-box', width: '100%', display: 'flex', alignItems: 'baseline', gap: 16, padding: '18px 0', borderBottom: '1px solid var(--hair)', cursor: 'pointer', opacity: p.disabled ? .35 : 1 }}>
          <span className="cap" style={{ width: 22 }}>{String(i + 1).padStart(2, '0')}</span>
          <span style={{ fontSize: 20, letterSpacing: '.12em', flex: 1 }}>{p.name}</span>
          <span className="faint" style={{ fontSize: 11 }}>{busy === p.id ? '進場中' : p.bound ? '已綁定' : ''}</span>
        </button>
      ))}
    </div>
    {guest && (
      <div style={{ marginTop: 28 }}>
        <p className="faint" style={{ fontSize: 12, margin: '0 0 10px' }}>名單上沒有你？你是來看熱鬧、一起錄合唱的特別來賓。</p>
        <button className="btn line" disabled={!!busy} onClick={asGuest}>{busy === 'guest' ? '進場中' : '我是來賓'}</button>
      </div>
    )}
    {err && <p className="err">{err}</p>}
  </>);
}
