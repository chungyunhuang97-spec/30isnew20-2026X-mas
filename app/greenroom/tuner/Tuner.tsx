'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CAMERA_LOOK, FILM_PRESETS, GRADE_NEUTRAL, type CameraLook } from '@/lib/cameraLook';
import { GRADES, type Grade } from '@/lib/grade';
import { Developer, normalize, prepareFaces } from '../../(app)/camera/develop';

/**
 * 底片相機濾鏡設定器（只有主辦看得到）。
 * 跟相機用同一套沖洗程式（develop.ts），這裡看到的就是 12/25 照片會長的樣子。
 * 調好按「複製參數」貼給 Claude，換掉 lib/cameraLook.ts 的 CAMERA_LOOK 就上線。
 */

type Photo = { name: string; raw: HTMLCanvasElement };
type View = 'after' | 'before' | 'split';
const KEY = 'darkroom-tuner-v1';
const clone = (l: CameraLook): CameraLook => JSON.parse(JSON.stringify(l));
const fullGrade = (g: Grade): Grade => ({ ...GRADE_NEUTRAL, ...g });

const PRESETS: { id: string; label: string; look: () => CameraLook }[] = [
  { id: 'now', label: '目前相機', look: () => clone(CAMERA_LOOK) },
  ...FILM_PRESETS.map(p => ({ id: p.id, label: p.label, look: () => clone({ ...p.look, grade: fullGrade(p.look.grade) }) })),
  { id: 'plain', label: '不調色', look: () => clone({ ...CAMERA_LOOK, fuji: false, grade: GRADE_NEUTRAL }) },
  ...GRADES.map(g => ({ id: g.id, label: g.label, look: () => ({ ...clone(CAMERA_LOOK), fuji: false, grade: fullGrade(JSON.parse(JSON.stringify(g.g))) }) })),
];

type Num = { k: string; label: string; min: number; max: number; step: number; hint?: string };
const TONE: Num[] = [
  { k: 'wb', label: '自動白平衡', min: 0, max: 1, step: .01, hint: '室內黃燈偏黃時往右拉' },
  { k: 'temp', label: '冷暖', min: -1, max: 1, step: .01, hint: '往左偏冷藍、往右偏暖黃' },
  { k: 'expo', label: '曝光', min: .6, max: 1.5, step: .01, hint: '閃光照太亮往左、太暗往右' },
  { k: 'contrast', label: '對比', min: -.6, max: 1, step: .01 },
  { k: 'white', label: '亮部柔肩', min: .75, max: 1, step: .005, hint: '越小越能救回閃光打亮的臉和額頭' },
  { k: 'lift', label: '黑位抬起（霧面）', min: 0, max: .15, step: .005 },
  { k: 'crush', label: '黑位壓深', min: 0, max: .1, step: .005, hint: '背景暗部更黑、更有層次' },
];
const COLOR: Num[] = [
  { k: 'strength', label: '底片濃度', min: 0, max: 1, step: .01, hint: '覺得底片色太重就往左，0 是原本的顏色' },
  { k: 'autoExpo', label: '自動曝光', min: 0, max: 1, step: .01, hint: '量臉的亮度自動補曝光：閃光照幾乎不動、沒閃光的暗照補亮（最多 1.45 倍）。0 關掉' },
  { k: 'sat', label: '飽和度', min: .4, max: 1.4, step: .01 },
  { k: 'skin', label: '膚色保護', min: 0, max: 1, step: .01, hint: '膚色少吃色偏與降飽和' },
  { k: 'split', label: '青橙分離', min: 0, max: 1, step: .01 },
  { k: 'teal', label: '綠色偏青', min: 0, max: 1, step: .01 },
];
const TEXTURE: Num[] = [
  { k: 'smooth', label: '磨皮', min: 0, max: 1, step: .01, hint: '只修偵測到的臉，保留毛孔，只抹勻泛紅與不均' },
  { k: 'spot', label: '去痘', min: 0, max: 12, step: .05, hint: '只在臉上找比周圍暗或紅的小點，眼、眉、唇、鼻孔不動' },
  { k: 'sharp', label: '銳利', min: 0, max: 1, step: .01 },
  { k: 'skinSharp', label: '膚色上的銳利比例', min: 0, max: 1, step: .01, hint: '調低可避免痘疤、毛孔被銳化拉回來' },
  { k: 'clarity', label: '局部對比（立體感）', min: 0, max: .6, step: .01 },
  { k: 'film', label: '暗角', min: 0, max: 1, step: .01 },
  { k: 'halation', label: '光暈（高光溢出）', min: 0, max: 1, step: .01, hint: '亮處外圍暈出暖紅光，底片感很關鍵' },
  { k: 'glGrain', label: '細顆粒', min: 0, max: 1, step: .01 },
  { k: 'grain', label: '粗顆粒', min: 0, max: 1, step: .01 },
];
const ZONES: { k: 'shadow' | 'mid' | 'high' | 'neutral'; label: string }[] = [
  { k: 'shadow', label: '暗部偏色' }, { k: 'mid', label: '中間調偏色' }, { k: 'high', label: '亮部偏色' }, { k: 'neutral', label: '白牆灰色偏色' },
];
const RGB = ['紅', '綠', '藍'];

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export default function Tuner() {
  const [look, setLook] = useState<CameraLook>(() => clone(CAMERA_LOOK));
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [cur, setCur] = useState(0);
  const [view, setView] = useState<View>('split');
  const [split, setSplit] = useState(.5);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dev = useRef<Developer | null>(null);
  const done = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef(0);
  const dirty = useRef(true);

  // 上次調到一半的數字留在這台裝置
  useEffect(() => {
    try { const s = localStorage.getItem(KEY); if (s) setLook(l => ({ ...l, ...JSON.parse(s), grade: fullGrade(JSON.parse(s).grade ?? l.grade) })); } catch { /* ignore */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ } }, [look]);

  const paint = useCallback(() => {
    const c = canvas.current, p = photos[cur]; if (!c || !p) return;
    if (dirty.current || !done.current) {
      if (!dev.current) dev.current = new Developer();
      done.current = dev.current.render(p.raw, look);
      dirty.current = false;
    }
    const W = p.raw.width, H = p.raw.height;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const x = c.getContext('2d')!;
    if (view === 'before') x.drawImage(p.raw, 0, 0);
    else if (view === 'after') x.drawImage(done.current, 0, 0);
    else {
      const sx = Math.round(W * split);
      x.drawImage(p.raw, 0, 0, sx, H, 0, 0, sx, H);
      x.drawImage(done.current, sx, 0, W - sx, H, sx, 0, W - sx, H);
      x.fillStyle = 'rgba(251,239,223,.9)'; x.fillRect(sx - 1, 0, 2, H);
    }
  }, [photos, cur, look, view, split]);

  // 參數或照片改了才重沖；對照模式只重畫
  useEffect(() => { dirty.current = true; }, [look, photos, cur]);
  useEffect(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame.current);
  }, [paint]);

  // 一打開就載入 Joe 給的戶外閃光範例照（只有主辦讀得到），不用自己上傳
  useEffect(() => {
    let alive = true;
    (async () => {
      setBusy(true);
      const list: Photo[] = [];
      for (const n of [1, 2, 3]) {
        try {
          const r = await fetch(`/api/tuner/sample?n=${n}`); if (!r.ok) continue;
          const raw = await normalize(await r.blob()); await prepareFaces(raw);
          list.push({ name: n === 1 ? '餐廳閃光照' : `範例閃光照 ${n - 1}`, raw });
        } catch { /* 沒有就算了 */ }
      }
      if (alive) { setPhotos(p => [...list, ...p]); setBusy(false); }
    })();
    return () => { alive = false; };
  }, []);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const list: Photo[] = [];
    for (const f of Array.from(files)) {
      try { const raw = await normalize(f); await prepareFaces(raw); list.push({ name: f.name, raw }); } catch { setMsg(`${f.name} 讀不到`); }
    }
    setCur(photos.length);
    setPhotos(p => [...p, ...list]);
    setBusy(false);
  }

  const setNum = (k: string, v: number) => setLook(l => (k in l.grade ? { ...l, grade: { ...l.grade, [k]: v } } : { ...l, [k]: v }));
  const getNum = (k: string) => (k in look.grade ? (look.grade as unknown as Record<string, number>)[k] : (look as unknown as Record<string, number>)[k]) ?? (k === 'skinSharp' || k === 'strength' ? 1 : 0);
  const defNum = (k: string) => (k in GRADE_NEUTRAL ? (GRADE_NEUTRAL as unknown as Record<string, number>)[k] : (CAMERA_LOOK as unknown as Record<string, number>)[k]) ?? (k === 'skinSharp' || k === 'strength' ? 1 : 0);
  const setRgb = (z: typeof ZONES[number]['k'], i: number, v: number) => setLook(l => {
    const a = [...(l.grade[z] ?? [0, 0, 0])] as [number, number, number]; a[i] = v;
    return { ...l, grade: { ...l.grade, [z]: a } };
  });

  const params = JSON.stringify(roundLook(look));
  async function copy() {
    try { await navigator.clipboard.writeText(params); setMsg('參數已複製，貼給 Claude 就好'); }
    catch { setMsg('瀏覽器不讓複製，請手動選取下面的文字'); }
  }
  function download() {
    const p = photos[cur]; if (!p || !done.current) return;
    done.current.toBlob(b => {
      if (!b) return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `tuned-${p.name.replace(/\.\w+$/, '')}.jpg`; a.click();
    }, 'image/jpeg', .9);
  }

  const slider = (n: Num) => {
    const v = getNum(n.k);
    return (
      <label key={n.k} className="tn-row">
        <span className="tn-l">{n.label}<b>{r3(v)}</b></span>
        <input type="range" min={n.min} max={n.max} step={n.step} value={v} onChange={e => setNum(n.k, +e.target.value)} onDoubleClick={() => setNum(n.k, defNum(n.k))} />
        {n.hint && <span className="tn-h">{n.hint}</span>}
      </label>
    );
  };

  return (
    <main className="tn">
      <section className="tn-stage">
        <header className="tn-head">
          <div>
            <span className="cap">Greenroom · Darkroom tuner</span>
            <h1>底片相機濾鏡設定器</h1>
          </div>
          <button className="btn sm line" onClick={() => history.back()}>返回</button>
        </header>
        <div className="tn-pic"
          onPointerMove={e => { if (view !== 'split' || e.buttons !== 1) return; const r = e.currentTarget.getBoundingClientRect(); setSplit(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); }}
          onPointerDown={e => { if (view !== 'split') return; const r = e.currentTarget.getBoundingClientRect(); setSplit(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); }}>
          {photos.length ? <canvas ref={canvas} /> : (
            <label className="tn-empty">
              <input type="file" accept="image/*" multiple hidden onChange={e => add(e.target.files)} />
              <span>{busy ? '讀取中' : '點這裡上傳照片（可一次選多張）'}</span>
              <span className="tn-h">建議用 iPhone 在室內開閃光拍的原檔，最接近 12/25 當天</span>
            </label>
          )}
        </div>
        {photos.length > 0 && (
          <div className="tn-bar">
            <div className="tn-seg">
              {(['before', 'split', 'after'] as View[]).map(v => <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v === 'before' ? '原圖' : v === 'split' ? '左原右後' : '套用後'}</button>)}
            </div>
            <div className="tn-thumbs">
              {photos.map((p, i) => <button key={i} className={i === cur ? 'on' : ''} onClick={() => setCur(i)} title={p.name}>{i + 1}</button>)}
              <label className="tn-add"><input type="file" accept="image/*" multiple hidden onChange={e => add(e.target.files)} />加照片</label>
            </div>
            <button className="btn sm line" onClick={download}>下載這張成像</button>
          </div>
        )}
      </section>

      <aside className="tn-panel">
        <div className="tn-group">
          <h2>從這裡開始</h2>
          <div className="tn-chips">{PRESETS.map(p => <button key={p.id} onClick={() => setLook(p.look())}>{p.label}</button>)}</div>
          <label className="tn-check"><input type="checkbox" checked={look.fuji} onChange={e => setLook(l => ({ ...l, fuji: e.target.checked }))} />先套富士底片感（目前相機的底色），下面的調整疊在它上面</label>
          <p className="tn-h">雙擊任何一條滑桿可以回到預設值。數字會自動留在這台裝置。</p>
        </div>
        <div className="tn-group"><h2>明暗（閃光照主要調這裡）</h2>{TONE.map(slider)}</div>
        <div className="tn-group"><h2>色彩</h2>{COLOR.map(slider)}</div>
        <div className="tn-group">
          <h2>色偏</h2>
          {ZONES.map(z => (
            <div key={z.k} className="tn-zone">
              <span className="tn-l">{z.label}</span>
              {RGB.map((c, i) => {
                const v = (look.grade[z.k] ?? [0, 0, 0])[i];
                return (
                  <label key={c} className="tn-mini">
                    <span>{c}<b>{r3(v)}</b></span>
                    <input type="range" min={-.08} max={.08} step={.002} value={v} onChange={e => setRgb(z.k, i, +e.target.value)} onDoubleClick={() => setRgb(z.k, i, 0)} />
                  </label>
                );
              })}
            </div>
          ))}
        </div>
        <div className="tn-group"><h2>質感</h2>{TEXTURE.map(slider)}</div>
        <div className="tn-group tn-out">
          <h2>調好了</h2>
          <button className="btn solid" onClick={copy}>複製參數</button>
          <button className="btn line" onClick={() => setLook(clone(CAMERA_LOOK))}>回到目前相機</button>
          {msg && <p className="tn-h" style={{ color: 'var(--candle)' }}>{msg}</p>}
          <textarea readOnly value={params} onFocus={e => e.currentTarget.select()} />
        </div>
      </aside>
      <style>{CSS}</style>
    </main>
  );
}

function roundLook(l: CameraLook): CameraLook {
  const r = (v: unknown): unknown => typeof v === 'number' ? r3(v) : Array.isArray(v) ? v.map(r) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r(x)])) : v;
  return r(l) as CameraLook;
}

const CSS = `
.tn .btn.sm{width:auto;flex:none;padding:0 16px}
.tn{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:20px;min-height:100dvh;padding:20px;box-sizing:border-box}
@media (max-width:860px){.tn{grid-template-columns:1fr;padding:14px}}
.tn-stage{position:sticky;top:20px;align-self:start;display:flex;flex-direction:column;gap:12px;min-width:0}
@media (max-width:860px){.tn-stage{position:static}}
.tn-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}
.tn-head h1{margin:6px 0 0;font-size:20px;font-weight:500}
.tn-pic{display:flex;align-items:center;justify-content:center;min-height:300px;max-height:calc(100dvh - 190px);border-radius:8px;background:#070405;box-shadow:inset 0 0 0 1px var(--hair);overflow:hidden;touch-action:none}
.tn-pic canvas{display:block;max-width:100%;max-height:calc(100dvh - 190px);object-fit:contain;cursor:ew-resize}
.tn-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:60px 20px;cursor:pointer;color:var(--t1);font-size:14px;text-align:center}
.tn-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.tn-seg{display:flex;border:1px solid var(--hair);border-radius:99px;overflow:hidden}
.tn-seg button{all:unset;padding:7px 14px;font-size:12px;color:var(--t2);cursor:pointer}
.tn-seg button.on{background:var(--cream);color:var(--black)}
.tn-thumbs{display:flex;gap:6px;flex:1;flex-wrap:wrap}
.tn-thumbs button,.tn-add{all:unset;min-width:30px;height:30px;padding:0 8px;box-sizing:border-box;border-radius:6px;border:1px solid var(--hair);display:grid;place-items:center;font-size:12px;color:var(--t2);cursor:pointer}
.tn-thumbs button.on{border-color:var(--candle);color:var(--candle)}
.tn-panel{display:flex;flex-direction:column;gap:14px;padding-bottom:40px}
.tn-group{padding:14px 16px;border-radius:10px;box-shadow:inset 0 0 0 1px var(--hair);background:rgba(251,239,223,.025);display:flex;flex-direction:column;gap:10px}
.tn-group h2{margin:0;font-size:13px;font-weight:500;color:var(--candle);letter-spacing:.04em}
.tn-row{display:flex;flex-direction:column;gap:4px}
.tn-l{display:flex;justify-content:space-between;font-size:13px;color:var(--t1)}
.tn-l b{font-weight:400;color:var(--t2);font-variant-numeric:tabular-nums}
.tn-h{font-size:11px;color:var(--t3);line-height:1.5}
.tn input[type=range]{width:100%;accent-color:var(--candle);margin:0}
.tn-chips{display:flex;flex-wrap:wrap;gap:6px}
.tn-chips button{all:unset;padding:6px 12px;border-radius:99px;border:1px solid var(--hair);font-size:12px;color:var(--t1);cursor:pointer}
.tn-chips button:active{background:rgba(251,239,223,.1)}
.tn-check{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:var(--t1);line-height:1.5}
.tn-zone{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px 10px}
.tn-zone .tn-l{grid-column:1/-1}
.tn-mini{display:flex;flex-direction:column;gap:2px;font-size:11px;color:var(--t2)}
.tn-mini span{display:flex;justify-content:space-between}
.tn-mini b{font-weight:400;font-variant-numeric:tabular-nums}
.tn-out textarea{width:100%;min-height:110px;box-sizing:border-box;background:rgba(0,0,0,.3);color:var(--t2);border:1px solid var(--hair);border-radius:6px;padding:8px;font:11px/1.5 ui-monospace,monospace}
`;
