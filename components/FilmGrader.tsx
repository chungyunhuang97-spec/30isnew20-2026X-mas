'use client';
import { useEffect, useRef, useState } from 'react';
import { FilmGL } from '@/lib/filmgl';
import { FILM_LOOKS, lookOf } from '@/lib/filmLooks';
import { applyLook, gradeFilm } from '@/lib/filmRender';

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/**
 * 濾鏡試色：拿不調色的完整影片，即時套濾鏡播放。點濾鏡馬上換，不用重新剪。
 * 選好按「存成完整影片」，逐格套上濾鏡輸出，存成備用的完整影片；各版型傳給大家在 FilmShare。
 */
export default function FilmGrader({ raw, blob, look, onLook, onSaved }: { raw: string; blob: Blob; look: string; onLook: (id: string) => void; onSaved: (url: string, look: string) => void; }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<FilmGL | null>(null);
  const raf = useRef(0);
  /** 存檔時停掉預覽，把顯示卡讓給輸出 */
  const busy = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [saving, setSaving] = useState<'' | 'rendering' | 'uploading'>('');
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(false);
  /** 畫面比例跟著剪好的影片走（16:9 或 9:16） */
  const [ratio, setRatio] = useState('16 / 9');
  const [rw, rh] = ratio.split(' / ').map(Number); const tall = rh > rw, ratioNum = rw / rh;

  // 換濾鏡：只換 LUT，畫面馬上重畫
  useEffect(() => {
    const g = gl.current; if (!g) return;
    apply(look); draw();
  }, [look]); // eslint-disable-line react-hooks/exhaustive-deps

  function apply(id: string) { if (gl.current) applyLook(gl.current, id); }
  function draw() { const v = video.current; if (v && gl.current && v.readyState >= 2) gl.current.render(v, false); }

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    gl.current = FilmGL.create(c);
    if (!gl.current) { setFailed(true); return; }
    apply(look);
    const loop = () => { if (!busy.current) draw(); const v = video.current; if (v) setT(v.currentTime); raf.current = requestAnimationFrame(loop); };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [raw]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggle() {
    const v = video.current; if (!v || saving) return;
    if (v.paused) { if (v.ended) v.currentTime = 0; v.play().catch(() => { }); } else v.pause();
  }

  async function save() {
    if (saving) return;
    video.current?.pause(); busy.current = true; setSaving('rendering'); setPct(0); setMsg('');
    try {
      const out = await gradeFilm(blob, look, setPct);
      setSaving('uploading');
      const r1 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mime: out.type }) });
      const j1 = await r1.json(); if (!r1.ok) throw new Error(j1.error);
      const up = await fetch(j1.uploadUrl, { method: 'PUT', headers: { 'Content-Type': j1.contentType, 'x-upsert': 'true' }, body: out });
      if (!up.ok) throw new Error('上傳失敗，請再按一次');
      const r2 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: j1.path, look }) });
      const j2 = await r2.json(); if (!r2.ok) throw new Error(j2.error);
      onSaved(j2.url, look);
      setMsg(`已用「${lookOf(look).label}」存成備用的完整影片，也會同步到 Google 雲端`);
    } catch (e) { console.error('film', e); setMsg(e instanceof Error ? e.message : '存檔失敗，請再按一次'); }
    busy.current = false; setSaving('');
  }

  return (
    <div>
      <div className="fp-row">
        <span className="fp-lab">濾鏡</span>
        {FILM_LOOKS.map(l => (
          <button key={l.id} title={l.note} className={`fp-chip${look === l.id ? ' on' : ''}`} disabled={!!saving} onClick={() => onLook(l.id)}>{l.label}</button>
        ))}
      </div>
      <p className="fnt" style={{ margin: '0 0 10px' }}>{lookOf(look).note}</p>
      <div style={{ position: 'relative', aspectRatio: ratio, width: tall ? `min(100%, calc(70vh * ${ratioNum}))` : '100%', margin: '0 auto', background: '#000', overflow: 'hidden', borderRadius: 4 }}>
        <canvas ref={canvas} width={1280} height={720} onClick={toggle} style={{ width: '100%', height: '100%', display: 'block', cursor: 'pointer' }} />
        <video ref={video} src={raw} crossOrigin="anonymous" playsInline preload="auto" style={{ display: 'none' }}
          onLoadedMetadata={e => { const el = e.currentTarget; const c = canvas.current; if (c && el.videoWidth) { c.width = el.videoWidth; c.height = el.videoHeight; setRatio(`${el.videoWidth} / ${el.videoHeight}`); } setDur(el.duration); el.currentTime = .01; }}
          onSeeked={draw} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        {failed && <div className="fnt" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>這個瀏覽器不能即時套濾鏡</div>}
        {saving === 'rendering' && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(255,255,255,.12)' }}><i style={{ display: 'block', height: '100%', width: `${pct * 100}%`, background: '#e9e4dc' }} /></div>}
      </div>
      <div className="fp-row" style={{ marginTop: 10 }}>
        <button className="fp-chip" disabled={!!saving} onClick={toggle} aria-label={playing ? '暫停' : '播放'} style={{ width: 64, textAlign: 'center' }}>{playing ? '暫停' : '播放'}</button>
        <input type="range" min={0} max={dur || 1} step={.01} value={Math.min(t, dur || 1)} disabled={!!saving}
          onChange={e => { const v = video.current; if (v) v.currentTime = Number(e.target.value); }} style={{ flex: 1, accentColor: '#e9e4dc' }} aria-label="進度" />
        <span className="fnt" style={{ fontVariantNumeric: 'tabular-nums', minWidth: 76, textAlign: 'right' }}>{fmt(t)} / {fmt(dur)}</span>
      </div>
      <div className="fp-row" style={{ marginTop: 10 }}>
        <button className="fp-chip" disabled={!!saving} onClick={save}>{saving === 'rendering' ? `套用中 ${Math.round(pct * 100)}%，請停在這頁` : saving === 'uploading' ? '存檔中' : "只存這一支當備用"}</button>
      </div>
      {msg && <p className="fnt" style={{ margin: '8px 0 0' }}>{msg}</p>}
    </div>
  );
}
