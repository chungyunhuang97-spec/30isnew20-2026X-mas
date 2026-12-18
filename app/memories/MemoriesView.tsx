'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sheet from '@/components/Sheet';
import { render, loadFonts, clampW, FONTS, FONT_CSS, LAYOUTS, PALS, type FontKey, type Opts, type PalKey } from '@/lib/memories';

type P = { id: string; url: string; mine: boolean; at: string };
type Tab = 'layout' | 'photo' | 'color' | 'text' | 'font';
const TABS: [Tab, string][] = [['layout', '版型'], ['photo', '照片'], ['color', '底色'], ['text', '文字'], ['font', '字體']];
const PAL_NAME: Record<PalKey, string> = { red: '酒紅', black: '黑', cream: '米白' };
const MIN = 8, MAX = 16;

/** 回憶頁：用今晚的照片排一張 9:16 限動圖，存到相簿 */
export default function MemoriesView({ open, test, admin, player, photos }: { open: boolean; test: boolean; admin: boolean; player: boolean; photos: P[] }) {
  const [o, setO] = useState<Opts>({ layout: 0, seed: 1, pal: 'red', date: true, xmas: true, wm: true, font: 'syne', weight: 700 });
  const [sel, setSel] = useState<string[]>(() => pickRandom(photos, Math.min(12, photos.length)));
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState<Tab>('layout');
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const cv = useRef<HTMLCanvasElement>(null);
  const cache = useRef(new Map<string, Promise<HTMLImageElement | null>>());

  const load = useCallback((p: P) => {
    let pr = cache.current.get(p.id);
    if (!pr) {
      pr = new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = p.url; });
      cache.current.set(p.id, pr);
    }
    return pr;
  }, []);

  // 照拍攝時間排好再交給版型
  const chosen = useMemo(() => photos.filter(p => sel.includes(p.id)), [photos, sel]);

  useEffect(() => {
    if (!open || !cv.current) return;
    let alive = true; setBusy(true);
    (async () => {
      const [imgs] = await Promise.all([Promise.all(chosen.map(load)), loadFonts(o)]);
      if (!alive || !cv.current) return;
      render(cv.current, imgs.filter((x): x is HTMLImageElement => !!x), o);
      setBusy(false);
    })();
    return () => { alive = false; };
  }, [open, chosen, o, load]);

  const set = (patch: Partial<Opts>) => setO(v => ({ ...v, ...patch }));

  async function save() {
    const c = cv.current; if (!c || busy) return;
    setNote('');
    let blob: Blob | null = null;
    try { blob = await new Promise<Blob | null>(r => c.toBlob(b => r(b), 'image/jpeg', .92)); } catch { /* 照片跨網域讀不到時會失敗 */ }
    if (!blob) { setNote('這張存不下來，再試一次'); return; }
    const file = new File([blob], `30-is-the-new-20-memories-${Date.now()}.jpg`, { type: 'image/jpeg' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file] }); } catch { /* 取消 */ }
      return;
    }
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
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
        <span className="cap">{test ? 'Test roll' : 'Memories'} · {photos.length} frames</span>
      </div>
      <div className="mem-pv"><canvas ref={cv} width={1080} height={1920} aria-label="回憶拼貼預覽" />{busy && <i className="mem-load">沖洗中</i>}</div>

      <div className="mem-tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      <div className="mem-panel">
        {tab === 'layout' && <>
          <div className="sec">版型<b>{LAYOUTS[o.layout]}</b></div>
          <div className="one">{LAYOUTS.map((_, i) => <button key={i} className={`chip${o.layout === i ? ' on' : ''}`} onClick={() => set({ layout: i })}>{String(i + 1).padStart(2, '0')}</button>)}</div>
        </>}

        {tab === 'photo' && <>
          <div className="sec">照片<b>{sel.length} 張{o.layout === 1 && sel.length < 15 ? '（樹至少 15 格，會重複用）' : ''}</b></div>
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
        <button className="btn line" onClick={() => set({ seed: Math.floor(Math.random() * 1e6) })}>再洗一次</button>
        <button className="btn solid" onClick={save} disabled={busy}>存到相簿</button>
      </div>
      <p className="mem-foot faint">{note || '輸出 1080 x 1920，適合限時動態'}</p>

      <Picker open={picking} onClose={() => setPicking(false)} photos={photos} sel={sel} setSel={setSel} player={player} />
    </main>
  );
}

function pickRandom(ps: P[], n: number) {
  const a = [...ps]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n).map(p => p.id);
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="tg" onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <span>{label}<i>{hint}</i></span><span className={`sw${on ? ' on' : ''}`} />
    </button>
  );
}

/** 選 8 到 16 張，照拍攝時間排 */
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
      <p className="faint" style={{ fontSize: 12, margin: '6px 0 12px' }}>選 {min} 到 {MAX} 張，會照拍攝時間排。</p>
      {player && (
        <div className="one" style={{ marginBottom: 12 }}>
          <button className={`chip${!mineOnly ? ' on' : ''}`} onClick={() => setMineOnly(false)}>全部</button>
          <button className={`chip${mineOnly ? ' on' : ''}`} onClick={() => setMineOnly(true)}>我拍的</button>
        </div>
      )}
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
.mem-pv canvas{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);height:100%;width:auto;max-width:100%;object-fit:contain;aspect-ratio:9/16;border-radius:6px;box-shadow:0 20px 50px rgba(0,0,0,.5);background:#1a0b0e}
.mem-tabs{flex:none;display:flex;gap:2px;padding:3px;border-radius:99px;background:rgba(251,239,223,.07);border:1px solid var(--hair)}
.mem-tabs button{all:unset;flex:1;text-align:center;height:34px;line-height:34px;border-radius:99px;font-size:13px;color:var(--t2);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .2s var(--ease-press),color .2s}
.mem-tabs button.on{background:var(--cream);color:var(--black)}
.mem-foot{flex:none;font-size:11px;text-align:center;margin:8px 0 0}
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
.pick button i{position:absolute;right:4px;top:4px;width:20px;height:20px;border-radius:50%;background:var(--candle);color:var(--black);font:500 11px var(--en);font-style:normal;display:flex;align-items:center;justify-content:center;z-index:2;letter-spacing:0}
`;
