'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sheet from '@/components/Sheet';
import { render, loadFonts, clampW, FONTS, FONT_CSS, LAYOUTS, PALS, SAVE_SCALES, TREE, TREE_MIN, type FontKey, type Opts, type PalKey, type Slot } from '@/lib/memories';

type P = { id: string; url: string; mine: boolean; at: string };
type Tab = 'layout' | 'photo' | 'color' | 'text' | 'font';
const TABS: [Tab, string][] = [['layout', '版型'], ['photo', '照片'], ['color', '底色'], ['text', '文字'], ['font', '字體']];
const PAL_NAME: Record<PalKey, string> = { red: '酒紅', black: '黑', cream: '米白' };
const MIN = 8, MAX = 16;
const STORE = 'xmas-memories';

/** 每一格放哪張。order 是照片順序；tail 是聖誕樹格照片不夠時，後面重複的那幾格（null = 從頭輪） */
type Arr = { order: string[]; tail: string[] | null };
type Snap = Arr & { seed: number };

function slotIds({ order, tail }: Arr, layout: number) {
  if (layout !== TREE || !order.length || order.length >= TREE_MIN) return order;
  return [...order, ...Array.from({ length: TREE_MIN - order.length }, (_, k) => tail?.[k] ?? order[(order.length + k) % order.length])];
}

/** 把第 i 格換成 id。已經在圖上的就兩格對調，其他格不動 */
function place(a: Arr, layout: number, i: number, id: string): Arr {
  const all = slotIds(a, layout), n = a.order.length;
  const tail = all.length > n ? all.slice(n) : a.tail;
  if (i >= n) return { order: a.order, tail: tail!.map((x, k) => k === i - n ? id : x) };
  const order = [...a.order], j = order.indexOf(id);
  if (j >= 0) order[j] = order[i];
  order[i] = id;
  return { order, tail };
}

/** 回憶頁：用今晚的照片排一張 9:16 限動圖，存到相簿 */
export default function MemoriesView({ open, test, admin, player, photos }: { open: boolean; test: boolean; admin: boolean; player: boolean; photos: P[] }) {
  const [o, setO] = useState<Opts>({ layout: 0, seed: 1, pal: 'red', date: true, xmas: true, wm: true, font: 'syne', weight: 700 });
  const [arr, setArr] = useState<Arr>(() => ({ order: pickRandom(photos, Math.min(12, photos.length)), tail: null }));
  const [past, setPast] = useState<Snap[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [swap, setSwap] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState<Tab>('layout');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const cv = useRef<HTMLCanvasElement>(null);
  const drawn = useRef<{ imgs: (HTMLImageElement | null)[]; o: Opts } | null>(null);
  /** 做好但手機還沒讓我們打開分享的圖，再按一次直接用 */
  const made = useRef<File | null>(null);
  const cache = useRef(new Map<string, Promise<HTMLImageElement | null>>());

  const load = useCallback((p: P) => {
    let pr = cache.current.get(p.id);
    if (!pr) {
      pr = new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => { cache.current.delete(p.id); res(null); }; im.src = p.url; });
      cache.current.set(p.id, pr);
    }
    return pr;
  }, []);

  // 排法記在這支手機裡，關掉再開還在；別人看不到
  useEffect(() => {
    if (!open) return;
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || 'null') as { arr: Arr; o: Opts } | null;
      const has = new Set(photos.map(p => p.id));
      const order = v?.arr.order.filter(id => has.has(id)) ?? [];
      if (v && order.length && order.length >= Math.min(MIN, photos.length) && LAYOUTS[v.o.layout] && v.o.pal in PALS && v.o.font in FONTS) {
        const tail = order.length === v.arr.order.length && v.arr.tail?.every(id => has.has(id)) ? v.arr.tail : null;
        setArr({ order, tail }); setO(v.o);
      }
    } catch { /* 讀不到就用隨機排的 */ }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (ready) try { localStorage.setItem(STORE, JSON.stringify({ arr, o })); } catch { /* 無痕模式存不了 */ }
  }, [ready, arr, o]);

  // 第幾格放哪張
  const ids = useMemo(() => slotIds(arr, o.layout), [arr, o.layout]);

  useEffect(() => {
    if (!open || !ready || !cv.current) return;
    let alive = true; setBusy(true);
    const byId = new Map(photos.map(p => [p.id, p]));
    const get = (id: string) => { const p = byId.get(id); return p ? load(p) : Promise.resolve(null); };
    (async () => {
      const [imgs] = await Promise.all([Promise.all(ids.map(async id => await get(id) ?? await get(id))), loadFonts(o)]);
      if (!alive || !cv.current) return;
      drawn.current = { imgs, o }; made.current = null;
      setSlots(render(cv.current, imgs, o));
      setBusy(false);
    })();
    return () => { alive = false; };
  }, [open, ready, photos, ids, o, load]);

  // 改排法前先記一筆，按「回上一步」退回來
  const change = (next: Arr, seed = o.seed) => {
    setPast(h => [...h.slice(-19), { ...arr, seed: o.seed }]);
    setArr(next); setO(v => ({ ...v, seed }));
  };
  const undo = () => {
    const last = past[past.length - 1]; if (!last) return;
    setPast(past.slice(0, -1)); setArr({ order: last.order, tail: last.tail }); setO(v => ({ ...v, seed: last.seed }));
  };

  const set = (patch: Partial<Opts>) => setO(v => ({ ...v, ...patch }));

  async function save() {
    const d = drawn.current; if (!d || busy || saving) return;
    setNote('');
    let file = made.current;
    if (!file) {
      setSaving(true);
      await new Promise(r => setTimeout(r, 30)); // 先讓「製作中」顯示出來，畫大圖時畫面會停一下
      const blob = await bigJpeg(d.imgs, d.o);
      setSaving(false);
      if (!blob) { setNote('這張存不下來，再試一次'); return; }
      file = new File([blob], `30-is-the-new-20-memories-${Date.now()}.jpg`, { type: 'image/jpeg' });
      if (drawn.current === d) made.current = file;
    }
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file] }); }
      catch (e) { if ((e as Error).name === 'NotAllowedError') setNote('圖做好了，再按一次「存到相簿」'); } // 其他是使用者取消
      return;
    }
    const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  const back = admin ? '/greenroom' : player ? '/camera' : '/live';

  if (!open || !photos.length) return (
    <main className="mem mem-empty">
      <style>{CSS}</style>
      <a className="mem-back" href={back}>Back</a>
      <h1 className="disp" style={{ fontSize: 40, margin: 0 }}>In the <span className="it" style={{ color: 'var(--candle)' }}>darkroom.</span></h1>
      <p className="muted" style={{ fontSize: 14, marginTop: 14 }}>{open ? '還沒有沖洗好的照片。' : '底片還在沖洗，今晚活動結束後就能在這裡排一張回憶。'}</p>
    </main>
  );

  const f = FONTS[o.font]; const lock = f.min === f.max; const textOn = o.date || o.xmas;
  return (
    <main className="mem">
      <link rel="stylesheet" href={FONT_CSS} precedence="default" />
      <style>{CSS}</style>
      <div className="mem-top">
        <a className="mem-back" href={back}>Back</a>
        {past.length ? <button className="mem-undo" onClick={undo}>回上一步</button> : <span className="cap">{test ? 'Test roll' : 'Memories'} · {photos.length} frames</span>}
      </div>
      <div className="mem-pv">
        <div className="mem-cv">
          <canvas ref={cv} width={1080} height={1920} aria-label="回憶拼貼預覽" />
          {!busy && slots.map((s, k) => <button key={k} className={`mem-slot${swap === s.i ? ' on' : ''}`} style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%` }} onClick={() => setSwap(s.i)} aria-label={`更換第 ${s.i + 1} 張照片`} />)}
        </div>
        {busy && <i className="mem-load">沖洗中</i>}
      </div>

      <div className="mem-tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      <div className="mem-panel">
        {tab === 'layout' && <>
          <div className="sec">版型<b>{LAYOUTS[o.layout]}</b></div>
          <div className="one">{LAYOUTS.map((_, i) => <button key={i} className={`chip${o.layout === i ? ' on' : ''}`} onClick={() => set({ layout: i })}>{String(i + 1).padStart(2, '0')}</button>)}</div>
        </>}

        {tab === 'photo' && <>
          <div className="sec">照片<b>{arr.order.length} 張{o.layout === TREE && arr.order.length < TREE_MIN ? '（樹至少 15 格，會重複用）' : ''}</b></div>
          <button className="chip wide" onClick={() => setPicking(true)}>選照片</button>
        </>}

        {tab === 'color' && <>
          <div className="sec">底色<b>{PAL_NAME[o.pal]}</b></div>
          <div className="one">{(['red', 'black', 'cream'] as PalKey[]).map(k => <button key={k} className={`dot${o.pal === k ? ' on' : ''}`} style={{ background: PALS[k].bg }} onClick={() => set({ pal: k })} aria-label={PAL_NAME[k]} />)}</div>
        </>}

        {tab === 'text' && <>
          <Toggle label="日期" hint="Dec 2026" on={o.date} onChange={v => set({ date: v })} />
          <Toggle label="聖誕" hint="Xmas" on={o.xmas} onChange={v => set({ xmas: v })} />
          <Toggle label="水標" hint="30 is the NEW 20" on={o.wm} onChange={v => set({ wm: v })} />
        </>}

        {tab === 'font' && <div className={textOn ? '' : 'off'}>
          <div className="sec">字體<b>{textOn ? f.name : '日期和聖誕都關掉了，字體不會出現'}</b></div>
          <div className="one">{(Object.keys(FONTS) as FontKey[]).map(k => <button key={k} className={`chip${o.font === k ? ' on' : ''}`} onClick={() => set({ font: k })}><span style={{ fontFamily: `${FONTS[k].f}, sans-serif`, fontWeight: clampW(k, 700) }}>Aa</span></button>)}</div>
          <div className="sec">粗細<b>{lock ? '這個字體只有一種粗細' : clampW(o.font, o.weight)}</b></div>
          <input type="range" min={100} max={900} step={100} value={clampW(o.font, o.weight)} disabled={lock} onChange={e => set({ weight: +e.target.value })} aria-label="粗細" />
        </div>}
      </div>

      <div className="btns">
        <button className="btn line" onClick={() => change({ order: shuffled(arr.order), tail: null }, Math.floor(Math.random() * 1e6))}>再洗一次</button>
        <button className="btn solid" onClick={save} disabled={busy || saving}>{saving ? '製作中' : '存到相簿'}</button>
      </div>
      <p className="mem-foot muted">{note || '點圖上的照片可以更換'}</p>

      <Picker open={picking} onClose={() => setPicking(false)} photos={photos} sel={arr.order} setSel={order => change({ order, tail: null })} player={player} />
      <Swapper slot={swap} onClose={() => setSwap(null)} photos={photos} ids={ids} spare={swap !== null && swap >= arr.order.length} player={player}
        onPick={id => { if (swap !== null && id !== ids[swap]) change(place(arr, o.layout, swap, id)); setSwap(null); }} />
    </main>
  );
}

/** 存檔用的大圖：另外開一張畫布重畫，不是拿預覽那張。手機記憶體不夠就降一級再試 */
async function bigJpeg(imgs: (HTMLImageElement | null)[], o: Opts) {
  for (const scale of SAVE_SCALES) {
    const c = document.createElement('canvas');
    try {
      render(c, imgs, o, scale);
      const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', .94));
      if (blob) return blob;
    } catch { /* 試小一點的 */ }
    finally { c.width = c.height = 0; } // iPhone 要歸零才會馬上還記憶體
  }
  return null;
}

function shuffled<T>(xs: T[]) {
  const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const pickRandom = (ps: P[], n: number) => shuffled(ps).slice(0, n).map(p => p.id);

function Mine({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="one" style={{ marginBottom: 12 }}>
      <button className={`chip${!on ? ' on' : ''}`} onClick={() => set(false)}>全部</button>
      <button className={`chip${on ? ' on' : ''}`} onClick={() => set(true)}>我拍的</button>
    </div>
  );
}

/** 點了圖上某一格：挑一張換上去 */
function Swapper({ slot, onClose, photos, ids, spare, player, onPick }: { slot: number | null; spare: boolean; onClose: () => void; photos: P[]; ids: string[]; player: boolean; onPick: (id: string) => void }) {
  const [mineOnly, setMineOnly] = useState(false);
  const list = mineOnly ? photos.filter(p => p.mine) : photos;
  const now = slot === null ? '' : ids[slot];
  return (
    <Sheet open={slot !== null} onClose={onClose} label="更換照片">
      <h2 className="disp" style={{ fontSize: 26, margin: 0 }}>Swap <span className="it" style={{ color: 'var(--candle)' }}>frame.</span></h2>
      <p className="faint" style={{ fontSize: 12, margin: '6px 0 12px' }}>{spare ? '點一張換上去。' : '點一張換上去。選已經在圖上的，兩張會對調位置。'}</p>
      {player && <Mine on={mineOnly} set={setMineOnly} />}
      <div className="pick">
        {list.map(p => {
          const cur = p.id === now, used = ids.includes(p.id);
          return <button key={p.id} className={cur ? 'on' : ''} onClick={() => onPick(p.id)} style={{ backgroundImage: `url(${p.url})` }} aria-label={cur ? '目前這張' : used && !spare ? '跟這張對調' : '換成這張'}>{(cur || used) && <em>{cur ? '目前' : '圖上'}</em>}</button>;
        })}
        {!list.length && <p className="faint" style={{ fontSize: 13, gridColumn: '1 / -1' }}>這裡還沒有照片。</p>}
      </div>
    </Sheet>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="tg" onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <span>{label}<i>{hint}</i></span><span className={`sw${on ? ' on' : ''}`} />
    </button>
  );
}

/** 選 8 到 16 張，照點的順序排 */
function Picker({ open, onClose, photos, sel, setSel, player }: { open: boolean; onClose: () => void; photos: P[]; sel: string[]; setSel: (s: string[]) => void; player: boolean }) {
  const [mineOnly, setMineOnly] = useState(false);
  const [draft, setDraft] = useState(sel);
  useEffect(() => { if (open) setDraft(sel); }, [open, sel]);
  const list = mineOnly ? photos.filter(p => p.mine) : photos;
  const min = Math.min(MIN, photos.length);
  const toggle = (id: string) => setDraft(d => d.includes(id) ? d.filter(x => x !== id) : d.length >= MAX ? d : [...d, id]);
  return (
    <Sheet open={open} onClose={onClose} label="選照片">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 className="disp" style={{ fontSize: 26, margin: 0 }}>Pick <span className="it" style={{ color: 'var(--candle)' }}>frames.</span></h2>
        <span className="cap">{draft.length} / {MAX}</span>
      </div>
      <p className="faint" style={{ fontSize: 12, margin: '6px 0 12px' }}>選 {min} 到 {MAX} 張，會照你點的順序排。</p>
      {player && <Mine on={mineOnly} set={setMineOnly} />}
      <div className="pick">
        {list.map(p => {
          const n = draft.indexOf(p.id);
          return <button key={p.id} className={n >= 0 ? 'on' : ''} onClick={() => toggle(p.id)} style={{ backgroundImage: `url(${p.url})` }} aria-label={n >= 0 ? `第 ${n + 1} 張，取消` : '選這張'}>{n >= 0 && <i>{n + 1}</i>}</button>;
        })}
        {!list.length && <p className="faint" style={{ fontSize: 13, gridColumn: '1 / -1' }}>這裡還沒有照片。</p>}
      </div>
      <div className="btns" style={{ position: 'sticky', bottom: 0, background: '#250b11', paddingTop: 12 }}>
        <button className="btn line" onClick={() => setDraft(pickRandom(list.length >= MIN ? list : photos, Math.min(12, (list.length >= MIN ? list : photos).length)))}>隨機選</button>
        <button className="btn solid" disabled={draft.length < min} onClick={() => { setSel(draft); onClose(); }}>完成</button>
      </div>
    </Sheet>
  );
}

const CSS = `
.mem{position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden;padding:calc(env(safe-area-inset-top,0px) + 4px) 18px calc(var(--safe-b) + 10px);max-width:520px;margin:0 auto}
.mem-empty{justify-content:center}
.mem-top{flex:none;display:flex;justify-content:space-between;align-items:center;height:44px}
.mem-back{font-family:var(--en);font-size:12px;letter-spacing:.24em;text-transform:uppercase;color:var(--t2);padding:12px 12px 12px 0}
.mem-empty .mem-back{position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);left:18px}
.mem-pv{position:relative;flex:1;min-height:0;margin:2px 0 12px}
.mem-pv{container-type:size}
.mem-cv{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(100cqw,56.25cqh);aspect-ratio:9/16}
.mem-slot{all:unset;position:absolute;cursor:pointer;-webkit-tap-highlight-color:transparent}
.mem-slot:active,.mem-slot.on,.mem-slot:focus-visible{box-shadow:0 0 0 2px var(--candle)}
.mem-undo{all:unset;font-size:13px;color:var(--candle);padding:12px 0 12px 16px;cursor:pointer}
.mem-pv canvas{display:block;width:100%;height:100%;border-radius:6px;box-shadow:0 20px 50px rgba(0,0,0,.5);background:#1a0b0e}
.mem-tabs{flex:none;display:flex;gap:2px;padding:3px;border-radius:99px;background:rgba(251,239,223,.07);border:1px solid var(--hair)}
.mem-tabs button{all:unset;flex:1;text-align:center;height:34px;line-height:34px;border-radius:99px;font-size:13px;color:var(--t2);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .2s var(--ease-press),color .2s}
.mem-tabs button.on{background:var(--cream);color:var(--black)}
.mem-foot{flex:none;font-size:12.5px;text-align:center;margin:8px 0 0}
.mem-load{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);font-style:normal;font-size:11px;letter-spacing:.2em;color:var(--t2);background:rgba(11,7,8,.6);padding:4px 12px;border-radius:99px}
.mem-panel{flex:none;height:136px;margin-top:8px;background:rgba(11,7,8,.72);border:1px solid var(--hair);border-radius:20px;padding:12px 16px;overflow:hidden}
.mem-panel .off{opacity:.4}
.mem .sec{font-family:var(--en);font-size:10px;letter-spacing:.24em;text-transform:uppercase;color:var(--t3);margin:10px 0 8px;display:flex;justify-content:space-between;gap:8px}
.mem .sec b{font-family:var(--zh);font-weight:400;letter-spacing:.04em;text-transform:none;color:var(--t2);font-size:11px}
.mem-panel>.sec:first-child,.mem-panel>div>.sec:first-child{margin-top:2px}
.mem .one{display:flex;gap:6px}
.mem .chip{flex:1;height:36px;border-radius:99px;border:1px solid rgba(251,239,223,.2);background:transparent;color:var(--t2);font-family:var(--en);font-size:13px;letter-spacing:.04em;cursor:pointer;-webkit-tap-highlight-color:transparent;padding:0}
.mem .chip.on{background:var(--cream);color:var(--black);border-color:var(--cream)}
.mem .chip.wide{width:100%;font-family:var(--zh);font-size:13px}
.mem .dot{width:36px;height:36px;border-radius:50%;border:1px solid rgba(251,239,223,.25);cursor:pointer;padding:0}
.mem .dot.on{outline:2px solid var(--candle);outline-offset:2px}
.mem .tg{all:unset;box-sizing:border-box;width:100%;display:flex;justify-content:space-between;align-items:center;height:37px;border-bottom:1px solid rgba(251,239,223,.08);font-size:14px;cursor:pointer}
.mem .tg:last-child{border-bottom:0}
.mem .tg i{font-style:normal;color:var(--t3);margin-left:10px;font-family:var(--en);font-size:12px;letter-spacing:.02em}
.mem .sw{width:42px;height:24px;border-radius:99px;background:rgba(251,239,223,.18);position:relative;transition:background .2s}
.mem .sw::after{content:'';position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:var(--cream);transition:left .2s var(--ease-press)}
.mem .sw.on{background:var(--candle)}.mem .sw.on::after{left:21px;background:var(--black)}
.mem input[type=range]{width:100%;accent-color:var(--candle)}
.mem .btns{flex:none;display:flex;gap:10px;margin-top:10px}
.pick+.btns{display:flex;gap:10px;margin-top:18px}
.pick{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.pick button{all:unset;aspect-ratio:2/3;background-size:cover;background-position:center;position:relative;border-radius:3px;cursor:pointer}
.pick button.on::after{content:'';position:absolute;inset:0;border:2px solid var(--candle);border-radius:3px}
.pick button em{position:absolute;left:4px;bottom:4px;padding:2px 7px;border-radius:99px;background:rgba(11,7,8,.72);color:var(--cream);font:400 10px var(--zh)}
.pick button i{position:absolute;right:4px;top:4px;width:20px;height:20px;border-radius:50%;background:var(--candle);color:var(--black);font:500 11px var(--en);font-style:normal;display:flex;align-items:center;justify-content:center;z-index:2;letter-spacing:0}
`;
