'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { CAMERA_LOOK, type CameraLook } from '@/lib/cameraLook';
import { Developer, normalize, prepareFaces } from './develop';
import { warmFaceMask } from '@/lib/faceMask';
import { useLive } from '@/components/useLive';
import PeekNotice from '@/components/PeekNotice';
import type { CameraState } from '@/lib/camera';
import ZoomImage from '@/components/ZoomImage';

type Print = { url: string; blob: Blob };
/** key：這張目前是用哪組參數沖的（參數一變就重沖） */
type Shot = { raw: HTMLCanvasElement; print: Print; key: string };

/** 測試模式的調整器：拍完在預覽頁直接拉，調好按「複製參數」貼給 Claude 換掉 CAMERA_LOOK */
type Knob = { k: string; label: string; min: number; max: number; step: number; grade?: boolean };
const KNOBS: (Knob | string)[] = [
  '色彩',
  { k: 'strength', label: '底片濃度', min: 0, max: 1, step: .01 },
  { k: 'autoExpo', label: '自動曝光', min: 0, max: 1, step: .01 },
  { k: 'wb', label: '白平衡', min: 0, max: 1, step: .01 },
  { k: 'temp', label: '冷暖', min: -1, max: 1, step: .01 },
  { k: 'tint', label: '綠／洋紅', min: -1, max: 1, step: .01 },
  { k: 'sat', label: '飽和', min: .6, max: 1.3, step: .01, grade: true },
  { k: 'split', label: '青橙分離', min: 0, max: 1, step: .01, grade: true },
  { k: 'teal', label: '綠轉青', min: 0, max: 1, step: .01, grade: true },
  { k: 'skin', label: '膚色保護', min: 0, max: 1, step: .01, grade: true },
  '明暗',
  { k: 'expo', label: '曝光', min: .6, max: 1.2, step: .01, grade: true },
  { k: 'white', label: '亮部', min: .25, max: 1, step: .01, grade: true },
  { k: 'contrast', label: '對比', min: -.5, max: 1, step: .01, grade: true },
  { k: 'crush', label: '黑位壓深', min: 0, max: .1, step: .005, grade: true },
  { k: 'lift', label: '霧面黑', min: 0, max: .15, step: .005, grade: true },
  { k: 'film', label: '暗角', min: 0, max: 1, step: .01 },
  '質感',
  { k: 'halation', label: '光暈', min: 0, max: 1.5, step: .01 },
  { k: 'smooth', label: '磨皮', min: 0, max: 1, step: .01 },
  { k: 'spot', label: '去痘', min: 0, max: 12, step: .05 },
  { k: 'clarity', label: '臉部線條', min: 0, max: 1, step: .01 },
  { k: 'sharp', label: '銳利', min: 0, max: 1, step: .01 },
  { k: 'skinSharp', label: '膚色銳利', min: 0, max: 1, step: .01 },
  { k: 'grain', label: '粗顆粒', min: 0, max: .6, step: .01 },
  { k: 'glGrain', label: '細顆粒', min: 0, max: .6, step: .01 },
];
const ADJ_KEY = 'cam-adjust-v1';
const BASE = JSON.stringify(CAMERA_LOOK);
const knobGet = (l: CameraLook, n: Knob) => ((n.grade ? l.grade : l) as unknown as Record<string, number | undefined>)[n.k] ?? (n.k === 'skinSharp' || n.k === 'strength' ? 1 : 0);
const knobSet = (l: CameraLook, n: Knob, v: number): CameraLook => n.grade ? { ...l, grade: { ...l.grade, [n.k]: v } } : { ...l, [n.k]: v };

type Job = { blob: Blob; tries: number; selfie: boolean };

export default function CameraView({ initial }: { initial: CameraState }) {
  const { s: live } = useLive();
  const [cam, setCam] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [blink, setBlink] = useState(false);
  const [pending, setPending] = useState(0);
  const [note, setNote] = useState('');
  /** 測試模式：這次拍的照片（只存在這支手機），拍完馬上看 */
  const [shots, setShots] = useState<Shot[]>([]);
  /** 測試模式用的參數（調整器改的是這個；正式模式一律 CAMERA_LOOK） */
  const [look, setLook] = useState<CameraLook>(CAMERA_LOOK);
  const [adj, setAdj] = useState(false);
  const [copied, setCopied] = useState('');
  const [rendering, setRendering] = useState(false);
  const [view, setView] = useState<number | null>(null);
  /** 照片放大中：不換張 */
  const [zoomed, setZoomed] = useState(false);
  const multi = useRef(false);
  const touchX = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selfieRef = useRef<HTMLInputElement>(null);
  const dev = useRef<Developer | null>(null);
  const queue = useRef<Job[]>([]);
  const draining = useRef(false);
  const audio = useRef<AudioContext | null>(null);

  const refresh = useCallback(async () => {
    try { const r = await fetch('/api/photos', { cache: 'no-store' }); if (r.ok) setCam(await r.json()); } catch { /* ignore */ }
  }, []);
  // 階段變了（例如主辦按結束）就重抓相機狀態
  useEffect(() => { refresh(); }, [live?.phase, refresh]);
  // 能拍了就先在背景載臉部偵測模型，第一張不用等
  useEffect(() => { if (cam.canShoot) warmFaceMask(); }, [cam.canShoot]);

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
  async function develop(f: Blob, selfie: boolean): Promise<{ blob: Blob | null; raw: HTMLCanvasElement }> {
    const raw = await normalize(f, selfie);
    await prepareFaces(raw);
    return { blob: await print(raw, cam.test ? look : CAMERA_LOOK), raw };
  }
  function print(raw: HTMLCanvasElement, look: CameraLook): Promise<Blob | null> {
    if (!dev.current) dev.current = new Developer();
    const out = dev.current.render(raw, look);
    return new Promise(res => out.toBlob(b => res(b), 'image/jpeg', .9));
  }

  /** 按快門：直接叫出 iPhone 相機。拍好的照片只交給網頁，不會進相簿。selfie 是自拍鍵：開前鏡頭、存成鏡像 */
  function shoot(selfie = false) {
    if (busy || !cam.canShoot || cam.left - pending <= 0) return;
    if (!audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audio.current = new AC();
    }
    (selfie ? selfieRef : inputRef).current?.click();
  }

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>, selfie: boolean) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f || cam.left - pending <= 0) return;
    setBusy(true); setNote('');
    click(); setBlink(true); setTimeout(() => setBlink(false), 160);
    navigator.vibrate?.(20);
    let blob: Blob | null = null, raw: HTMLCanvasElement | null = null;
    try { ({ blob, raw } = await develop(f, selfie)); } catch { blob = null; }
    if (blob && raw && cam.test) {
      const url = URL.createObjectURL(blob);
      setShots(a => [{ raw: raw!, print: { url, blob: blob! }, key: JSON.stringify(look) }, ...a]);
      setView(0);
    }
    if (blob) {
      queue.current.push({ blob, tries: 0, selfie });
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
        const r = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ facing: job.selfie ? 'user' : 'environment', flash: !job.selfie }) });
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
  async function saveToPhotos(p: Print) {
    const file = new File([p.blob], `30-is-the-new-20-${Date.now()}.jpg`, { type: 'image/jpeg' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file] }); } catch { /* 使用者取消 */ }
      return;
    }
    const a = document.createElement('a'); a.href = p.url; a.download = file.name; a.click();
  }

  async function reload() {
    try {
      const r = await fetch('/api/photos', { method: 'DELETE' });
      const j = await r.json();
      if (!r.ok) { setNote(j.error); return; }
      shots.forEach(u => URL.revokeObjectURL(u.print.url));
      setShots([]); setCam(j); setNote('換好新的一捲了');
    } catch { setNote('網路不穩，再按一次'); }
  }

  const left = Math.max(0, cam.left - pending);
  const out = !cam.canShoot && !cam.developed && cam.left <= 0;
  const used = cam.roll - left;

  const shot = view != null ? shots[view] : null;
  const shown = shot ? shot.print : null;
  const lookKey = JSON.stringify(look);
  // 上次調的數字留在這支手機（CAMERA_LOOK 換過就作廢）
  useEffect(() => {
    try {
      const j = JSON.parse(localStorage.getItem(ADJ_KEY) || 'null');
      if (j && j.base === BASE && j.look) setLook(l => ({ ...l, ...j.look, grade: { ...l.grade, ...j.look.grade } }));
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { if (lookKey === BASE) localStorage.removeItem(ADJ_KEY); else localStorage.setItem(ADJ_KEY, JSON.stringify({ base: BASE, look })); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookKey]);
  // 參數變了：用這張的原始畫面重沖（只在這支手機，不會上傳）。拉桿停一下才沖，避免一直卡
  useEffect(() => {
    if (!shot || shot.key === lookKey || rendering) return;
    const t = setTimeout(() => {
      setRendering(true);
      const at = shot, k = lookKey;
      print(at.raw, look).then(b => {
        const p = b ? { url: URL.createObjectURL(b), blob: b } : null;
        setShots(a => a.map(x => x === at ? { ...x, print: p || x.print, key: k } : x));
        if (p) setTimeout(() => URL.revokeObjectURL(at.print.url), 1000);
      }).finally(() => setRendering(false));
    }, 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot, lookKey, rendering]);
  async function copyLook() {
    const txt = JSON.stringify(look);
    try { await navigator.clipboard.writeText(txt); setCopied('已複製，貼回對話給我就好'); }
    catch { setCopied(txt); }
  }
  const swipe = (dx: number) => {
    if (view == null || Math.abs(dx) < 40) return;
    // 往右滑看前一張（比較早拍的），往左滑看下一張
    setView(v => v == null ? v : Math.min(shots.length - 1, Math.max(0, v + (dx > 0 ? 1 : -1))));
  };

  return (
    <main className="cam">
      <PeekNotice s={live} />

      {cam.developed ? (
        <Gone title="Developed." it="tonight." sub={`你拍了 ${cam.used} 張。大家的底片都沖洗好了，挑幾張排成一張限動圖吧。`} memories />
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
                  <h2 className="disp" style={{ fontSize: 34, lineHeight: 1.02, margin: '0 0 22px' }}>Record<span className="it brick" style={{ display: 'block' }}>Tonight.</span></h2>
                  <ol className="muted cam-rules" style={{ fontSize: 13, paddingLeft: 18, margin: 0, lineHeight: 1.65 }}>
                    <li>按快門會打開 iPhone 相機，閃光請點上方的閃電</li>
                    <li>自拍請按右下的自拍鍵，照片會跟螢幕上看到的方向一樣</li>
                    <li>拍完按「使用照片」就收進底片，不會進相簿</li>
                    <li>每人 16 張，拍完後將於今晚活動結束後沖洗完畢</li>
                  </ol>
                  <div className="roll-no"><span className="thin">{String(used).padStart(2, '0')}</span><span className="cap">/ {cam.roll}</span></div>
                </div>
              )}
              {busy && <div className="vf-note">收進底片中</div>}
              {!busy && note && <div className="vf-note">{note}</div>}
            </div>
          </div>

          <div className="cam-ctl">
            <input ref={inputRef} type="file" accept="image/*" capture="environment" onChange={e => onPhoto(e, false)} hidden />
            <input ref={selfieRef} type="file" accept="image/*" capture="user" onChange={e => onPhoto(e, true)} hidden />
            <div className="cam-left"><span className="thin" style={{ fontSize: 22 }}>{String(left).padStart(2, '0')}</span><span className="cap" style={{ marginLeft: 6 }}>left</span></div>
            <button className="shutter" onClick={() => shoot()} disabled={busy || left <= 0 || !cam.canShoot} aria-label="按快門"><span /></button>
            <div className="cam-right">
              {cam.test && shots.length > 0 && <button className="cam-thumb" onClick={() => setView(0)} aria-label="看拍好的照片"><img src={shots[0].print.url} alt="" /><span>{shots.length}</span></button>}
              <button className="cam-selfie" onClick={() => shoot(true)} disabled={busy || left <= 0 || !cam.canShoot} aria-label="自拍">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.3"><path d="M3 6.5h2.6l1.4-2h6l1.4 2H17v9H3z" strokeLinejoin="round" /><circle cx="10" cy="10.6" r="2.4" /></svg>
                <span>自拍</span>
              </button>
            </div>
          </div>
          {cam.test && (
            <div className="cam-foot">
              <span className="faint" style={{ fontSize: 12, flex: 1 }}>{cam.lab ? <a href="/lab" style={{ color: 'inherit' }}>個人測試模式</a> : '測試模式'}，拍完馬上看成像。</span>
              <a className="btn small line" style={{ flex: 'none', width: 'auto', padding: '0 14px' }} href="/memories">回憶頁</a>
              <button className="btn small line" style={{ flex: 'none', width: 'auto', padding: '0 14px' }} onClick={reload}>重裝底片</button>
            </div>
          )}
        </div>
      )}

      {/* 放到 body 底下：頁面裡有堆疊層時，導覽列會蓋住下方的存檔與調整按鈕 */}
      {shot && createPortal(
        <div className="test-view" role="dialog" aria-label="成像預覽"
          onTouchStart={e => { if (e.touches.length > 1) multi.current = true; else { multi.current = false; touchX.current = e.touches[0].clientX; } }}
          onTouchEnd={e => { if (touchX.current != null && !zoomed && !multi.current && !e.touches.length) swipe(e.changedTouches[0].clientX - touchX.current); if (!e.touches.length) touchX.current = null; }}>
          <div className="tv-top">
            <span className="cap">Test print · {shots.length - view!} / {shots.length}</span>
            <button className="vf-x" style={{ position: 'static' }} onClick={() => setView(null)} aria-label="關閉"><svg width="14" height="14" viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.3" /></svg></button>
          </div>
          <div className="tv-img">
            <ZoomImage key={view!} resetKey={view!} src={shown!.url} alt="拍好的照片" onZoom={setZoomed} />
            {rendering && <div className="vf-note">沖洗中</div>}
            {!zoomed && view! < shots.length - 1 && <button className="tv-nav l" onClick={() => setView(view! + 1)} aria-label="前一張" />}
            {!zoomed && view! > 0 && <button className="tv-nav r" onClick={() => setView(view! - 1)} aria-label="下一張" />}
          </div>
          {adj && (
            <div className="tv-adj" onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
              {KNOBS.map(n => {
                if (typeof n === 'string') return <h3 key={n} className="adj-h">{n}</h3>;
                const v = knobGet(look, n), d = knobGet(CAMERA_LOOK, n);
                return (
                  <label key={n.k} className="adj-row">
                    <span className="adj-l">{n.label}</span>
                    <input type="range" min={n.min} max={n.max} step={n.step} value={v} onChange={e => setLook(l => knobSet(l, n, +e.target.value))} />
                    <span className={`adj-v${Math.abs(v - d) > 1e-6 ? ' on' : ''}`}>{v.toFixed(n.step < .01 ? 3 : 2)}</span>
                  </label>
                );
              })}
              <div className="adj-btns">
                <button className="btn small solid" onClick={copyLook}>複製參數</button>
                <button className="btn small line" onClick={() => { setLook(CAMERA_LOOK); setCopied(''); }}>還原</button>
              </div>
              {copied && (copied.startsWith('{') ? <textarea className="adj-copy" readOnly value={copied} onFocus={e => e.target.select()} /> : <p className="adj-tip">{copied}</p>)}
              <p className="adj-tip">放大的照片在拉桿時會保持原位，可以盯著局部看。往左拉亮部可以壓過曝；冷暖往左偏藍。調過的數字會變色，之後在這支手機拍的測試照也會用這組。</p>
            </div>
          )}
          <div className="tv-act">
            <button className="btn solid" onClick={() => saveToPhotos(shown!)}>存到相簿</button>
            <button className={`btn line${adj ? ' on' : ''}`} onClick={() => setAdj(a => !a)}>{adj ? '完成' : '調整'}</button>
            <button className="btn line" onClick={() => setView(null)}>繼續拍</button>
          </div>
        </div>, document.body
      )}
      <style>{CSS}</style>
    </main>
  );
}

function Gone({ title, it, sub, memories }: { title: string; it: string; sub: string; memories?: boolean }) {
  return (
    <div className="wrap" style={{ marginTop: 40 }}>
      <h1 className="disp" style={{ fontSize: 'clamp(38px,11vw,52px)', margin: 0 }}>{title} <span className="it brick">{it}</span></h1>
      <p className="muted" style={{ fontSize: 13, margin: '12px 0 0', lineHeight: 1.8 }}>{sub}</p>
      {memories && <a href="/memories" className="btn solid" style={{ marginTop: 28 }}>打開回憶頁</a>}
      <Link href="/live" className="btn line" style={{ marginTop: memories ? 10 : 28 }}>回到 LIVE</Link>
    </div>
  );
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

const CSS = `
/* 只有出價列有內容時才佔頂端：iOS 26 Safari 看到頂端的固定元素會在狀態列下面加一條模糊玻璃帶 */
.bidstrip{position:relative;display:flex;align-items:center;gap:12px;padding:10px 16px 12px;background:rgba(28,11,15,.94);border-bottom:1px solid var(--hair);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:var(--t1);font-size:13px;overflow:hidden;animation:bsIn .3s var(--ease-enter)}
.bidstrip.urgent{border-bottom-color:rgba(242,201,138,.5)}
.bs-kw{font-size:12px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.04em}
.bs-bid{all:unset;flex:none;height:40px;padding:0 14px;border-radius:99px;background:var(--cream);color:var(--black);font-size:12px;letter-spacing:.12em;cursor:pointer;white-space:nowrap}
.bs-bid[disabled]{background:transparent;border:1px solid var(--hair);color:var(--t3);cursor:default}
.bs-go{font-size:12px;color:var(--candle);letter-spacing:.12em}
.bs-bar{position:absolute;left:0;right:0;bottom:0;height:1px;background:var(--candle);transform-origin:left;transition:transform .2s linear}
@keyframes bsIn{from{transform:translateY(-100%)}}
.cam{position:fixed;inset:0;height:100dvh;display:flex;flex-direction:column;overflow:hidden;overscroll-behavior:none;padding-bottom:var(--nav-clear)}
html:has(main.cam),body:has(main.cam){overflow:hidden;overscroll-behavior:none;height:100%}
.page:has(> main.cam){padding-bottom:0}
.shoot{flex:1;min-height:0;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 14px) 20px 6px}
.vf-box{flex:1;min-height:0;display:flex;justify-content:center;align-items:center}
.vf{position:relative;height:100%;max-width:100%;aspect-ratio:2/3;border-radius:6px;overflow:hidden;background:#070405;box-shadow:inset 0 0 0 1px var(--hair),0 20px 60px rgba(0,0,0,.45)}
.vf.blink::after{content:'';position:absolute;inset:0;z-index:5;background:#fffaf2;animation:fadeOut .5s ease-out forwards}
@keyframes fadeOut{to{opacity:0}}
.vf-c{position:absolute;width:18px;height:18px;border-color:rgba(251,239,223,.55);border-style:solid;border-width:0;pointer-events:none;z-index:4}
.vf-c.tl{left:12px;top:12px;border-left-width:1px;border-top-width:1px}.vf-c.tr{right:12px;top:12px;border-right-width:1px;border-top-width:1px}
.vf-c.bl{left:12px;bottom:12px;border-left-width:1px;border-bottom-width:1px}.vf-c.br{right:12px;bottom:12px;border-right-width:1px;border-bottom-width:1px}
.cam-rules li+li{margin-top:12px}
.vf-msg{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:28px 26px;background:linear-gradient(180deg,rgba(11,7,8,.7),rgba(42,11,19,.92))}
.roll-no{display:flex;align-items:baseline;gap:8px;margin-top:22px}
.roll-no .thin{font-size:44px;color:var(--cream)}
.vf-x{all:unset;width:36px;height:36px;border-radius:99px;display:grid;place-items:center;color:var(--cream);background:rgba(8,4,5,.45);cursor:pointer}
.vf-note{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:4;max-width:86%;padding:7px 14px;border-radius:99px;background:rgba(8,4,5,.6);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:12px;color:var(--t1);text-align:center}
.cam-ctl{flex:none;display:flex;align-items:center;justify-content:space-between;margin-top:14px;padding:0 6px}
.cam-left,.cam-right{width:96px;display:flex;align-items:baseline}
.cam-right{justify-content:flex-end;align-items:center;gap:10px}
.cam-selfie{all:unset;flex:none;width:48px;height:48px;border-radius:99px;border:1px solid var(--hair);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;color:var(--cream);cursor:pointer;-webkit-tap-highlight-color:transparent}
.cam-selfie span{font-size:9px;letter-spacing:.08em;color:var(--t2)}
.cam-selfie:active{background:rgba(251,239,223,.08)}
.cam-selfie[disabled]{opacity:.35;cursor:default}
.shutter{all:unset;width:72px;height:72px;border-radius:99px;border:1px solid rgba(251,239,223,.55);display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.shutter span{width:56px;height:56px;border-radius:99px;background:var(--cream);transition:transform var(--dur-press) var(--ease-press),background .2s}
.shutter:active span{transform:scale(.9)}
.shutter[disabled]{opacity:.35;cursor:default}
.cam-foot{flex:none;display:flex;align-items:center;gap:10px;margin-top:12px;min-height:44px}
.cam-thumb{all:unset;position:relative;flex:none;width:30px;height:44px;border-radius:3px;overflow:hidden;cursor:pointer;box-shadow:0 0 0 1px var(--hair)}
.cam-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.cam-thumb span{position:absolute;right:2px;bottom:2px;font-size:9px;line-height:1;padding:2px 3px;border-radius:3px;background:rgba(8,4,5,.7);color:var(--cream)}
.test-view{position:fixed;inset:0;z-index:96;background:#080405;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 10px) 20px calc(env(safe-area-inset-bottom,0px) + 16px);animation:fadeIn .25s ease-out;touch-action:pan-y}
.tv-top{flex:none;display:flex;align-items:center;justify-content:space-between;min-height:44px}
.tv-img{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;margin:10px 0 16px}
.tv-img img{max-width:100%;max-height:100%;object-fit:contain;border-radius:3px;box-shadow:0 20px 60px rgba(0,0,0,.6);animation:develop 1s ease-out;user-select:none;-webkit-user-drag:none}
.tv-nav{all:unset;position:absolute;top:0;bottom:0;width:28%;cursor:pointer}
.tv-nav.l{left:0}.tv-nav.r{right:0}
.tv-adj{flex:none;max-height:38dvh;overflow-y:auto;-webkit-overflow-scrolling:touch;margin:-6px 0 12px;padding:4px 2px;touch-action:pan-y}
.adj-h{font-size:10px;letter-spacing:.16em;color:var(--candle);font-weight:400;margin:12px 0 2px}
.adj-h:first-child{margin-top:0}
.adj-row{display:grid;grid-template-columns:64px 1fr 44px;align-items:center;gap:10px;min-height:32px}
.adj-l{font-size:12px;color:var(--t2)}
.adj-row input{width:100%;accent-color:var(--candle)}
.adj-v{font-size:11px;color:var(--t3);text-align:right;font-variant-numeric:tabular-nums}
.adj-v.on{color:var(--candle)}
.adj-btns{display:flex;gap:8px;margin-top:8px}
.adj-btns .btn{flex:1}
.adj-tip{font-size:11px;color:var(--t3);line-height:1.7;margin:8px 0 0}
.adj-copy{width:100%;box-sizing:border-box;height:72px;margin-top:8px;font-size:10px;background:rgba(251,239,223,.06);color:var(--t1);border:1px solid var(--hair);border-radius:6px;padding:6px}
.tv-act{flex:none;display:flex;gap:10px}
.tv-act .btn{flex:1;min-width:0;padding:0 8px;white-space:nowrap}
@keyframes develop{from{filter:brightness(1.8) saturate(0) blur(4px);opacity:.3}}
@keyframes fadeIn{from{opacity:0}}
`;
