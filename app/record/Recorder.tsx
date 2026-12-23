'use client';
import VideoPlayer from '@/components/VideoPlayer';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CLIP_SECONDS } from '@/lib/config';
import { timeline, type Line } from '@/lib/lyrics';
import SongSheet from './SongSheet';
import { FilmGL } from '@/lib/filmgl';
import { partyLut } from '@/lib/partyLut';
import { allowMicrophone, resetAudioSession } from '@/lib/audioSession';

type Phase = 'off' | 'starting' | 'ready' | 'count' | 'rec' | 'review' | 'uploading' | 'done' | 'fallback';
type Props = { lineNo: number; line: Line; practice: boolean; makeup?: boolean; note: string | null; hasExisting: boolean; dateLabel: string };

// 12/18 Joe 嫌畫質低：從 960x720 拉到 1440x1080（成片 9:16 會裁中間，原本只剩 405px 寬）
const W = 1440, H = 1080, BEAT = .6;
// avc1.42E01E 是 Baseline 3.0，最大只到 720x576，1440x1080 會被 iPhone 拒絕，所以先試 High 4.0
const MIMES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export default function Recorder({ lineNo, line, practice, makeup = false, note, hasExisting, dateLabel }: Props) {
  const [phase, setPhase] = useState<Phase>('off');
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(-1);
  const [hearing, setHearing] = useState(false);
  const [err, setErr] = useState('');
  const [clip, setClip] = useState<{ url: string; blob: Blob; mime: string; offset: number; fromFile?: boolean } | null>(null);
  const [submittedBefore, setSubmittedBefore] = useState(hasExisting);
  const [song, setSong] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  useEffect(() => {
    let seen = false; try { seen = localStorage.getItem('xmas-song-heard') === '1'; localStorage.setItem('xmas-song-heard', '1'); } catch { }
    if (!seen || new URLSearchParams(window.location.search).has('song')) setSong(true);
  }, []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const rafRef = useRef(0);
  const glRef = useRef<FilmGL | null | undefined>(undefined);
  const [look, setLook] = useState(true);
  const lookRef = useRef(true);
  useEffect(() => { lookRef.current = look; }, [look]);
  const tl = useMemo(() => timeline(line, CLIP_SECONDS), [line]);

  useEffect(() => () => { stopCamera(); cancelAnimationFrame(rafRef.current); audioRef.current?.close().catch(() => { }); }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  function stopCamera() { cancelAnimationFrame(rafRef.current); streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null; }

  function supported() {
    return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
      && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  }

  function ensureAudio() {
    allowMicrophone();
    if (!audioRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audioRef.current = new AC();
    }
    audioRef.current?.resume().catch(() => { });
    return audioRef.current;
  }

  async function startCamera() {
    setErr('');
    ensureAudio();
    if (!supported()) { setPhase('fallback'); return; }
    setPhase('starting');
    try {
      const audio = { echoCancellation: true, noiseSuppression: false, autoGainControl: true };
      // 先要高畫質，手機不給就退回原本的 1280x960，不要直接跳去系統相機
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1440 } }, audio })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio }))
        // 音訊類型若被設成只能播放，iPhone 會拒絕麥克風：交回自動再試一次
        .catch(() => { resetAudioSession(); return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio }); });
      streamRef.current = s;
      const v = videoRef.current!;
      v.srcObject = s; v.muted = true;
      await v.play();
      startPreview();
      setPhase('ready');
    } catch {
      setErr('打不開相機或麥克風。請允許權限，或改用系統相機錄。');
      setPhase('fallback');
    }
  }

  function tone(midi: number, at: number, dur: number, vol = .11, type: OscillatorType = 'triangle') {
    const ac = audioRef.current; if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .02);
    g.gain.setValueAtTime(vol, at + Math.max(.03, dur - .08)); g.gain.linearRampToValueAtTime(0, at + dur);
    o.connect(g).connect(ac.destination); o.start(at); o.stop(at + dur + .02);
  }

  /** 3、2、1 拍點用這句的第一個音，大家才會從同一個調起音。最後一拍要短，開唱前收乾淨才不會錄進歌裡 */
  function countIn(t0: number) {
    for (let i = 0; i < 3; i++) tone(tl[0].midi, t0 + i * BEAT, i < 2 ? .3 : .12);
  }

  function ensureGL() {
    const c = canvasRef.current; if (!c) return null;
    if (glRef.current === undefined) {
      c.width = W; c.height = H;
      glRef.current = FilmGL.create(c);
      // 跟底片相機同一個色調（淡富士＋熱紅酒，Joe 12/9 定）
      glRef.current?.setLut(partyLut());
    }
    return glRef.current;
  }

  function startPreview() {
    cancelAnimationFrame(rafRef.current);
    const loop = () => { draw(); rafRef.current = requestAnimationFrame(loop); };
    loop();
  }

  function draw() {
    const v = videoRef.current, c = canvasRef.current; if (!v || !c) return;
    const gl = ensureGL();
    if (gl) { gl.smooth = lookRef.current ? .5 : 0; gl.lutAmount = 0; gl.film = 0; gl.render(v, true); return; } // 錄影只留美肌，濾鏡等成片時再選
    const x = c.getContext('2d')!;
    const vw = v.videoWidth || W, vh = v.videoHeight || H;
    const scale = Math.max(W / vw, H / vh), dw = vw * scale, dh = vh * scale;
    x.save(); x.translate(W, 0); x.scale(-1, 1);
    x.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
    x.restore();
  }

  /** 錄之前先聽一次這句：3 拍倒數接旋律，不錄影 */
  function hear() {
    const ac = ensureAudio(); if (!ac || hearing) return;
    const t0 = ac.currentTime + .05;
    countIn(t0);
    const mt = t0 + 3 * BEAT; tl.forEach(n => tone(n.midi, mt + n.start, n.dur * .92));
    setHearing(true); setTimeout(() => setHearing(false), (3 * BEAT + CLIP_SECONDS) * 1000 + 200);
  }

  function record() {
    const ac = audioRef.current, s = streamRef.current; if (!s) return;
    setClip(null); setErr('');
    setPhase('count'); setCount(3); setElapsed(-1);
    const t0 = ac ? ac.currentTime + .05 : 0;
    // 3、2、1 拍點
    if (ac) countIn(t0);
    [2, 1].forEach((n, i) => setTimeout(() => setCount(n), (i + 1) * BEAT * 1000));

    const c = canvasRef.current!;
    if (!glRef.current) { c.width = W; c.height = H; }
    startPreview();

    // 倒數一開始就開錄（手機開錄有 0.1 到 0.4 秒延遲），記下「第一拍」在檔案裡的位置，合唱時用來對齊
    const songAt = performance.now() + 50 + 3 * BEAT * 1000;
    const vs = c.captureStream(30);
    const mixed = new MediaStream([...vs.getVideoTracks(), ...s.getAudioTracks()]);
    const mime = MIMES.find(m => MediaRecorder.isTypeSupported(m)) || '';
    const chunks: Blob[] = [];
    let recAt = performance.now();
    // 依序試：指定格式＋高位元率 → 只給位元率 → 什麼都不指定；建立或開始失敗就換下一組，都不行才改用系統相機
    const tries: (MediaRecorderOptions | undefined)[] = [mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined, { videoBitsPerSecond: 8_000_000 }, undefined];
    let rec: MediaRecorder | null = null;
    for (const o of tries) {
      try {
        const r = new MediaRecorder(mixed, o);
        r.onstart = () => { recAt = performance.now(); };
        r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        r.onstop = () => {
          vs.getTracks().forEach(t => t.stop());
          const type = (r.mimeType || mime || 'video/mp4').split(';')[0];
          const blob = new Blob(chunks, { type });
          setClip({ url: URL.createObjectURL(blob), blob, mime: type, offset: Math.max(0, Math.round(songAt - recAt)) });
          setPhase('review'); setElapsed(-1);
        };
        r.start(250);
        rec = r; break;
      } catch { /* 換下一組 */ }
    }
    if (!rec) { setErr('這支手機不支援網頁錄影，改用系統相機錄。'); setPhase('fallback'); cancelAnimationFrame(rafRef.current); return; }
    const recorder = rec;
    // 錄影時不放旋律（會被錄進去）；要聽旋律請在錄之前按「先聽這句」
    setTimeout(() => {
      setPhase('rec');
      const tick = () => {
        const e = (performance.now() - songAt) / 1000;
        setElapsed(Math.max(0, e));
        if (e < CLIP_SECONDS) requestAnimationFrame(tick);
      };
      tick();
    }, Math.max(0, songAt - performance.now()));
    setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, songAt - performance.now() + CLIP_SECONDS * 1000 + 150);
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    const type = f.type || (f.name.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
    setClip({ url: URL.createObjectURL(f), blob: f, mime: type, offset: 0, fromFile: true });
    setPhase('review');
    e.target.value = '';
  }

  async function submit() {
    if (!clip) return;
    if (practice) { setPhase('done'); return; }
    setPhase('uploading'); setErr('');
    try {
      const r1 = await fetch('/api/clips/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lineNo, mime: clip.mime }) });
      const j1 = await r1.json(); if (!r1.ok) throw new Error(j1.error);
      const up = await fetch(j1.uploadUrl, { method: 'PUT', headers: { 'Content-Type': j1.contentType, 'x-upsert': 'true' }, body: clip.blob });
      if (!up.ok) throw new Error('上傳失敗，網路不穩的話再試一次');
      const r2 = await fetch('/api/clips/commit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lineNo, path: j1.path, mime: j1.contentType, offset: clip.offset }) });
      const j2 = await r2.json(); if (!r2.ok) throw new Error(j2.error);
      stopCamera(); setSubmittedBefore(true); setPhase('done');
      // 交出去就直接回樹，看自己那顆燈亮起來（淡出後用前端導頁，樹不用重新下載）
      if (!practice) { setLeaving(true); setTimeout(() => {
        // 順序不能反：refresh 還沒跑完就 push 會被 Next 丟掉，合唱頁會繼續用錄影前預先載入的舊畫面（還寫著「錄今天的 3 秒」）
        router.push(j2.replaced ? '/home?redo=1' : `/home?lit=${lineNo}`); router.refresh();
      }, 650); }
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : '上傳失敗'); setPhase('review');
    }
  }

  const live = phase === 'ready' || phase === 'count' || phase === 'rec';
  const words = line.words.map((w, i) => {
    const ns = tl.filter(n => n.word === i);
    const a = ns[0].start, b = ns[ns.length - 1].start + ns[ns.length - 1].dur;
    const p = elapsed < 0 ? (phase === 'count' ? 0 : 1) : Math.max(0, Math.min(1, (elapsed - a) / (b - a)));
    return { w, p };
  });

  return (
    <main className="wrap rec-fix">
      {/* 12/18：整頁固定一頁、不捲動，頂端留安全區，主畫面模式下上面不會被狀態列蓋住或模糊 */}
      <style>{`.rec-fix{position:fixed;inset:0;height:100dvh;overflow:hidden;overscroll-behavior:none;padding-top:calc(env(safe-area-inset-top,0px) + 16px);padding-bottom:calc(24px + var(--safe-b))}
html:has(main.rec-fix),body:has(main.rec-fix){overflow:hidden;overscroll-behavior:none;height:100%}
@media (max-height:700px){.rec-fix h1{font-size:28px!important}}`}</style>
      <div className="row">
        <Link href="/chorus" className="cap" style={{ color: 'var(--t2)', padding: '6px 0' }}>Back</Link>
        <span className="cap">Line {String(lineNo).padStart(2, '0')} · {practice ? 'Practice' : dateLabel}</span>
      </div>
      <div className="row" style={{ margin: '16px 0 14px', alignItems: 'flex-end' }}>
        <h1 className="disp" style={{ fontSize: 34, margin: 0 }}>Sing <span className="it brick">along</span></h1>
        {/* 12/18 Joe：先聽這句跟聽整首放在一起 */}
        <div style={{ display: 'flex', gap: 14 }}>
          <button onClick={hear} disabled={hearing || phase === 'count' || phase === 'rec'} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: hearing ? 'var(--candle)' : 'var(--t2)', borderBottom: '1px solid var(--hair)' }}>{hearing ? '播放中' : '先聽這句'}</button>
          <button onClick={() => setSong(true)} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: 'var(--t2)', borderBottom: '1px solid var(--hair)' }}>聽整首</button>
        </div>
      </div>
      {note && <p className="muted" style={{ fontSize: 13, margin: '0 0 14px' }}>{note}</p>}

      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#000', overflow: 'hidden', borderRadius: 16 }}>
        <video ref={videoRef} playsInline muted autoPlay
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', opacity: 0, pointerEvents: 'none' }} />
        <canvas ref={canvasRef} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: live ? 'block' : 'none' }} />
        {phase === 'review' || phase === 'uploading' ? (
          clip && <div style={{ position: 'absolute', inset: 0 }}>
            <VideoPlayer key={clip.url} src={clip.url} fit="cover" autoPlay
              start={clip.offset / 1000} end={clip.fromFile ? undefined : clip.offset / 1000 + CLIP_SECONDS} />
          </div>
        ) : null}
        {!live && phase !== 'review' && phase !== 'uploading' && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--t3)', fontSize: 12, letterSpacing: '.2em' }}>
            {phase === 'done' ? (practice ? '練習完成' : '交出去了') : phase === 'starting' ? '開啟相機中' : '4 : 3'}
          </div>
        )}
        {/* KTV 歌詞 */}
        {phase !== 'review' && phase !== 'uploading' && <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '14px 16px 26px', background: 'linear-gradient(180deg,rgba(11,7,8,.72),rgba(11,7,8,0))', textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--en)', fontWeight: 500, fontSize: 'clamp(17px,5vw,22px)', letterSpacing: '-.01em', lineHeight: 1.3 }}>
            {words.map((x, i) => (
              <span key={i} style={{
                backgroundImage: `linear-gradient(90deg,var(--candle) ${x.p * 100}%,rgba(251,239,223,.55) ${x.p * 100}%)`,
                WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', marginRight: '.28em',
              }}>{x.w}</span>
            ))}
          </div>
        </div>}
        {phase === 'count' && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(11,7,8,.35)' }}>
            <span className="thin" style={{ fontSize: 140, color: 'var(--cream)' }}>{count}</span>
          </div>
        )}
        {phase === 'rec' && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(251,239,223,.15)' }}>
            <i style={{ display: 'block', height: '100%', width: `${Math.min(100, elapsed / CLIP_SECONDS * 100)}%`, background: 'var(--candle)' }} />
          </div>
        )}
        {phase === 'rec' && <span className="cap" style={{ position: 'absolute', right: 12, bottom: 12, color: 'var(--candle)' }}>Rec</span>}
        {/* 12/18 Joe：美肌開關放進錄影畫面裡 */}
        {phase === 'ready' && (
          <button onClick={() => setLook(!look)} aria-pressed={look}
            style={{ all: 'unset', cursor: 'pointer', position: 'absolute', right: 10, bottom: 10, padding: '6px 12px', borderRadius: 99, fontSize: 12, letterSpacing: '.04em', background: 'rgba(11,7,8,.55)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', border: '1px solid rgba(251,239,223,.18)', color: 'var(--t1)' }}>
            美肌 <span className={look ? 'candle' : 'faint'}>{look ? '開' : '關'}</span>
          </button>
        )}
      </div>
      <input ref={fileRef} type="file" accept="video/*" capture="user" onChange={onFile} style={{ display: 'none' }} />

      <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}

        {(phase === 'off' || phase === 'starting') && <>
          <button className="btn solid" onClick={startCamera} disabled={phase === 'starting'}>開啟相機</button>
          <p className="faint" style={{ fontSize: 12, margin: 0 }}>錄影時不會放旋律，想先抓音可以按「先聽這句」。按下錄影後 3、2、1 倒數，接著錄 3 秒，歌詞會照節奏一個字一個字亮起。</p>
        </>}

        {phase === 'ready' && <button className="btn solid" onClick={record}>開始錄</button>}

        {(phase === 'count' || phase === 'rec') && <button className="btn line" disabled>{phase === 'count' ? '準備' : '錄影中'}</button>}

        {(phase === 'review' || phase === 'uploading') && <>
          <button className="btn solid" onClick={submit} disabled={phase === 'uploading'}>
            {phase === 'uploading' ? '上傳中' : practice ? '好，練習結束' : submittedBefore ? '用這段取代原本的' : '交出去'}
          </button>
          <button className="btn line" disabled={phase === 'uploading'} onClick={() => { setClip(null); if (streamRef.current) setPhase('ready'); else if (supported()) startCamera(); else fileRef.current?.click(); }}>重錄</button>
          <p className="faint" style={{ fontSize: 12, margin: 0, textAlign: 'center' }}>可以暫停、拖進度條重看，滿意再交出去</p>
        </>}

        {phase === 'fallback' && <>
          <button className="btn solid" onClick={() => fileRef.current?.click()}>用系統相機錄</button>
          <p className="faint" style={{ fontSize: 12, margin: 0 }}>這個瀏覽器沒辦法直接在網頁裡錄。改用手機相機錄一段約 3 秒、橫向或直向都可以，邊唱上面那句。</p>
        </>}

        {phase === 'done' && <>
          <p style={{ margin: 0, fontSize: 15 }}>{practice ? '感覺對了就好，正式那天再來。' : '收到了，樹上又亮了一顆燈。'}</p>
          <Link className="btn solid" href="/home">回去看樹</Link>
          {!practice && <button className="btn ghost" onClick={() => { setClip(null); startCamera(); }}>不滿意，再錄一次</button>}
        </>}
      </div>
      {leaving && (
        <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 95, background: 'var(--black)', display: 'grid', placeItems: 'center', animation: 'leaveIn .6s ease both' }}>
          <span className="cap" style={{ color: 'var(--candle)' }}>Lighting your bulb</span>
          <style>{`@keyframes leaveIn{from{opacity:0}}`}</style>
        </div>
      )}
      <SongSheet open={song} onClose={() => setSong(false)} todayLine={practice ? null : lineNo} todayLabel={makeup ? '補錄這句' : '今天這句'} />
    </main>
  );
}
