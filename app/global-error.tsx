'use client';

/** 連版面都載不起來時的最後一道：自己帶樣式，不靠 globals.css */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="zh-Hant">
      <body style={{ margin: 0, minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 28, background: 'linear-gradient(180deg,#0B0708 0%,#140809 45%,#2a0b13 78%,#3B0E1B 100%)', color: 'rgba(251,239,223,.92)', fontFamily: "'PingFang TC','Noto Sans TC',system-ui,sans-serif", letterSpacing: '.04em' }}>
        <div style={{ fontSize: 11, letterSpacing: '.3em', color: 'rgba(251,239,223,.4)' }}>稍等一下</div>
        <h1 style={{ fontWeight: 300, fontSize: 40, margin: '10px 0 6px' }}>Intermission</h1>
        <p style={{ fontSize: 14, color: 'rgba(251,239,223,.62)', margin: '0 0 28px' }}>畫面出了點狀況，重新整理通常就好了。</p>
        <button onClick={() => { reset(); location.reload(); }} style={{ height: 48, padding: '0 32px', borderRadius: 99, border: 0, background: '#FBEFDF', color: '#1a0a0e', fontSize: 15, letterSpacing: '.1em' }}>重新整理</button>
      </body>
    </html>
  );
}
