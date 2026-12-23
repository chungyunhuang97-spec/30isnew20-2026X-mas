'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import DressSheet from './DressSheet';
import Sheet from './Sheet';
import Safe3D, { TreeFallback } from './Safe3D';
import type { Avatar } from './Tree3D';
import { STRANDS } from '@/lib/config';

const Tree3D = dynamic(() => import('./Tree3D'), { ssr: false });
export type TreeState = { lit: number; total: number; star: boolean; days: boolean[]; players: number };

/** 包一層：定時更新點亮狀態。celebrate = 剛錄完的那一句（第幾天），先暗著再點亮 */
export default function TreeHero({ tree, style, showTicks = false, celebrate = 0, right, meId, full = false, giftFor = null, litHint = '', redo = false, makeupLit = null, initialAvatars }: { makeupLit?: string | null; initialAvatars?: Avatar[]; giftFor?: string | null; litHint?: string; redo?: boolean; tree: TreeState; style?: React.CSSProperties; showTicks?: boolean; celebrate?: number; right?: string; meId?: string; full?: boolean }) {
  const [t, setT] = useState(tree);
  const [hold, setHold] = useState(celebrate > 0 && tree.days[celebrate - 1] ? celebrate : 0);
  const [note, setNote] = useState(false);
  const [av, setAv] = useState<Avatar[] | undefined>(initialAvatars);
  const [gifts, setGifts] = useState<string[] | undefined>(undefined);
  const [giftColors, setGiftColors] = useState<Record<string, string>>({});
  const [drop, setDrop] = useState<string | null>(null);
  const [face, setFace] = useState(false);
  const [done, setDone] = useState(false);
  const [treeReady, setTreeReady] = useState(false);
  const onTreeReady = useCallback(() => setTreeReady(true), []);
  const pendingFace = useRef(false);
  const [giftNote, setGiftNote] = useState(!!giftFor);
  useEffect(() => {
    if (!giftFor) return;
    window.history.replaceState(null, '', window.location.pathname);
    const a = setTimeout(() => setGiftNote(false), 4200);
    return () => clearTimeout(a);
  }, [giftFor]);
  const loadAv = useCallback(async () => {
    fetch('/api/gifts', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(g => { if (Array.isArray(g)) { const list = g.map((x: string | { id: string; color: string }) => typeof x === 'string' ? { id: x, color: '' } : x); setGiftColors(Object.fromEntries(list.map(x => [x.id, x.color]))); setGifts(list.map(x => x.id)); } }).catch(() => { });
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
  const dayLit = t.days.map((d, i) => d && i + 1 !== hold);
  const litNow = dayLit.filter(Boolean).length;
  // 樹上有 6 段燈，一天亮 2 段
  const per = Math.max(1, Math.round(STRANDS / Math.max(1, t.days.length)));
  const mask = dayLit.flatMap(d => Array(per).fill(d) as boolean[]);
  const myAv = meId ? av?.find(a => a.id === meId) : undefined;
  return (<>
    <div style={{ position: full ? 'sticky' : 'relative', top: 0, zIndex: 0, ...style, ...(celebrate ? { animation: 'heroIn .9s ease both' } : null) }}>
      <div ref={inner} style={{ position: 'absolute', inset: 0, }}>
        {/* 3D 還沒畫好前先放一張模糊的樹，不會整片黑；樹淡入後再淡出 */}
        <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'url(/tree-poster.jpg) center / cover no-repeat', filter: 'blur(6px)', opacity: treeReady ? 0 : .9, transition: 'opacity .9s ease', WebkitMaskImage: 'linear-gradient(180deg,transparent 0,#000 12%,#000 80%,transparent 100%)', maskImage: 'linear-gradient(180deg,transparent 0,#000 12%,#000 80%,transparent 100%)' }} />
        <Safe3D fallback={<TreeFallback />}><Tree3D onReady={onTreeReady} total={mask.length} mask={mask} star={t.star} avatars={av} gifts={gifts} giftColors={giftColors} dropId={drop} giftDrop={giftFor} zoomRef={zoom} className="tree-canvas" /></Safe3D>
        {note && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 3.1s ease both', pointerEvents: 'none' }}>Day {String(celebrate).padStart(2, '0')} · lit</div>}
        {redoNote && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 3.1s ease both', pointerEvents: 'none' }}>New take saved</div>}
        {giftNote && <div className="cap" style={{ position: 'absolute', left: 0, right: 0, top: '8%', textAlign: 'center', color: 'var(--candle)', animation: 'noteIn 4.1s ease both', pointerEvents: 'none' }}>Your gift is under the tree</div>}
      </div>
      <div ref={chrome}>
        {meId && av && (
          <button onClick={() => setFace(true)} aria-label={mine ? '換裝' : '建立你的小人'} className="dressbtn" style={{ right: 'max(20px, calc((100% - 480px) / 2 + 20px))' }}>
            <svg width="38" height="38" viewBox="0 0 38 38" fill="none" aria-hidden><path d="M18.47 7.44c2.58-.1 5.11.72 7.14 2.32a10.5 10.5 0 0 1 3.76 5.55c.13.46.24.83.3 1.31.37-.35.81-.82 1.21-1.12.64-.5 1.72-1.85 2.57-1.09.19.17.31.42.31.68.04.85-1.91 5.14-2.31 6.17-.37.96-1.38 2.23-2.32 2.69-.19.09-.58 1.04-.72 1.21-1.8 2.93-5.33 5.22-8.77 5.37-3.55.2-6.99-1.31-9.24-4.07-.28-.35-.57-.72-.81-1.1-.27-.43-.5-1-.85-1.37-.2-.22-.52-.38-.76-.56-.54-.41-.88-.91-1.21-1.49-.53-.95-2.38-5.81-2.48-6.7-.03-.26.02-.57.2-.78.14-.18.35-.26.57-.27.21-.02.39.03.58.13.77.4 1.85 1.6 2.55 2.22.2-1.76 1.57-4.32 2.77-5.6 2.02-2.15 4.62-3.3 7.51-3.49z" stroke="currentColor" /><path fill="currentColor" d="M18.6 21.12c.6-.05 1.27.18 1.47.8.09.26.06.54-.07.77-.2.37-.54.52-.92.63-.65.07-1.37-.2-1.53-.89-.06-.26-.01-.54.14-.77.22-.33.54-.46.91-.54z" /><circle cx="16.13" cy="19.55" r=".87" fill="currentColor" /><circle cx="21.5" cy="19.55" r=".87" fill="currentColor" /></svg>
            {!mine && <span className="dressdot" aria-hidden />}
          </button>
        )}
        {showTicks && (
          <div className="wrap" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' }}>
            <div className="row"><span className="cap">{litNow} / {t.total} days lit{t.star ? ' · Star on' : ''}</span>{right && <span className="cap">{right}</span>}</div>
          </div>
        )}
      </div>
      <style>{`@keyframes heroIn{from{opacity:0}}.dressbtn{all:unset;box-sizing:border-box;position:absolute;top:146px;z-index:2;width:48px;height:48px;border-radius:99px;display:grid;place-items:center;cursor:pointer;color:#FBEFDF;-webkit-tap-highlight-color:transparent;border:1px solid rgba(251,239,223,.22);background:linear-gradient(180deg,rgba(251,239,223,.16),rgba(251,239,223,.05));box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 6px 18px rgba(0,0,0,.25);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);transition:transform var(--dur-press) var(--ease-press)}.dressbtn:active{transform:scale(.92)}.dressdot{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:99px;background:var(--candle);box-shadow:0 0 8px var(--candle);animation:pulse 1.6s ease-in-out infinite}@keyframes noteIn{0%{opacity:0;transform:translateY(6px)}15%,75%{opacity:1;transform:none}100%{opacity:0}}`}</style>
      <style>{`.tree-canvas{position:absolute!important;inset:0}.tree-canvas canvas{display:block;width:100%!important;height:100%!important;cursor:grab}`}</style>
    </div>
    <Sheet center open={done} onClose={closeDone} label={makeupLit ? '補錄完成點燈' : '今天已完成點燈'}>
      <span className="cap">Day {String(celebrate).padStart(2, '0')} · lit</span>
      <h2 className="disp" style={{ fontSize: 30, margin: '10px 0 8px' }}>Lit <span className="it brick">{makeupLit ? 'at last' : 'for today'}</span></h2>
      <p style={{ fontSize: 15, margin: 0, letterSpacing: '.06em' }}>{makeupLit ? `${makeupLit} 的燈補亮了。` : '今天的燈點亮了。'}</p>
      <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{litHint}</p>
      <button className="btn solid" style={{ marginTop: 22 }} onClick={closeDone}>好</button>
    </Sheet>
    {meId && <DressSheet open={face} initial={myAv ? { hair: myAv.hair ?? null, hairColor: myAv.hairColor ?? null, outfit: myAv.outfit ?? null, outfitColor: myAv.outfitColor ?? null, face: (myAv.face || 'bean') as 'bean' } : undefined} onClose={() => setFace(false)} onSaved={async () => { setFace(false); setDrop(null); await loadAv(); setDrop(meId); }} />}
  </>);
}
