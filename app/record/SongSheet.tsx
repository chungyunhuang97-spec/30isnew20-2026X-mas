'use client';
import { useEffect, useRef, useState } from 'react';
import Sheet from '@/components/Sheet';
import { CLIP_SECONDS } from '@/lib/config';
import { LINES, timeline } from '@/lib/lyrics';
import { playThroughSilentSwitch } from '@/lib/audioSession';

const GAP = .35;

/** 聽整首：用跟錄影一樣的速度把 4 句連起來播，歌詞逐字亮起 */
export default function SongSheet({ open, onClose, todayLine, todayLabel = '今天這句' }: { open: boolean; onClose: () => void; todayLine: number | null; todayLabel?: string }) {
  const [t, setT] = useState(-1);
  const ac = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const tls = LINES.map(l => timeline(l, CLIP_SECONDS));
  const total = LINES.length * (CLIP_SECONDS + GAP);

  useEffect(() => { if (!open) stop(); }, [open]);
  useEffect(() => () => stop(), []);

  function stop() {
    cancelAnimationFrame(raf.current); setT(-1);
    ac.current?.close().catch(() => { }); ac.current = null;
  }
  function play() {
    stop(); playThroughSilentSwitch();
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC(); ac.current = ctx;
    const t0 = ctx.currentTime + .1;
    tls.forEach((tl, li) => tl.forEach(n => {
      const at = t0 + li * (CLIP_SECONDS + GAP) + n.start, dur = n.dur * .92;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = 440 * Math.pow(2, (n.midi - 69) / 12);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.12, at + .02);
      g.gain.setValueAtTime(.12, at + Math.max(.03, dur - .08)); g.gain.linearRampToValueAtTime(0, at + dur);
      o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + dur + .02);
    }));
    const tick = () => {
      if (!ac.current) return;
      const e = ac.current.currentTime - t0;
      if (e > total) { stop(); return; }
      setT(e); raf.current = requestAnimationFrame(tick);
    };
    tick();
  }

  const curLine = t < 0 ? -1 : Math.floor(t / (CLIP_SECONDS + GAP));
  const inLine = t < 0 ? -1 : t - curLine * (CLIP_SECONDS + GAP);

  return (
    <Sheet open={open} onClose={onClose} label="聽整首歌">
      <span className="cap">The song</span>
      <h2 className="disp" style={{ fontSize: 28, margin: '10px 0 6px' }}>We Wish You <span className="it brick">a Merry Christmas</span></h2>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>每天大家唱同一句，最後接成一首。下面是錄影時的速度，每句 3 秒，先聽一遍抓節奏。</p>
      <div style={{ marginTop: 16 }}>
        {LINES.map((l, li) => {
          const active = li === curLine && inLine >= 0 && inLine <= CLIP_SECONDS;
          const done = curLine > li;
          return (
            <div key={li} style={{ display: 'grid', gridTemplateColumns: '28px 1fr auto', gap: 8, alignItems: 'baseline', padding: '9px 0', borderTop: '1px solid var(--hair)' }}>
              <span className="cap" style={{ color: active ? 'var(--candle)' : undefined }}>0{li + 1}</span>
              <span style={{ fontFamily: 'var(--en)', fontSize: 15, letterSpacing: 0, lineHeight: 1.4 }}>
                {l.words.map((w, wi) => {
                  const ns = tls[li].filter(n => n.word === wi);
                  const a = ns[0].start, b = ns[ns.length - 1].start + ns[ns.length - 1].dur;
                  const p = done ? 1 : active ? Math.max(0, Math.min(1, (inLine - a) / (b - a))) : 0;
                  const base = li + 1 === todayLine ? 'rgba(251,239,223,.9)' : 'rgba(251,239,223,.5)';
                  return <span key={wi} style={{ backgroundImage: `linear-gradient(90deg,var(--candle) ${p * 100}%,${base} ${p * 100}%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', marginRight: '.28em' }}>{w}</span>;
                })}
              </span>
              <span style={{ fontSize: 10.5, color: li + 1 === todayLine ? 'var(--candle)' : 'var(--t3)', whiteSpace: 'nowrap' }}>{li + 1 === todayLine ? todayLabel : li === 6 ? '12/25 全員' : ''}</span>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 18 }}>
        <button className="btn solid" onClick={t < 0 ? play : stop}>{t < 0 ? '播放整首' : '停止'}</button>
        <button className="btn line" onClick={onClose}>開始錄</button>
      </div>
      <p className="faint" style={{ fontSize: 11, textAlign: 'center', margin: '10px 0 0' }}>沒有聲音的話，請關掉手機的靜音模式</p>
    </Sheet>
  );
}
