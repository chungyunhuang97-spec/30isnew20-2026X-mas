'use client';
import { DAILY_LINES } from '@/lib/config';
import { useState } from 'react';
import Sheet from './Sheet';
import { LINES } from '@/lib/lyrics';

export type MyClip = { line_no: number; url: string; md: string };

/** 回顧自己交過的影片 */
export default function MyClips({ clips }: { clips: MyClip[] }) {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(0);
  if (!clips.length) return null;
  const c = clips[Math.min(cur, clips.length - 1)];
  return (<>
    <button className="btn line" onClick={() => { setCur(clips.length - 1); setOpen(true); }}>看我錄的</button>
    <Sheet open={open} onClose={() => setOpen(false)} label="我錄的影片">
      <div className="row"><span className="cap">My takes</span><span className="cap">{clips.filter(c => c.line_no <= DAILY_LINES).length} / {DAILY_LINES}</span></div>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#000', borderRadius: 14, overflow: 'hidden', marginTop: 12 }}>
        <video key={c.url} src={c.url} playsInline autoPlay controls={false} loop
          onClick={e => { const v = e.currentTarget; v.currentTime = 0; v.muted = false; v.play(); }}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </div>
      <div style={{ fontFamily: 'var(--en)', fontSize: 16, marginTop: 12 }}>{LINES[c.line_no - 1]?.text}</div>
      <div className="faint" style={{ fontSize: 12 }}>Line {String(c.line_no).padStart(2, '0')} · {c.md} · 點畫面開聲音重播</div>
      {clips.length > 1 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {clips.map((x, i) => (
            <button key={x.url} onClick={() => setCur(i)} className="btn small line"
              style={{ borderColor: i === cur ? 'var(--candle)' : undefined, color: i === cur ? 'var(--candle)' : undefined }}>{x.md}</button>
          ))}
        </div>
      )}
    </Sheet>
  </>);
}
