'use client';
import { DAILY_LINES } from '@/lib/config';
import { useState } from 'react';
import Sheet from './Sheet';
import { LINES } from '@/lib/lyrics';

export type MyClip = { line_no: number; url: string; md: string };

/** 回顧自己交過的影片。openLine：打開時先播哪一句，沒給就播最新的 */
export default function MyClips({ clips, openLine, label = '看我錄的', primary = false }: { clips: MyClip[]; openLine?: number; label?: string; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(0);
  if (!clips.length) return null;
  const c = clips[Math.min(cur, clips.length - 1)];
  return (<>
    <button className={`btn ${primary ? 'solid' : 'line'}`} onClick={() => { const i = clips.findIndex(x => x.line_no === openLine); setCur(i < 0 ? clips.length - 1 : i); setOpen(true); }}>{label}</button>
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
      {/* 導覽列浮在面板上面，底部留空間，不然歌詞和日期會被蓋住 */}
      <div aria-hidden style={{ height: 'calc(var(--nav-clear) - 24px - var(--safe-b))' }} />
    </Sheet>
  </>);
}
