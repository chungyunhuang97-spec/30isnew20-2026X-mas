'use client';
import { useEffect, useRef, useState } from 'react';
import VideoPlayer from './VideoPlayer';
import type { FilmState } from '@/lib/state';

type Film = { cut: string; label: string; ratio: string; path: string; url: string; poster: string | null };
type Data = { state: FilmState; films: Film[]; total: number };
const SIZES = [{ id: '9x16', label: '直式 9:16', w: 9, h: 16 }, { id: '16x9', label: '橫式 16:9', w: 16, h: 9 }];
/** 手機上最多留幾支下載好的影片，一支約 20MB */
const KEEP = 4;

/**
 * 手機上挑合唱影片：上面選尺寸，中間播放，下面左右滑選版型，最後存到相簿。
 * iPhone 的「儲存影片」要從系統分享選單進去，而且分享必須在點擊當下呼叫，
 * 所以選到哪支就先把那支下載好（播放也用同一份，不會下載兩次）。
 */
export default function FilmPicker({ nav }: { nav: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [cut, setCut] = useState('');
  const [size, setSize] = useState('9x16');
  const [files, setFiles] = useState<Record<string, { file: File; src: string }>>({});
  const [pct, setPct] = useState(0);
  const [broken, setBroken] = useState(''); // 下載不了的那支，改成直接串流播放
  const [msg, setMsg] = useState('');
  const kept = useRef<string[]>([]);
  const stale = useRef('');
  const store = useRef(files); store.current = files;

  const load = () => fetch('/api/film', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then((j: Data | null) => {
    // 簽名網址每次都不同，同一支沿用原本的，封面才不會每次更新都重新下載
    if (j) setData(old => ({ ...j, films: j.films.map(f => (f.path !== stale.current && old?.films.find(o => o.path === f.path)) || f) }));
  }).catch(() => { });
  const waiting = !data || data.state !== 'ready' || data.films.length < data.total;
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10_000);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(() => () => { Object.values(store.current).forEach(f => URL.revokeObjectURL(f.src)); }, []);

  const films = data?.films || [], sizes = SIZES.filter(s => films.some(f => f.ratio === s.id));
  const shape = sizes.find(s => s.id === size) || sizes[0], list = films.filter(f => f.ratio === shape?.id);
  const film = list.find(f => f.cut === cut) || list[0], got = film && files[film.path];
  const path = film?.path, stream = !!path && broken === path;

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
            <h1 className="disp">{data.state === 'none' ? 'Coming soon' : 'In the edit'}</h1>
            <p className="muted">{data.state === 'none' ? '現場大合唱錄好之後，影片會出現在這裡。' : '大合唱錄好了，影片正在剪。剪好會自己出現，不用重新整理。'}</p>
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
            {list.map(f => <button key={f.cut} aria-pressed={f === film} onClick={e => { setCut(f.cut); setMsg(''); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span>{f.poster && <img src={f.poster} alt="" draggable={false} />}</span>{f.label}
            </button>)}
          </div>
          <div className="fk-save">
            <button className="btn solid" onClick={save} disabled={!got && !stream}>{got || stream ? '存到相簿' : pct ? `影片準備中 ${Math.round(pct * 100)}%` : '影片準備中'}</button>
            {(msg || films.length < data!.total) && <p className="muted" role="status">{msg || `其他版型陸續上傳中，已經有 ${films.length} / ${data!.total} 支`}</p>}
          </div>
        </>)}
      </div>
    </main>
  );
}

const nameOf = (f: Film) => `30-is-the-new-20-${f.cut}-${f.ratio}.${f.path.split('.').pop()}`;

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
.fk button:focus-visible{outline:2px solid var(--candle);outline-offset:2px}
.fk-save{flex:none;padding:0 24px}
.fk-save p{font-size:12px;margin:8px 0 0;text-align:center}
@media (max-height:720px){.fk-in{gap:10px}.fk-cuts span{height:52px}}
`;
