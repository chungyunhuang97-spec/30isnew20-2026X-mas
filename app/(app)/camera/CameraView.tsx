'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FilmGL } from '@/lib/filmgl';
import { addGrain, clarity } from './filmLook';
import { partyLut } from '@/lib/partyLut';
import { useLive } from '@/components/useLive';
import type { CameraState } from '@/lib/camera';
import BidStrip from './BidStrip';
import ZoomImage from '@/components/ZoomImage';

/** 底片尺寸：135 底片 2:3，直拍出直幅、橫拍出橫幅 */
const SHORT = 1200, LONG = 1800;
/**
 * 濾鏡。12/10 起改用 iPhone 內建相機拍（真閃光、全畫質），iPhone 照片本身已經銳化，所以不再額外銳化。
 * 12/11 Joe 選「4 富士底片感」：富士負片調＋熱紅酒 .3＋霧黑，顆粒 .3、暗角 .45（對照 iPhone閃光-底片色調對照.jpg）。
 */
const LOOK = { smooth: .08, lut: 1, film: .45, sharp: .35, glGrain: .2, clarity: 0, grain: .26 }; // 12/14 清晰度調高一點：磨皮減少、加一點銳利

type Job = { blob: Blob; tries: number };

/**
 * 讀 JPEG 的 EXIF：方向（1 到 8）和是不是前鏡頭（iPhone 的鏡頭型號會寫 front camera）。
 * 讀不到就當成方向 1、後鏡頭。
 */
async function exifInfo(f: Blob): Promise<{ orient: number; front: boolean }> {
  const out = { orient: 1, front: false };
  try {
    const b = new DataView(await f.slice(0, 128 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xFFD8) return out;
    let o = 2;
    while (o + 4 < b.byteLength) {
      const marker = b.getUint16(o), len = b.getUint16(o + 2);
      if (marker === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = b.getUint16(t) === 0x4949;
        const str = (e: number) => {
          const n = b.getUint32(e + 4, le), at = n > 4 ? t + b.getUint32(e + 8, le) : e + 8;
          let r = ''; for (let i = 0; i < n && at + i < b.byteLength; i++) { const c = b.getUint8(at + i); if (!c) break; r += String.fromCharCode(c); }
          return r;
        };
        const ifd0 = t + b.getUint32(t + 4, le);
        let sub = 0;
        for (let i = 0, n = b.getUint16(ifd0, le); i < n; i++) {
          const e = ifd0 + 2 + i * 12, tag = b.getUint16(e, le);
          if (tag === 0x0112) out.orient = b.getUint16(e + 8, le);
          if (tag === 0x8769) sub = t + b.getUint32(e + 8, le);
        }
        if (sub) for (let i = 0, n = b.getUint16(sub, le); i < n; i++) {
          const e = sub + 2 + i * 12;
          if (b.getUint16(e, le) === 0xA434) out.front = /front/i.test(str(e)); // LensModel
        }
        return out;
      }
      if ((marker & 0xFF00) !== 0xFF00) break;
      o += 2 + len;
    }
  } catch { /* ignore */ }
  return out;
}

/**
 * 把 iPhone 照片轉正、裁成 2:3（照拍的方向，直的就直、橫的就橫）、縮到底片尺寸。
 * 自拍（前鏡頭）左右翻回來，存成拍的當下在螢幕上看到的樣子。
 */
async function normalize(f: Blob): Promise<HTMLCanvasElement> {
  const { orient, front } = await exifInfo(f);
  const url = URL.createObjectURL(f);
  const img = new Image(); img.src = url; await img.decode();
  URL.revokeObjectURL(url);
  let w = img.naturalWidth, h = img.naturalHeight;
  // 瀏覽器有時沒有照 EXIF 轉正：直拍的照片卻是橫的，自己轉
  const rotate = orient >= 5 && w > h;
  const turn = rotate ? (orient === 6 || orient === 5 ? 90 : -90) : 0;
  if (rotate) [w, h] = [h, w];
  const land = w > h;
  const OUT_W = land ? LONG : SHORT, OUT_H = land ? SHORT : LONG;
  const c = document.createElement('canvas'); c.width = OUT_W; c.height = OUT_H;
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  const sc = Math.max(OUT_W / w, OUT_H / h);
  x.translate(OUT_W / 2, OUT_H / 2); if (front) x.scale(-1, 1); x.rotate(turn * Math.PI / 180); x.scale(sc, sc);
  x.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return c;
}

export default function CameraView({ initial }: { initial: CameraState }) {
  const { s: live, now, load } = useLive();
  const [cam, setCam] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [blink, setBlink] = useState(false);
  const [pending, setPending] = useState(0);
  const [note, setNote] = useState('');
  /** 測試模式：這次拍的照片（只存在這支手機），拍完馬上看 */
  const [shots, setShots] = useState<{ url: string; blob: Blob }[]>([]);
  const [view, setView] = useState<number | null>(null);
  /** 照片放大中：不換張 */
  const [zoomed, setZoomed] = useState(false);
  const multi = useRef(false);
  const touchX = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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

  function click() {
    const ac = audio.current; if (!ac) return;
    ac.resume().catch(() => { });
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

  /** 把 iPhone 拍的照片沖成底片調的 JPEG（只在背景處理，正式模式拍的人看不到） */
  async function develop(f: Blob): Promise<Blob | null> {
    const raw = await normalize(f);
    const OUT_W = raw.width, OUT_H = raw.height;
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
      if (glCanvas.current.width !== OUT_W) { glCanvas.current.width = OUT_W; glCanvas.current.height = OUT_H; } // 橫拍、直拍輪流時換方向
      gl.smooth = LOOK.smooth; gl.lutAmount = LOOK.lut; gl.film = LOOK.film; gl.sharp = LOOK.sharp; gl.grain = LOOK.glGrain;
      gl.render(raw, false);
      x.drawImage(glCanvas.current, 0, 0);
    } else x.drawImage(raw, 0, 0);
    clarity(x, OUT_W, OUT_H, LOOK.clarity);
    addGrain(x, OUT_W, OUT_H, LOOK.grain);
    return new Promise(res => out.toBlob(b => res(b), 'image/jpeg', .9));
  }

  /** 按快門：直接叫出 iPhone 相機。拍好的照片只交給網頁，不會進相簿 */
  function shoot() {
    if (busy || !cam.canShoot || cam.left - pending <= 0) return;
    if (!audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audio.current = new AC();
    }
    inputRef.current?.click();
  }

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f || cam.left - pending <= 0) return;
    setBusy(true); setNote('');
    click(); setBlink(true); setTimeout(() => setBlink(false), 160);
    navigator.vibrate?.(20);
    let blob: Blob | null = null;
    try { blob = await develop(f); } catch { blob = null; }
    if (blob && cam.test) {
      const url = URL.createObjectURL(blob);
      setShots(a => [{ url, blob: blob! }, ...a]);
      setView(0);
    }
    if (blob) {
      queue.current.push({ blob, tries: 0 });
      setPending(n => n + 1);
      drain();
    } else setNote('這張沒收進底片，再拍一次');
    setBusy(false);
  }

  async function drain() {
    if (draining.current) return;
    draining.current = true;
    while (queue.current.length) {
      const job = queue.current[0];
      try {
        const r = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ facing: 'environment', flash: true }) });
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
    } catch { setNote('網路不穩，再按一次'); }
  }

  const left = Math.max(0, cam.left - pending);
  const out = !cam.canShoot && !cam.developed && cam.left <= 0;
  const used = cam.roll - left;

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
        <div className="shoot">
          <div className="vf-box">
            <div className={`vf${blink ? ' blink' : ''}${busy ? ' busy' : ''}`}>
              <i className="vf-c tl" /><i className="vf-c tr" /><i className="vf-c bl" /><i className="vf-c br" />
              {out ? (
                <div className="vf-msg"><div className="it" style={{ fontSize: 34, color: 'var(--candle)' }}>That&apos;s a wrap.</div><p className="muted" style={{ fontSize: 13, marginTop: 10 }}>16 張拍完了，等主辦按下結束就會沖洗。</p></div>
              ) : (
                <div className="vf-msg" style={{ textAlign: 'left', alignItems: 'stretch' }}>
                  <span className="cap" style={{ color: 'var(--candle)' }}>One roll · Sixteen frames</span>
                  <h2 className="disp" style={{ fontSize: 34, margin: '10px 0 16px' }}>今晚的<span className="it brick" style={{ marginLeft: 4 }}>disposable.</span></h2>
                  <ol className="muted" style={{ fontSize: 13, paddingLeft: 18, margin: 0, lineHeight: 2 }}>
                    <li>按快門會打開 iPhone 相機，閃光請點上方的閃電</li>
                    <li>拍完按「使用照片」就收進底片，不會進相簿</li>
                    <li>每人 16 張，主辦按下「結束」後統一沖洗</li>
                  </ol>
                  <div className="roll-no"><span className="thin">{String(used).padStart(2, '0')}</span><span className="cap">/ {cam.roll}</span></div>
                </div>
              )}
              {busy && <div className="vf-note">收進底片中</div>}
              {!busy && note && <div className="vf-note">{note}</div>}
            </div>
          </div>

          <div className="cam-ctl">
            <input ref={inputRef} type="file" accept="image/*" capture="environment" onChange={onPhoto} hidden />
            <div className="cam-left"><span className="thin" style={{ fontSize: 22 }}>{String(left).padStart(2, '0')}</span><span className="cap" style={{ marginLeft: 6 }}>left</span></div>
            <button className="shutter" onClick={shoot} disabled={busy || left <= 0 || !cam.canShoot} aria-label="按快門"><span /></button>
            <div className="cam-right">
              {cam.test && shots.length > 0 && <button className="cam-thumb" onClick={() => setView(0)} aria-label="看拍好的照片"><img src={shots[0].url} alt="" /><span>{shots.length}</span></button>}
            </div>
          </div>
          {cam.test && (
            <div className="cam-foot">
              <span className="faint" style={{ fontSize: 12, flex: 1 }}>測試模式，拍完馬上看成像。</span>
              <button className="btn small line" style={{ flex: 'none', width: 'auto', padding: '0 14px' }} onClick={reload}>重裝底片</button>
            </div>
          )}
        </div>
      )}

      {shot && (
        <div className="test-view" role="dialog" aria-label="成像預覽"
          onTouchStart={e => { if (e.touches.length > 1) multi.current = true; else { multi.current = false; touchX.current = e.touches[0].clientX; } }}
          onTouchEnd={e => { if (touchX.current != null && !zoomed && !multi.current && !e.touches.length) swipe(e.changedTouches[0].clientX - touchX.current); if (!e.touches.length) touchX.current = null; }}>
          <div className="tv-top">
            <span className="cap">Test print · {shots.length - view!} / {shots.length}</span>
            <button className="vf-x" style={{ position: 'static' }} onClick={() => setView(null)} aria-label="關閉"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.3" /></svg></button>
          </div>
          <div className="tv-img">
            <ZoomImage key={shot.url} src={shot.url} alt="拍好的照片" onZoom={setZoomed} />
            {!zoomed && view! < shots.length - 1 && <button className="tv-nav l" onClick={() => setView(view! + 1)} aria-label="前一張" />}
            {!zoomed && view! > 0 && <button className="tv-nav r" onClick={() => setView(view! - 1)} aria-label="下一張" />}
          </div>
          <div className="tv-act">
            <button className="btn solid" onClick={() => saveToPhotos(shot.url)}>存到相簿</button>
            <button className="btn line" onClick={() => setView(null)}>繼續拍</button>
          </div>
        </div>
      )}
      <style>{CSS}</style>
    </main>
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
.vf-box{flex:1;min-height:0;display:flex;justify-content:center;align-items:center}
.vf{position:relative;height:100%;max-width:100%;aspect-ratio:2/3;border-radius:6px;overflow:hidden;background:#070405;box-shadow:inset 0 0 0 1px var(--hair),0 20px 60px rgba(0,0,0,.45)}
.vf.blink::after{content:'';position:absolute;inset:0;z-index:5;background:#fffaf2;animation:fadeOut .5s ease-out forwards}
@keyframes fadeOut{to{opacity:0}}
.vf-c{position:absolute;width:18px;height:18px;border-color:rgba(251,239,223,.55);border-style:solid;border-width:0;pointer-events:none;z-index:4}
.vf-c.tl{left:12px;top:12px;border-left-width:1px;border-top-width:1px}.vf-c.tr{right:12px;top:12px;border-right-width:1px;border-top-width:1px}
.vf-c.bl{left:12px;bottom:12px;border-left-width:1px;border-bottom-width:1px}.vf-c.br{right:12px;bottom:12px;border-right-width:1px;border-bottom-width:1px}
.vf-msg{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:28px 26px;background:linear-gradient(180deg,rgba(11,7,8,.7),rgba(42,11,19,.92))}
.roll-no{display:flex;align-items:baseline;gap:8px;margin-top:22px}
.roll-no .thin{font-size:44px;color:var(--cream)}
.vf-x{all:unset;width:36px;height:36px;border-radius:99px;display:grid;place-items:center;color:var(--cream);background:rgba(8,4,5,.45);cursor:pointer}
.vf-note{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:4;max-width:86%;padding:7px 14px;border-radius:99px;background:rgba(8,4,5,.6);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:12px;color:var(--t1);text-align:center}
.cam-ctl{flex:none;display:flex;align-items:center;justify-content:space-between;margin-top:14px;padding:0 6px}
.cam-left,.cam-right{width:64px;display:flex;align-items:baseline}
.cam-right{justify-content:flex-end;align-items:center}
.shutter{all:unset;width:72px;height:72px;border-radius:99px;border:1px solid rgba(251,239,223,.55);display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.shutter span{width:56px;height:56px;border-radius:99px;background:var(--cream);transition:transform .12s,background .2s}
.shutter:active span{transform:scale(.9)}
.shutter[disabled]{opacity:.35;cursor:default}
.cam-foot{flex:none;display:flex;align-items:center;gap:10px;margin-top:12px;min-height:44px}
.cam-thumb{all:unset;position:relative;flex:none;width:30px;height:44px;border-radius:3px;overflow:hidden;cursor:pointer;box-shadow:0 0 0 1px var(--hair)}
.cam-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.cam-thumb span{position:absolute;right:2px;bottom:2px;font-size:9px;line-height:1;padding:2px 3px;border-radius:3px;background:rgba(8,4,5,.7);color:var(--cream)}
.test-view{position:fixed;inset:0;z-index:96;background:rgba(8,4,5,.97);display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 10px) 20px calc(env(safe-area-inset-bottom,0px) + 16px);animation:fadeIn .25s ease-out;touch-action:pan-y}
.tv-top{flex:none;display:flex;align-items:center;justify-content:space-between;min-height:44px}
.tv-img{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;margin:10px 0 16px}
.tv-img img{max-width:100%;max-height:100%;object-fit:contain;border-radius:3px;box-shadow:0 20px 60px rgba(0,0,0,.6);animation:develop 1s ease-out;user-select:none;-webkit-user-drag:none}
.tv-nav{all:unset;position:absolute;top:0;bottom:0;width:28%;cursor:pointer}
.tv-nav.l{left:0}.tv-nav.r{right:0}
.tv-act{flex:none;display:flex;gap:10px}
.tv-act .btn{flex:1}
@keyframes develop{from{filter:brightness(1.8) saturate(0) blur(4px);opacity:.3}}
@keyframes fadeIn{from{opacity:0}}
`;
