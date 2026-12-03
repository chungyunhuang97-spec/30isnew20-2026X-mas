'use client';
import { useEffect, useRef, useState } from 'react';
import Sheet from './Sheet';

const S = 512;

/** 在純白小人的臉上用手指畫五官。存成透明背景的 PNG（只有筆畫） */
export default function FaceSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const hist = useRef<ImageData[]>([]);
  const drawing = useRef(false);
  const last = useRef<[number, number] | null>(null);
  const [tool, setTool] = useState<'pen' | 'blush'>('pen');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    if (!open) return;
    const c = cv.current; if (!c) return;
    c.getContext('2d')!.clearRect(0, 0, S, S); hist.current = []; setEmpty(true); setErr('');
  }, [open]);

  const pos = (e: React.PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * S, (e.clientY - r.top) / r.height * S];
  };
  const stroke = (a: [number, number], b: [number, number]) => {
    const x = cv.current!.getContext('2d')!;
    if (tool === 'pen') {
      x.globalCompositeOperation = 'source-over'; x.strokeStyle = '#1b1214'; x.lineWidth = 11; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke();
    } else {
      x.globalCompositeOperation = 'source-over';
      const g = x.createRadialGradient(b[0], b[1], 0, b[0], b[1], 34);
      g.addColorStop(0, 'rgba(232,120,128,.16)'); g.addColorStop(1, 'rgba(232,120,128,0)');
      x.fillStyle = g; x.beginPath(); x.arc(b[0], b[1], 34, 0, Math.PI * 2); x.fill();
    }
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault(); (e.target as Element).setPointerCapture(e.pointerId);
    const x = cv.current!.getContext('2d')!;
    hist.current.push(x.getImageData(0, 0, S, S)); if (hist.current.length > 30) hist.current.shift();
    drawing.current = true; const p = pos(e); last.current = p; stroke(p, [p[0] + .01, p[1]]); setEmpty(false);
  };
  const move = (e: React.PointerEvent) => { if (!drawing.current || !last.current) return; const p = pos(e); stroke(last.current, p); last.current = p; };
  const up = () => { drawing.current = false; last.current = null; };
  const undo = () => { const h = hist.current.pop(); if (h) cv.current!.getContext('2d')!.putImageData(h, 0, 0); if (!hist.current.length) setEmpty(true); };
  const clear = () => { const x = cv.current!.getContext('2d')!; hist.current.push(x.getImageData(0, 0, S, S)); x.clearRect(0, 0, S, S); setEmpty(true); };

  async function save() {
    setBusy(true); setErr('');
    const out = document.createElement('canvas'); out.width = out.height = 256;
    out.getContext('2d')!.drawImage(cv.current!, 0, 0, 256, 256);
    const face = out.toDataURL('image/png');
    const r = await fetch('/api/avatar', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ face }) });
    setBusy(false);
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || '存不起來，再試一次'); return; }
    onSaved();
  }

  const T = ({ id, label }: { id: 'pen' | 'blush'; label: string }) => (
    <button onClick={() => setTool(id)} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: tool === id ? 'var(--candle)' : 'var(--t2)', borderBottom: `1px solid ${tool === id ? 'var(--candle)' : 'transparent'}`, paddingBottom: 2 }}>{label}</button>
  );

  return (
    <Sheet open={open} onClose={onClose} label="畫你的臉">
      <span className="cap">Your little you</span>
      <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 4px' }}>Draw <span className="it brick">your face</span></h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>用手指在白色的臉上畫五官。畫完你的小人會降落在聖誕樹前，大家都看得到。</p>
      <div style={{ display: 'grid', placeItems: 'center', margin: '20px 0 10px' }}>
        <div style={{ position: 'relative', width: 'min(72vw,280px)', aspectRatio: '1', borderRadius: '50%', background: 'radial-gradient(circle at 38% 32%,#ffffff 0%,#f6f1ec 55%,#e4dbd3 100%)', boxShadow: '0 20px 40px -18px rgba(0,0,0,.8), inset 0 -10px 24px rgba(120,90,80,.12)' }}>
          <canvas ref={cv} width={S} height={S} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', borderRadius: '50%', touchAction: 'none', cursor: 'crosshair' }} />
        </div>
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
