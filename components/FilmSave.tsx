'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * 完整合唱：播放＋存到相簿。
 * iPhone 的「儲存影片」要從系統分享選單進去，而且分享必須在點擊當下呼叫，
 * 所以卡片一出現就先把影片下載好，點按鈕時直接叫出分享選單。
 */
export default function FilmSave({ compact }: { compact?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState('');
  const loading = useRef(false);

  useEffect(() => {
    fetch('/api/film').then(r => r.json()).then(j => { if (j.url) { setUrl(j.url); prefetch(j.url, j.ext || 'mp4'); } }).catch(() => { });
  }, []);

  async function prefetch(u: string, ext: string) {
    if (loading.current) return; loading.current = true;
    try {
      const b = await (await fetch(u)).blob();
      setFile(new File([b], `30-is-the-new-20-merry-xmas.${ext}`, { type: b.type || (ext === 'webm' ? 'video/webm' : 'video/mp4') }));
    } catch { setMsg('影片下載失敗，請重新整理再試一次'); }
  }

  async function save() {
    if (!file) return;
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file] }); setMsg('在選單裡點「儲存影片」就會存進相簿'); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  if (!url) return null;
  return (
    <section style={{ margin: compact ? '0 0 22px' : '0 0 28px' }}>
      <span className="cap" style={{ color: 'var(--candle)' }}>The film</span>
      <h2 className="disp" style={{ fontSize: 28, margin: '4px 0 12px' }}>Merry <span className="it">X&rsquo;mas</span></h2>
      <video src={url} controls playsInline preload="metadata" style={{ width: '100%', aspectRatio: '4 / 3', background: '#000', borderRadius: 4, display: 'block' }} />
      <button className="btn solid" style={{ marginTop: 14 }} onClick={save} disabled={!file}>{file ? '存到相簿' : '影片準備中'}</button>
      {msg && <p className="muted" style={{ fontSize: 12, margin: '8px 0 0', textAlign: 'center' }}>{msg}</p>}
    </section>
  );
}
