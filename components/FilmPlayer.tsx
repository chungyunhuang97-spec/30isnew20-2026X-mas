'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LINES } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';

export type FilmClip = { line_no: number; url: string; name: string };

/** 把每天的 3 秒短片接成一支合唱：每一句把所有人的畫面排成格子一起播，聲音疊在一起變合唱 */
export default function FilmPlayer({ clips }: { clips: FilmClip[] }) {
  const byLine = useMemo(() => LINES.map((_, i) => clips.filter(c => c.line_no === i + 1)), [clips]);
  const [step, setStep] = useState(-1); // -1 未播, 0 片頭, 1..7 句, 8 片尾
  const [playing, setPlaying] = useState(false);
  const refs = useRef<Record<string, HTMLVideoElement | null>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!playing) return;
    // 播到這一句：所有格子同時從頭播
    if (step >= 1 && step <= 7) {
      byLine[step - 1].forEach(c => {
        const v = refs.current[c.url]; if (!v) return;
        v.currentTime = 0; v.muted = false; v.play().catch(() => { v.muted = true; v.play().catch(() => { }); });
      });
    }
    const dur = step === 0 ? 2600 : step === 8 ? 3600 : CLIP_SECONDS * 1000 + 150;
    timer.current = setTimeout(() => {
      if (step >= 1 && step <= 7) byLine[step - 1].forEach(c => refs.current[c.url]?.pause());
      if (step >= 8) { setPlaying(false); return; }
      setStep(step + 1);
    }, dur);
    return () => clearTimeout(timer.current);
  }, [step, playing, byLine]);

  const start = () => { clearTimeout(timer.current); setPlaying(true); setStep(0); };
  const cur = step >= 1 && step <= 7 ? byLine[step - 1] : [];

  return (
    <div>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#000', overflow: 'hidden', borderRadius: 4 }}>
        {/* 所有影片都先放好預載，只顯示目前這句的 */}
        {byLine.map((list, li) => (
          <div key={li} style={{ position: 'absolute', inset: 0, display: step === li + 1 ? 'grid' : 'none', gridTemplateColumns: `repeat(${list.length <= 1 ? 1 : list.length <= 4 ? 2 : 3},1fr)`, gap: 2, alignContent: 'center' }}>
            {list.map(c => (
              <div key={c.url} style={{ position: 'relative', aspectRatio: '4 / 3', overflow: 'hidden' }}>
                <video ref={el => { refs.current[c.url] = el; }} src={c.url} playsInline preload="auto"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                {list.length > 1 && <span style={{ position: 'absolute', left: 8, bottom: 6, fontSize: 10, letterSpacing: '.12em', color: 'rgba(251,239,223,.7)' }}>{c.name}</span>}
              </div>
            ))}
          </div>
        ))}
        {step >= 1 && step <= 7 && cur.length === 0 && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--t3)', fontSize: 12, letterSpacing: '.2em' }}>
            {step === 7 ? '12/25 全員一起錄這句' : '這句還沒有人交'}
          </div>
        )}
        {(step === 0 || step === -1) && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
            <div>
              <div className="disp" style={{ fontSize: 'clamp(26px,7vw,40px)' }}>30 is the <span className="it neon">NEW 20</span></div>
              <div className="cap" style={{ marginTop: 12 }}>We Wish You a Merry Christmas · 2026</div>
            </div>
          </div>
        )}
        {step === 8 && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
            <div>
              <div className="cap">Starring</div>
              <div style={{ marginTop: 10, fontSize: 15, letterSpacing: '.12em', lineHeight: 2 }}>{Array.from(new Set(clips.map(c => c.name))).join('　')}</div>
              <div className="cap" style={{ marginTop: 14 }}>2026.12.25</div>
            </div>
          </div>
        )}
        {step >= 1 && step <= 7 && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '28px 16px 12px', background: 'linear-gradient(180deg,rgba(11,7,8,0),rgba(11,7,8,.7))', textAlign: 'center', fontFamily: 'var(--en)', fontWeight: 500, fontSize: 'clamp(14px,3.6vw,20px)', letterSpacing: '-.005em' }}>
            {LINES[step - 1].text}
          </div>
        )}
      </div>
      <div className="row" style={{ marginTop: 12, alignItems: 'center' }}>
        <button className="btn small solid" onClick={start}>{playing ? '從頭播' : step === 8 ? '再播一次' : '播放完整影片'}</button>
        <span className="cap">{step >= 1 && step <= 7 ? `Line ${step} / 7` : `${clips.length} clips`}</span>
      </div>
    </div>
  );
}
