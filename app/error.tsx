'use client';
import { useEffect } from 'react';

/** 全站錯誤畫面：不出現英文錯誤訊息，給一個重新整理 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <Curtain title="Intermission" en="稍等一下" body="畫面出了點狀況，重新整理通常就好了。" action={<button className="btn solid" onClick={() => { reset(); location.reload(); }}>重新整理</button>} />;
}

export function Curtain({ title, en, body, action }: { title: string; en: string; body: string; action: React.ReactNode }) {
  return (
    <main style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '24px 28px calc(24px + var(--safe-b))' }}>
      <span className="cap">{en}</span>
      <h1 style={{ fontFamily: 'var(--en)', fontWeight: 300, fontSize: 40, letterSpacing: '.01em', margin: '10px 0 6px', color: 'var(--t1)' }}>{title}</h1>
      <p className="muted" style={{ fontSize: 14, margin: '0 0 28px', maxWidth: 300 }}>{body}</p>
      <div style={{ width: '100%', maxWidth: 280 }}>{action}</div>
    </main>
  );
}
