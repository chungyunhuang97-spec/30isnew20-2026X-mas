'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LINES, timeline } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';

export type FilmClip = { line_no: number; url: string; name: string; offset?: number };

/**
 * 把每天的 3 秒短片接成一支合唱（格狀）：
 * - 每一句把所有人的畫面排成格子一起播，影片本身靜音
 * - 聲音另外解碼成音訊，依每支的「第一拍」位置同時開始，所以開口時間對得齊
 * - 每個人的音量先量過再拉平，經過壓縮器，底下墊一條很輕的鋼琴伴奏
 */
export default function FilmPlayer({ clips }: { clips: FilmClip[] }) {
  const byLine = useMemo(() => LINES.map((_, i) => clips.filter(c => c.line_no === i + 1)), [clips]);
  const [step, setStep] = useState(-1); // -1 未播, 0 片頭, 1..7 句, 8 片尾
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Record<string, HTMLVideoElement | null>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ac = useRef<AudioContext | null>(null);
  const bus = useRef<GainNode | null>(null);
  const bufs = useRef<Record<string, { buf: AudioBuffer; gain: number } | null>>({});

  useEffect(() => () => { clearTimeout(timer.current); ac.current?.close().catch(() => { }); }, []);

  // 解碼每支影片的聲音、量音量（只量第一拍之後的 3 秒）
  async function prepare() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ac.current && AC) {
      const a = new AC(); ac.current = a;
      const comp = a.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = .005; comp.release.value = .2;
      const master = a.createGain(); master.gain.value = .9;
      const g = a.createGain(); g.connect(comp).connect(master).connect(a.destination); bus.current = g;
    }
    const a = ac.current; if (!a) return;
    await a.resume().catch(() => { });
    const todo = clips.filter(c => !(c.url in bufs.current));
    await Promise.all(todo.map(async c => {
      try {
        const ab = await (await fetch(c.url)).arrayBuffer();
        const buf = await new Promise<AudioBuffer>((res, rej) => a.decodeAudioData(ab, res, rej));
        const ch = buf.getChannelData(0), from = Math.floor((c.offset || 0) / 1000 * buf.sampleRate), to = Math.min(ch.length, from + Math.floor(CLIP_SECONDS * buf.sampleRate));
        let sum = 0, n = 0; for (let i = from; i < to; i += 4) { sum += ch[i] * ch[i]; n++; }
        const rms = Math.sqrt(sum / Math.max(1, n));
        bufs.current[c.url] = { buf, gain: Math.min(6, Math.max(.4, .1 / Math.max(rms, 1e-4))) };
      } catch { bufs.current[c.url] = null; } // 解不開就改用影片本身的聲音
    }));
  }

  function piano(line: number, at: number) {
    const a = ac.current, out = bus.current; if (!a || !out) return;
    const tl = timeline(LINES[line - 1], CLIP_SECONDS);
    const note = (midi: number, t: number, dur: number, vol: number, type: OscillatorType) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.0008, t + dur + .35);
      o.connect(g).connect(out); o.start(t); o.stop(t + dur + .4);
    };
    tl.forEach(n => note(n.midi, at + n.start, n.dur, .045, 'triangle'));
    note(tl[0].midi - 12, at, CLIP_SECONDS * .5, .05, 'sine');
    note(tl[Math.floor(tl.length / 2)].midi - 12, at + CLIP_SECONDS * .5, CLIP_SECONDS * .45, .04, 'sine');
  }

  useEffect(() => {
    if (!playing) return;
    if (step >= 1 && step <= 7) {
      const list = byLine[step - 1];
      const a = ac.current, out = bus.current;
      const at = a ? a.currentTime + .12 : 0;
      const gainAll = 1 / Math.sqrt(Math.max(1, list.length));
      list.forEach(c => {
        const v = refs.current[c.url];
        const b = bufs.current[c.url];
        if (v) { v.currentTime = (c.offset || 0) / 1000; v.muted = !!b || !a; setTimeout(() => v.play().catch(() => { v.muted = true; v.play().catch(() => { }); }), 120); }
        if (a && out && b) {
          const s = a.createBufferSource(), g = a.createGain();
          s.buffer = b.buf; g.gain.value = b.gain * gainAll;
          s.connect(g).connect(out); s.start(at, (c.offset || 0) / 1000, CLIP_SECONDS + .1);
        }
      });
      if (a) piano(step, at);
    }
    const dur = step === 0 ? 2600 : step === 8 ? 3600 : CLIP_SECONDS * 1000 + 250;
    timer.current = setTimeout(() => {
      if (step >= 1 && step <= 7) byLine[step - 1].forEach(c => refs.current[c.url]?.pause());
      if (step >= 8) { setPlaying(false); return; }
      setStep(step + 1);
    }, dur);
    return () => clearTimeout(timer.current);
  }, [step, playing, byLine]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    clearTimeout(timer.current); setPlaying(false); setLoading(true);
    await prepare();
    setLoading(false); setPlaying(true); setStep(0);
  };
  const cur = step >= 1 && step <= 7 ? byLine[step - 1] : [];

  return (
    <div>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#000', overflow: 'hidden', borderRadius: 4 }}>
        {byLine.map((list, li) => (
          <div key={li} style={{ position: 'absolute', inset: 0, display: step === li + 1 ? 'grid' : 'none', gridTemplateColumns: `repeat(${list.length <= 1 ? 1 : list.length <= 4 ? 2 : 3},1fr)`, gap: 2, alignContent: 'center' }}>
            {list.map(c => (
              <div key={c.url} style={{ position: 'relative', aspectRatio: '4 / 3', overflow: 'hidden' }}>
                <video ref={el => { refs.current[c.url] = el; }} src={c.url} playsInline muted preload="auto"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                {list.length > 1 && <span className="zhname" style={{ position: 'absolute', left: 8, bottom: 6, fontSize: 10, letterSpacing: '.12em', color: 'rgba(251,239,223,.7)' }}>{c.name}</span>}
              </div>
            ))}
          </div>
        ))}
        {step >= 1 && step <= 7 && cur.length === 0 && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', background: 'radial-gradient(circle at 50% 45%,rgba(110,18,30,.5),transparent 70%)' }}>
            <div>
              <div style={{ fontFamily: 'var(--en)', fontSize: 'clamp(18px,4.6vw,26px)', letterSpacing: '-.005em' }}>{LINES[step - 1].text}</div>
              <div className="cap" style={{ marginTop: 10 }}>{step === 7 ? '12/25 全員一起錄這句' : '這句還沒有人交'}</div>
            </div>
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
              <div className="zhname" style={{ marginTop: 10, fontSize: 15, letterSpacing: '.12em', lineHeight: 2 }}>{Array.from(new Set(clips.map(c => c.name))).join('　')}</div>
              <div className="cap" style={{ marginTop: 14 }}>2026.12.25</div>
            </div>
          </div>
        )}
        {step >= 1 && step <= 7 && cur.length > 0 && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '28px 16px 12px', background: 'linear-gradient(180deg,rgba(11,7,8,0),rgba(11,7,8,.7))', textAlign: 'center', fontFamily: 'var(--en)', fontWeight: 500, fontSize: 'clamp(14px,3.6vw,20px)', letterSpacing: '-.005em' }}>
            {LINES[step - 1].text}
          </div>
        )}
      </div>
      <div className="row" style={{ marginTop: 12, alignItems: 'center' }}>
        <button className="btn small solid" onClick={start} disabled={loading}>{loading ? '準備聲音中' : playing ? '從頭播' : step === 8 ? '再播一次' : '播放完整影片'}</button>
        <span className="cap">{step >= 1 && step <= 7 ? `Line ${step} / 7` : `${clips.length} clips`}</span>
      </div>
    </div>
  );
}
