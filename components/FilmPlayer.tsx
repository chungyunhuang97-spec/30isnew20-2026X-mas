'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LINES } from '@/lib/lyrics';
import { lookOf } from '@/lib/filmLooks';
import { CUTS, FILM_FONTS, RATIOS, TOTAL, fontFor, fontOf, ratioOf, type CutId } from '@/lib/filmEdit';
import { Cancelled, filmKey, loadDrafts, renderDrafts, type Draft, type FilmClip, type Job } from '@/lib/filmRender';
import FilmGrader from './FilmGrader';
import FilmShare from './FilmShare';
import VideoPlayer from './VideoPlayer';
import { useConfirm } from './ConfirmDialog';

/**
 * 後台的合唱成片：先把手上的素材剪成全部版型（橫的直的一起）暫存在這台電腦，
 * 之後有新影片（像 12/25 現場那句）再按一次更新，挑一個版型、選濾鏡，存成大家看到的那支。
 */
const EXTRA_FONTS = 'https://fonts.googleapis.com/css2?family=Limelight&family=Anton&family=Syne:wght@800&family=Poiret+One&family=Italiana&display=swap';

/** 後台按鈕：看起來就是可以按的（有框、滑過變亮、選中是實心） */
const FP_CSS = `
.fp-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
.fp-lab{font-size:11px;letter-spacing:.16em;color:rgba(233,228,220,.5);margin-right:4px;min-width:30px}
.fp-step{display:flex;align-items:center;gap:10px;font-size:13px;color:rgba(233,228,220,.86);margin:0 0 12px}
.fp-step b{display:grid;place-items:center;width:20px;height:20px;border-radius:99px;border:1px solid rgba(233,228,220,.4);font-size:11px;font-weight:500}
.fp-chip{all:unset;box-sizing:border-box;cursor:pointer;height:34px;padding:0 14px;border-radius:99px;display:inline-flex;align-items:center;font-size:13px;color:rgba(233,228,220,.82);border:1px solid rgba(233,228,220,.24);background:rgba(255,255,255,.03);transition:background .15s,border-color .15s,color .15s}
.fp-chip:hover:not(:disabled){border-color:rgba(233,228,220,.6);color:#f3efe8;background:rgba(255,255,255,.07)}
.fp-chip.on,.fp-chip.on:hover:not(:disabled),.fp-chip.on:disabled{background:#e9e4dc;border-color:#e9e4dc;color:#141313}
.fp-chip:disabled{opacity:.4;cursor:default}
.fp-chip:focus-visible,.fp-cta:focus-visible{outline:2px solid rgba(233,228,220,.6);outline-offset:2px}
.fp-cta{all:unset;box-sizing:border-box;cursor:pointer;height:38px;padding:0 18px;border-radius:99px;display:inline-flex;align-items:center;font-size:13px;letter-spacing:.04em;background:#e9e4dc;color:#141313;transition:opacity .15s}
.fp-cta:hover:not(:disabled){opacity:.88}
.fp-cta:disabled{opacity:.4;cursor:default}
.fp-redo{all:unset;box-sizing:border-box;cursor:pointer;height:34px;padding:0 14px 0 12px;border-radius:10px;display:inline-flex;align-items:center;gap:7px;font-size:13px;color:#F2C98A;border:1px dashed rgba(242,201,138,.55);background:rgba(242,201,138,.04);transition:background .15s}
.fp-redo:hover:not(:disabled){background:rgba(242,201,138,.1)}
.fp-redo:disabled{opacity:.4;cursor:default}
.fp-cuts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:10px}
.fp-cuts.wide{grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.fp-cut{box-sizing:border-box;display:flex;flex-direction:column;padding:6px 6px 10px;border-radius:12px;border:1px solid rgba(233,228,220,.18);background:rgba(255,255,255,.02);transition:border-color .15s,background .15s}
.fp-cut:hover{border-color:rgba(233,228,220,.5)}
.fp-cut.on{border-color:#e9e4dc;background:rgba(255,255,255,.06)}
.fp-pick{all:unset;cursor:pointer;display:flex;flex-direction:column;flex:1;border-radius:7px}
.fp-pick:focus-visible,.fp-font select:focus-visible{outline:2px solid rgba(233,228,220,.6);outline-offset:2px}
.fp-pick:disabled{cursor:default}
.fp-none{display:flex;align-items:center;justify-content:center;border-radius:7px;background:rgba(0,0,0,.35);font-style:normal;font-size:12px;color:rgba(233,228,220,.45)}
.fp-font{display:flex;align-items:center;gap:8px;margin:10px 4px 0;font-size:11px;color:rgba(233,228,220,.6)}
.fp-font select{flex:1;min-width:0;height:32px;padding:0 8px;border-radius:8px;border:1px solid rgba(233,228,220,.2);background:#1b1918;color:#f3efe8;font-size:14px;cursor:pointer}
.fp-pick .fp-view{position:relative;margin:0}
.fp-view em{position:absolute;inset:0;display:grid;place-items:center;border-radius:7px;background:rgba(11,7,8,.62);font-style:normal;font-size:13px;color:#F2C98A}
.fp-cut video{display:block;width:100%;background:#000;border-radius:7px}
.fp-pick b{display:block;margin:9px 4px 3px;font-size:13px;font-weight:500;color:#f3efe8}
.fp-pick span{display:block;margin:0 4px;font-size:11px;line-height:1.55;color:rgba(233,228,220,.6)}
.fp-bar{height:3px;border-radius:3px;background:rgba(251,239,223,.15);overflow:hidden;margin:0 0 12px}
.fp-bar i{display:block;height:100%;background:#e9e4dc;transition:width .2s}
.fp-stale{margin:-2px 0 12px;font-size:12px;color:#F2C98A}
`;

const saveSetting = (body: object) => { fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { }); };
const clock = (at: number) => new Date(at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export default function FilmPlayer({ clips, hasFilm }: { clips: FilmClip[]; hasFilm?: boolean }) {
  const { ask, node: confirmNode } = useConfirm();
  const [progress, setProgress] = useState<number | null>(null);
  const cancel = useRef(false);
  /** 正在剪的版型；換了字體、排隊等著自動重剪的版型 */
  const [running, setRunning] = useState<CutId[]>([]);
  const [queue, setQueue] = useState<CutId[]>([]);
  const [msg, setMsg] = useState('');
  /** 每個版型自己選的字體；shared 是以前共用的那個，沒選過就沿用 */
  const [fonts, setFonts] = useState<Record<string, string>>({});
  const [shared, setShared] = useState<string | null>(null);
  const [ratioId, setRatioId] = useState<string>(RATIOS[0].id);
  const [lookId, setLookId] = useState('clean');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [cut, setCut] = useState<CutId>('grid');
  /** 大家看到的那支，和它用的濾鏡 */
  const [film, setFilm] = useState<string | null>(null);
  const [filmLook, setFilmLook] = useState<string | null>(null);

  useEffect(() => { if (hasFilm === false) { setFilm(null); setFilmLook(null); } }, [hasFilm]);
  useEffect(() => {
    if (!document.querySelector('link[data-film-fonts]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = EXTRA_FONTS; l.dataset.filmFonts = '1'; document.head.appendChild(l); }
    fetch('/api/admin/film').then(r => r.json()).then(j => {
      setFonts(j.fonts || {}); setShared(j.font); setRatioId(ratioOf(j.ratio).id); setLookId(lookOf(j.look).id);
      if (j.url) { setFilm(j.url); setFilmLook(j.look); }
    }).catch(() => { });
    loadDrafts().then(d => setDrafts(cur => cur.length ? cur : d)).catch(() => { });
    return () => { cancel.current = true; };
  }, []);

  const busy = progress !== null;
  const fontIn = (id: CutId) => fontFor(id, fonts, shared);
  const draftOf = (id: CutId, ratio = ratioId) => drafts.find(d => d.cut === id && d.ratio === ratio);
  const fresh = (id: CutId, ratio: string) => draftOf(id, ratio)?.key === filmKey(clips, fontIn(id), ratio);
  /** 還沒剪，或剪完後素材、字體改過的版型。橫的直的有一支舊了就算 */
  const old = CUTS.filter(c => RATIOS.some(r => !fresh(c.id, r.id))).map(c => c.id);

  /** 每個版型橫的直的一起剪。all 是連沒改過的也重剪 */
  async function render(ids: CutId[], all = false) {
    const jobs: Job[] = ids.flatMap(cut => RATIOS.filter(r => all || !fresh(cut, r.id)).map(r => ({ cut, font: fontIn(cut), ratio: r.id })));
    if (!jobs.length) return;
    cancel.current = false; setMsg(''); setProgress(0); setRunning(ids);
    const t0 = performance.now();
    try {
      await renderDrafts(clips, jobs, setProgress, () => cancel.current, made => setDrafts(cur => {
        const same = (o: Draft) => made.some(m => m.cut === o.cut && m.ratio === o.ratio);
        cur.filter(o => same(o) && !made.includes(o)).forEach(o => URL.revokeObjectURL(o.url));
        return [...cur.filter(o => !same(o)), ...made];
      }));
      setMsg(`${ids.length} 個版型剪好了，橫的直的都有，花了 ${Math.round((performance.now() - t0) / 1000)} 秒`);
    } catch (e) { if (!(e instanceof Cancelled)) { console.error('film', e); setMsg(e instanceof Error ? e.message : '剪輯失敗，請再試一次'); } }
    setProgress(null); setRunning([]);
  }

  /** 換字體：馬上自動重剪那個版型。還沒剪過的先記著，等第一次剪 */
  function pickFont(id: CutId, font: string) {
    setFonts(cur => ({ ...cur, [id]: font })); saveSetting({ cut: id, font });
    if (!clips.length || (!RATIOS.some(r => draftOf(id, r.id)) && !running.includes(id))) return;
    setQueue(q => q.includes(id) ? q : [...q, id]);
    if (running.length === 1 && running[0] === id) cancel.current = true; // 同一個版型又換了，不用等舊的剪完
  }
  useEffect(() => {
    if (busy || !queue.length) return;
    const ids = queue; setQueue([]); render(ids);
  }, [busy, queue]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = draftOf(cut) || drafts.find(d => d.ratio === ratioId);
  const waiting = (id: CutId) => running.includes(id) || queue.includes(id);
  /** 只傳跟目前素材、字體一致的版本，免得把還沒補上大合唱的舊版傳出去 */
  const current = drafts.filter(d => fresh(d.cut, d.ratio)).map(d => d.url).join();
  const share = useMemo(() => drafts.filter(d => current.split(',').includes(d.url)).map(d => ({ ...d, font: d.key.split('|')[1] })), [drafts, current]);
  const missing = LINES.map((_, i) => i + 1).filter(n => !clips.some(c => c.line_no === n));
  const wide = ratioId === '16x9';
  return (
    <>{confirmNode}
    <div>
      <style>{FP_CSS}</style>
      <div className="fp-step"><b>1</b>剪出全部版型，橫的直的一次剪好</div>
      <div className="fp-row">
        {busy ? <button className="fp-chip" onClick={() => { cancel.current = true; setQueue([]); }}>取消</button>
          : <button className={old.length ? 'fp-cta' : 'fp-redo'} disabled={!clips.length} onClick={() => old.length ? render(old) : render(CUTS.map(c => c.id), true)}>{!drafts.length ? '先剪全部版型' : old.length ? `更新 ${old.length} 個版型` : '全部重新剪'}</button>}
        <span className="fnt">{busy ? (progress ? `剪輯中 ${Math.round(progress * 100)}%，請停在這頁` : '準備素材與找臉中') : `${clips.length} 段素材，每支約 ${Math.round(TOTAL)} 秒${picked ? `，上次剪好 ${clock(picked.at)}` : ''}`}</span>
      </div>
      {busy && <div className="fp-bar"><i style={{ width: `${(progress || 0) * 100}%` }} /></div>}
      {!busy && drafts.length > 0 && old.length > 0 && <p className="fp-stale">有新的影片或還沒剪的版型，按「更新 {old.length} 個版型」就會補上，其他的不用重剪</p>}
      {!busy && missing.length > 0 && clips.length > 0 && <p className="fnt" style={{ margin: '0 0 12px' }}>第 {missing.join('、')} 句還沒有影片，會先借大家別天唱的同一段歌詞，第 4 句則先放歌詞。之後補上再更新就好。</p>}
      {msg && <p className="fnt" style={{ margin: '0 0 12px' }} role="status">{msg}</p>}

      <>
        <div className="fp-step" style={{ marginTop: 22 }}><b>2</b>挑一個版型。換字體會自動更新影片</div>
        <div className="fp-row">
          <span className="fp-lab">看哪種</span>
          {RATIOS.map(r => <button key={r.id} className={`fp-chip${ratioId === r.id ? ' on' : ''}`} aria-pressed={ratioId === r.id} onClick={() => { setRatioId(r.id); saveSetting({ ratio: r.id }); }}>{r.label}</button>)}
        </div>
        <div className={`fp-cuts${wide ? ' wide' : ''}`}>
          {CUTS.map(c => { const d = draftOf(c.id), f = fontOf(fontIn(c.id)); return (
            <div key={c.id} className={`fp-cut${d && picked?.cut === c.id ? ' on' : ''}`}>
              <button className="fp-pick" aria-pressed={picked?.cut === c.id} disabled={!d} onClick={() => setCut(c.id)}>
                <span className="fp-view">{d ? <video key={d.url} src={`${d.url}#t=2.6`} muted playsInline loop preload="auto" style={{ aspectRatio: wide ? '16 / 9' : '9 / 16' }}
                  onMouseEnter={e => { e.currentTarget.play().catch(() => { }); }} onMouseLeave={e => e.currentTarget.pause()} />
                  : <i className="fp-none" style={{ aspectRatio: wide ? '16 / 9' : '9 / 16' }}>{waiting(c.id) ? '剪輯中' : '還沒剪'}</i>}
                  {d && waiting(c.id) && <em role="status">{running.includes(c.id) ? `更新中 ${Math.round((progress || 0) * 100)}%` : '等一下更新'}</em>}</span>
                <b>{c.label}</b><span>{c.note}</span>
              </button>
              <label className="fp-font">字體
                <select value={f.id} style={{ fontFamily: f.family, fontStyle: f.style, fontWeight: f.weight }}
                  onChange={e => pickFont(c.id, e.target.value)}>
                  {FILM_FONTS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
            </div>); })}
        </div>
        {picked && !waiting(picked.cut) && <><div className="fp-step" style={{ marginTop: 22 }}><b>3</b>切換濾鏡比較</div>
        <FilmGrader key={picked.url} raw={picked.url} blob={picked.blob} look={lookId} onLook={id => { setLookId(id); saveSetting({ look: id }); }} onSaved={(url, l) => { setFilm(url); setFilmLook(l); }} /></>}
        {drafts.length > 0 && <><div className="fp-step" style={{ marginTop: 22 }}><b>4</b>傳給大家，版型和尺寸讓朋友在手機上自己挑</div>
        <FilmShare drafts={share} look={lookId} hasFinal={clips.some(c => c.line_no === LINES.length)} busy={busy} /></>}
      </>
      {film && !busy && (<>
        <div className="fp-step" style={{ marginTop: 22 }}><b>5</b>另外存的完整影片{filmLook ? `・${lookOf(filmLook).label}` : ''}</div>
        <VideoPlayer src={film} />
        <div className="fp-row" style={{ marginTop: 10 }}>
          <button className="fp-chip" onClick={async () => { if (!(await ask({ title: '刪除完整影片？', body: '這支會刪掉，已經傳給大家挑的版型不受影響。錄的素材和這台電腦上的各個版型都還在，可以再存一次。', ok: '刪除' }))) return; await fetch('/api/admin/film', { method: 'DELETE' }); setFilm(null); setFilmLook(null); setMsg('完整影片已刪除'); }}>刪除成片</button>
        </div>
      </>)}
    </div>
    </>
  );
}
