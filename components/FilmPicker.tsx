'use client';
import { useEffect, useRef, useState } from 'react';
import VideoPlayer from './VideoPlayer';
import type { FilmState } from '@/lib/state';

type Film = { cut: string; label: string; ratio: string; font: string; main: boolean; path: string; url: string; poster: string | null };
type Font = { id: string; label: string; family: string; style: string; weight: number };
/** desk 是主辦那台筆電：開著、開著但現場進行中先不剪、沒開 */
type Data = { state: FilmState; preview?: boolean; films: Film[]; total: number; fonts: Font[]; asks: string[]; desk: 'on' | 'hold' | 'off' };
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital@1&family=Limelight&family=Anton&family=Syne:wght@800&family=Poiret+One&family=Italiana&display=swap';
const SIZES = [{ id: '9x16', label: '直式 9:16', w: 9, h: 16 }, { id: '16x9', label: '橫式 16:9', w: 16, h: 9 }];
/** 手機上最多留幾支下載好的影片，一支約 20MB */
const KEEP = 4;

/**
 * 手機上挑合唱影片：上面選尺寸，中間播放，下面左右滑選版型和字體，最後存到相簿。
 * 字是剪片時畫進影片的，沒剪過的字體要送出去請主辦的筆電剪，剪好會自動換上。
 * iPhone 的「儲存影片」要從系統分享選單進去，而且分享必須在點擊當下呼叫，
 * 所以選到哪支就先把那支下載好（播放也用同一份，不會下載兩次）。
 */
export default function FilmPicker({ nav }: { nav: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [cut, setCut] = useState('');
  const [font, setFont] = useState(''); // 空的是主辦選的字體
  const [size, setSize] = useState('9x16');
  const [files, setFiles] = useState<Record<string, { file: File; src: string }>>({});
  const [pct, setPct] = useState(0);
  const [broken, setBroken] = useState(''); // 下載不了的那支，改成直接串流播放
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const kept = useRef<string[]>([]);
  const stale = useRef('');
  const store = useRef(files); store.current = files;

  const load = () => fetch('/api/film', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then((j: Data | null) => {
    // 簽名網址每次都不同，同一支沿用原本的，封面才不會每次更新都重新下載
    if (j) setData(old => ({ ...j, films: j.films.map(f => (f.path !== stale.current && old?.films.find(o => o.path === f.path)) || f) }));
  }).catch(() => { });
  const waiting = !data || data.state !== 'ready' || data.films.filter(f => f.main).length < data.total;
  const mains = data?.films.filter(f => f.main) || [], sizes = SIZES.filter(s => mains.some(f => f.ratio === s.id));
  const shape = sizes.find(s => s.id === size) || sizes[0], list = mains.filter(f => f.ratio === shape?.id);
  const main = list.find(f => f.cut === cut) || list[0], want = font || main?.font || '';
  const styled = main && data?.films.find(f => f.cut === main.cut && f.ratio === main.ratio && f.font === want);
  const film = styled || main, missing = !!main && !styled; // 選的字體還沒剪過，先繼續播主辦那支
  const asked = missing ? data!.asks.indexOf(`${main.cut}-${main.ratio}-${want}`) : -1, wantName = data?.fonts.find(f => f.id === want)?.label;
  const got = film && files[film.path], path = film?.path, stream = !!path && broken === path;

  useEffect(() => {
    load();
    if (!document.querySelector('link[data-film-fonts]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_CSS; l.dataset.filmFonts = '1'; document.head.appendChild(l); }
  }, []);
  useEffect(() => {
    if (asked < 0) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 4000);
    return () => clearInterval(t);
  }, [asked < 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10_000);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(() => () => { Object.values(store.current).forEach(f => URL.revokeObjectURL(f.src)); }, []);

  useEffect(() => {
    if (!film || !path || store.current[path]) return;
    const stop = new AbortController(); setPct(0); setBroken('');
    (async () => {
      const r = await fetch(film.url, { signal: stop.signal }); if (!r.ok || !r.body) throw new Error(String(r.status));
      const all = Number(r.headers.get('content-length')), parts: BlobPart[] = []; let n = 0;
      const rd = r.body.getReader();
      for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (all) setPct(n / all); }
      const type = path.endsWith('webm') ? 'video/webm' : 'video/mp4';
      const file = new File(parts, nameOf(film), { type }), src = URL.createObjectURL(file);
      kept.current.push(path);
      const drop = kept.current.length > KEEP ? kept.current.shift()! : null;
      setFiles(f => { const next = { ...f, [path]: { file, src } }; if (drop && next[drop]) { URL.revokeObjectURL(next[drop].src); delete next[drop]; } return next; });
    })().catch(() => {
      if (stop.signal.aborted) return;
      stale.current = path; setBroken(path); load(); // 主辦剛換過這支時舊網址會失效，重新拿一次清單
    });
    return () => stop.abort();
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickFont(id: string) {
    setFont(id === main?.font ? '' : id); setMsg('');
    if (main && !data?.films.some(f => f.cut === main.cut && f.ratio === main.ratio && f.font === id)) load(); // 說不定別人剛請筆電剪過
  }
  async function askFont() {
    if (!main) return; setMsg(''); setSending(true);
    const r = await fetch('/api/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cut: main.cut, ratio: main.ratio, font: want }) }).catch(() => null);
    if (!r?.ok) setMsg((await r?.json().catch(() => null))?.error || '沒有送出去，請再按一次');
    await load(); setSending(false);
  }

  async function save() {
    if (!film) return; setMsg('');
    if (got && navigator.canShare?.({ files: [got.file] })) {
      try { await navigator.share({ files: [got.file] }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    // 不能叫出分享選單的手機或電腦：直接下載。LINE 內建瀏覽器不能存檔，改用外部瀏覽器開
    const a = document.createElement('a');
    a.href = `${film.url}&download=${encodeURIComponent(nameOf(film))}${/ Line\//i.test(navigator.userAgent) ? '&openExternalBrowser=1' : ''}`;
    a.click(); setMsg('開始下載，完成後在手機的「檔案」或「下載」裡');
  }

  return (
    <main className="fk">
      <style>{CSS}</style>
      <div className="fk-in" style={{ paddingBottom: nav ? 'var(--nav-clear)' : 'calc(24px + var(--safe-b))' }}>
        {data && !film && (
          <div className="fk-wait" role="status">
            <h1 className="disp">{data.preview ? 'Preview' : data.state === 'none' ? 'Coming soon' : 'In the edit'}</h1>
            <p className="muted">{data.preview ? '這頁現在只有你看得到，還沒有影片。用筆電打開後台的 Film 區，剪好版型後按「先傳給自己試看」，傳好一支這裡就會自己多一支。' : data.state === 'none' ? '現場大合唱錄好之後，影片會出現在這裡。' : '大合唱錄好了，影片正在剪。剪好會自己出現，不用重新整理。'}</p>
          </div>
        )}
        {film && shape && (<>
          <div className="fk-top">
            <h1 className="disp">Merry X&rsquo;mas</h1>
            {sizes.length > 1 && <div className="fk-seg" role="group" aria-label="尺寸">
              {sizes.map(s => <button key={s.id} aria-pressed={s === shape} onClick={() => { setCut(film.cut); setSize(s.id); setMsg(''); }}>{s.label}</button>)}
            </div>}
          </div>
          <div className="fk-stage"><div style={{ width: `min(100cqw, 100cqh * ${shape.w} / ${shape.h})`, position: 'relative' }}>
            {got || stream
              ? <VideoPlayer key={film.path} src={got?.src || film.url} poster={film.poster || undefined} ratio={`${shape.w} / ${shape.h}`} />
              : <div className="fk-load" style={{ aspectRatio: `${shape.w} / ${shape.h}`, backgroundImage: film.poster ? `url("${film.poster}")` : undefined }} role="progressbar" aria-label="影片載入中" aria-valuenow={Math.round(pct * 100)}><i style={{ width: `${pct * 100}%` }} /></div>}
          </div></div>
          <div className="fk-cuts" role="group" aria-label="版型">
            {list.map(f => <button key={f.cut} aria-pressed={f === main} onClick={e => { setCut(f.cut); setFont(''); setMsg(''); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span>{f.poster && <img src={f.poster} alt="" draggable={false} />}</span>{f.label}
            </button>)}
          </div>
          {data!.fonts.length > 0 && <div className="fk-fonts" role="group" aria-label="字體">
            {/* 主辦選的字體排第一個，一進來就看得到 */}
            {[...data!.fonts].sort((a, b) => Number(b.id === main!.font) - Number(a.id === main!.font)).map(f => <button key={f.id} aria-pressed={f.id === want} style={{ fontFamily: f.family, fontStyle: f.style, fontWeight: f.weight }} onClick={e => { pickFont(f.id); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }}>{f.label}</button>)}
          </div>}
          <div className="fk-save">
            {missing ? <button className="btn solid" onClick={askFont} disabled={asked >= 0 || sending}>{asked >= 0 ? '換字體中' : `換成 ${wantName}`}</button>
              : <button className="btn solid" onClick={save} disabled={!got && !stream}>{got || stream ? '存到相簿' : pct ? `影片準備中 ${Math.round(pct * 100)}%` : '影片準備中'}</button>}
            <p className="muted" role="status">{msg || (asked >= 0 ? (data!.desk === 'off' ? 'Joe 的筆電沒有開著，開了就會自動剪' : data!.desk === 'hold' ? '現場進行中，這輪結束後就會剪' : asked ? `前面還有 ${asked} 支，剪好會自動換上` : '正在剪，好了會自動換上')
              : missing ? '這個字體還沒有人選過，要重剪一次' : data!.preview ? '試看中，只有你看得到，還沒有大合唱' : mains.length < data!.total ? `其他版型陸續上傳中，已經有 ${mains.length} / ${data!.total} 支` : '')}</p>
          </div>
        </>)}
      </div>
    </main>
  );
}

const nameOf = (f: Film) => `30-is-the-new-20-${f.cut}-${f.ratio}${f.font ? `-${f.font}` : ''}.${f.path.split('.').pop()}`;

const CSS = `
.fk{position:fixed;inset:0;height:100dvh;overflow:hidden;overscroll-behavior:none}
html:has(main.fk),body:has(main.fk){overflow:hidden;overscroll-behavior:none;height:100%}
.page:has(.fk){padding-bottom:0}
.fk-in{height:100%;max-width:480px;margin:0 auto;padding-top:calc(env(safe-area-inset-top,0px) + 16px);display:flex;flex-direction:column;gap:14px}
.fk-wait{margin:auto 0;padding:0 24px}
.fk h1{font-size:30px;margin:0}
.fk-wait p{font-size:14px;margin:14px 0 0}
.fk-top{padding:0 24px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.fk-top h1{font-size:20px;white-space:nowrap}
.fk-seg{flex:none;display:flex;padding:3px;border-radius:99px;border:1px solid var(--hair);background:rgba(251,239,223,.05)}
.fk-seg button{all:unset;cursor:pointer;height:38px;padding:0 13px;border-radius:99px;font-size:12px;letter-spacing:.04em;color:var(--t2);white-space:nowrap;-webkit-tap-highlight-color:transparent}
.fk-seg button[aria-pressed=true]{background:var(--cream);color:var(--black)}
.fk-stage{flex:1;min-height:0;margin:0 24px;container-type:size;display:grid;place-items:center}
.fk-load{position:relative;border-radius:4px;overflow:hidden;background:#000 center/cover}
.fk-load i{position:absolute;left:0;bottom:0;height:3px;background:var(--candle);transition:width .2s}
.fk-cuts{flex:none;display:flex;gap:10px;overflow-x:auto;padding:2px 24px;scrollbar-width:none;overscroll-behavior-x:contain}
.fk-cuts::-webkit-scrollbar{display:none}
.fk-cuts button{all:unset;flex:none;width:68px;cursor:pointer;text-align:center;font-size:12px;letter-spacing:0;line-height:1.4;color:var(--t2);-webkit-tap-highlight-color:transparent}
.fk-cuts span{display:block;height:68px;margin-bottom:6px;border-radius:8px;overflow:hidden;background:rgba(251,239,223,.06)}
.fk-cuts img{display:block;width:100%;height:100%;object-fit:cover}
.fk-cuts button[aria-pressed=true]{color:var(--candle)}
.fk-cuts button[aria-pressed=true] span{outline:2px solid var(--candle);outline-offset:-2px}
.fk-fonts{flex:none;display:flex;gap:8px;overflow-x:auto;padding:0 24px;scrollbar-width:none;overscroll-behavior-x:contain}
.fk-fonts::-webkit-scrollbar{display:none}
.fk-fonts button{all:unset;box-sizing:border-box;flex:none;cursor:pointer;height:40px;padding:0 15px;border-radius:99px;border:1px solid var(--hair);display:flex;align-items:center;font-size:15px;letter-spacing:0;color:var(--t2);white-space:nowrap;-webkit-tap-highlight-color:transparent}
.fk-fonts button[aria-pressed=true]{border-color:var(--candle);color:var(--candle)}
.fk button:focus-visible{outline:2px solid var(--candle);outline-offset:2px}
.fk-save{flex:none;padding:0 24px}
.fk-save p{font-size:12px;line-height:20px;min-height:20px;margin:6px 0 0;text-align:center}
@media (max-height:720px){.fk-in{gap:8px}.fk-cuts span{height:44px}.fk-fonts button{height:36px}}
`;
