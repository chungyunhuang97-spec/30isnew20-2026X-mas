'use client';
import { useState } from 'react';
export default function GuestForm() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go(e: React.FormEvent) {
    e.preventDefault(); if (!name.trim()) return;
    setBusy(true); setErr('');
    const r = await fetch('/api/auth/guest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nickname: name }) });
    const j = await r.json();
    if (!r.ok) { setErr(j.error || '失敗了'); setBusy(false); return; }
    window.location.replace(j.next);
  }
  return (
    <form onSubmit={go} style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <label className="field"><span className="cap">Nickname</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={16} placeholder="大家怎麼叫你" autoComplete="nickname" />
      </label>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <button className="btn solid" disabled={busy || !name.trim()}>{busy ? '進場中' : '進場'}</button>
    </form>
  );
}
