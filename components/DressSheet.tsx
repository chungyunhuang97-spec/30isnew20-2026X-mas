'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import Sheet from './Sheet';
import { buildFigure, figureMaterial, type FigureParts } from '@/lib/figure';
import { applyLook, preloadLook, setHairColor, HAIRS, HAIR_COLORS, OUTFITS, type Look } from '@/lib/wardrobe';
import { FACES, type FaceId } from '@/lib/figureFace';

type Tab = 'hair' | 'color' | 'outfit' | 'face';
const TABS: { id: Tab; en: string; zh: string }[] = [
  { id: 'hair', en: 'Hair', zh: '髮型' },
  { id: 'color', en: 'Color', zh: '髮色' },
  { id: 'outfit', en: 'Outfit', zh: '衣服' },
  { id: 'face', en: 'Face', zh: '五官' },
];

/** 換裝：髮型、髮色、衣服、五官。預覽可以 360 度轉 */
export default function DressSheet({ open, onClose, onSaved, initial }: { open: boolean; onClose: () => void; onSaved: () => void; initial?: Look }) {
  const host = useRef<HTMLDivElement>(null);
  const figRef = useRef<FigureParts | null>(null);
  const [look, setLook] = useState<Look>({});
  const [tab, setTab] = useState<Tab>('hair');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const lookRef = useRef(look); lookRef.current = look;

  useEffect(() => {
    if (!open) return;
    const start: Look = { hair: initial?.hair ?? '301', hairColor: initial?.hairColor ?? null, outfit: initial?.outfit ?? '311', face: initial?.face ?? 'bean' };
    setLook(start); setErr(''); setTab('hair');
    // 先在背景把全部模型抓下來，切換時比較快
    const idle = setTimeout(() => { HAIRS.forEach(h => preloadLook({ hair: h.id })); OUTFITS.forEach(o => preloadLook({ outfit: o.id })); }, 800);
    const el = host.current; if (!el) return;
    const R = new THREE.WebGLRenderer({ antialias: true });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(R.domElement);
    const dom = R.domElement; dom.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab';
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(R);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    const key = new THREE.DirectionalLight('#fff1e6', 1.4); key.position.set(-1.5, 2.2, 2); scene.add(key);
    const rim = new THREE.DirectionalLight('#ffb4a8', 1.1); rim.position.set(1.8, .6, -1.4); scene.add(rim);
    { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!; const g = x.createRadialGradient(140, 90, 0, 128, 128, 190); g.addColorStop(0, '#8a4a4e'); g.addColorStop(.35, '#561f27'); g.addColorStop(.75, '#2a0c13'); g.addColorStop(1, '#1e0a0f'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
    const mat = figureMaterial();
    const fig = buildFigure(mat, null); fig.face.visible = false; scene.add(fig.g);
    fig.g.traverse(o => { if (o.name === 'core') o.visible = false; });
    figRef.current = fig;
    setLoading(true); applyLook(fig, start).finally(() => setLoading(false));
    const cam = new THREE.PerspectiveCamera(28, 1, .05, 10); cam.position.set(0, .42, 1.72); cam.lookAt(0, .37, 0);
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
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
      clearTimeout(idle); cancelAnimationFrame(raf); ro.disconnect();
      dom.removeEventListener('pointerdown', down); dom.removeEventListener('pointermove', move);
      dom.removeEventListener('pointerup', up); dom.removeEventListener('pointercancel', up);
      mat.dispose(); pmrem.dispose(); R.dispose(); dom.remove(); figRef.current = null;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 換一個部位：只改髮色時直接換顏色，不用重建 */
  const change = (patch: Partial<Look>) => {
    const next = { ...lookRef.current, ...patch };
    if ('hair' in patch && patch.hair !== lookRef.current.hair) next.hairColor = null; // 換髮型回到它自己的原色
    setLook(next);
    const f = figRef.current; if (!f) return;
    if (Object.keys(patch).length === 1 && 'hairColor' in patch) {
      const def = HAIRS.find(h => h.id === next.hair)?.color;
      setHairColor(f, patch.hairColor || def || '#3b2a22');
      return;
    }
    setLoading(true); applyLook(f, next).finally(() => setLoading(false));
  };

  async function save() {
    setBusy(true); setErr('');
    const r = await fetch('/api/avatar', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(look) });
    setBusy(false);
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || '存不起來，再試一次'); return; }
    onSaved();
  }

  const pill = (on: boolean): React.CSSProperties => ({ all: 'unset', cursor: 'pointer', flex: 'none', fontSize: 12.5, letterSpacing: '.04em', padding: '7px 12px', borderRadius: 999, border: `1px solid ${on ? 'var(--candle)' : 'var(--hair)'}`, color: on ? 'var(--candle)' : 'var(--t2)', transition: 'all .15s' });
  const row: React.CSSProperties = { display: 'flex', gap: 6, alignItems: 'center', overflowX: 'auto', scrollbarWidth: 'none', padding: '2px 1px 4px', minHeight: 38 };
  const hairDef = HAIRS.find(h => h.id === look.hair)?.color;

  return (
    <Sheet center open={open} onClose={onClose} label="換裝">
      <span className="cap">Your little you</span>
      <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 4px' }}>Dress <span className="it brick">up</span></h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>挑髮型、髮色、衣服和五官，拖曳可以轉一圈看。存好它會降落在聖誕樹前走來走去。</p>
      <div style={{ display: 'grid', placeItems: 'center', margin: '14px 0 12px' }}>
        <div style={{ position: 'relative', width: '100%', maxWidth: 396, aspectRatio: '1', borderRadius: 18, overflow: 'hidden' }}>
          <div ref={host} style={{ position: 'absolute', inset: 0 }} />
          <div className="cap" style={{ position: 'absolute', left: 0, right: 0, bottom: 12, textAlign: 'center', pointerEvents: 'none', color: 'rgba(251,239,223,.7)', opacity: loading ? 1 : 0, transition: 'opacity .3s' }}>Loading</div>
        </div>
      </div>
      <div role="tablist" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', borderBottom: '1px solid var(--hair)', marginBottom: 10 }}>
        {TABS.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)} style={{ all: 'unset', cursor: 'pointer', textAlign: 'center', padding: '8px 0 9px', fontSize: 13, letterSpacing: '.06em', color: tab === x.id ? 'var(--t1)' : 'var(--t3, rgba(251,239,223,.5))', borderBottom: `1px solid ${tab === x.id ? 'var(--candle)' : 'transparent'}`, marginBottom: -1 }}>{x.zh}</button>
        ))}
      </div>
      {tab === 'hair' && <div style={row}>
        {HAIRS.map(h => <button key={h.id} onClick={() => change({ hair: h.id })} style={pill(look.hair === h.id)}>{h.name}</button>)}
        <button onClick={() => change({ hair: null })} style={pill(!look.hair)}>不要頭髮</button>
      </div>}
      {tab === 'color' && <div style={{ ...row, gap: 10 }}>
        {look.hair ? <>
          <button onClick={() => change({ hairColor: null })} aria-label="原色" style={{ all: 'unset', cursor: 'pointer', flex: 'none', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: !look.hairColor ? 'var(--candle)' : 'var(--t2)' }}>
            <span style={{ width: 24, height: 24, borderRadius: '50%', background: hairDef, boxShadow: !look.hairColor ? '0 0 0 2px #1a0a0d, 0 0 0 3px var(--candle)' : '0 0 0 1px rgba(251,239,223,.25)' }} />原色
          </button>
          <span style={{ width: 1, height: 20, background: 'var(--hair)', flex: 'none' }} />
          {HAIR_COLORS.map(c => <button key={c} aria-label={c} onClick={() => change({ hairColor: c })} style={{ all: 'unset', cursor: 'pointer', flex: 'none', width: 24, height: 24, borderRadius: '50%', background: c, boxShadow: look.hairColor === c ? '0 0 0 2px #1a0a0d, 0 0 0 3px var(--candle)' : '0 0 0 1px rgba(251,239,223,.25)' }} />)}
        </> : <span className="muted" style={{ fontSize: 12.5 }}>先選一個髮型</span>}
      </div>}
      {tab === 'outfit' && <div style={row}>
        {OUTFITS.map(o => <button key={o.id} onClick={() => change({ outfit: o.id })} style={pill(look.outfit === o.id)}>{o.name}</button>)}
        <button onClick={() => change({ outfit: null })} style={pill(!look.outfit)}>不穿</button>
      </div>}
      {tab === 'face' && <div style={row}>
        {FACES.map(x => <button key={x.id} onClick={() => change({ face: x.id as FaceId })} style={pill(look.face === x.id)}>{x.name}</button>)}
      </div>}
      {err && <p className="err" style={{ margin: '10px 0 0' }}>{err}</p>}
      <button className="btn solid" style={{ marginTop: 16 }} disabled={busy} onClick={save}>{busy ? '降落中' : '好了，放我下去'}</button>
    </Sheet>
  );
}
