'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import Sheet from './Sheet';
import { buildFigure, figureMaterial, type FigureParts } from '@/lib/figure';
import { applyLook, preloadAll, setHairColor, HAIRS, HAIR_COLORS, OUTFITS, outfitColorsFor, type Look } from '@/lib/wardrobe';

type Tab = 'hair' | 'outfit';
const TABS: { id: Tab; zh: string }[] = [
  { id: 'hair', zh: '髮型' },
  { id: 'outfit', zh: '衣服' },
]

const withTimeout = (p: Promise<unknown>) => Promise.race([p, new Promise(r => setTimeout(r, 20000))]);

/** 換裝：髮型、髮色、衣服、五官。預覽可以 360 度轉 */
export default function DressSheet({ open, onClose, onSaved, initial }: { open: boolean; onClose: () => void; onSaved: () => void; initial?: Look }) {
  const host = useRef<HTMLDivElement>(null);
  const figRef = useRef<FigureParts | null>(null);
  const [look, setLook] = useState<Look>({});
  const [tab, setTab] = useState<Tab>('hair');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [noGL, setNoGL] = useState(false);
  const lookRef = useRef(look); lookRef.current = look;

  useEffect(() => {
    if (!open) return;
    const start: Look = { hair: initial?.hair || '301', hairColor: initial?.hairColor ?? null, outfit: initial?.outfit || '309', outfitColor: initial?.outfitColor ?? null, face: 'berry' }; // 五官固定莓果鼻
    setLook(start); setErr(''); setTab('hair');
    // 先在背景把全部模型抓下來，切換時比較快
    let stop = false; const idle = setTimeout(() => preloadAll(start, () => stop), 1200);
    const el = host.current; if (!el) return;
    let R: THREE.WebGLRenderer;
    // 手機建立不了 3D 時不要整頁壞掉：預覽區改顯示文字，選項照樣能選、能存
    try { R = new THREE.WebGLRenderer({ antialias: true }); } catch { setNoGL(true); return () => { stop = true; clearTimeout(idle); }; }
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(R.domElement);
    const dom = R.domElement; dom.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab';
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(R);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .9;
    scene.add(new THREE.HemisphereLight(0xfff0e0, 0x3a1219, .5));
    const key = new THREE.DirectionalLight(0xfff2e0, 1.6); key.position.set(.6, 1.4, 1.4); scene.add(key);
    const rim = new THREE.DirectionalLight(0xffc0a0, 1.2); rim.position.set(-.8, 1, -1.2); scene.add(rim);
    { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!; const g = x.createRadialGradient(140, 90, 0, 128, 128, 190); g.addColorStop(0, '#8a4a4e'); g.addColorStop(.35, '#561f27'); g.addColorStop(.75, '#2a0c13'); g.addColorStop(1, '#1e0a0f'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
    const mat = figureMaterial();
    const fig = buildFigure(mat, null); fig.face.visible = false; scene.add(fig.g);
    fig.g.traverse(o => { if (o.name === 'core') o.visible = false; });
    figRef.current = fig;
    setLoading(true); withTimeout(applyLook(fig, start)).finally(() => setLoading(false));
    const cam = new THREE.PerspectiveCamera(28, 1, .05, 10); cam.position.set(0, .4, 1.5); cam.lookAt(0, .37, 0);
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.position.z = Math.max(1.5, .88 / cam.aspect); cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    // 拖曳 360 度轉；放手後慢慢停
    let yaw = -.35, vel = 0, dragging = false, lastX = 0, lastT = 0;
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastT = performance.now(); vel = 0; dom.setPointerCapture(e.pointerId); dom.style.cursor = 'grabbing'; };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, now = performance.now();
      yaw += dx * .012; vel = dx * .012 / Math.max(.008, (now - lastT) / 1000); lastX = e.clientX; lastT = now;
    };
    const up = () => { dragging = false; dom.style.cursor = 'grab'; };
    dom.addEventListener('pointerdown', down); dom.addEventListener('pointermove', move);
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);

    const clk = new THREE.Clock(); let raf = 0;
    const frame = () => {
      const dt = Math.min(clk.getDelta(), .05), t = clk.elapsedTime;
      if (!dragging) { yaw += vel * dt; vel *= Math.pow(.04, dt); }
      fig.g.rotation.y = yaw;
      fig.g.position.y = Math.sin(t * 1.4) * .006;
      fig.head.rotation.z = Math.sin(t * .7) * .05;
      fig.armL.rotation.z = -.2 - Math.sin(t * 1.4) * .03; fig.armR.rotation.z = .2 + Math.sin(t * 1.4) * .03;
      R.render(scene, cam); raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      stop = true; clearTimeout(idle); cancelAnimationFrame(raf); ro.disconnect();
      dom.removeEventListener('pointerdown', down); dom.removeEventListener('pointermove', move);
      dom.removeEventListener('pointerup', up); dom.removeEventListener('pointercancel', up);
      mat.dispose(); pmrem.dispose(); R.dispose(); dom.remove(); figRef.current = null;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 換一個部位：只改髮色時直接換顏色，不用重建 */
  const change = (patch: Partial<Look>) => {
    const next = { ...lookRef.current, ...patch };
    if ('hair' in patch && patch.hair !== lookRef.current.hair) next.hairColor = null; // 換髮型回到它自己的原色
    if ('outfit' in patch && patch.outfit !== lookRef.current.outfit) next.outfitColor = null; // 換衣服回到它自己的原色
    setLook(next);
    const f = figRef.current; if (!f) return;
    if (Object.keys(patch).length === 1 && 'hairColor' in patch) {
      setHairColor(f, patch.hairColor || null);
      return;
    }
    setLoading(true); withTimeout(applyLook(f, next)).finally(() => setLoading(false));
  };

  async function save() {
    setBusy(true); setErr('');
    const r = await fetch('/api/avatar', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(look) });
    setBusy(false);
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || '存不起來，再試一次'); return; }
    onSaved();
  }

  const opt = (on: boolean): React.CSSProperties => ({ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 0, minHeight: 34, textAlign: 'center', fontSize: 12.5, lineHeight: 1.3, letterSpacing: 0, padding: '4px 6px', borderRadius: 10, border: `0.625px solid ${on ? 'var(--candle)' : 'rgba(251,239,223,.14)'}`, color: on ? 'var(--candle)' : 'rgba(251,239,223,.62)', background: on ? 'rgba(242,201,138,.08)' : 'transparent', transition: 'all .15s', wordBreak: 'keep-all', overflowWrap: 'anywhere' });
  const label: React.CSSProperties = { fontSize: 13, lineHeight: '24px', letterSpacing: '.78px', color: 'var(--t1)', margin: 0 };
  const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 };
  const sw = (c: string, on: boolean): React.CSSProperties => ({ all: 'unset', cursor: 'pointer', flex: 'none', boxSizing: 'border-box', width: 30, height: 30, borderRadius: 15, background: c, border: on ? '2px solid #eac286' : 'none', boxShadow: '0 0 0 1px rgba(251,239,223,.25)' });

  return (
    <Sheet center open={open} onClose={onClose} label="換裝" padBottom="calc(92px + env(safe-area-inset-bottom))">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 第一次建立小人時的前言，扣首映夜主題（12/16 Joe 選 A） */}
        <div>
        {!initial && <p style={{ fontFamily: 'var(--en)', fontWeight: 500, fontSize: 10, letterSpacing: '.32em', textTransform: 'uppercase', color: 'var(--candle)', margin: '0 0 8px' }}>Premiere night · 12.25</p>}
        <h2 style={{ margin: 0, display: 'flex', alignItems: 'flex-end', gap: 1, whiteSpace: 'nowrap' }}>
          <span style={{ fontFamily: 'var(--syne)', fontWeight: 700, fontSize: 24, lineHeight: '22.8px', letterSpacing: '-.84px', color: 'var(--t1)' }}>Dress</span>
          <span style={{ fontFamily: 'var(--en)', fontWeight: 400, fontSize: 22.92, lineHeight: '25.9px', letterSpacing: '-.26px', color: 'var(--candle)' }}>up</span>
        </h2>
        {!initial && <p style={{ fontSize: 13, lineHeight: '21px', letterSpacing: '.06em', color: 'rgba(251,239,223,.78)', margin: '8px 0 0', fontWeight: 300 }}>首映夜的紅毯要開了。先挑一套出場造型，你的小人會先替你走進片場。</p>}
        </div>
        <div role="tablist" style={{ display: 'flex', borderBottom: '0.625px solid rgba(251,239,223,.14)' }}>
          {TABS.map(x => (
            <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)} style={{ all: 'unset', flex: 1, cursor: 'pointer', textAlign: 'center', padding: '7px 0 8px', fontSize: 13, lineHeight: '24px', letterSpacing: '.78px', color: tab === x.id ? 'var(--t1)' : 'rgba(251,239,223,.5)', borderBottom: `0.625px solid ${tab === x.id ? 'var(--candle)' : 'transparent'}`, marginBottom: -0.625 }}>{x.zh}</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
          <div style={{ position: 'relative', width: '41%', flex: 'none', minHeight: 290, border: '1px solid var(--candle)', borderRadius: 11.4, overflow: 'hidden' }}>
            <div ref={host} style={{ position: 'absolute', inset: 0 }} />
            {noGL && <p style={{ position: 'absolute', inset: 0, margin: 0, display: 'grid', placeItems: 'center', padding: 16, textAlign: 'center', fontSize: 12, lineHeight: 1.7, color: 'var(--t3)' }}>這支手機暫時無法預覽 3D<br />選好一樣可以儲存</p>}
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 10, textAlign: 'center', pointerEvents: 'none', color: 'rgba(251,239,223,.6)', fontSize: 6.5, letterSpacing: '2px' }}>{loading ? '載入中' : '拖曳轉一圈'}</div>
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {tab === 'hair' && <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={label}>髮色</p>
                <div style={{ display: 'flex', gap: 8, padding: 8, borderRadius: 8, background: 'rgba(211,211,211,.1)', overflowX: 'auto', scrollbarWidth: 'none' }}>
                  {HAIR_COLORS.map(c => <button key={c} aria-label={c} onClick={() => change({ hairColor: look.hairColor === c ? null : c })} style={sw(c, look.hairColor === c)} />)}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={label}>髮型</p>
                <div style={grid}>{HAIRS.map(h => <button key={h.id} onClick={() => change({ hair: h.id })} style={opt(look.hair === h.id)}>{h.name}</button>)}</div>
              </div>
            </>}
            {tab === 'outfit' && <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={label}>顏色</p>
                <div style={{ display: 'flex', gap: 8, padding: 8, borderRadius: 8, background: 'rgba(211,211,211,.1)', overflowX: 'auto', scrollbarWidth: 'none' }}>
                  {(() => { const o = OUTFITS.find(x => x.id === look.outfit); return o && <button aria-label="原色" title="原色" onClick={() => change({ outfitColor: null })} style={sw(o.orig, !look.outfitColor)} />; })()}
                  {outfitColorsFor(look.outfit).map(c => <button key={c.id} aria-label={c.name} title={c.name} onClick={() => change({ outfitColor: look.outfitColor === c.id ? null : c.id })} style={sw(c.hex, look.outfitColor === c.id)} />)}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={label}>衣服</p>
                <div style={grid}>{OUTFITS.map(o => <button key={o.id} onClick={() => change({ outfit: o.id })} style={opt(look.outfit === o.id)}>{o.name}</button>)}</div>
              </div>
            </>}
          </div>
        </div>
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
        <button className="btn solid" disabled={busy} onClick={save}>{busy ? '降落中' : '好了，放我下去'}</button>
      </div>
    </Sheet>
  );
}
