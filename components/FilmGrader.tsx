'use client';
import { useEffect, useRef, useState } from 'react';
import { FilmGL } from '@/lib/filmgl';
import { FILM_LOOKS, lookOf } from '@/lib/filmLooks';
import { fixDuration } from '@/lib/videoDuration';

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/**
 * 濾鏡試色：拿不調色的完整影片，即時套濾鏡播放。點濾鏡馬上換，不用重新剪。
 * 選好按「存成完整影片」，照目前濾鏡從頭錄一次（約 15 秒），存成大家看到的那支。
 */
export default function FilmGrader({ raw, look, onLook, onSaved, busy: outerBusy, total = 0 }: { total?: number; raw: string; look: string; onLook: (id: string) => void; onSaved: (url: string, look: string) => void; busy?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<FilmGL | null>(null);
  const raf = useRef(0);
  const audio = useRef<{ ac: AudioContext; dest: MediaStreamAudioDestinationNode } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [saving, setSaving] = useState<'' | 'recording' | 'uploading'>('');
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

  function apply(id: string) {
    const g = gl.current; if (!g) return;
    const l = lookOf(id), lut = l.lut();
    if (lut) g.setLut(lut);
    g.smooth = 0; g.sharp = l.sharp; g.lutAmount = lut ? l.amount : 0; g.film = l.film; g.grain = l.film;
  }
  function draw() { const v = video.current; if (v && gl.current && v.readyState >= 2) gl.current.render(v, false); }

  useEffect(() => {
    const c = canvas.current; if (!c) return;
    gl.current = FilmGL.create(c);
    if (!gl.current) { setFailed(true); return; }
    apply(look);
    const loop = () => { draw(); const v = video.current; if (v) setT(v.currentTime); raf.current = requestAnimationFrame(loop); };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [raw]); // eslint-disable-line react-hooks/exhaustive-deps

  function ensureAudio() {
    const v = video.current!;
    if (!audio.current) {
      const ac = new AudioContext();
      const src = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination();
      src.connect(ac.destination); src.connect(dest);
      audio.current = { ac, dest };
    }
    audio.current.ac.resume().catch(() => { });
    return audio.current;
  }

  function toggle() {
    const v = video.current; if (!v || saving) return;
    ensureAudio();
    if (v.paused) { if (v.ended) v.currentTime = 0; v.play().catch(() => { }); } else v.pause();
  }

  async function save() {
    const v = video.current, c = canvas.current; if (!v || !c || saving) return;
    const { dest } = ensureAudio();
    v.pause(); v.currentTime = 0;
    await new Promise(r => v.addEventListener('seeked', r, { once: true }));
    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
    const stream = new MediaStream([...c.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const done = new Promise<void>(r => { rec.onstop = () => r(); });
    setSaving('recording'); setMsg('');
    rec.start(500);
    await v.play().catch(() => { });
    await new Promise<void>(r => { const end = () => { v.removeEventListener('ended', end); r(); }; v.addEventListener('ended', end); });
    rec.stop(); await done;
    setSaving('uploading');
    try {
      const blob = new Blob(chunks, { type: (mime || 'video/mp4').split(';')[0] });
      const r1 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mime: blob.type }) });
      const j1 = await r1.json(); if (!r1.ok) throw new Error(j1.error);
      const up = await fetch(j1.uploadUrl, { method: 'PUT', headers: { 'Content-Type': j1.contentType, 'x-upsert': 'true' }, body: blob });
      if (!up.ok) throw new Error('上傳失敗');
      const r2 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: j1.path, look }) });
      const j2 = await r2.json(); if (!r2.ok) throw new Error(j2.error);
      onSaved(j2.url, look);
      setMsg(`已用「${lookOf(look).label}」存成完整影片，也會同步到 Google 雲端`);
    } catch (e) { setMsg(e instanceof Error ? e.message : '存檔失敗'); }
    setSaving('');
  }

  const busy = !!saving || !!outerBusy;
  return (
    <div>
      <div className="fp-row">
        <span className="fp-lab">濾鏡</span>
        {FILM_LOOKS.map(l => (
          <button key={l.id} title={l.note} className={`fp-chip${look === l.id ? ' on' : ''}`} disabled={saving === 'recording'} onClick={() => onLook(l.id)}>{l.label}</button>
        ))}
      </div>
      <p className="fnt" style={{ margin: '0 0 10px' }}>{lookOf(look).note}</p>
      <div style={{ position: 'relative', aspectRatio: ratio, width: tall ? `min(100%, calc(70vh * ${ratioNum}))` : '100%', margin: '0 auto', background: '#000', overflow: 'hidden', borderRadius: 4 }}>
        <canvas ref={canvas} width={1280} height={720} onClick={toggle} style={{ width: '100%', height: '100%', display: 'block', cursor: 'pointer' }} />
        <video ref={video} src={raw} crossOrigin="anonymous" playsInline preload="auto" style={{ display: 'none' }}
          onLoadedMetadata={e => { const el = e.currentTarget; const c = canvas.current; if (c && el.videoWidth) { c.width = el.videoWidth; c.height = el.videoHeight; setRatio(`${el.videoWidth} / ${el.videoHeight}`); } fixDuration(el, d => { setDur(Math.max(d, total)); el.currentTime = .01; }); }}
          onSeeked={draw} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        {failed && <div className="fnt" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>這個瀏覽器不能即時套濾鏡</div>}
        {saving === 'recording' && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(255,255,255,.12)' }}><i style={{ display: 'block', height: '100%', width: `${dur ? Math.min(100, t / dur * 100) : 0}%`, background: '#e9e4dc' }} /></div>}
      </div>
      <div className="fp-row" style={{ marginTop: 10 }}>
        <button className="fp-chip" disabled={!!saving} onClick={toggle} aria-label={playing ? '暫停' : '播放'} style={{ width: 64, textAlign: 'center' }}>{playing ? '暫停' : '播放'}</button>
        <input type="range" min={0} max={dur || 1} step={.01} value={Math.min(t, dur || 1)} disabled={!!saving}
          onChange={e => { const v = video.current; if (v) v.currentTime = Number(e.target.value); }} style={{ flex: 1, accentColor: '#e9e4dc' }} aria-label="進度" />
        <span className="fnt" style={{ fontVariantNumeric: 'tabular-nums', minWidth: 76, textAlign: 'right' }}>{fmt(t)} / {fmt(dur)}</span>
      </div>
      <div className="fp-row" style={{ marginTop: 10 }}>
        <button className="fp-cta" disabled={busy} onClick={save}>{saving === 'recording' ? '套用中，請停在這頁' : saving === 'uploading' ? '存檔中' : `用「${lookOf(look).label}」存成完整影片`}</button>
      </div>
      {msg && <p className="fnt" style={{ margin: '8px 0 0' }}>{msg}</p>}
    </div>
  );
}
