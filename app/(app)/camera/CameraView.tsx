'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FilmGL } from '@/lib/filmgl';
import { addGrain, clarity, digitalFlash } from './filmLook';
import { partyLut } from '@/lib/partyLut';
import { useLive } from '@/components/useLive';
import type { CameraState } from '@/lib/camera';
import BidStrip from './BidStrip';

/** 底片尺寸：135 底片 2:3 直幅 */
const OUT_W = 1200, OUT_H = 1800;
/** 濾鏡強度（12/10 Joe 選 C 清晰版）：磨皮很輕、銳化與局部對比讓五官立體、顆粒減輕 */
const LOOK = { smooth: .15, lut: 1, film: .45, sharp: 1, nativeSharp: .5, glGrain: .2, clarity: .35, grain: .2 };
/** iPhone 相機的照片本身已經銳化過，銳化減半避免出現白邊 */

type Facing = 'environment' | 'user';
type Job = { blob: Blob; facing: Facing; flash: boolean; tries: number };

export default function CameraView({ initial }: { initial: CameraState }) {
  const { s: live, now, load } = useLive();
  const [cam, setCam] = useState(initial);
  const [stage, setStage] = useState<'intro' | 'starting' | 'ready' | 'denied'>('intro');
  const [facing, setFacing] = useState<Facing>('environment');
  const [flash, setFlash] = useState(true);
  const [busy, setBusy] = useState(false);
  const [blink, setBlink] = useState(false);
  const [whiteout, setWhiteout] = useState(false);
  const [pending, setPending] = useState(0);
  const [note, setNote] = useState('');
  /** 測試模式：這次拍的照片（只存在這支手機），拍完馬上看 */
  const [shots, setShots] = useState<{ url: string; blob: Blob }[]>([]);
  const [view, setView] = useState<number | null>(null);
  /** 取景框點開全螢幕 */
  const [full, setFull] = useState(false);
  const touchX = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const glRef = useRef<FilmGL | null | undefined>(undefined);
  const glCanvas = useRef<HTMLCanvasElement | null>(null);
  const queue = useRef<Job[]>([]);
  const draining = useRef(false);
  const audio = useRef<AudioContext | null>(null);

  const refresh = useCallback(async () => {
    try { const r = await fetch('/api/photos', { cache: 'no-store' }); if (r.ok) setCam(await r.json()); } catch { /* ignore */ }
  }, []);
  // 階段變了（例如主辦按結束）就重抓相機狀態
  useEffect(() => { refresh(); }, [live?.phase, refresh]);

  const stop = useCallback(() => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null; }, []);
  useEffect(() => stop, [stop]);
  useEffect(() => { if (!cam.canShoot) stop(); }, [cam.canShoot, stop]);

  async function start(f: Facing = facing) {
    setStage('starting'); setNote('');
    if (!audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audio.current = new AC();
    }
    audio.current?.resume().catch(() => { });
    stop();
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: f, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      streamRef.current = st;
      const v = videoRef.current!;
      v.srcObject = st; v.muted = true; v.setAttribute('playsinline', '');
      await v.play();
      setStage('ready');
    } catch {
      setStage('denied');
    }
  }

  // 已經裝過底片（拍過或這支手機按過「裝上底片」）就直接開取景器，不再出現介紹卡
  const loadedKey = `xmas-film-loaded-${cam.test ? 't' : 'r'}`;
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let was = cam.used > 0;
    try { was = was || localStorage.getItem(loadedKey) === '1'; } catch { /* ignore */ }
    setLoaded(was);
    if (was && cam.canShoot && stage === 'intro') start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stage === 'ready') { setLoaded(true); try { localStorage.setItem(loadedKey, '1'); } catch { /* ignore */ } } }, [stage, loadedKey]);

  function flip() { const f = facing === 'environment' ? 'user' : 'environment'; setFacing(f); start(f); }

  function click() {
    const ac = audio.current; if (!ac) return;
    const t = ac.currentTime;
    // 快門：一聲短促的機械聲＋過片
    const noise = (at: number, dur: number, vol: number, hp: number) => {
      const b = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
      const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      const src = ac.createBufferSource(); src.buffer = b;
      const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
      const g = ac.createGain(); g.gain.value = vol;
      src.connect(f).connect(g).connect(ac.destination); src.start(at);
    };
    noise(t, .05, .5, 1800); noise(t + .07, .04, .3, 2600);
    for (let i = 0; i < 5; i++) noise(t + .25 + i * .06, .03, .12, 900);
  }

  async function torch(on: boolean) {
    const tr = streamRef.current?.getVideoTracks()[0];
    const caps = (tr?.getCapabilities?.() || {}) as { torch?: boolean };
    if (!tr || !caps.torch) return false;
    try { await tr.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }); return true; } catch { return false; }
  }

  /** 把這一格沖成底片調的 JPEG（只在背景處理，拍的人看不到） */
  async function develop(useFlash: boolean, photo?: HTMLImageElement): Promise<Blob | null> {
    const v = videoRef.current;
    if (!photo && (!v || !v.videoWidth)) return null;
    if (glRef.current === undefined) {
      const c = document.createElement('canvas'); c.width = OUT_W; c.height = OUT_H;
      glCanvas.current = c;
      glRef.current = FilmGL.create(c);
      glRef.current?.setLut(partyLut());
    }
    const out = document.createElement('canvas'); out.width = OUT_W; out.height = OUT_H;
    const x = out.getContext('2d')!;
    const gl = glRef.current;
    if (gl && glCanvas.current) {
      gl.smooth = LOOK.smooth; gl.lutAmount = LOOK.lut; gl.film = LOOK.film; gl.sharp = photo ? LOOK.nativeSharp : LOOK.sharp; gl.grain = LOOK.glGrain;
      if (photo) {
        // iPhone 相機拍的照片：已經是真閃光、全畫質，先裁成 2:3 縮到底片尺寸，不再模擬閃光
        const raw = document.createElement('canvas'); raw.width = OUT_W; raw.height = OUT_H;
        const rx = raw.getContext('2d')!; rx.imageSmoothingQuality = 'high';
        const pw = photo.naturalWidth, ph = photo.naturalHeight;
        const sc = Math.max(OUT_W / pw, OUT_H / ph), dw = pw * sc, dh = ph * sc;
        rx.drawImage(photo, (OUT_W - dw) / 2, (OUT_H - dh) / 2, dw, dh);
        gl.render(raw, false);
      } else if (useFlash) {
        // 先在原始畫面做閃光（黑白點、白平衡、衰減），再套派對濾鏡，暖色才不會被閃光的白平衡洗掉
        const raw = document.createElement('canvas'); raw.width = OUT_W; raw.height = OUT_H;
        const rx = raw.getContext('2d')!;
        const sc = Math.max(OUT_W / v!.videoWidth, OUT_H / v!.videoHeight), dw = v!.videoWidth * sc, dh = v!.videoHeight * sc;
        rx.drawImage(v!, (OUT_W - dw) / 2, (OUT_H - dh) / 2, dw, dh);
        digitalFlash(rx, OUT_W, OUT_H);
        gl.render(raw, false);
      } else gl.render(v!, facing === 'user'); // 自拍存出來跟取景一樣是鏡像（Joe 12/7 定）
      x.drawImage(glCanvas.current, 0, 0);
      useFlash = false;
    } else {
      const src = photo || v!;
      const sw = photo ? photo.naturalWidth : v!.videoWidth, sh = photo ? photo.naturalHeight : v!.videoHeight;
      const sc = Math.max(OUT_W / sw, OUT_H / sh), dw = sw * sc, dh = sh * sc;
      x.save(); if (!photo && facing === 'user') { x.translate(OUT_W, 0); x.scale(-1, 1); }
      x.drawImage(src, (OUT_W - dw) / 2, (OUT_H - dh) / 2, dw, dh); x.restore();
    }
    if (useFlash && !photo) digitalFlash(x, OUT_W, OUT_H);
    clarity(x, OUT_W, OUT_H, LOOK.clarity);
    addGrain(x, OUT_W, OUT_H, LOOK.grain);
    return new Promise(res => out.toBlob(b => res(b), 'image/jpeg', .9));
  }

  /** 開閃光用後鏡頭：交給 iPhone 內建相機拍（真閃光、全畫質），照片只交給網頁，不會進相簿 */
  const nativeRef = useRef<HTMLInputElement>(null);
  const useNative = flash && facing === 'environment';
  async function onNative(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f || cam.left - pending <= 0) return;
    setBusy(true); setNote('沖洗中');
    try {
      const url = URL.createObjectURL(f);
      const img = new Image(); img.src = url; await img.decode();
      const blob = await develop(false, img);
      URL.revokeObjectURL(url);
      click();
      await finish(blob, true);
      setNote(n => n === '沖洗中' ? '' : n);
    } catch { setNote('這張沒拍到，再按一次'); setBusy(false); }
    revive();
  }
  /** 從 iPhone 相機回來時，取景框的畫面可能被系統停掉，重新接上 */
  function revive() {
    const tr = streamRef.current?.getVideoTracks()[0];
    if (!tr || tr.readyState !== 'live' || tr.muted || videoRef.current?.paused) start(facing);
  }
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible' && stage === 'ready') revive(); };
    document.addEventListener('visibilitychange', on); window.addEventListener('focus', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('focus', on); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  async function shoot() {
    if (busy || stage !== 'ready' || cam.left - pending <= 0) return;
    if (useNative) { nativeRef.current?.click(); return; }
    setBusy(true);
    let lit = false;
    if (flash) {
      if (facing === 'user') { setWhiteout(true); await wait(180); }
      else { lit = await torch(true); if (lit) await wait(260); }
    }
    click();
    const useFlash = flash && facing === 'environment'; // 補光燈太弱，不管有沒有開到都補上閃光的底片感
    const blob = await develop(useFlash);
    if (lit) torch(false);
    setWhiteout(false);
    await finish(blob, flash);
  }

  async function finish(blob: Blob | null, flashUsed: boolean) {
    setBlink(true); setTimeout(() => setBlink(false), 120);
    navigator.vibrate?.(20);
    if (blob && cam.test) {
      const url = URL.createObjectURL(blob);
      setShots(a => [{ url, blob }, ...a]);
      setTimeout(() => setView(0), 450);
    }
    if (blob) {
      queue.current.push({ blob, facing, flash: flashUsed, tries: 0 });
      setPending(n => n + 1);
      drain();
    } else setNote('這張沒拍到，再按一次');
    setTimeout(() => setBusy(false), 700); // 過片時間
  }

  async function drain() {
    if (draining.current) return;
    draining.current = true;
    while (queue.current.length) {
      const job = queue.current[0];
      try {
        const r = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ facing: job.facing, flash: job.flash }) });
        const j = await r.json();
        if (r.status === 409) { queue.current.shift(); setPending(n => n - 1); setNote(j.error); await refresh(); continue; }
        if (!r.ok) throw new Error(j.error);
        setCam(c => ({ ...c, used: j.no, left: j.left, canShoot: j.left > 0 }));
        queue.current.shift(); setPending(n => n - 1);
        // 格子已經佔好，接下來慢慢傳，失敗就重試
        uploadLater(j.uploadUrl, j.id, job.blob);
      } catch {
        job.tries++;
        setNote('網路不穩，照片先存在手機，等一下自動補傳');
        await wait(Math.min(15000, 1500 * job.tries));
      }
    }
    draining.current = false;
    setNote(n => n.startsWith('網路不穩') ? '' : n);
  }

  async function uploadLater(url: string, id: string, blob: Blob) {
    for (let i = 0; i < 8; i++) {
      try {
        const up = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: blob });
        if (up.ok) { await fetch('/api/photos/done', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }); return; }
      } catch { /* retry */ }
      await wait(2000 * (i + 1));
    }
  }

  /** 叫出系統分享選單，iPhone 選「儲存影像」就會進相簿；不支援的瀏覽器才退回下載 */
  async function saveToPhotos(url: string) {
    const shot = shots.find(x => x.url === url); if (!shot) return;
    const file = new File([shot.blob], `30-is-the-new-20-${Date.now()}.jpg`, { type: 'image/jpeg' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file] }); } catch { /* 使用者取消 */ }
      return;
    }
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
  }

  async function reload() {
    try {
      const r = await fetch('/api/photos', { method: 'DELETE' });
      const j = await r.json();
      if (!r.ok) { setNote(j.error); return; }
      shots.forEach(u => URL.revokeObjectURL(u.url));
      setShots([]); setCam(j); setNote('換好新的一捲了');
      if (stage !== 'ready') start();
    } catch { setNote('網路不穩，再按一次'); }
  }

  const left = Math.max(0, cam.left - pending);
  const out = !cam.canShoot && !cam.developed && cam.left <= 0;

  const shot = view != null ? shots[view] : null;
  const swipe = (dx: number) => {
    if (view == null || Math.abs(dx) < 40) return;
    // 往右滑看前一張（比較早拍的），往左滑看下一張
    setView(v => v == null ? v : Math.min(shots.length - 1, Math.max(0, v + (dx > 0 ? 1 : -1))));
  };

  return (
    <main className="cam">
      {live && <div className="cam-top"><BidStrip s={live} now={now} load={load} /></div>}

      {cam.developed ? (
        <Gone title="In the" it="darkroom." sub={`你拍了 ${cam.used} 張。底片已經收去沖洗，回憶頁準備好時會在這裡通知你。`} />
      ) : !cam.visible ? (
        <Gone title="Not" it="yet." sub={cam.eventDay ? '到現場在 LIVE 按「我到了」報到，相機就會解鎖。' : '底片相機 12/25 當晚報到後才會開放。'} />
      ) : (
        <div className={`shoot${full ? ' full' : ''}`}>
          <div className="vf-box">
            <div className={`vf${blink ? ' blink' : ''}`} onClick={() => { if (stage === 'ready') setFull(f => !f); }}>
              <video ref={videoRef} playsInline muted style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined, opacity: stage === 'ready' ? 1 : 0 }} />
              <i className="vf-c tl" /><i className="vf-c tr" /><i className="vf-c bl" /><i className="vf-c br" />
              {full && <button className="vf-x" onClick={e => { e.stopPropagation(); setFull(false); }} aria-label="縮小取景框"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.3" /></svg></button>}
              {stage !== 'ready' && !out && (loaded
                ? <Resume stage={stage} onStart={() => start()} />
                : <Intro stage={stage} onStart={() => start()} />)}
              {out && <div className="vf-msg"><div className="it" style={{ fontSize: 34, color: 'var(--candle)' }}>That&apos;s a wrap.</div><p className="muted" style={{ fontSize: 13, marginTop: 10 }}>16 張拍完了，等主辦按下結束就會沖洗。</p></div>}
              {note && stage === 'ready' && <div className="vf-note">{note}</div>}
            </div>
          </div>

          <div className="cam-ctl">
            <button className={`cam-sm${flash ? ' on' : ''}`} onClick={() => { const on = !flash; setFlash(on); setNote(on && facing === 'environment' ? '開閃光會改用 iPhone 相機拍，拍完按「使用照片」' : ''); }} aria-label="閃光燈" disabled={stage !== 'ready'}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M10 1.5 3.5 10H9l-1 6.5L14.5 8H9l1-6.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" fill={flash ? 'currentColor' : 'none'} /></svg>
              <span>{flash ? 'Flash' : 'Off'}</span>
            </button>
            <input ref={nativeRef} type="file" accept="image/*" capture="environment" onChange={onNative} hidden />
            <button className="shutter" onClick={shoot} disabled={stage !== 'ready' || busy || left <= 0} aria-label="按快門"><span /></button>
            <button className="cam-sm" onClick={flip} aria-label="切換前後鏡頭" disabled={stage !== 'ready'}>
              <svg width="20" height="18" viewBox="0 0 20 18" fill="none"><path d="M2 6.5V15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-3L12.5 3h-5L6 5.5H3a1 1 0 0 0-1 1Z" stroke="currentColor" strokeWidth="1.2" /><path d="M7 11a3 3 0 0 0 5.5 1.5M13 10a3 3 0 0 0-5.5-1.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" /></svg>
              <span>{facing === 'user' ? 'Selfie' : 'Back'}</span>
            </button>
          </div>

          <div className="cam-foot">
            <div className="cam-left"><span className="thin" style={{ fontSize: 22 }}>{String(left).padStart(2, '0')}</span><span className="cap" style={{ marginLeft: 6 }}>/ {cam.roll} left</span></div>
            {cam.test && <>
              <button className="btn small line" style={{ flex: 'none', width: 'auto', padding: '0 14px' }} onClick={reload}>重裝底片</button>
              {shots.length > 0 && <button className="cam-thumb" onClick={() => setView(0)} aria-label="看拍好的照片"><img src={shots[0].url} alt="" /><span>{shots.length}</span></button>}
            </>}
          </div>
        </div>
      )}

      {shot && (
        <div className="test-view" role="dialog" aria-label="成像預覽"
          onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={e => { if (touchX.current != null) swipe(e.changedTouches[0].clientX - touchX.current); touchX.current = null; }}>
          <div className="tv-top">
            <span className="cap">Test print · {shots.length - view!} / {shots.length}</span>
            <button className="vf-x" style={{ position: 'static' }} onClick={() => setView(null)} aria-label="關閉"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.3" /></svg></button>
          </div>
          <div className="tv-img">
            <img key={shot.url} src={shot.url} alt="拍好的照片" />
            {view! < shots.length - 1 && <button className="tv-nav l" onClick={() => setView(view! + 1)} aria-label="前一張" />}
            {view! > 0 && <button className="tv-nav r" onClick={() => setView(view! - 1)} aria-label="下一張" />}
          </div>
          <div className="tv-act">
            <button className="btn solid" onClick={() => saveToPhotos(shot.url)}>存到相簿</button>
            <button className="btn line" onClick={() => setView(null)}>繼續拍</button>
          </div>
        </div>
      )}
      {whiteout && <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 97, background: '#fffaf2' }} />}
      <style>{CSS}</style>
    </main>
  );
}

function Intro({ stage, onStart }: { stage: string; onStart: () => void }) {
  return (
    <div className="vf-msg" style={{ textAlign: 'left', alignItems: 'stretch' }}>
      <span className="cap" style={{ color: 'var(--candle)' }}>One roll · Sixteen frames</span>
      <h2 className="disp" style={{ fontSize: 34, margin: '10px 0 16px' }}>今晚的<span className="it brick" style={{ marginLeft: 4 }}>disposable.</span></h2>
      <ol className="muted" style={{ fontSize: 13, paddingLeft: 18, margin: 0, lineHeight: 2 }}>
        <li>每人一捲 16 張，拍了不能刪，也不能先看</li>
        <li>主辦按下「結束」後統一沖洗，出現在回憶頁</li>
        <li>有禮物開標時，上方會出現出價列，邊拍邊標</li>
      </ol>
      {stage === 'denied' && <p style={{ fontSize: 12, color: 'var(--candle)', marginTop: 14, lineHeight: 1.7 }}>打不開相機。請到手機設定允許這個 App 使用相機，再按一次。</p>}
      <button className="btn solid" style={{ marginTop: 22 }} disabled={stage === 'starting'} onClick={onStart}>{stage === 'starting' ? '裝底片中' : stage === 'denied' ? '再試一次' : '裝上底片'}</button>
    </div>
  );
}

/** 已經裝過底片：只需要重新打開取景器 */
function Resume({ stage, onStart }: { stage: string; onStart: () => void }) {
  return (
    <div className="vf-msg">
      <span className="cap" style={{ color: 'var(--candle)' }}>{stage === 'starting' ? 'Opening' : 'Viewfinder off'}</span>
      {stage === 'denied' && <p style={{ fontSize: 12, color: 'var(--candle)', margin: '10px 0 0', lineHeight: 1.7 }}>打不開相機。請到手機設定允許使用相機，再按一次。</p>}
      {stage !== 'starting' && <button className="btn line" style={{ marginTop: 16, width: 'auto', padding: '0 22px' }} onClick={onStart}>打開取景器</button>}
    </div>
  );
}

function Gone({ title, it, sub }: { title: string; it: string; sub: string }) {
  return (
    <div className="wrap" style={{ marginTop: 40 }}>
      <h1 className="disp" style={{ fontSize: 'clamp(38px,11vw,52px)', margin: 0 }}>{title} <span className="it brick">{it}</span></h1>
      <p className="muted" style={{ fontSize: 13, margin: '12px 0 0', lineHeight: 1.8 }}>{sub}</p>
      <Link href="/live" className="btn line" style={{ marginTop: 28 }}>回到 LIVE</Link>
    </div>
  );
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

const CSS = `
.cam-top{position:fixed;left:0;right:0;top:0;z-index:95;padding-top:var(--safe-t,0px)}
.bidstrip{position:relative;display:flex;align-items:center;gap:12px;padding:10px 16px 12px;background:rgba(28,11,15,.94);border-bottom:1px solid var(--hair);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:var(--t1);font-size:13px;overflow:hidden;animation:bsIn .3s cubic-bezier(.2,.8,.2,1)}
.bidstrip.urgent{border-bottom-color:rgba(242,201,138,.5)}
.bs-kw{font-size:12px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.04em}
.bs-bid{all:unset;flex:none;height:40px;padding:0 14px;border-radius:99px;background:var(--cream);color:var(--black);font-size:12px;letter-spacing:.12em;cursor:pointer;white-space:nowrap}
.bs-bid[disabled]{background:transparent;border:1px solid var(--hair);color:var(--t3);cursor:default}
.bs-go{font-size:12px;color:var(--candle);letter-spacing:.12em}
.bs-bar{position:absolute;left:0;right:0;bottom:0;height:1px;background:var(--candle);transform-origin:left;transition:transform .2s linear}
@keyframes bsIn{from{transform:translateY(-100%)}}
.cam{position:relative;height:calc(100dvh - 104px - var(--safe-b));display:flex;flex-direction:column;overflow:hidden}
.shoot{flex:1;min-height:0;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 14px) 20px 6px}
.shoot.full{position:fixed;inset:0;z-index:90;background:#050304;padding:env(safe-area-inset-top,0px) 0 calc(env(safe-area-inset-bottom,0px) + 10px)}
.vf-box{flex:1;min-height:0;display:flex;justify-content:center;align-items:center}
.vf{position:relative;height:100%;max-width:100%;aspect-ratio:2/3;border-radius:6px;overflow:hidden;background:#070405;box-shadow:inset 0 0 0 1px var(--hair),0 20px 60px rgba(0,0,0,.45);cursor:zoom-in}
.shoot.full .vf{border-radius:0;box-shadow:none;cursor:zoom-out}
.vf video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:opacity .4s}
.vf.blink::after{content:'';position:absolute;inset:0;background:#000}
.vf-c{position:absolute;width:18px;height:18px;border-color:rgba(251,239,223,.55);border-style:solid;border-width:0;pointer-events:none;z-index:2}
.vf-c.tl{left:12px;top:12px;border-left-width:1px;border-top-width:1px}.vf-c.tr{right:12px;top:12px;border-right-width:1px;border-top-width:1px}
.vf-c.bl{left:12px;bottom:12px;border-left-width:1px;border-bottom-width:1px}.vf-c.br{right:12px;bottom:12px;border-right-width:1px;border-bottom-width:1px}
.vf-msg{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:28px 26px;background:linear-gradient(180deg,rgba(11,7,8,.7),rgba(42,11,19,.92));cursor:default}
.vf-x{all:unset;position:absolute;top:14px;right:14px;z-index:4;width:36px;height:36px;border-radius:99px;display:grid;place-items:center;color:var(--cream);background:rgba(8,4,5,.45);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);cursor:pointer}
.vf-note{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:3;max-width:86%;padding:7px 14px;border-radius:99px;background:rgba(8,4,5,.6);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:12px;color:var(--t1);text-align:center}
.cam-ctl{flex:none;display:flex;align-items:center;justify-content:space-between;margin-top:14px;padding:0 6px}
.shoot.full .cam-ctl{padding:0 34px}
.cam-sm{all:unset;width:64px;display:flex;flex-direction:column;align-items:center;gap:6px;color:var(--t2);cursor:pointer;font-family:var(--en);font-size:9px;letter-spacing:.28em;text-transform:uppercase}
.cam-sm.on{color:var(--candle)}
.cam-sm[disabled]{opacity:.3;cursor:default}
.shutter{all:unset;width:72px;height:72px;border-radius:99px;border:1px solid rgba(251,239,223,.55);display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.shutter span{width:56px;height:56px;border-radius:99px;background:var(--cream);transition:transform .12s,background .2s}
.shutter:active span{transform:scale(.9)}
.shutter[disabled]{opacity:.35;cursor:default}
.cam-foot{flex:none;display:flex;align-items:center;gap:10px;margin-top:12px;min-height:44px}
.shoot.full .cam-foot{padding:0 24px}
.cam-left{flex:1;display:flex;align-items:baseline}
.cam-thumb{all:unset;position:relative;flex:none;width:30px;height:44px;border-radius:3px;overflow:hidden;cursor:pointer;box-shadow:0 0 0 1px var(--hair)}
.cam-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.cam-thumb span{position:absolute;right:2px;bottom:2px;font-size:9px;line-height:1;padding:2px 3px;border-radius:3px;background:rgba(8,4,5,.7);color:var(--cream)}
.test-view{position:fixed;inset:0;z-index:96;background:rgba(8,4,5,.97);display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 10px) 20px calc(env(safe-area-inset-bottom,0px) + 16px);animation:fadeIn .25s ease-out;touch-action:pan-y}
.tv-top{flex:none;display:flex;align-items:center;justify-content:space-between;min-height:44px}
.tv-img{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;margin:10px 0 16px}
.tv-img img{max-width:100%;max-height:100%;border-radius:3px;box-shadow:0 20px 60px rgba(0,0,0,.6);animation:develop 1s ease-out;user-select:none;-webkit-user-drag:none}
.tv-nav{all:unset;position:absolute;top:0;bottom:0;width:28%;cursor:pointer}
.tv-nav.l{left:0}.tv-nav.r{right:0}
.tv-act{flex:none;display:flex;gap:10px}
.tv-act .btn{flex:1}
@keyframes develop{from{filter:brightness(1.8) saturate(0) blur(4px);opacity:.3}}
@keyframes fadeIn{from{opacity:0}}
`;
