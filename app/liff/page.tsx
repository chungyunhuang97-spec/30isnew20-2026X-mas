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
        // LIFF 會把上次的 ID token 存在瀏覽器，大約一小時就過期；過期就重新登入拿新的
        const relogin = () => {
          let tried = false; try { tried = sessionStorage.getItem('xmas-liff-retry') === '1'; sessionStorage.setItem('xmas-liff-retry', '1'); } catch { }
          if (tried) return false;
          liff.logout(); liff.login({ redirectUri: window.location.href }); return true;
        };
        const idToken = liff.getIDToken();
        const exp = liff.getDecodedIDToken()?.exp ?? 0;
        if (!idToken || exp * 1000 < Date.now() + 60_000) { if (relogin()) return; }
        setMsg('驗證身分中');
        const r = await fetch('/api/auth/line', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: liff.getIDToken() }) });
        const j = await r.json();
        if (r.status === 401 && relogin()) return;
        if (!r.ok) throw new Error(j.error || '登入失敗');
        try { sessionStorage.removeItem('xmas-liff-retry'); } catch { }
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
        <a className="btn ghost" href="/liff" onClick={() => { try { sessionStorage.removeItem('xmas-liff-retry'); } catch { } }}>再試一次</a>
      </>}
    </main>
  );
}
