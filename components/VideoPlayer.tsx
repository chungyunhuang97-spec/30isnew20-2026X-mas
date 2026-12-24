'use client';
import { fixDuration } from '@/lib/videoDuration';
import { useEffect, useRef, useState } from 'react';

/**
 * 類 YouTube 的播放器：點畫面播放／暫停、中央大播放鍵、底部進度條可拖、時間、全螢幕。
 * iPhone 不支援元素全螢幕，改用影片本身的全螢幕（webkitEnterFullscreen）。
 * start / end：只播檔案裡的一段（錄影預覽只看那 3 秒），進度條和時間都以這段計算。
 */
const fmt = (t: number) => { if (!isFinite(t)) t = 0; const s = Math.floor(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

type FsVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type FsEl = HTMLDivElement & { webkitRequestFullscreen?: () => void };
type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };

export default function VideoPlayer({ src, ratio = '4 / 3', start = 0, end, autoPlay = false, fit = 'contain', poster }: { src: string; poster?: string; ratio?: string; start?: number; end?: number; autoPlay?: boolean; fit?: 'contain' | 'cover' }) {
  const box = useRef<FsEl>(null);
  const v = useRef<FsVideo>(null);
  const bar = useRef<HTMLDivElement>(null);
  const hideT = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [show, setShow] = useState(true);
  const [fs, setFs] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const onFs = () => { const d = document as FsDoc; setFs(!!(d.fullscreenElement || d.webkitFullscreenElement)); };
    document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
    return () => { document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); clearTimeout(hideT.current); };
  }, []);
  useEffect(() => { setStarted(false); setPlaying(false); setT(0); const el = v.current; if (el && el.readyState >= 1 && Number.isFinite(el.duration)) setDur(el.duration); }, [src]);
  const segEnd = end ?? dur;
  const len = Math.max(0, (isFinite(segEnd) ? segEnd : 0) - start);

  function poke() {
    setShow(true); clearTimeout(hideT.current);
    hideT.current = window.setTimeout(() => { if (v.current && !v.current.paused) setShow(false); }, 2600);
  }
  function toggle() {
    const el = v.current; if (!el) return;
    if (el.paused) { if (end !== undefined && el.currentTime >= end - .05) el.currentTime = start; el.play().catch(() => { }); setStarted(true); } else el.pause();
    poke();
  }
  function seekFrom(clientX: number) {
    const el = v.current, b = bar.current; if (!el || !b) return;
    const r = b.getBoundingClientRect(), f = Math.min(1, Math.max(0, (clientX - r.left) / r.width)); if (!len) return;
    el.currentTime = start + f * len; setT(start + f * len);
  }
  function fullscreen() {
    const d = document as FsDoc, el = box.current, vid = v.current;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.()); return; }
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => vid?.webkitEnterFullscreen?.());
    else if (el?.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else vid?.webkitEnterFullscreen?.();
    poke();
  }

  const pct = len ? Math.min(100, Math.max(0, (t - start) / len * 100)) : 0;
  const ui = show || !playing;
  return (
    <div ref={box} onMouseMove={poke} onTouchStart={poke}
      style={{ position: 'relative', aspectRatio: fs ? undefined : ratio, width: '100%', height: fs ? '100%' : undefined, background: '#000', overflow: 'hidden', borderRadius: fs ? 0 : 4, userSelect: 'none', WebkitUserSelect: 'none' }}>
      <video ref={v} src={src} poster={poster} playsInline preload="metadata" onClick={toggle} autoPlay={autoPlay}
        onPlay={() => { setPlaying(true); poke(); }} onPause={() => { setPlaying(false); setShow(true); }}
        onTimeUpdate={e => { const el = e.currentTarget; if (end !== undefined && el.currentTime >= end) { el.pause(); el.currentTime = end; } setT(el.currentTime); }}
        onLoadedMetadata={e => { const el = e.currentTarget; fixDuration(el, d => { setDur(d); if (start) el.currentTime = start; }); if (autoPlay) setStarted(true); }} onDurationChange={e => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d < 1e6) setDur(d); }}
        onEnded={() => { setPlaying(false); setShow(true); }}
        style={{ width: '100%', height: '100%', objectFit: fit, display: 'block' }} />

      {/* 中央大播放鍵 */}
      {!playing && (
        <button aria-label="播放" onClick={toggle} style={{ all: 'unset', cursor: 'pointer', position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 68, height: 68, borderRadius: '50%', background: 'rgba(11,7,8,.55)', border: '1px solid rgba(251,239,223,.35)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'grid', placeItems: 'center' }}>
          <svg width="22" height="24" viewBox="0 0 22 24"><path d="M3 2 L20 12 L3 22 Z" fill="#fbefdf" /></svg>
        </button>
      )}

      {/* 底部控制列 */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '28px 14px 10px', background: 'linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,.65))', opacity: ui && started ? 1 : started ? 0 : 1, transition: 'opacity .3s', pointerEvents: ui ? 'auto' : 'none' }}>
        <div ref={bar}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); seekFrom(e.clientX); poke(); }}
          onPointerMove={e => { if (e.buttons) seekFrom(e.clientX); }}
          style={{ position: 'relative', height: 18, cursor: 'pointer', touchAction: 'none', display: 'flex', alignItems: 'center' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, height: 3, background: 'rgba(251,239,223,.25)', borderRadius: 2 }} />
          <div style={{ position: 'absolute', left: 0, width: `${pct}%`, height: 3, background: 'var(--candle, #F2C98A)', borderRadius: 2 }} />
          <div style={{ position: 'absolute', left: `calc(${pct}% - 6px)`, width: 12, height: 12, borderRadius: '50%', background: 'var(--candle, #F2C98A)' }} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 2 }}>
          <button aria-label={playing ? '暫停' : '播放'} onClick={toggle} style={{ all: 'unset', cursor: 'pointer', width: 28, height: 28, display: 'grid', placeItems: 'center' }}>
            {playing
              ? <svg width="14" height="16" viewBox="0 0 14 16"><rect x="1" y="1" width="4" height="14" fill="#fbefdf" /><rect x="9" y="1" width="4" height="14" fill="#fbefdf" /></svg>
              : <svg width="14" height="16" viewBox="0 0 14 16"><path d="M1 1 L13 8 L1 15 Z" fill="#fbefdf" /></svg>}
          </button>
          <span style={{ fontSize: 12, letterSpacing: 1, color: 'rgba(251,239,223,.85)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{fmt(t - start)} / {fmt(len)}</span>
          <span style={{ flex: 1 }} />
          <button aria-label={fs ? '離開全螢幕' : '全螢幕'} onClick={fullscreen} style={{ all: 'unset', cursor: 'pointer', width: 28, height: 28, display: 'grid', placeItems: 'center' }}>
            {fs
              ? <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#fbefdf" strokeWidth="1.6"><path d="M6 1v5H1M10 1v5h5M6 15v-5H1M10 15v-5h5" /></svg>
              : <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#fbefdf" strokeWidth="1.6"><path d="M1 6V1h5M15 6V1h-5M1 10v5h5M15 10v5h-5" /></svg>}
          </button>
        </div>
      </div>
    </div>
  );
}
