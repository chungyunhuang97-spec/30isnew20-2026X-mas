'use client';
import { useEffect, useRef, useState } from 'react';
import { LINES } from '@/lib/lyrics';
import { lookOf } from '@/lib/filmLooks';
import { CUTS, FILM_FONTS, RATIOS, TOTAL, fontOf, ratioOf, type CutId } from '@/lib/filmEdit';
import { Cancelled, filmKey, loadDrafts, renderDrafts, type Draft, type FilmClip } from '@/lib/filmRender';
import FilmGrader from './FilmGrader';
import VideoPlayer from './VideoPlayer';
import { useConfirm } from './ConfirmDialog';

/**
 * 後台的合唱成片：先把手上的素材剪成五個版型暫存在這台電腦，
 * 之後有新影片（像 12/25 現場那句）再按一次更新，挑一個版型、選濾鏡，存成大家看到的那支。
 */
const EXTRA_FONTS = 'https://fonts.googleapis.com/css2?family=Limelight&family=Poiret+One&family=Italiana&display=swap';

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
.fp-cut{all:unset;box-sizing:border-box;cursor:pointer;display:block;padding:6px 6px 10px;border-radius:12px;border:1px solid rgba(233,228,220,.18);background:rgba(255,255,255,.02);transition:border-color .15s,background .15s}
.fp-cut:hover:not(:disabled){border-color:rgba(233,228,220,.5)}
.fp-cut.on{border-color:#e9e4dc;background:rgba(255,255,255,.06)}
.fp-cut:focus-visible{outline:2px solid rgba(233,228,220,.6);outline-offset:2px}
.fp-cut:disabled{cursor:default}
.fp-cut video{display:block;width:100%;background:#000;border-radius:7px}
.fp-cut b{display:block;margin:9px 4px 3px;font-size:13px;font-weight:500;color:#f3efe8}
.fp-cut span{display:block;margin:0 4px;font-size:11px;line-height:1.55;color:rgba(233,228,220,.6)}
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
  const [msg, setMsg] = useState('');
  const [fontId, setFontId] = useState<string>(FILM_FONTS[0].id);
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
      setFontId(fontOf(j.font).id); setRatioId(ratioOf(j.ratio).id); setLookId(lookOf(j.look).id);
      if (j.url) { setFilm(j.url); setFilmLook(j.look); }
    }).catch(() => { });
    loadDrafts().then(d => setDrafts(cur => cur.length ? cur : d)).catch(() => { });
    return () => { cancel.current = true; };
  }, []);

  async function render() {
    cancel.current = false; setMsg(''); setProgress(0);
    const t0 = performance.now();
    try {
      const d = await renderDrafts(clips, fontId, ratioId, setProgress, () => cancel.current);
      drafts.forEach(o => URL.revokeObjectURL(o.url));
      setDrafts(d); setMsg(`五個版本剪好了，花了 ${Math.round((performance.now() - t0) / 1000)} 秒`);
    } catch (e) { if (!(e instanceof Cancelled)) { console.error('film', e); setMsg(e instanceof Error ? e.message : '剪輯失敗，請再試一次'); } }
    setProgress(null);
  }

  const busy = progress !== null;
  const picked = drafts.find(d => d.cut === cut) || drafts[0];
  const stale = !!drafts.length && drafts[0].key !== filmKey(clips, fontId, ratioId);
  const missing = LINES.map((_, i) => i + 1).filter(n => !clips.some(c => c.line_no === n));
  const wide = picked?.key.split('|')[1] === '16x9'; // 版型縮圖照剪好的比例，不是現在選的
  return (
    <>{confirmNode}
    <div>
      <style>{FP_CSS}</style>
      <div className="fp-step"><b>1</b>選字體和比例，一次剪出五個版型</div>
      <div className="fp-row">
        <span className="fp-lab">字體</span>
        {FILM_FONTS.map(f => (
          <button key={f.id} className={`fp-chip${fontId === f.id ? ' on' : ''}`} disabled={busy} onClick={() => { setFontId(f.id); saveSetting({ font: f.id }); }}
            style={{ fontFamily: f.family, fontStyle: f.style, fontWeight: f.weight }}>{f.label}</button>
        ))}
      </div>
      <div className="fp-row">
        <span className="fp-lab">比例</span>
        {RATIOS.map(r => <button key={r.id} className={`fp-chip${ratioId === r.id ? ' on' : ''}`} disabled={busy} onClick={() => { setRatioId(r.id); saveSetting({ ratio: r.id }); }}>{r.label}</button>)}
      </div>
      <div className="fp-row">
        {busy ? <button className="fp-chip" onClick={() => { cancel.current = true; }}>取消</button>
          : <button className={drafts.length && !stale ? 'fp-redo' : 'fp-cta'} disabled={!clips.length} onClick={render}>{!drafts.length ? '先剪五個版本' : stale ? '更新五個版本' : '重新剪'}</button>}
        <span className="fnt">{busy ? (progress ? `剪輯中 ${Math.round(progress * 100)}%，請停在這頁` : '準備素材與找臉中') : `${clips.length} 段素材，每支約 ${Math.round(TOTAL)} 秒${picked ? `，上次剪好 ${clock(picked.at)}` : ''}`}</span>
      </div>
      {busy && <div className="fp-bar"><i style={{ width: `${(progress || 0) * 100}%` }} /></div>}
      {!busy && stale && <p className="fp-stale">有新的影片，或字體、比例改過了，按「更新五個版本」就會補上</p>}
      {!busy && missing.length > 0 && clips.length > 0 && <p className="fnt" style={{ margin: '0 0 12px' }}>第 {missing.join('、')} 句還沒有影片，會先借大家別天唱的同一段歌詞，第 4 句則先放歌詞。之後補上再更新就好。</p>}
      {msg && <p className="fnt" style={{ margin: '0 0 12px' }} role="status">{msg}</p>}

      {picked && !busy && (<>
        <div className="fp-step" style={{ marginTop: 22 }}><b>2</b>挑一個版型</div>
        <div className={`fp-cuts${wide ? ' wide' : ''}`}>
          {CUTS.map(c => { const d = drafts.find(x => x.cut === c.id); return d && (
            <button key={c.id} className={`fp-cut${picked.cut === c.id ? ' on' : ''}`} aria-pressed={picked.cut === c.id} onClick={() => setCut(c.id)}>
              <video src={`${d.url}#t=2.6`} muted playsInline loop preload="auto" style={{ aspectRatio: wide ? '16 / 9' : '9 / 16' }}
                onMouseEnter={e => { e.currentTarget.play().catch(() => { }); }} onMouseLeave={e => e.currentTarget.pause()} />
              <b>{c.label}</b><span>{c.note}</span>
            </button>); })}
        </div>
        <div className="fp-step" style={{ marginTop: 22 }}><b>3</b>切換濾鏡比較，選好存成完整影片</div>
        <FilmGrader key={picked.url} raw={picked.url} blob={picked.blob} look={lookId} onLook={id => { setLookId(id); saveSetting({ look: id }); }} onSaved={(url, l) => { setFilm(url); setFilmLook(l); }} />
      </>)}
      {film && !busy && (<>
        <div className="fp-step" style={{ marginTop: 22 }}><b>4</b>大家看到的完整影片{filmLook ? `・${lookOf(filmLook).label}` : ''}</div>
        <VideoPlayer src={film} />
        <div className="fp-row" style={{ marginTop: 10 }}>
          <button className="fp-chip" onClick={async () => { if (!(await ask({ title: '刪除完整影片？', body: '大家看到的那支會刪掉。錄的素材和這台電腦上的五個版本都還在，可以再存一次。', ok: '刪除' }))) return; await fetch('/api/admin/film', { method: 'DELETE' }); setFilm(null); setFilmLook(null); setMsg('完整影片已刪除'); }}>刪除成片</button>
        </div>
      </>)}
    </div>
    </>
  );
}
