'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import Sheet from './Sheet';
import { buildFigure, figureMaterial, HEAD_Y, FACE_W, FACE_H } from '@/lib/figure';

type Tool = 'pen' | 'blush';

/** 直接在小人的 3D 頭上畫五官：筆畫貼著球面，按下去頭會像果凍一樣凹一下再彈回來 */
export default function FaceSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const paint = useRef<HTMLCanvasElement | null>(null);
  const hist = useRef<ImageData[]>([]);
  const toolRef = useRef<Tool>('pen');
  const refresh = useRef<() => void>(() => { });
  const [tool, setTool] = useState<Tool>('pen');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [empty, setEmpty] = useState(true);
  toolRef.current = tool;

  useEffect(() => {
    if (!open) return;
    const el = host.current; if (!el) return;
    setErr(''); setEmpty(true); hist.current = [];
    const pc = document.createElement('canvas'); pc.width = FACE_W; pc.height = FACE_H; paint.current = pc;
    const px = pc.getContext('2d', { willReadFrequently: true })!;
    const tex = new THREE.CanvasTexture(pc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    refresh.current = () => { tex.needsUpdate = true; };

    const R = new THREE.WebGLRenderer({ antialias: true });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(R.domElement);
    const dom = R.domElement; dom.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:crosshair';
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(R);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    const key = new THREE.DirectionalLight('#fff1e6', 1.4); key.position.set(-1.5, 2.2, 2); scene.add(key);
    const rim = new THREE.DirectionalLight('#ffb4a8', 1.1); rim.position.set(1.8, .6, -1.4); scene.add(rim);
    const mat = figureMaterial();
    // 果凍要透得到後面：做一張和面板同色、中間帶暖光的背景
    { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!; const g = x.createRadialGradient(150, 96, 0, 128, 128, 180); g.addColorStop(0, '#6a2a2c'); g.addColorStop(.35, '#3a1218'); g.addColorStop(1, '#220a10'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
    const fig = buildFigure(mat, tex); scene.add(fig.g);
    const cam = new THREE.PerspectiveCamera(30, 1, .05, 10); cam.position.set(0, HEAD_Y - .02, 1.02); cam.lookAt(0, HEAD_Y - .03, 0);
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    // 果凍：w 是被壓下去的量，彈簧回彈
    let w = 0, wv = 0, press = 0, tiltX = 0, tiltY = 0, tgX = 0, tgY = 0;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let drawing = false, last: [number, number] | null = null;
    const uvAt = (e: PointerEvent): [number, number] | null => {
      const r = dom.getBoundingClientRect();
      ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const h = ray.intersectObject(fig.head, false)[0];
      tgX = -ndc.y * .12; tgY = ndc.x * .16;
      return h?.uv ? [h.uv.x * FACE_W, (1 - h.uv.y) * FACE_H] : null;
    };
    const dab = (a: [number, number], b: [number, number]) => {
      if (toolRef.current === 'pen') {
        px.globalCompositeOperation = 'source-over'; px.strokeStyle = '#1b1214'; px.lineWidth = 10; px.lineCap = 'round'; px.lineJoin = 'round';
        px.beginPath(); px.moveTo(...a); px.lineTo(...b); px.stroke();
      } else {
        const g = px.createRadialGradient(b[0], b[1], 0, b[0], b[1], 28);
        g.addColorStop(0, 'rgba(240,120,130,.15)'); g.addColorStop(1, 'rgba(240,120,130,0)');
        px.fillStyle = g; px.beginPath(); px.arc(b[0], b[1], 28, 0, Math.PI * 2); px.fill();
      }
      tex.needsUpdate = true;
    };
    const down = (e: PointerEvent) => {
      e.preventDefault(); dom.setPointerCapture(e.pointerId);
      const p = uvAt(e); press = 1; wv += 2.2;
      if (!p) return;
      hist.current.push(px.getImageData(0, 0, FACE_W, FACE_H)); if (hist.current.length > 15) hist.current.shift();
      drawing = true; last = p; dab(p, [p[0] + .01, p[1]]); setEmpty(false);
    };
    const move = (e: PointerEvent) => {
      if (!drawing) return;
      const p = uvAt(e); if (!p) { last = null; return; }
      if (last && Math.abs(p[0] - last[0]) < FACE_W / 3) { dab(last, p); wv += Math.hypot(p[0] - last[0], p[1] - last[1]) * .01; }
      last = p;
    };
    const up = () => { drawing = false; last = null; press = 0; tgX = 0; tgY = 0; };
    dom.addEventListener('pointerdown', down); dom.addEventListener('pointermove', move);
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);

    const clk = new THREE.Clock(); let raf = 0;
    const frame = () => {
      const dt = Math.min(clk.getDelta(), .05), t = clk.elapsedTime;
      wv += ((press * .55 - w) * 160 - wv * 7.5) * dt; w += wv * dt;
      const k = Math.max(-.6, Math.min(1, w));
      fig.head.scale.set(1 + k * .035, 1 + k * .028, 1 - k * .07);
      tiltX += (tgX - tiltX) * Math.min(1, dt * 6); tiltY += (tgY - tiltY) * Math.min(1, dt * 6);
      fig.head.rotation.set(tiltX * (press ? .35 : 1), tiltY * (press ? .35 : 1) + Math.sin(t * .6) * .04, Math.sin(t * .8) * .02);
      fig.g.position.y = Math.sin(t * 1.4) * .006;
      R.render(scene, cam); raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      dom.removeEventListener('pointerdown', down); dom.removeEventListener('pointermove', move);
      dom.removeEventListener('pointerup', up); dom.removeEventListener('pointercancel', up);
      tex.dispose(); mat.dispose(); (fig.face.material as THREE.Material).dispose(); pmrem.dispose(); R.dispose(); dom.remove();
    };
  }, [open]);

  const undo = () => {
    const pc = paint.current; const h = hist.current.pop(); if (!pc || !h) return;
    pc.getContext('2d')!.putImageData(h, 0, 0); refresh.current(); if (!hist.current.length) setEmpty(true);
  };
  const clear = () => {
    const pc = paint.current; if (!pc) return; const x = pc.getContext('2d')!;
    hist.current.push(x.getImageData(0, 0, FACE_W, FACE_H)); x.clearRect(0, 0, FACE_W, FACE_H); refresh.current(); setEmpty(true);
  };

  async function save() {
    const pc = paint.current; if (!pc) return;
    setBusy(true); setErr('');
    const out = document.createElement('canvas'); out.width = FACE_W / 2; out.height = FACE_H / 2;
    out.getContext('2d')!.drawImage(pc, 0, 0, out.width, out.height);
    const face = out.toDataURL('image/png');
    const r = await fetch('/api/avatar', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ face }) });
    setBusy(false);
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || '存不起來，再試一次'); return; }
    onSaved();
  }

  const T = ({ id, label }: { id: Tool; label: string }) => (
    <button onClick={() => setTool(id)} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: tool === id ? 'var(--candle)' : 'var(--t2)', borderBottom: `1px solid ${tool === id ? 'var(--candle)' : 'transparent'}`, paddingBottom: 2 }}>{label}</button>
  );

  return (
    <Sheet open={open} onClose={onClose} label="畫你的臉">
      <span className="cap">Your little you</span>
      <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 4px' }}>Draw <span className="it brick">your face</span></h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>直接在小人的頭上畫五官。畫完它會降落在聖誕樹前，在那裡走來走去，大家都看得到。</p>
      <div style={{ display: 'grid', placeItems: 'center', margin: '14px 0 6px' }}>
        <div ref={host} style={{ width: 'min(80vw,320px)', aspectRatio: '1', borderRadius: 18, overflow: 'hidden' }} />
      </div>
      <div className="row" style={{ alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 18 }}><T id="pen" label="筆" /><T id="blush" label="腮紅" /></div>
        <div style={{ display: 'flex', gap: 18, fontSize: 12 }}>
          <button onClick={undo} style={{ all: 'unset', cursor: 'pointer', color: 'var(--t2)' }}>復原</button>
          <button onClick={clear} style={{ all: 'unset', cursor: 'pointer', color: 'var(--t2)' }}>清除</button>
        </div>
      </div>
      {err && <p className="err" style={{ margin: '10px 0 0' }}>{err}</p>}
      <button className="btn solid" style={{ marginTop: 18 }} disabled={busy || empty} onClick={save}>{busy ? '降落中' : '好了，放我下去'}</button>
    </Sheet>
  );
}
