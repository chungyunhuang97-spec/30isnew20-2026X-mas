'use client';
import { useState } from 'react';
export default function AdminLogin() {
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.reload(); else { setErr((await r.json()).error || '登入失敗'); setBusy(false); }
  }
  return (
    <main className="wrap" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <span className="cap">Greenroom · 主辦後台</span>
      <h1 className="disp" style={{ fontSize: 40, margin: '14px 0 30px' }}>Back<span className="it brick">stage</span></h1>
      <form onSubmit={go} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <label className="field"><span className="cap">Password</span>
          <input type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" />
        </label>
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
        <button className="btn solid" disabled={busy || !pw}>進入後台</button>
      </form>
    </main>
  );
}
