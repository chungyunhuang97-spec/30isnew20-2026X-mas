'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LINES, timeline } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';

export type FilmClip = { line_no: number; url: string; name: string; offset?: number };

/**
 * 自動剪輯：把每天的 3 秒短片剪成一支完整合唱
 * - 每支先解碼聲音，找出「真的開口」的位置（跳過前面的空白），所有人對齊到同一拍
 * - 每句依人數套不同鏡頭：獨唱、雙人、宮格，切點落在字的拍點上
 * - 獨唱時那個人的聲音拉前面、其他人退到後面當和聲
 * - 某句沒人交：先借同一段歌詞別天的畫面，再不行就排成歌詞畫面，整首歌不斷
 * - 畫在 canvas 上，按「產生完整影片」就同時錄成一支 MP4 上傳
 */

const W = 1280, H = 960, INTRO = 2.4, OUTRO = 3.4, LEAD = .3;
const lineAt = (i: number) => INTRO + i * CLIP_SECONDS;
const TOTAL = INTRO + LINES.length * CLIP_SECONDS + OUTRO;

type Src = { clip: FilmClip; v: HTMLVideoElement; buf: AudioBuffer | null; start: number; gain: number; voiced: boolean };
type Shot = { t0: number; t1: number; kind: 'solo' | 'duo' | 'grid'; who: number[]; push?: number };
type LinePlan = { srcs: Src[]; borrowed: boolean; shots: Shot[] };

/** 找開口：10ms 一格算能量，取背景噪音以上明顯變大的第一個點 */
function analyse(buf: AudioBuffer, offsetMs: number) {
  const ch = buf.getChannelData(0), sr = buf.sampleRate, hop = Math.floor(sr * .01);
  const env: number[] = [];
  for (let i = 0; i + hop <= ch.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j += 2) s += ch[j] * ch[j]; env.push(Math.sqrt(s / (hop / 2))); }
  const off = offsetMs / 1000;
  const a = Math.max(0, Math.floor((off - .35) * 100)), b = Math.min(env.length, Math.floor((off + CLIP_SECONDS) * 100));
  const win = env.slice(a, b); if (!win.length) return { start: off, rms: .05, voiced: false };
  const sorted = [...win].sort((x, y) => x - y);
  const floor = sorted[Math.floor(sorted.length * .2)], peak = sorted[Math.floor(sorted.length * .97)];
  const th = floor + (peak - floor) * .28;
  const voiced = peak > floor * 2.2 && peak > .008;
  let onset = off;
  if (voiced) {
    const lim = Math.min(env.length - 3, Math.floor((off + .9) * 100));
    for (let i = a; i < lim; i++) if (env[i] > th && env[i + 1] > th && env[i + 2] > th) { onset = i / 100; break; }
  }
  const start = Math.max(0, Math.min(off + .6, Math.max(off - .25, onset - .04)));
  // 只量唱歌那段的音量
  let s = 0, n = 0; for (let i = Math.floor(start * 100); i < Math.min(env.length, Math.floor((start + CLIP_SECONDS) * 100)); i++) if (env[i] > th) { s += env[i] * env[i]; n++; }
  return { start, rms: n ? Math.sqrt(s / n) : .05, voiced };
}

/** 切點：找最接近目標時間的字的開頭 */
function cutsFor(li: number, fr: number[]) {
  const tl = timeline(LINES[li], CLIP_SECONDS);
  const starts = tl.filter((n, i) => i === 0 || n.word !== tl[i - 1].word).map(n => n.start).filter(t => t > .3 && t < CLIP_SECONDS - .3);
  return fr.map(f => starts.length ? starts.reduce((best, t) => Math.abs(t - f * CLIP_SECONDS) < Math.abs(best - f * CLIP_SECONDS) ? t : best, starts[0]) : f * CLIP_SECONDS);
}

function planShots(li: number, n: number): Shot[] {
  const D = CLIP_SECONDS, all = Array.from({ length: n }, (_, i) => i);
  if (n === 0) return [{ t0: 0, t1: D, kind: 'grid', who: [] }];
  if (n === 1) return [{ t0: 0, t1: D, kind: 'solo', who: [0], push: .1 }];
  const r = (k: number) => (li * 2 + k) % n; // 每句輪不同的人獨唱
  if (li === LINES.length - 1) return [{ t0: 0, t1: D, kind: 'grid', who: all, push: -.06 }]; // 最後一句全員
  const [c1, c2] = cutsFor(li, [1 / 3, 2 / 3]);
  if (n === 2) return [
    { t0: 0, t1: c1, kind: 'solo', who: [r(0)], push: .05 },
    { t0: c1, t1: c2, kind: 'solo', who: [r(1)], push: .05 },
    { t0: c2, t1: D, kind: 'duo', who: all },
  ];
  const v = li % 3;
  if (v === 0) return [
    { t0: 0, t1: c1, kind: 'solo', who: [r(0)], push: .05 },
    { t0: c1, t1: c2, kind: 'solo', who: [r(1)], push: .05 },
    { t0: c2, t1: D, kind: 'grid', who: all },
  ];
  if (v === 1) {
    const [m] = cutsFor(li, [.5]);
    return [{ t0: 0, t1: m, kind: 'grid', who: all }, { t0: m, t1: D, kind: 'solo', who: [r(0)], push: .1 }];
  }
  return [
    { t0: 0, t1: c1, kind: 'duo', who: [r(0), r(1)] },
    { t0: c1, t1: c2, kind: 'solo', who: [r(2)], push: .06 },
    { t0: c2, t1: D, kind: 'grid', who: all },
  ];
}

function drawCover(x: CanvasRenderingContext2D, v: HTMLVideoElement, dx: number, dy: number, dw: number, dh: number, zoom = 1) {
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return;
  const s = Math.max(dw / vw, dh / vh) * zoom, sw = dw / s, sh = dh / s;
  x.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, dx, dy, dw, dh);
}

function gridRects(n: number) {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols), g = 3, out: number[][] = [];
  const rh = (H - g * (rows - 1)) / rows;
  for (let r = 0; r < rows; r++) {
    const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols; // 最後一排撐滿，不留空格
    const cw = (W - g * (inRow - 1)) / inRow;
    for (let c = 0; c < inRow; c++) out.push([c * (cw + g), r * (rh + g), cw, rh]);
  }
  return out;
}

export default function FilmPlayer({ clips, admin }: { clips: FilmClip[]; admin?: boolean }) {
  const byLine = useMemo(() => LINES.map((_, i) => clips.filter(c => c.line_no === i + 1)), [clips]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const ac = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const stopFn = useRef<(() => void) | null>(null);
  const cache = useRef<Record<string, { buf: AudioBuffer | null; start: number; rms: number; voiced: boolean }>>({});
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'recording' | 'uploading'>('idle');
  const [msg, setMsg] = useState('');
  const [film, setFilm] = useState<string | null>(null);
  const [lineNow, setLineNow] = useState(-1);
  const lastLine = useRef(-1);

  useEffect(() => {
    if (admin) fetch('/api/admin/film').then(r => r.json()).then(j => j.url && setFilm(j.url)).catch(() => { });
    return () => { stopFn.current?.(); ac.current?.close().catch(() => { }); };
  }, [admin]);

  useEffect(() => { drawStill(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function font() { return getComputedStyle(document.documentElement).getPropertyValue('--en').trim() || 'system-ui'; }

  function drawTitle(x: CanvasRenderingContext2D, a: number, glow: number) {
    x.save(); x.globalAlpha = a; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const f = font();
    x.font = `700 92px ${f}`; const w1 = x.measureText('30 is the ').width;
    x.font = `italic 400 104px 'Instrument Serif', serif`; const w2 = x.measureText('NEW 20').width;
    const left = W / 2 - (w1 + w2) / 2;
    x.textAlign = 'left'; x.fillStyle = '#fbefdf';
    x.font = `700 92px ${f}`; x.fillText('30 is the ', left, H / 2);
    x.font = `italic 400 104px 'Instrument Serif', serif`;
    x.shadowColor = `rgba(255,255,255,${.35 + glow * .4})`; x.shadowBlur = 30 + glow * 24; x.fillStyle = '#fff';
    x.fillText('NEW 20', left + w1, H / 2); x.shadowBlur = 0;
    x.textAlign = 'center'; x.font = `500 20px ${f}`; x.fillStyle = 'rgba(251,239,223,.55)';
    if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '6px';
    x.fillText('WE WISH YOU A MERRY CHRISTMAS  ·  2026', W / 2, H / 2 + 64);
    x.restore();
  }

  function bg(x: CanvasRenderingContext2D) {
    const g = x.createRadialGradient(W / 2, H * .45, 40, W / 2, H / 2, W * .75);
    g.addColorStop(0, '#3a0c16'); g.addColorStop(1, '#0b0708'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  }

  function drawStill() {
    const x = canvas.current?.getContext('2d'); if (!x) return;
    bg(x); drawTitle(x, 1, .3);
  }

  async function prepare(): Promise<LinePlan[] | null> {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ac.current) ac.current = new AC();
    const a = ac.current; await a.resume().catch(() => { });
    await document.fonts?.load(`700 92px ${font()}`).catch(() => { });
    await document.fonts?.load(`italic 104px 'Instrument Serif'`).catch(() => { });
    await Promise.all(clips.filter(c => !(c.url in cache.current)).map(async c => {
      try {
        const ab = await (await fetch(c.url)).arrayBuffer();
        const buf = await new Promise<AudioBuffer>((res, rej) => a.decodeAudioData(ab, res, rej));
        const r = analyse(buf, c.offset || 0);
        cache.current[c.url] = { buf, ...r };
      } catch { cache.current[c.url] = { buf: null, start: (c.offset || 0) / 1000, rms: .05, voiced: true }; }
    }));
    const box = holder.current!; box.replaceChildren();
    const mk = (c: FilmClip) => {
      const v = document.createElement('video');
      v.src = c.url; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
      v.setAttribute('playsinline', ''); box.appendChild(v); return v;
    };
    const plans: LinePlan[] = LINES.map((_, li) => {
      let list = byLine[li], borrowed = false;
      if (!list.length) { // 借同一段歌詞別天的畫面（只借畫面，聲音交給鋼琴）
        const same = LINES.map((l, j) => j).filter(j => j !== li && LINES[j].text === LINES[li].text && byLine[j].length);
        if (same.length) { list = byLine[same[0]]; borrowed = true; }
      }
      // 沒開口的（整段安靜）不放進畫面，除非全部都安靜
      const voiced = list.filter(c => cache.current[c.url]?.voiced !== false);
      const use = voiced.length ? voiced : list;
      const srcs: Src[] = use.slice(0, 9).map(c => {
        const k = cache.current[c.url];
        return { clip: c, v: mk(c), buf: borrowed ? null : k?.buf ?? null, start: k?.start ?? 0, voiced: !!k?.voiced, gain: Math.min(6, Math.max(.4, .1 / Math.max(k?.rms ?? .05, 1e-4))) };
      });
      return { srcs, borrowed, shots: planShots(li, srcs.length) };
    });
    await Promise.all(plans.flatMap(p => p.srcs).map(s => new Promise<void>(res => {
      if (s.v.readyState >= 2) return res();
      const done = () => res(); s.v.addEventListener('loadeddata', done, { once: true }); s.v.addEventListener('error', done, { once: true }); setTimeout(done, 6000);
    })));
    return plans;
  }

  function buildAudio(a: AudioContext, plans: LinePlan[], T0: number, out: AudioNode) {
    // 殘響：自己生一段衰減的雜訊當空間感
    const conv = a.createConvolver(), len = Math.floor(a.sampleRate * 1.8), ir = a.createBuffer(2, len, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    conv.buffer = ir;
    const comp = a.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = .005; comp.release.value = .2;
    const dry = a.createGain(), wet = a.createGain(); wet.gain.value = .16;
    dry.connect(comp); dry.connect(conv); conv.connect(wet).connect(comp);
    comp.connect(out);
    const nodes: AudioScheduledSourceNode[] = [];
    const note = (midi: number, t: number, dur: number, vol: number, type: OscillatorType) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.0008, t + dur + .35);
      o.connect(g).connect(dry); o.start(t); o.stop(t + dur + .4); nodes.push(o);
    };
    plans.forEach((p, li) => {
      const at = T0 + lineAt(li), tl = timeline(LINES[li], CLIP_SECONDS);
      const voices = p.srcs.filter(s => s.buf);
      const lead = voices.length ? .04 : .09; // 沒人聲時鋼琴帶旋律
      tl.forEach(n => note(n.midi, at + n.start, n.dur, lead, 'triangle'));
      note(tl[0].midi - 12, at, CLIP_SECONDS * .5, .05, 'sine');
      note(tl[Math.floor(tl.length / 2)].midi - 12, at + CLIP_SECONDS * .5, CLIP_SECONDS * .45, .04, 'sine');
      const norm = 1 / Math.sqrt(Math.max(1, voices.length));
      p.srcs.forEach((s, idx) => {
        if (!s.buf) return;
        const src = a.createBufferSource(), g = a.createGain(), base = s.gain * norm;
        src.buffer = s.buf; g.gain.setValueAtTime(0, at);
        // 跟著鏡頭走：獨唱那個人拉前，其他人退後
        p.shots.forEach(sh => {
          const solo = sh.kind === 'solo' && voices.length > 1;
          const k = solo ? (sh.who.includes(idx) ? 1.5 : .35) : 1;
          g.gain.setTargetAtTime(base * k, at + sh.t0, .03);
        });
        g.gain.setTargetAtTime(0, at + CLIP_SECONDS - .12, .04);
        src.connect(g).connect(dry); src.start(at, s.start, CLIP_SECONDS + .1); nodes.push(src);
      });
    });
    return () => nodes.forEach(n => { try { n.stop(); } catch { } });
  }

  async function run(record: boolean) {
    stopFn.current?.(); setMsg('');
    setState('loading');
    const plans = await prepare();
    const a = ac.current, cv = canvas.current; if (!plans || !a || !cv) { setState('idle'); return; }
    const x = cv.getContext('2d')!;
    const master = a.createGain(); master.gain.value = .9; master.connect(a.destination);
    let rec: MediaRecorder | null = null; const chunks: Blob[] = []; let mime = '';
    if (record) {
      const dest = a.createMediaStreamDestination(); master.connect(dest);
      const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
      rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 6_000_000 });
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.start(500);
    }
    const T0 = a.currentTime + LEAD;
    const stopAudio = buildAudio(a, plans, T0, master);
    const names = Array.from(new Set(clips.map(c => c.name)));
    const started = new Set<number>(), seeked = new Set<number>();
    let stopped = false;
    const finish = (complete: boolean) => {
      if (stopped) return; stopped = true;
      cancelAnimationFrame(raf.current); stopAudio();
      plans.forEach(p => p.srcs.forEach(s => s.v.pause()));
      setTimeout(() => master.disconnect(), 300);
      lastLine.current = -1; setLineNow(-1);
      if (rec) {
        const r = rec; r.onstop = () => complete ? upload(new Blob(chunks, { type: (mime || 'video/mp4').split(';')[0] })) : setState('idle');
        r.stop();
      } else { setState('idle'); drawStill(); }
    };
    stopFn.current = () => finish(false);
    setState(record ? 'recording' : 'playing');

    const frame = () => {
      const t = a.currentTime - T0;
      if (t >= TOTAL) return finish(true);
      bg(x);
      if (t < INTRO) drawTitle(x, Math.min(1, Math.max(0, t + LEAD) / .6) * Math.min(1, (INTRO - t) / .35), .5 + .5 * Math.sin(t * 1.4));
      const li = Math.floor((t - INTRO) / CLIP_SECONDS);
      // 先把下一句的影片定位好，到拍點才播
      plans.forEach((p, j) => {
        const lt = t - lineAt(j);
        if (lt > -.8 && !seeked.has(j)) { seeked.add(j); p.srcs.forEach(s => { s.v.currentTime = s.start; }); }
        if (lt >= -.03 && !started.has(j)) { started.add(j); p.srcs.forEach(s => s.v.play().catch(() => { })); }
        if (lt > CLIP_SECONDS + .1 && started.has(j)) p.srcs.forEach(s => { if (!s.v.paused) s.v.pause(); });
      });
      if (li >= 0 && li < LINES.length) {
        if (li !== lastLine.current) { lastLine.current = li; setLineNow(li); }
        const p = plans[li], lt = t - lineAt(li);
        // 拉回漂移
        p.srcs.forEach(s => { const want = s.start + lt; if (Math.abs(s.v.currentTime - want) > .15 && !s.v.seeking) s.v.currentTime = want; });
        const sh = p.shots.find(s => lt >= s.t0 && lt < s.t1) || p.shots[p.shots.length - 1];
        const prog = (lt - sh.t0) / Math.max(.01, sh.t1 - sh.t0);
        const zoom = sh.push ? (sh.push > 0 ? 1 + sh.push * prog : 1 - sh.push * (1 - prog)) : 1;
        x.fillStyle = '#0b0708'; x.fillRect(0, 0, W, H);
        if (!p.srcs.length) { bg(x); }
        else if (sh.kind === 'solo') drawCover(x, p.srcs[sh.who[0]].v, 0, 0, W, H, zoom);
        else if (sh.kind === 'duo') sh.who.forEach((w, k) => drawCover(x, p.srcs[w].v, k * (W / 2 + 1.5), 0, W / 2 - 1.5, H, zoom));
        else gridRects(sh.who.length).forEach((r, k) => drawCover(x, p.srcs[sh.who[k]].v, r[0], r[1], r[2], r[3], zoom));
        // 片名條：獨唱時左上角小字名字
        const f = font();
        if (sh.kind === 'solo' && p.srcs.length > 1) {
          x.save(); x.font = `400 26px ${f}`; x.fillStyle = 'rgba(251,239,223,.8)';
          if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '4px';
          x.fillText(p.srcs[sh.who[0]].clip.name, 40, 58); x.restore();
        }
        drawLyric(x, li, lt, !p.srcs.length);
      }
      if (t >= INTRO + LINES.length * CLIP_SECONDS) {
        const ot = t - (INTRO + LINES.length * CLIP_SECONDS);
        bg(x); x.save(); x.globalAlpha = Math.min(1, ot / .5); x.textAlign = 'center'; const f = font();
        x.font = `500 18px ${f}`; x.fillStyle = 'rgba(251,239,223,.5)';
        if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '8px';
        x.fillText('STARRING', W / 2, H / 2 - 70);
        if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '6px';
        x.font = `300 34px ${f}`; x.fillStyle = '#fbefdf';
        const rows: string[][] = []; names.forEach((n, i) => { (rows[Math.floor(i / 4)] ||= []).push(n); });
        rows.forEach((r, i) => x.fillText(r.join('　　'), W / 2, H / 2 - 8 + i * 52));
        x.font = `500 18px ${f}`; x.fillStyle = 'rgba(251,239,223,.5)';
        x.fillText('2026.12.25', W / 2, H / 2 + 40 + rows.length * 52); x.restore();
      }
      // 暗角
      const vg = x.createRadialGradient(W / 2, H / 2, H * .45, W / 2, H / 2, W * .72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.38)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }

  function drawLyric(x: CanvasRenderingContext2D, li: number, lt: number, card: boolean) {
    const tl = timeline(LINES[li], CLIP_SECONDS), words = LINES[li].words;
    let cur = -1; tl.forEach(n => { if (lt >= n.start - .05) cur = n.word; });
    const f = font(), size = card ? 64 : 42;
    x.save(); x.font = `500 ${size}px ${f}`; x.textBaseline = 'alphabetic';
    const y = card ? H / 2 + 20 : H - 64;
    if (!card) { const g = x.createLinearGradient(0, H - 230, 0, H); g.addColorStop(0, 'rgba(11,7,8,0)'); g.addColorStop(1, 'rgba(11,7,8,.72)'); x.fillStyle = g; x.fillRect(0, H - 230, W, 230); }
    const space = x.measureText(' ').width, ws = words.map(w => x.measureText(w).width);
    const total = ws.reduce((a, b) => a + b, 0) + space * (words.length - 1);
    const scale = Math.min(1, (W - 120) / total); x.font = `500 ${size * scale}px ${f}`;
    let px = W / 2 - total * scale / 2;
    words.forEach((w, i) => { x.fillStyle = i <= cur ? '#fbefdf' : 'rgba(251,239,223,.38)'; x.fillText(w, px, y); px += (ws[i] + space) * scale; });
    x.restore();
  }

  async function upload(blob: Blob) {
    setState('uploading');
    try {
      const r1 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mime: blob.type }) });
      const j1 = await r1.json(); if (!r1.ok) throw new Error(j1.error);
      const up = await fetch(j1.uploadUrl, { method: 'PUT', headers: { 'Content-Type': j1.contentType, 'x-upsert': 'true' }, body: blob });
      if (!up.ok) throw new Error('上傳失敗');
      const r2 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: j1.path }) });
      const j2 = await r2.json(); if (!r2.ok) throw new Error(j2.error);
      setFilm(j2.url); setMsg('完整影片已存好');
    } catch (e) { setMsg(e instanceof Error ? e.message : '存檔失敗'); }
    setState('idle'); drawStill();
  }

  const busy = state !== 'idle';
  return (
    <div>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#000', overflow: 'hidden', borderRadius: 4 }}>
        <canvas ref={canvas} width={W} height={H} style={{ width: '100%', height: '100%', display: 'block' }} />
        <div ref={holder} style={{ position: 'absolute', width: 2, height: 2, opacity: 0, pointerEvents: 'none', overflow: 'hidden' }} />
      </div>
      <div className="row" style={{ marginTop: 12, alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        {busy && state !== 'uploading'
          ? <button className="btn small line" onClick={() => stopFn.current?.()}>停止</button>
          : <button className="btn small line" onClick={() => run(false)} disabled={busy}>預覽</button>}
        {admin && <button className="btn small solid" onClick={() => run(true)} disabled={busy}>{state === 'recording' ? '剪輯中，請勿離開' : state === 'uploading' ? '存檔中' : '產生完整影片'}</button>}
        <span className="cap">{state === 'loading' ? '準備素材中' : lineNow >= 0 ? `Line ${lineNow + 1} / 7` : `${clips.length} clips`}</span>
      </div>
      {msg && <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>{msg}</p>}
      {admin && film && <p style={{ fontSize: 12, margin: '8px 0 0' }}><a href={film} target="_blank" rel="noreferrer" style={{ color: 'var(--t1, #fbefdf)', textDecoration: 'underline' }}>開啟最新一支完整影片</a></p>}
    </div>
  );
}
