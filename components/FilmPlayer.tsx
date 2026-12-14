'use client';
import { lookOf } from '@/lib/filmLooks';
import FilmGrader from './FilmGrader';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LINES, timeline } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';
import VideoPlayer from './VideoPlayer';
import { useConfirm } from './ConfirmDialog';

export type FilmClip = { line_no: number; url: string; name: string; offset?: number };

/**
 * 自動剪輯：把每天的 3 秒短片剪成一支完整合唱（4:3）
 * - 純人聲，不墊配樂。每支先解碼聲音找出「真的開口」的位置，所有人對齊同一拍，音量拉平
 * - 第一幀就是大家在唱。每句切一刀（約 1.5 秒），切點落在字的拍點上，宮格與獨唱交替
 * - 獨唱輪誰：記每個人累積的獨唱秒數，每次挑最少的人，避免連續同一人
 * - 用人臉偵測找每支影片的臉，裁切都以臉為中心，臉離邊緣至少留一成；裁不下就縮小放進去，底下墊同一支的模糊畫面
 * - 某句沒人交：借同一段歌詞別天的畫面與聲音，再不行才排成歌詞畫面
 * - 結尾：演員名單 → 全黑一秒 → Merry X'mas 與片名（片名只在結尾出現）
 */

/** 標題、歌詞、名單用的字體，主辦在後台 Film 區選 */
export const FILM_FONTS = [
  { id: 'bodoni', label: 'Bodoni', family: `'Bodoni Moda', 'Instrument Serif', serif`, style: 'italic', weight: 400, size: 1 },
  { id: 'helvetica', label: 'Helvetica', family: `'Helvetica Neue', Helvetica, 'Inter Tight', Arial, sans-serif`, style: 'normal', weight: 300, size: .9 },
  { id: 'limelight', label: 'Limelight', family: `'Limelight', serif`, style: 'normal', weight: 400, size: .82 },
  { id: 'poiret', label: 'Poiret One', family: `'Poiret One', sans-serif`, style: 'normal', weight: 400, size: .95 },
  { id: 'italiana', label: 'Italiana', family: `'Italiana', serif`, style: 'normal', weight: 400, size: .95 },
] as const;
type FilmFont = typeof FILM_FONTS[number];
const fontOf = (id?: string | null): FilmFont => FILM_FONTS.find(f => f.id === id) || FILM_FONTS[0];
const ff = (f: FilmFont, px: number) => `${f.style} ${f.weight} ${Math.round(px * f.size)}px ${f.family}`;
const EXTRA_FONTS = 'https://fonts.googleapis.com/css2?family=Limelight&family=Poiret+One&family=Italiana&display=swap';
const CANDLE = '#F2C98A', CREAM = '#fbefdf';

const LEAD = .3;
/** 成片比例：16:9 橫的、9:16 直的（12/14 起，原本 4:3） */
export const RATIOS = [{ id: '16x9', label: '16:9 橫', w: 1280, h: 720 }, { id: '9x16', label: '9:16 直', w: 720, h: 1280 }] as const;
let W = 1280, H = 720;
const ratioOf = (id?: string | null) => RATIOS.find(r => r.id === id) || RATIOS[0];

/** 後台按鈕：看起來就是可以按的（有框、滑過變亮、選中是實心） */
const FP_CSS = `
.fp-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
.fp-lab{font-size:11px;letter-spacing:.16em;color:rgba(233,228,220,.5);margin-right:4px;min-width:30px}
.fp-step{display:flex;align-items:center;gap:10px;font-size:13px;color:rgba(233,228,220,.86);margin:0 0 12px}
.fp-step b{display:grid;place-items:center;width:20px;height:20px;border-radius:99px;border:1px solid rgba(233,228,220,.4);font-size:11px;font-weight:500}
.fp-chip{all:unset;box-sizing:border-box;cursor:pointer;height:34px;padding:0 14px;border-radius:99px;display:inline-flex;align-items:center;font-size:13px;color:rgba(233,228,220,.82);border:1px solid rgba(233,228,220,.24);background:rgba(255,255,255,.03);transition:background .15s,border-color .15s,color .15s}
.fp-chip:hover:not(:disabled){border-color:rgba(233,228,220,.6);color:#f3efe8;background:rgba(255,255,255,.07)}
.fp-chip.on,.fp-chip.on:hover:not(:disabled),.fp-chip.on:disabled{background:#e9e4dc;border-color:#e9e4dc;color:#141313}
.fp-chip:disabled{opacity:.4;cursor:default}
.fp-chip:focus-visible,.fp-cta:focus-visible{outline:2px solid rgba(233,228,220,.6);outline-offset:2px}
.fp-cta{all:unset;box-sizing:border-box;cursor:pointer;height:38px;padding:0 18px;border-radius:99px;display:inline-flex;align-items:center;font-size:13px;letter-spacing:.04em;background:#e9e4dc;color:#141313;transition:opacity .15s}
.fp-cta:hover:not(:disabled){opacity:.88}
.fp-cta:disabled{opacity:.4;cursor:default}
.fp-redo{all:unset;box-sizing:border-box;cursor:pointer;height:34px;padding:0 14px 0 12px;border-radius:10px;display:inline-flex;align-items:center;gap:7px;font-size:13px;color:#F2C98A;border:1px dashed rgba(242,201,138,.55);background:rgba(242,201,138,.04);transition:background .15s}
.fp-redo:hover:not(:disabled){background:rgba(242,201,138,.1)}
.fp-redo:disabled{opacity:.4;cursor:default}
.fp-stale{margin:-2px 0 12px;font-size:12px;color:#F2C98A}
`;
const SING = LINES.length * CLIP_SECONDS;
/** 謝幕名單 1 秒，黑畫面 0.4 秒，片尾 3.2 秒 */
const CAST = 1, BLACK = .4, END = 3.2;
const TOTAL = SING + CAST + BLACK + END;
const lineAt = (i: number) => i * CLIP_SECONDS;

type Face = { cx: number; cy: number; w: number; h: number };
type Src = { clip: FilmClip; v: HTMLVideoElement; buf: AudioBuffer | null; start: number; gain: number; voiced: boolean; face: Face };
type Shot = { t0: number; t1: number; kind: 'solo' | 'duo' | 'grid'; who: number[]; push?: number };
type LinePlan = { srcs: Src[]; borrowed: boolean; shots: Shot[] };
const DEFAULT_FACE: Face = { cx: .5, cy: .42, w: .34, h: .5 };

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
  let s = 0, n = 0; for (let i = Math.floor(start * 100); i < Math.min(env.length, Math.floor((start + CLIP_SECONDS) * 100)); i++) if (env[i] > th) { s += env[i] * env[i]; n++; }
  return { start, rms: n ? Math.sqrt(s / n) : .05, voiced };
}

/** 切點：找最接近目標時間的字的開頭 */
function cutAt(li: number, f: number) {
  const tl = timeline(LINES[li], CLIP_SECONDS);
  const starts = tl.filter((n, i) => i === 0 || n.word !== tl[i - 1].word).map(n => n.start).filter(t => t > .6 && t < CLIP_SECONDS - .6);
  const want = f * CLIP_SECONDS;
  return starts.length ? starts.reduce((b, t) => Math.abs(t - want) < Math.abs(b - want) ? t : b, starts[0]) : want;
}

/** 每句兩個鏡頭，宮格與獨唱交替；獨唱挑累積秒數最少的人 */
function planAll(lines: Src[][]): Shot[][] {
  const soloTime = new Map<string, number>();
  let last = '';
  const key = (s: Src) => s.clip.name;
  const pick = (srcs: Src[], avoid: string[] = []) => {
    const idx = srcs.map((_, i) => i).filter(i => srcs[i].voiced || srcs.every(s => !s.voiced));
    const pool = idx.length ? idx : srcs.map((_, i) => i);
    const sorted = [...pool].sort((a, b) => {
      const pa = (soloTime.get(key(srcs[a])) || 0) + (key(srcs[a]) === last || avoid.includes(key(srcs[a])) ? 100 : 0);
      const pb = (soloTime.get(key(srcs[b])) || 0) + (key(srcs[b]) === last || avoid.includes(key(srcs[b])) ? 100 : 0);
      return pa - pb || key(srcs[a]).localeCompare(key(srcs[b]));
    });
    return sorted[0];
  };
  const solo = (srcs: Src[], t0: number, t1: number, push: number, avoid?: string[]): Shot => {
    const w = pick(srcs, avoid); const k = key(srcs[w]);
    soloTime.set(k, (soloTime.get(k) || 0) + (t1 - t0)); last = k;
    return { t0, t1, kind: 'solo', who: [w], push };
  };
  const D = CLIP_SECONDS;
  return lines.map((srcs, li) => {
    const n = srcs.length, all = srcs.map((_, i) => i);
    if (n === 0) return [{ t0: 0, t1: D, kind: 'grid', who: [] }];
    if (n === 1) return [{ t0: 0, t1: D, kind: 'solo', who: [0], push: li === LINES.length - 1 ? -.08 : .06 }];
    if (li === LINES.length - 1) return [{ t0: 0, t1: D, kind: 'grid', who: all, push: -.05 }];
    const c = cutAt(li, .5);
    const group: Shot = { t0: 0, t1: 0, kind: n === 2 ? 'duo' : 'grid', who: all };
    // 雙數句：先合唱再獨唱；單數句：先獨唱再合唱
    if (li % 2 === 0) return [{ ...group, t0: 0, t1: c }, solo(srcs, c, D, .07)];
    return [solo(srcs, 0, c, .07), { ...group, t0: c, t1: D }];
  });
}

/**
 * 以臉為中心裁切：視窗盡量填滿格子，臉的左右上下至少留一成；
 * 臉太大裁不下時改成縮小整個畫面放進去，背後墊模糊放大的同一支影片
 */
function drawFocus(x: CanvasRenderingContext2D, v: HTMLVideoElement, f: Face, dx: number, dy: number, dw: number, dh: number, zoom = 1) {
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return;
  const a = dw / dh;
  let cw = vw / a > vh ? vh * a : vw, ch = cw / a;
  cw /= zoom; ch /= zoom;
  const fw = f.w * vw, fh = f.h * vh;
  const needW = fw / .8, needH = fh / .8;
  const fits = needW <= cw && needH <= ch;
  x.save(); x.beginPath(); x.rect(dx, dy, dw, dh); x.clip();
  if (!fits) {
    // 背景：模糊放大
    const bs = Math.max(dw / vw, dh / vh) * 1.15;
    try { x.filter = 'blur(28px) brightness(.55)'; } catch { }
    x.drawImage(v, dx + (dw - vw * bs) / 2, dy + (dh - vh * bs) / 2, vw * bs, vh * bs);
    x.filter = 'none';
    // 前景：放大到臉剛好塞得下
    let ww = Math.min(vw, Math.max(cw, needW, needH * a)), hh = ww / a;
    if (hh > vh) { hh = vh; ww = Math.min(vw, hh * a); }
    const sx = Math.min(vw - ww, Math.max(0, f.cx * vw - ww / 2)), sy = Math.min(vh - hh, Math.max(0, f.cy * vh - hh * .45));
    const s = Math.min(dw / ww, dh / hh), ow = ww * s, oh = hh * s;
    x.drawImage(v, sx, sy, ww, hh, dx + (dw - ow) / 2, dy + (dh - oh) / 2, ow, oh);
  } else {
    // 臉稍微偏上（眼睛在上三分之一附近），但不能讓臉碰到邊
    let sx = f.cx * vw - cw / 2, sy = f.cy * vh - ch * .45;
    const fl = (f.cx - f.w / 2) * vw, fr = (f.cx + f.w / 2) * vw, ft = (f.cy - f.h / 2) * vh, fb = (f.cy + f.h / 2) * vh;
    const mx = cw * .1, my = ch * .1;
    sx = Math.min(sx, fl - mx); sx = Math.max(sx, fr + mx - cw);
    sy = Math.min(sy, ft - my); sy = Math.max(sy, fb + my - ch);
    sx = Math.min(vw - cw, Math.max(0, sx)); sy = Math.min(vh - ch, Math.max(0, sy));
    x.drawImage(v, sx, sy, cw, ch, dx, dy, dw, dh);
  }
  x.restore();
}

/** 整支影片完整放進格子（不裁），背後墊模糊放大的同一支影片 */
function drawContain(x: CanvasRenderingContext2D, v: HTMLVideoElement, dx: number, dy: number, dw: number, dh: number) {
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return;
  x.save(); x.beginPath(); x.rect(dx, dy, dw, dh); x.clip();
  const bs = Math.max(dw / vw, dh / vh) * 1.15;
  try { x.filter = 'blur(28px) brightness(.55)'; } catch { }
  x.drawImage(v, dx + (dw - vw * bs) / 2, dy + (dh - vh * bs) / 2, vw * bs, vh * bs);
  x.filter = 'none';
  const s = Math.min(dw / vw, dh / vh), ow = vw * s, oh = vh * s;
  x.drawImage(v, dx + (dw - ow) / 2, dy + (dh - oh) / 2, ow, oh);
  x.restore();
}

function gridRects(n: number) {
  // 直的畫面多疊幾排、少幾欄
  const cols = H > W ? (n <= 2 ? 1 : n <= 6 ? 2 : 3) : (n <= 1 ? 1 : n <= 4 ? 2 : 3), rows = Math.ceil(n / cols), g = 4, out: number[][] = [];
  const rh = (H - g * (rows - 1)) / rows;
  for (let r = 0; r < rows; r++) {
    const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols; // 最後一排撐滿，不留空格
    const cw = (W - g * (inRow - 1)) / inRow;
    for (let c = 0; c < inRow; c++) out.push([c * (cw + g), r * (rh + g), cw, rh]);
  }
  return out;
}

type Detector = { detect: (img: HTMLCanvasElement) => { detections: { boundingBox?: { originX: number; originY: number; width: number; height: number } }[] } };
let detectorP: Promise<Detector | null> | null = null;
/** 人臉偵測（MediaPipe，模型與 wasm 都放在自己網站上），載不到就回 null，改用預設位置 */
function getDetector() {
  if (!detectorP) detectorP = (async () => {
    try {
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const fs = await FilesetResolver.forVisionTasks('/mediapipe');
      return await FaceDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: '/models/face.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: .45 }) as unknown as Detector;
    } catch (e) { console.warn('face detector', e); return null; }
  })();
  return detectorP;
}

async function seekTo(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < .02 && v.readyState >= 2) return;
  await new Promise<void>(res => { const done = () => res(); v.addEventListener('seeked', done, { once: true }); setTimeout(done, 1500); v.currentTime = t; });
}

/** 在開口後 0.4、1.4、2.4 秒各取一格找臉，取聯集，人在 3 秒內晃動也不會被切到 */
async function findFace(det: Detector | null, v: HTMLVideoElement, start: number): Promise<Face> {
  if (!det || !v.videoWidth) return DEFAULT_FACE;
  const c = document.createElement('canvas'), s = Math.min(1, 480 / v.videoWidth);
  c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
  const x = c.getContext('2d')!;
  let l = 1, r = 0, t = 1, b = 0, hit = 0;
  for (const dt of [.4, 1.4, 2.4]) {
    await seekTo(v, Math.min(start + dt, Math.max(0, (v.duration || 3) - .05)));
    x.drawImage(v, 0, 0, c.width, c.height);
    try {
      const boxes = det.detect(c).detections.map(d => d.boundingBox).filter(Boolean) as { originX: number; originY: number; width: number; height: number }[];
      if (!boxes.length) continue;
      const bb = boxes.sort((p, q) => q.width * q.height - p.width * p.height)[0];
      // 偵測框只到額頭，往上補頭髮、往下補下巴
      l = Math.min(l, bb.originX / c.width - .03); r = Math.max(r, (bb.originX + bb.width) / c.width + .03);
      t = Math.min(t, (bb.originY - bb.height * .45) / c.height); b = Math.max(b, (bb.originY + bb.height * 1.1) / c.height);
      hit++;
    } catch { }
  }
  if (!hit) return DEFAULT_FACE;
  l = Math.max(0, l); r = Math.min(1, r); t = Math.max(0, t); b = Math.min(1, b);
  return { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
}

export default function FilmPlayer({ clips, admin, hasFilm }: { clips: FilmClip[]; admin?: boolean; hasFilm?: boolean }) {
  const { ask, node: confirmNode } = useConfirm();
  const byLine = useMemo(() => LINES.map((_, i) => clips.filter(c => c.line_no === i + 1)), [clips]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const ac = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const stopFn = useRef<(() => void) | null>(null);
  const cache = useRef<Record<string, { buf: AudioBuffer | null; start: number; rms: number; voiced: boolean; face?: Face }>>({});
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'recording' | 'uploading'>('idle');
  const [msg, setMsg] = useState('');
  const [film, setFilm] = useState<string | null>(null);
  // 後台從別處清掉成片時，這裡也跟著拿掉
  useEffect(() => { if (admin && hasFilm === false) { setFilm(null); setRaw(null); setFilmLook(null); } }, [admin, hasFilm]);
  const [lineNow, setLineNow] = useState(-1);
  const [fontId, setFontId] = useState<string>(FILM_FONTS[0].id);
  const fontRef = useRef<FilmFont>(FILM_FONTS[0]);
  const [ratioId, setRatioId] = useState<string>(RATIOS[0].id);
  /** 目前剪好的不調色版用的字體與比例，跟現在選的不同就提醒要重新剪 */
  const [rawMeta, setRawMeta] = useState<string | null>(null);
  const [lookId, setLookId] = useState<string>('clean');
  /** 不調色的完整影片（試濾鏡用）與目前正式那支用的濾鏡 */
  const [raw, setRaw] = useState<string | null>(null);
  const [filmLook, setFilmLook] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const lastLine = useRef(-1);
  const lastTick = useRef(-1);

  useEffect(() => {
    if (!document.querySelector('link[data-film-fonts]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = EXTRA_FONTS; l.dataset.filmFonts = '1'; document.head.appendChild(l); }
    if (admin) fetch('/api/admin/film').then(r => r.json()).then(j => { if (j.url) setFilm(j.url); if (j.raw) setRaw(j.raw); if (j.rawMeta) setRawMeta(j.rawMeta); if (j.font) pickFont(j.font, false); if (j.ratio) pickRatio(j.ratio, false); if (j.look) { pickLook(j.look, false); setFilmLook(j.url ? j.look : null); } }).catch(() => { });
    return () => { stopFn.current?.(); ac.current?.close().catch(() => { }); };
  }, [admin]);

  useEffect(() => { document.fonts?.load(ff(fontRef.current, 80)).finally(drawStill); }, [fontId]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickRatio(id: string, save = true) {
    const r = ratioOf(id); W = r.w; H = r.h; setRatioId(r.id);
    const c = canvas.current; if (c) { c.width = W; c.height = H; }
    requestAnimationFrame(() => drawStill());
    if (save && admin) fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ratio: r.id }) }).catch(() => { });
  }
  function pickFont(id: string, save = true) {
    const f = fontOf(id); fontRef.current = f; setFontId(f.id);
    if (save && admin) fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ font: f.id }) }).catch(() => { });
  }

  function pickLook(id: string, save = true) {
    const l = lookOf(id); setLookId(l.id);
    if (save && admin) fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ look: l.id }) }).catch(() => { });
  }

  function sans() { return getComputedStyle(document.documentElement).getPropertyValue('--en').trim() || 'system-ui'; }
  function spacing(x: CanvasRenderingContext2D, px: number) { if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; }

  /** 結尾卡：Merry X'mas ＋ 片名（片名只在這裡出現） */
  function drawEnd(x: CanvasRenderingContext2D, a: number, glow: number) {
    x.save(); x.globalAlpha = a; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = CREAM; x.font = ff(fontRef.current, 132);
    const fit = Math.min(1, (W - 100) / x.measureText("Merry X’mas").width); // 直的畫面字縮小放得下
    if (fit < 1) x.font = ff(fontRef.current, 132 * fit);
    x.fillText("Merry X’mas", W / 2, H / 2 + 10);
    const f = sans();
    x.font = `300 26px ${f}`; spacing(x, 3);
    const w1 = x.measureText('30 is the ').width;
    x.font = `italic 400 30px 'Instrument Serif', serif`; const w2 = x.measureText('NEW 20').width;
    const left = W / 2 - (w1 + w2) / 2, y = H / 2 + 92;
    x.textAlign = 'left'; x.fillStyle = 'rgba(251,239,223,.75)'; x.font = `300 26px ${f}`; x.fillText('30 is the ', left, y);
    x.font = `italic 400 30px 'Instrument Serif', serif`; spacing(x, 1);
    x.shadowColor = `rgba(255,255,255,${.3 + glow * .4})`; x.shadowBlur = 14 + glow * 14; x.fillStyle = '#fff';
    x.fillText('NEW 20', left + w1, y); x.shadowBlur = 0;
    x.textAlign = 'center'; x.font = `400 15px ${f}`; spacing(x, 6); x.fillStyle = 'rgba(251,239,223,.45)';
    x.fillText('2026.12.25', W / 2, y + 48);
    x.restore();
  }

  function drawCast(x: CanvasRenderingContext2D, a: number, names: string[]) {
    x.save(); x.globalAlpha = a; x.textAlign = 'center'; const f = sans();
    x.font = `400 16px ${f}`; spacing(x, 8); x.fillStyle = 'rgba(251,239,223,.5)';
    const per = H > W ? 2 : 3; const rows: string[][] = []; names.forEach((n, i) => { (rows[Math.floor(i / per)] ||= []).push(n); });
    const top = H / 2 - (rows.length * 64) / 2;
    x.fillText('STARRING', W / 2, top - 30);
    x.font = ff(fontRef.current, 46); spacing(x, 1); x.fillStyle = CREAM;
    rows.forEach((r, i) => x.fillText(r.join('     '), W / 2, top + 40 + i * 64));
    x.restore();
  }

  function bg(x: CanvasRenderingContext2D) {
    const g = x.createRadialGradient(W / 2, H * .45, 40, W / 2, H / 2, W * .75);
    g.addColorStop(0, '#3a0c16'); g.addColorStop(1, '#0b0708'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  }

  function drawStill() {
    const x = canvas.current?.getContext('2d'); if (!x) return;
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H); drawEnd(x, 1, .3);
  }

  async function prepare(): Promise<LinePlan[] | null> {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ac.current) ac.current = new AC();
    const a = ac.current; await a.resume().catch(() => { });
    await Promise.all([
      document.fonts?.load(ff(fontRef.current, 80)),
      document.fonts?.load(`italic 30px 'Instrument Serif'`), document.fonts?.load(`300 26px ${sans()}`),
    ].map(p => p?.catch(() => { })));
    const detP = getDetector();
    await Promise.all(clips.filter(c => !(c.url in cache.current)).map(async c => {
      try {
        const ab = await (await fetch(c.url)).arrayBuffer();
        const buf = await new Promise<AudioBuffer>((res, rej) => a.decodeAudioData(ab, res, rej));
        cache.current[c.url] = { buf, ...analyse(buf, c.offset || 0) };
      } catch { cache.current[c.url] = { buf: null, start: (c.offset || 0) / 1000, rms: .05, voiced: true }; }
    }));
    const box = holder.current!; box.replaceChildren();
    const mk = (c: FilmClip) => {
      const v = document.createElement('video');
      v.src = c.url; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
      v.setAttribute('playsinline', ''); box.appendChild(v); return v;
    };
    const lines: { srcs: Src[]; borrowed: boolean }[] = LINES.map((_, li) => {
      let list = byLine[li], borrowed = false;
      if (!list.length) { // 借同一段歌詞別天的畫面與聲音
        const same = LINES.map((l, j) => j).filter(j => j !== li && LINES[j].text === LINES[li].text && byLine[j].length);
        if (same.length) { list = byLine[same.sort((p, q) => Math.abs(p - li) - Math.abs(q - li))[0]]; borrowed = true; }
      }
      const voiced = list.filter(c => cache.current[c.url]?.voiced !== false);
      const use = voiced.length ? voiced : list;
      const srcs: Src[] = use.slice(0, 9).map(c => {
        const k = cache.current[c.url];
        return { clip: c, v: mk(c), buf: k?.buf ?? null, start: k?.start ?? 0, voiced: !!k?.voiced, face: k?.face || DEFAULT_FACE, gain: Math.min(6, Math.max(.4, .1 / Math.max(k?.rms ?? .05, 1e-4))) };
      });
      // 借來的那句換個順序，畫面排列跟原句不一樣
      if (borrowed) srcs.reverse();
      return { srcs, borrowed };
    });
    const all = lines.flatMap(p => p.srcs);
    await Promise.all(all.map(s => new Promise<void>(res => {
      if (s.v.readyState >= 2) return res();
      const done = () => res(); s.v.addEventListener('loadeddata', done, { once: true }); s.v.addEventListener('error', done, { once: true }); setTimeout(done, 6000);
    })));
    // 找臉（同一支影片只找一次）
    const det = await detP;
    await Promise.all(all.map(async s => {
      const k = cache.current[s.clip.url];
      if (k?.face) { s.face = k.face; return; }
      s.face = await findFace(det, s.v, s.start);
      if (k) k.face = s.face;
    }));
    const shots = planAll(lines.map(l => l.srcs));
    return lines.map((l, li) => ({ ...l, shots: shots[li] }));
  }

  /** 純人聲：拉平音量、輕壓縮、一點點空間感；獨唱時那個人往前 */
  function buildAudio(a: AudioContext, plans: LinePlan[], T0: number, out: AudioNode) {
    const conv = a.createConvolver(), len = Math.floor(a.sampleRate * 1.6), ir = a.createBuffer(2, len, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
    conv.buffer = ir;
    const comp = a.createDynamicsCompressor();
    comp.threshold.value = -22; comp.knee.value = 10; comp.ratio.value = 3.5; comp.attack.value = .006; comp.release.value = .22;
    const dry = a.createGain(), wet = a.createGain(); wet.gain.value = .13;
    dry.connect(comp); dry.connect(conv); conv.connect(wet).connect(comp);
    comp.connect(out);
    const nodes: AudioScheduledSourceNode[] = [];
    plans.forEach((p, li) => {
      const at = T0 + lineAt(li);
      const voices = p.srcs.filter(s => s.buf);
      const norm = 1 / Math.sqrt(Math.max(1, voices.length));
      p.srcs.forEach((s, idx) => {
        if (!s.buf) return;
        const src = a.createBufferSource(), g = a.createGain(), base = s.gain * norm;
        src.buffer = s.buf;
        g.gain.setValueAtTime(0, at - .02);
        p.shots.forEach(sh => {
          const solo = sh.kind === 'solo' && voices.length > 1;
          const k = solo ? (sh.who.includes(idx) ? 1.35 : .45) : 1;
          g.gain.setTargetAtTime(base * k, at + Math.max(0, sh.t0 - .02), .025);
        });
        // 句尾留一點尾音再收，句與句之間不會斷得太硬
        const tail = li === LINES.length - 1 ? .5 : .14;
        g.gain.setTargetAtTime(0, at + CLIP_SECONDS - .06, tail / 3);
        src.connect(g).connect(dry); src.start(at, s.start, CLIP_SECONDS + tail + .1); nodes.push(src);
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
    const master = a.createGain(); master.gain.value = .95; master.connect(a.destination);
    let rec: MediaRecorder | null = null; const chunks: Blob[] = []; let mime = '';
    // 先把第一句的影片定位好，第一幀就是畫面
    await Promise.all(plans[0].srcs.map(s => seekTo(s.v, s.start)));
    if (record) {
      const dest = a.createMediaStreamDestination(); master.connect(dest);
      const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
      rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 8_000_000 });
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.start(500);
    }
    const T0 = a.currentTime + LEAD;
    const stopAudio = buildAudio(a, plans, T0, master);
    const names = Array.from(new Set(clips.map(c => c.name)));
    const started = new Set<number>(), seeked = new Set<number>([0]);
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
      const t = Math.max(0, a.currentTime - T0);
      if (t >= TOTAL) return finish(true);
      if (Math.floor(t * 4) !== Math.floor(lastTick.current * 4)) { lastTick.current = t; setElapsed(t); }
      const li = Math.min(LINES.length - 1, Math.floor(t / CLIP_SECONDS));
      plans.forEach((p, j) => {
        const lt = a.currentTime - T0 - lineAt(j);
        if (lt > -.8 && !seeked.has(j)) { seeked.add(j); p.srcs.forEach(s => { s.v.currentTime = s.start; }); }
        if (lt >= -.03 && !started.has(j)) { started.add(j); p.srcs.forEach(s => s.v.play().catch(() => { })); }
        if (lt > CLIP_SECONDS + .1 && started.has(j)) p.srcs.forEach(s => { if (!s.v.paused) s.v.pause(); });
      });
      if (t < SING) {
        if (li !== lastLine.current) { lastLine.current = li; setLineNow(li); }
        const p = plans[li], lt = t - lineAt(li);
        p.srcs.forEach(s => { const want = s.start + lt; if (Math.abs(s.v.currentTime - want) > .15 && !s.v.seeking) s.v.currentTime = want; });
        const sh = p.shots.find(s => lt >= s.t0 && lt < s.t1) || p.shots[p.shots.length - 1];
        const prog = (lt - sh.t0) / Math.max(.01, sh.t1 - sh.t0);
        const zoom = sh.push ? (sh.push > 0 ? 1 + sh.push * prog : 1 - sh.push * (1 - prog)) : 1;
        x.fillStyle = '#0b0708'; x.fillRect(0, 0, W, H);
        if (!p.srcs.length) bg(x);
        else if (sh.kind === 'solo' && H > W) {
          // 直的畫面不放單人滿版（素材是 4:3，滿版會裁太多）：跟下一位上下對分；這句只有一個人就完整放進去
          const n = p.srcs.length, a = sh.who[0];
          if (n > 1) [a, (a + 1) % n].forEach((w, k) => drawFocus(x, p.srcs[w].v, p.srcs[w].face, 0, k * (H / 2 + 2), W, H / 2 - 2, zoom));
          else drawContain(x, p.srcs[a].v, 0, 0, W, H);
        }
        else if (sh.kind === 'solo') { const s = p.srcs[sh.who[0]]; drawFocus(x, s.v, s.face, 0, 0, W, H, zoom); }
        else if (sh.kind === 'duo') sh.who.forEach((w, k) => H > W
          ? drawFocus(x, p.srcs[w].v, p.srcs[w].face, 0, k * (H / 2 + 2), W, H / 2 - 2, zoom) // 直的：上下兩格
          : drawFocus(x, p.srcs[w].v, p.srcs[w].face, k * (W / 2 + 2), 0, W / 2 - 2, H, zoom));
        else gridRects(sh.who.length).forEach((r, k) => { const s = p.srcs[sh.who[k]]; drawFocus(x, s.v, s.face, r[0], r[1], r[2], r[3], zoom); });
        drawAnchors(x, li);
        drawLyric(x, li, lt, !p.srcs.length);
        vignette(x);
      } else if (t < SING + CAST) {
        const ct = t - SING;
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        drawCast(x, Math.min(1, ct / .2) * Math.min(1, (CAST - ct) / .2), names);
      } else if (t < SING + CAST + BLACK) {
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
      } else {
        const et = t - SING - CAST - BLACK;
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        drawEnd(x, Math.min(1, et / .8) * Math.min(1, (END - et) / .5), .5 + .5 * Math.sin(et * 1.3));
      }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }

  function vignette(x: CanvasRenderingContext2D) {
    const vg = x.createRadialGradient(W / 2, H / 2, H * .45, W / 2, H / 2, W * .72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.34)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
  }

  /** 固定錨點：左上日期，右上句數。字位整支不動（不顯示名字，方便發 IG） */
  function drawAnchors(x: CanvasRenderingContext2D, li: number) {
    const f = sans();
    x.save();
    const g = x.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, 'rgba(11,7,8,.45)'); g.addColorStop(1, 'rgba(11,7,8,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, 150);
    x.font = `400 17px ${f}`; spacing(x, 4); x.fillStyle = 'rgba(251,239,223,.72)'; x.textBaseline = 'alphabetic';
    x.textAlign = 'left'; x.fillText('( 2026.12.25 )*', 44, 62);
    x.textAlign = 'right'; x.fillText(`${String(li + 1).padStart(2, '0')} / ${String(LINES.length).padStart(2, '0')}`, W - 44, 62);
    x.restore();
  }

  function drawLyric(x: CanvasRenderingContext2D, li: number, lt: number, card: boolean) {
    const tl = timeline(LINES[li], CLIP_SECONDS), words = LINES[li].words;
    let cur = -1; tl.forEach(n => { if (lt >= n.start - .05) cur = n.word; });
    const size = card ? 76 : 50;
    x.save(); x.font = ff(fontRef.current, size); x.textBaseline = 'alphabetic';
    const y = card ? H / 2 + 24 : H * .83;
    if (!card) { const g = x.createLinearGradient(0, H * .6, 0, H); g.addColorStop(0, 'rgba(11,7,8,0)'); g.addColorStop(1, 'rgba(11,7,8,.7)'); x.fillStyle = g; x.fillRect(0, H * .6, W, H * .4); }
    const space = x.measureText(' ').width, ws = words.map(w => x.measureText(w).width);
    const total = ws.reduce((a, b) => a + b, 0) + space * (words.length - 1);
    const scale = Math.min(1, (W - 160) / total); x.font = ff(fontRef.current, size * scale);
    let px = W / 2 - total * scale / 2;
    words.forEach((w, i) => { x.fillStyle = i === cur ? CANDLE : i < cur ? CREAM : 'rgba(251,239,223,.4)'; x.fillText(w, px, y); px += (ws[i] + space) * scale; });
    x.restore();
  }

  async function upload(blob: Blob) {
    setState('uploading');
    try {
      const r1 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mime: blob.type, raw: true }) });
      const j1 = await r1.json(); if (!r1.ok) throw new Error(j1.error);
      const up = await fetch(j1.uploadUrl, { method: 'PUT', headers: { 'Content-Type': j1.contentType, 'x-upsert': 'true' }, body: blob });
      if (!up.ok) throw new Error('上傳失敗');
      const r2 = await fetch('/api/admin/film', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: j1.path, raw: true, meta: `${fontRef.current.id}|${W > H ? '16x9' : '9x16'}` }) });
      const j2 = await r2.json(); if (!r2.ok) throw new Error(j2.error);
      setRaw(j2.url); setRawMeta(`${fontRef.current.id}|${W > H ? '16x9' : '9x16'}`); setMsg('剪好了。下面可以即時切換濾鏡比較，選好再存成完整影片');
    } catch (e) { setMsg(e instanceof Error ? e.message : '存檔失敗'); }
    setState('idle'); drawStill();
  }

  const busy = state !== 'idle';
  const rendering = state === 'loading' || state === 'recording' || state === 'playing';
  return (
    <>{confirmNode}
    <div>
      <style>{FP_CSS}</style>
      {admin && <div className="fp-step"><b>1</b>選字體和比例，剪一支不調色的完整影片</div>}
      {admin && (
        <div className="fp-row">
          <span className="fp-lab">字體</span>
          {FILM_FONTS.map(f => (
            <button key={f.id} className={`fp-chip${fontId === f.id ? ' on' : ''}`} disabled={busy} onClick={() => pickFont(f.id)}
              style={{ fontFamily: f.family, fontStyle: f.style, fontWeight: f.weight }}>{f.label}</button>
          ))}
        </div>
      )}
      {admin && (
        <div className="fp-row">
          <span className="fp-lab">比例</span>
          {RATIOS.map(r => <button key={r.id} className={`fp-chip${ratioId === r.id ? ' on' : ''}`} disabled={busy} onClick={() => pickRatio(r.id)}>{r.label}</button>)}
        </div>
      )}
      {/* 剪輯中或還沒剪過：顯示剪輯畫面 */}
      <div style={{ position: 'relative', aspectRatio: `${W} / ${H}`, width: H > W ? `min(100%, calc(70vh * ${W / H}))` : '100%', margin: '0 auto', background: '#000', overflow: 'hidden', borderRadius: 4, display: !admin || rendering || !raw ? 'block' : 'none' }}>
        <canvas ref={canvas} width={W} height={H} style={{ width: '100%', height: '100%', display: 'block' }} />
        <div ref={holder} style={{ position: 'absolute', width: 2, height: 2, opacity: 0, pointerEvents: 'none', overflow: 'hidden' }} />
        {rendering && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(251,239,223,.15)' }}>
            <i style={{ display: 'block', height: '100%', width: `${Math.min(100, elapsed / TOTAL * 100)}%`, background: '#e9e4dc' }} />
          </div>
        )}
      </div>
      <div className="fp-row" style={{ marginTop: 10 }}>
        {admin && (state === 'recording' || state === 'loading'
          ? <button className="fp-chip" onClick={() => stopFn.current?.()}>取消</button>
          : raw
            ? <button className="fp-redo" disabled={busy} onClick={async () => { if (await ask({ title: '重新剪一次？', body: `會用目前選的字體和比例重剪，取代現在這支不調色的版本，大約 ${Math.round(TOTAL)} 秒，剪的時候請停在這頁。已經存好、大家看到的完整影片不受影響。`, ok: '重新剪' })) run(true); }}>
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden><path d="M11.5 4.5A5 5 0 1 0 12 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /><path d="M12 1.8v2.9H9.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                {state === 'uploading' ? '存檔中' : '重新剪'}</button>
            : <button className="fp-cta" onClick={() => run(true)} disabled={busy}>{state === 'uploading' ? '存檔中' : '產生完整影片'}</button>)}
        {!admin && <button className="fp-chip" onClick={() => busy ? stopFn.current?.() : run(false)}>{busy ? '停止' : '播放'}</button>}
        <span className="fnt">{state === 'loading' ? '準備素材與找臉中' : rendering ? `剪輯中 ${Math.floor(elapsed)} / ${Math.round(TOTAL)} 秒，請停在這頁` : `${clips.length} 段素材，約 ${Math.round(TOTAL)} 秒`}</span>
      </div>
      {admin && raw && !rendering && rawMeta && rawMeta !== `${fontId}|${ratioId}` && <p className="fp-stale">字體或比例跟剪好的那支不同，按「重新剪」才會套用</p>}
      {admin && raw && !rendering && (<>
        <div className="fp-step" style={{ marginTop: 22 }}><b>2</b>切換濾鏡比較，選好存成完整影片</div>
        <FilmGrader total={TOTAL} raw={raw} look={lookId} onLook={id => pickLook(id)} busy={busy} onSaved={(url, l) => { setFilm(url); setFilmLook(l); }} />
      </>)}
      {admin && film && !rendering && (<>
        <div className="fp-step" style={{ marginTop: 22 }}><b>3</b>大家看到的完整影片{filmLook ? `・${lookOf(filmLook).label}` : ''}</div>
        <VideoPlayer src={film} />
        <div className="fp-row" style={{ marginTop: 10 }}>
          {!busy && <button className="fp-chip" onClick={async () => { if (!(await ask({ title: '刪除完整影片？', body: '剪好的影片（含試濾鏡用的那支）都會刪掉，大家錄的素材都還在，之後可以重新產生。', ok: '刪除' }))) return; await fetch('/api/admin/film', { method: 'DELETE' }); setFilm(null); setRaw(null); setFilmLook(null); setMsg('完整影片已刪除'); }}>刪除成片</button>}
        </div>
      </>)}
      {msg && <p className="fnt" style={{ margin: '8px 0 0' }}>{msg}</p>}
    </div>
    </>
  );
}
