'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LIFF_ID } from '@/lib/config';

export default function LiffPage() {
  const [msg, setMsg] = useState('正在連到 LINE');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    (async () => {
      if (!LIFF_ID) { setFailed(true); setMsg('LINE 登入還沒設定完成，先用手動選名字。'); return; }
      try {
        const liff = (await import('@line/liff')).default;
        await liff.init({ liffId: LIFF_ID });
        if (!liff.isLoggedIn()) { liff.login({ redirectUri: window.location.href }); return; }
        const idToken = liff.getIDToken();
        if (!idToken) { liff.logout(); liff.login({ redirectUri: window.location.href }); return; }
        setMsg('驗證身分中');
        const r = await fetch('/api/auth/line', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || '登入失敗');
        window.location.replace(j.next);
      } catch (e) {
        setFailed(true); setMsg(e instanceof Error ? e.message : '登入失敗');
      }
    })();
  }, []);
  return (
    <main className="wrap" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 24 }}>
      <span className="cap">Sign in · LINE</span>
      <p style={{ fontSize: 18, margin: 0 }}>{msg}{failed ? '' : '…'}</p>
      {failed && <>
        <Link className="btn line" href="/claim">手動選名字</Link>
        <a className="btn ghost" href="/liff">再試一次</a>
      </>}
    </main>
  );
}
