'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import DressSheet from './DressSheet';
import Sheet from './Sheet';
import type { Avatar } from './Tree3D';

const Tree3D = dynamic(() => import('./Tree3D'), { ssr: false });
export type TreeState = { lit: number; total: number; star: boolean; days: boolean[]; players: number };

/** 包一層：定時更新點亮狀態。celebrate = 剛錄完的那一句（第幾天），先暗著再點亮 */
export default function TreeHero({ tree, style, showTicks = false, celebrate = 0, right, meId, full = false, giftFor = null, litHint = '', redo = false }: { giftFor?: string | null; litHint?: string; redo?: boolean; tree: TreeState; style?: React.CSSProperties; showTicks?: boolean; celebrate?: number; right?: string; meId?: string; full?: boolean }) {
  const [t, setT] = useState(tree);
  const [hold, setHold] = useState(celebrate > 0 && tree.days[celebrate - 1] ? celebrate : 0);
  const [note, setNote] = useState(false);
  const [av, setAv] = useState<Avatar[] | undefined>(undefined);
  const [gifts, setGifts] = useState<string[] | undefined>(undefined);
  const [drop, setDrop] = useState<string | null>(null);
  const [face, setFace] = useState(false);
  const [done, setDone] = useState(false);
  const pendingFace = useRef(false);
  const [giftNote, setGiftNote] = useState(!!giftFor);
  useEffect(() => {
    if (!giftFor) return;
    window.history.replaceState(null, '', window.location.pathname);
    const a = setTimeout(() => setGiftNote(false), 4200);
    return () => clearTimeout(a);
  }, [giftFor]);
  const loadAv = useCallback(async () => {
    fetch('/api/gifts', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(g => { if (Array.isArray(g)) setGifts(g); }).catch(() => { });
    try { const r = await fetch('/api/avatars', { cache: 'no-cache' }); if (r.ok) { const j: Avatar[] = await r.json(); setAv(j); return j; } } catch { }
    return null;
  }, []);
  // 小人：每 8 秒看一次有沒有新人降落；第一次登入還沒畫臉的人，自動打開畫臉
  useEffect(() => {
    loadAv().then(list => {
      if (!meId || !list || list.some(a => a.id === meId)) return;
      let asked = false; try { asked = sessionStorage.getItem('xmas-face-asked') === '1'; sessionStorage.setItem('xmas-face-asked', '1'); } catch { }
      if (!asked) { if (celebrate) pendingFace.current = true; else setTimeout(() => setFace(true), 1400); }
    });
    const id = setInterval(() => { if (!document.hidden) loadAv(); }, 8000);
    return () => clearInterval(id);
  }, [loadAv, meId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = !!meId && !!av?.some(a => a.id === meId);
  const closeDone = () => { setDone(false); if (pendingFace.current) { pendingFace.current = false; setTimeout(() => setFace(true), 400); } };
  useEffect(() => {
    if (!celebrate) return;
    window.history.replaceState(null, '', window.location.pathname);
    const a = setTimeout(() => { setHold(0); setNote(true); }, 1500);
    const b = setTimeout(() => { setNote(false); setDone(true); }, 4600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [celebrate]);
  // 重錄：不再跑點燈，只出一行提示
  const [redoNote, setRedoNote] = useState(redo);
  useEffect(() => {
    if (!redo) return;
    window.history.replaceState(null, '', window.location.pathname);
    const a = setTimeout(() => setRedoNote(false), 3200);
    return () => clearTimeout(a);
  }, [redo]);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try { const r = await fetch('/api/tree', { cache: 'no-store' }); if (r.ok) setT(await r.json()); } catch { }
    }, 20000);
    return () => clearInterval(id);
  }, []);
  // 滿版：往上滑時樹縮小、角落文字淡出，內容蓋上來
  const inner = useRef<HTMLDivElement>(null), chrome = useRef<HTMLDivElement>(null), zoom = useRef(0);
  useEffect(() => {
    if (!full) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const p = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * .55)));
        zoom.current = p;
        if (chrome.current) chrome.current.style.opacity = String(Math.max(0, 1 - p * 1.6));
      });
    };
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [full]);
  const mask = t.days.map((d, i) => d && i + 1 !== hold);
  const litNow = mask.filter(Boolean).length;
  const myAv = meId ? av?.find(a => a.id === meId) : undefined;
  return (<>
    <div style={{ position: full ? 'sticky' : 'relative', top: 0, zIndex: 0, ...style, ...(celebrate ? { animation: 'heroIn .9s ease both' } : null) }}>
      <div ref={inner} style={{ position: 'absolute', inset: 0, }}>
        <Tree3D total={t.total} mask={mask} star={t.star} avatars={av} gifts={gifts} dropId={drop} giftDrop={giftFor} zoomRef={zoom} className="tree-canvas" />
        {note && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 3.1s ease both', pointerEvents: 'none' }}>Day {String(celebrate).padStart(2, '0')} · lit</div>}
        {redoNote && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 3.1s ease both', pointerEvents: 'none' }}>New take saved</div>}
        {giftNote && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 4.1s ease both', pointerEvents: 'none' }}>Your gift is under the tree</div>}
      </div>
      <div ref={chrome}>
        {meId && av && (
          <button onClick={() => setFace(true)} className="cap glassbtn" style={{ all: 'unset', position: 'absolute', right: 'max(20px, calc((100% - 480px) / 2 + 20px))', top: 146, cursor: 'pointer', fontSize: 10, letterSpacing: '.2em', textTransform: 'uppercase', color: mine ? 'var(--t1)' : 'var(--candle)', zIndex: 2, padding: '9px 14px', borderRadius: 99, background: 'linear-gradient(180deg,rgba(251,239,223,.16),rgba(251,239,223,.05))', border: '1px solid rgba(251,239,223,.22)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.18), 0 6px 18px rgba(0,0,0,.25)', backdropFilter: 'blur(14px) saturate(1.4)', WebkitBackdropFilter: 'blur(14px) saturate(1.4)' }}>{mine ? 'Dress up' : 'Make your little you'}</button>
        )}
        {showTicks && (
          <div className="wrap" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' }}>
            <div className="row"><span className="cap">{litNow} / {t.total} days lit{t.star ? ' · Star on' : ''}</span>{right && <span className="cap">{right}</span>}</div>
          </div>
        )}
      </div>
      <style>{`@keyframes heroIn{from{opacity:0}}@keyframes noteIn{0%{opacity:0;transform:translateY(6px)}15%,75%{opacity:1;transform:none}100%{opacity:0}}`}</style>
      <style>{`.tree-canvas{position:absolute!important;inset:0}.tree-canvas canvas{display:block;width:100%!important;height:100%!important;cursor:grab}`}</style>
    </div>
    <Sheet center open={done} onClose={closeDone} label="今天已完成點燈">
      <span className="cap">Day {String(celebrate).padStart(2, '0')} · lit</span>
      <h2 className="disp" style={{ fontSize: 30, margin: '10px 0 8px' }}>Lit <span className="it brick">for today</span></h2>
      <p style={{ fontSize: 15, margin: 0, letterSpacing: '.06em' }}>今天的燈點亮了。</p>
      <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{litHint}</p>
      <button className="btn solid" style={{ marginTop: 22 }} onClick={closeDone}>好</button>
    </Sheet>
    {meId && <DressSheet open={face} initial={myAv ? { hair: myAv.hair ?? null, hairColor: myAv.hairColor ?? null, outfit: myAv.outfit ?? null, face: (myAv.face || 'bean') as 'bean' } : undefined} onClose={() => setFace(false)} onSaved={async () => { setFace(false); setDrop(null); await loadAv(); setDrop(meId); }} />}
  </>);
}
