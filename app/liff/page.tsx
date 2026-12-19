'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { LIFF_ID } from '@/lib/config';
import { storedHandoff, newHandoff, pollHandoff } from '@/lib/handoff-client';

type Mode = 'auto' | 'handoff' | 'lineDone' | 'failed';

/** 從網址讀交接代碼：LINE 打開 liff.line.me 時，參數可能先包在 liff.state 裡 */
function readHandoff(url: URL): string | null {
  const h = url.searchParams.get('h');
  if (h) return h;
  const st = url.searchParams.get('liff.state');
  if (st && st.includes('?')) { try { return new URLSearchParams(st.slice(st.indexOf('?') + 1)).get('h'); } catch { } }
  return null;
}

export default function LiffPage() {
  const [mode, setMode] = useState<Mode>('auto');
  const [msg, setMsg] = useState('正在連到 LINE');
  const [code, setCode] = useState<string | null>(null);
  const [tapped, setTapped] = useState(false);
  const [next, setNext] = useState('/home');
  const busy = useRef(false);

  useEffect(() => {
    (async () => {
      if (!LIFF_ID) { setMode('failed'); setMsg('LINE 登入還沒設定完成，先用手動選名字。'); return; }
      try {
        const url = new URL(window.location.href);
        const handoff = readHandoff(url);
        const direct = url.searchParams.get('direct') === '1';
        const liff = (await import('@line/liff')).default;
        await liff.init({ liffId: LIFF_ID });

        // 不在 LINE App 裡（主畫面 App、Safari、Chrome）：iPhone 上在這裡叫 LINE 登入會在 App 之間跳來跳去、
        // 登入結果也回不到這裡，所以改成帶一組代碼到 LINE App 裡登入，登好再回來接手
        if (!liff.isInClient() && !handoff && !direct) {
          const c = storedHandoff() ?? newHandoff();
          setCode(c); setMode('handoff');
          const n = await pollHandoff(c);
          if (n) window.location.replace(n);
          return;
        }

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
        const r = await fetch('/api/auth/line', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: liff.getIDToken(), handoff }) });
        const j = await r.json();
        if (r.status === 401 && relogin()) return;
        if (!r.ok) throw new Error(j.error || '登入失敗');
        try { sessionStorage.removeItem('xmas-liff-retry'); } catch { }
        // 替主畫面 App 登入的：已經認得是誰就告訴他回去；第一次登入的先選名字，選完那邊一樣會自動進去
        if (j.handoff && j.next === '/home') { setNext(j.next); setMode('lineDone'); return; }
        window.location.replace(j.next);
      } catch (e) {
        setMode('failed'); setMsg(e instanceof Error ? e.message : '登入失敗');
      }
    })();
  }, []);

  // 按了「打開 LINE 登入」之後：每隔幾秒、以及切回這個畫面時，問一下 LINE 那邊登好了沒
  useEffect(() => {
    if (mode !== 'handoff' || !code) return;
    const check = async () => {
      if (busy.current) return;
      busy.current = true;
      const n = await pollHandoff(code);
      busy.current = false;
      if (n) window.location.replace(n);
    };
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', check);
    const t = tapped ? window.setInterval(check, 2500) : 0;
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', check); if (t) clearInterval(t); };
  }, [mode, code, tapped]);

  const wrap = { minHeight: '100dvh', display: 'flex', flexDirection: 'column' as const, justifyContent: 'center', gap: 24 };

  if (mode === 'handoff' && code) {
    const href = `https://liff.line.me/${LIFF_ID}?h=${encodeURIComponent(code)}`;
    return (
      <main className="wrap" style={wrap}>
        <span className="cap">Sign in · LINE</span>
        <div>
          <p style={{ fontSize: 18, margin: '0 0 10px' }}>{tapped ? '等你在 LINE 完成登入…' : '到 LINE App 裡登入'}</p>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.8, margin: 0 }}>
            {tapped
              ? 'LINE 裡出現「登入完成」後，切回這裡就會自動進去。'
              : '加到主畫面的 App 和 LINE 是分開的，要先到 LINE 裡確認身分。按下面的按鈕會打開 LINE，登入完成後回到這裡就會自動進去。'}
          </p>
        </div>
        <a className="btn solid" href={href} onClick={() => setTapped(true)}>{tapped ? '再打開一次 LINE' : '打開 LINE 登入'}</a>
        {tapped && <button className="btn ghost" onClick={async () => { const n = await pollHandoff(code); if (n) window.location.replace(n); }}>我登入好了</button>}
        <div style={{ textAlign: 'center', fontSize: 12, letterSpacing: '.6px' }}>
          <a href="/liff?direct=1" className="faint" style={{ borderBottom: '1px solid var(--hair)', paddingBottom: 2 }}>用電腦的話：在這個瀏覽器直接登入</a>
        </div>
      </main>
    );
  }

  if (mode === 'lineDone') {
    return (
      <main className="wrap" style={wrap}>
        <span className="cap">Sign in · LINE</span>
        <div>
          <p style={{ fontSize: 18, margin: '0 0 10px' }}>登入完成</p>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.8, margin: 0 }}>回到主畫面的 App（或原本的瀏覽器）就會自動進去。也可以直接在 LINE 裡繼續用。</p>
        </div>
        <a className="btn ghost" href={next}>在 LINE 裡繼續</a>
      </main>
    );
  }

  return (
    <main className="wrap" style={wrap}>
      <span className="cap">Sign in · LINE</span>
      <p style={{ fontSize: 18, margin: 0 }}>{msg}{mode === 'failed' ? '' : '…'}</p>
      {mode === 'failed' && <>
        <Link className="btn line" href="/claim">手動選名字</Link>
        <a className="btn ghost" href="/liff" onClick={() => { try { sessionStorage.removeItem('xmas-liff-retry'); } catch { } }}>再試一次</a>
      </>}
    </main>
  );
}
