import { LINES, timeline } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';

/**
 * 合唱成片的剪輯與畫面。這裡只管「某一秒該畫什麼」，解碼、聲音、輸出在 lib/filmRender.ts。
 * 畫面分成影片區和字幕帶：日期、句數、歌詞都放在黑色的帶子上，不壓在臉上。
 */

/** 標題、歌詞、名單用的字體，主辦在後台 Film 區選 */
export const FILM_FONTS = [
  { id: 'bodoni', label: 'Bodoni', family: `'Bodoni Moda', 'Instrument Serif', serif`, style: 'italic', weight: 400, size: 1 },
  { id: 'helvetica', label: 'Helvetica', family: `'Helvetica Neue', Helvetica, 'Inter Tight', Arial, sans-serif`, style: 'normal', weight: 300, size: .9 },
  { id: 'limelight', label: 'Limelight', family: `'Limelight', serif`, style: 'normal', weight: 400, size: .82 },
  { id: 'poiret', label: 'Poiret One', family: `'Poiret One', sans-serif`, style: 'normal', weight: 400, size: .95 },
  { id: 'italiana', label: 'Italiana', family: `'Italiana', serif`, style: 'normal', weight: 400, size: .95 },
] as const;
export type FilmFont = typeof FILM_FONTS[number];
export const fontOf = (id?: string | null): FilmFont => FILM_FONTS.find(f => f.id === id) || FILM_FONTS[0];
export const ff = (f: FilmFont, px: number) => `${f.style} ${f.weight} ${Math.round(px * f.size)}px ${f.family}`;

const CANDLE = '#F2C98A', CREAM = '#fbefdf';

/** 成片比例。w、h 是排版用的座標，實際輸出乘上 SCALE（1920x1080 或 1080x1920） */
export const RATIOS = [{ id: '16x9', label: '16:9 橫', w: 1280, h: 720 }, { id: '9x16', label: '9:16 直', w: 720, h: 1280 }] as const;
export type Ratio = typeof RATIOS[number];
export const ratioOf = (id?: string | null): Ratio => RATIOS.find(r => r.id === id) || RATIOS[0];
export const SCALE = 1.5;
export const FPS = 30;

/** 版型：同一批素材的四種剪法 */
export const CUTS = [
  { id: 'grid', label: '合唱交替', note: '大家一起唱和單人特寫輪流，每句切一刀' },
  { id: 'stack', label: '逐格點亮', note: '格子跟著每個字一格一格亮起來，聲音也一個一個加入' },
  { id: 'beat', label: '卡點快剪', note: '每個字換一張臉，句尾全員到齊' },
  { id: 'cinema', label: '電影框', note: '一次一個人，畫面留黑邊，用疊化慢慢換' },
] as const;
export type CutId = typeof CUTS[number]['id'];

export const SING = LINES.length * CLIP_SECONDS;
/** 謝幕名單 1 秒，黑畫面 0.4 秒，片尾 3.2 秒 */
const CAST = 1, BLACK = .4, END = 3.2;
export const TOTAL = SING + CAST + BLACK + END;
export const lineAt = (i: number) => i * CLIP_SECONDS;
const LAST = LINES.length - 1;

export type Face = { cx: number; cy: number; w: number; h: number };
export const DEFAULT_FACE: Face = { cx: .5, cy: .42, w: .34, h: .5 };
/** 剪輯需要知道的素材資訊 */
export type Voice = { name: string; voiced: boolean };
export type Shot = { t0: number; t1: number; who: number[]; push?: number };
type Frame = { img: HTMLCanvasElement | OffscreenCanvas; face: Face } | null;

/** 找開口：10ms 一格算能量，取背景噪音以上明顯變大的第一個點 */
export function analyse(buf: AudioBuffer, offsetMs: number) {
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

/** 這句每個字開始的時間 */
function wordStarts(li: number) {
  const tl = timeline(LINES[li], CLIP_SECONDS);
  return tl.filter((n, i) => i === 0 || n.word !== tl[i - 1].word).map(n => n.start);
}

/** 排鏡頭：每種版型每一句要拍誰、從幾秒到幾秒。切點都落在字的開頭 */
export function planCut(cut: CutId, lines: Voice[][]): Shot[][] {
  const D = CLIP_SECONDS;
  const soloTime = new Map<string, number>();
  let last = '';
  /** 單人鏡頭挑累積秒數最少的人，避免連續同一人 */
  const solo = (srcs: Voice[], t0: number, t1: number, push: number): Shot => {
    const singing = srcs.map((_, i) => i).filter(i => srcs[i].voiced);
    const cost = (i: number) => (soloTime.get(srcs[i].name) || 0) + (srcs[i].name === last ? 100 : 0);
    const w = (singing.length ? singing : srcs.map((_, i) => i)).sort((a, b) => cost(a) - cost(b) || srcs[a].name.localeCompare(srcs[b].name))[0];
    last = srcs[w].name; soloTime.set(last, (soloTime.get(last) || 0) + t1 - t0);
    return { t0, t1, who: [w], push };
  };
  return lines.map((srcs, li) => {
    const n = srcs.length, all = srcs.map((_, i) => i);
    if (n <= 1) return [{ t0: 0, t1: D, who: all, push: n && li !== LAST ? .06 : 0 }];
    if (li === LAST) return [{ t0: 0, t1: D, who: all, push: -.05 }];
    const starts = wordStarts(li), mid = starts.reduce((b, t) => Math.abs(t - D / 2) < Math.abs(b - D / 2) ? t : b, D);
    if (cut === 'cinema') return [solo(srcs, 0, mid, .05), solo(srcs, mid, D, .05)];
    if (cut === 'stack') {
      // 每句換一個起點，亮的順序不重複；人比字多時一次亮兩格
      const order = all.map(i => (i + li * 2) % n), step = Math.ceil(n / starts.length);
      return starts.map((t0, i) => ({ t0, t1: starts[i + 1] ?? D, who: order.slice(0, Math.min(n, (i + 1) * step)) }));
    }
    if (cut === 'beat') {
      // 太短的字併進前一刀，最後一個字留給全員
      const cuts = starts.reduce<number[]>((a, t) => !a.length || t - a[a.length - 1] >= .35 ? [...a, t] : a, []);
      return cuts.map((t0, i) => i === cuts.length - 1 ? { t0, t1: D, who: all, push: -.06 } : solo(srcs, t0, cuts[i + 1], .04));
    }
    return li % 2 === 0 ? [{ t0: 0, t1: mid, who: all }, solo(srcs, mid, D, .07)] : [solo(srcs, 0, mid, .07), { t0: mid, t1: D, who: all }];
  });
}

/** 某個人在某個鏡頭裡的音量：獨唱的人往前，逐格點亮還沒亮的人不出聲 */
export function voiceLevel(cut: CutId, sh: Shot, idx: number, n: number) {
  const on = sh.who.includes(idx);
  if (cut === 'stack') return on ? Math.sqrt(n / sh.who.length) : 0;
  if (cut === 'beat' || n < 2 || sh.who.length > 1) return 1;
  return on ? 1.35 : .45;
}

type Ctx = CanvasRenderingContext2D;
type Rect = [number, number, number, number];
/** 影片區：直的上下留帶子，橫的只留下面 */
const areaOf = (r: Ratio): Rect => r.h > r.w ? [0, 112, r.w, 928] : [0, 0, r.w, 624];

let tiny: HTMLCanvasElement | null = null;
/** 模糊底：縮到很小再放大，比 filter 快，Safari 也能用 */
function drawBlur(x: Ctx, v: HTMLCanvasElement | OffscreenCanvas, dx: number, dy: number, dw: number, dh: number) {
  tiny ||= document.createElement('canvas'); tiny.width = 24; tiny.height = 18;
  const t = tiny.getContext('2d')!; t.imageSmoothingQuality = 'high'; t.drawImage(v, 0, 0, 24, 18);
  const s = Math.max(dw / v.width, dh / v.height) * 1.15, w = v.width * s, h = v.height * s;
  x.imageSmoothingQuality = 'high';
  x.drawImage(tiny, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
  x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(dx, dy, dw, dh);
}

/**
 * 以臉為中心裁切：視窗盡量填滿格子，臉的左右上下至少留一成；
 * 臉太大裁不下時改成縮小整個畫面放進去，背後墊模糊放大的同一支影片
 */
function drawFocus(x: Ctx, v: HTMLCanvasElement | OffscreenCanvas, f: Face, dx: number, dy: number, dw: number, dh: number, zoom = 1) {
  const vw = v.width, vh = v.height; if (!vw || !vh) return;
  const a = dw / dh;
  let cw = vw / a > vh ? vh * a : vw, ch = cw / a;
  cw /= zoom; ch /= zoom;
  const fw = f.w * vw, fh = f.h * vh;
  const needW = fw / .8, needH = fh / .8;
  const fits = needW <= cw && needH <= ch;
  x.save(); x.beginPath(); x.rect(dx, dy, dw, dh); x.clip();
  if (!fits) {
    drawBlur(x, v, dx, dy, dw, dh);
    // 前景：放大到臉剛好塞得下
    let ww = Math.min(vw, Math.max(cw, needW)), hh = Math.min(vh, Math.max(ch, needH));
    ww = Math.min(vw, Math.max(ww, hh * a)); hh = Math.min(vh, Math.max(hh, ww / a));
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

/** 整支影片完整放進格子（不裁），背後墊模糊放大的同一支影片。現場大合照用這個，才不會切到旁邊的人 */
function drawContain(x: Ctx, v: HTMLCanvasElement | OffscreenCanvas, dx: number, dy: number, dw: number, dh: number) {
  x.save(); x.beginPath(); x.rect(dx, dy, dw, dh); x.clip();
  drawBlur(x, v, dx, dy, dw, dh);
  const s = Math.min(dw / v.width, dh / v.height), w = v.width * s, h = v.height * s;
  x.drawImage(v, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
  x.restore();
}

function gridRects(n: number, [ax, ay, aw, ah]: Rect): Rect[] {
  // 直的畫面多疊幾排、少幾欄
  const cols = ah > aw ? (n <= 2 ? 1 : n <= 6 ? 2 : 3) : (n <= 1 ? 1 : n <= 4 ? 2 : 3), rows = Math.ceil(n / cols), g = 4, out: Rect[] = [];
  const rh = (ah - g * (rows - 1)) / rows;
  for (let r = 0; r < rows; r++) {
    const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols; // 最後一排撐滿，不留空格
    const cw = (aw - g * (inRow - 1)) / inRow;
    for (let c = 0; c < inRow; c++) out.push([ax + c * (cw + g), ay + r * (rh + g), cw, rh]);
  }
  return out;
}

function sans() { return getComputedStyle(document.documentElement).getPropertyValue('--en').trim() || 'system-ui'; }
function spacing(x: Ctx, px: number) { if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; }

/** 開剪前要載好的字體，沒載好 canvas 會畫成預設字 */
export const loadFilmFonts = (f: FilmFont) => Promise.all([ff(f, 80), `italic 30px 'Instrument Serif'`, `300 26px ${sans()}`].map(s => document.fonts.load(s).catch(() => { })));

function drawShot(x: Ctx, cut: CutId, R: Ratio, li: number, sh: Shot, lt: number, frames: Frame[]) {
  const prog = (lt - sh.t0) / Math.max(.01, sh.t1 - sh.t0), p = sh.push || 0;
  const zoom = p > 0 ? 1 + p * prog : 1 - p * (1 - prog);
  let area = areaOf(R);
  if (cut === 'cinema') { const [ax, ay, aw, ah] = area; area = R.h > R.w ? [40, ay + 64, aw - 80, ah - 128] : [ax + (aw - 740) / 2, ay + 44, 740, ah - 69]; }
  const cell = (i: number, r: Rect) => { const f = frames[i]; if (f) drawFocus(x, f.img, f.face, ...r, zoom); };
  if (frames.length === 1 && li === LAST) { const f = frames[0]; if (f) drawContain(x, f.img, ...area); }
  else if (cut === 'stack') gridRects(frames.length, area).forEach((r, i) => { if (sh.who.includes(i)) cell(i, r); else { x.fillStyle = '#1c0d10'; x.fillRect(...r); } });
  else gridRects(sh.who.length, area).forEach((r, k) => cell(sh.who[k], r));
}

export type DrawOpts = { cut: CutId; ratio: Ratio; font: FilmFont; names: string[]; shots: Shot[][] };

/** 畫第 t 秒。frames 是這一句每個人目前那一格 */
export function drawFilm(x: Ctx, t: number, frames: Frame[], o: DrawOpts) {
  const { ratio: R, font } = o, W = R.w, H = R.h;
  x.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (t < SING) {
    const li = Math.min(LAST, Math.floor(t / CLIP_SECONDS)), lt = t - lineAt(li), shots = o.shots[li];
    const k = Math.max(0, shots.findIndex(s => lt < s.t1));
    if (frames.length) {
      const fade = o.cut === 'cinema' && k > 0 ? Math.min(1, (lt - shots[k].t0) / .3) : 1;
      if (fade < 1) drawShot(x, o.cut, R, li, shots[k - 1], lt, frames);
      x.globalAlpha = fade; drawShot(x, o.cut, R, li, shots[k], lt, frames); x.globalAlpha = 1;
    }
    drawAnchors(x, R, li);
    drawLyric(x, R, font, li, lt, !frames.length);
  } else if (t < SING + CAST) { const ct = t - SING; drawCast(x, R, font, Math.min(1, ct / .2) * Math.min(1, (CAST - ct) / .2), o.names); }
  else if (t >= SING + CAST + BLACK) { const et = t - SING - CAST - BLACK; drawEnd(x, R, font, Math.min(1, et / .8) * Math.min(1, (END - et) / .5), .5 + .5 * Math.sin(et * 1.3)); }
}

/** 固定錨點：左邊日期，右邊句數。字位整支不動（不顯示名字，方便發 IG） */
function drawAnchors(x: Ctx, R: Ratio, li: number) {
  const y = R.h > R.w ? 70 : 678;
  x.save();
  x.font = `400 17px ${sans()}`; spacing(x, 4); x.fillStyle = 'rgba(251,239,223,.72)'; x.textBaseline = 'alphabetic';
  x.textAlign = 'left'; x.fillText('( 2026.12.25 )*', 44, y);
  x.textAlign = 'right'; x.fillText(`${String(li + 1).padStart(2, '0')} / ${String(LINES.length).padStart(2, '0')}`, R.w - 44, y);
  x.restore();
}

/** 歌詞放在影片區下面的帶子；這句還沒有影片時放大放中間 */
function drawLyric(x: Ctx, R: Ratio, font: FilmFont, li: number, lt: number, card: boolean) {
  const W = R.w, H = R.h, tall = H > W, tl = timeline(LINES[li], CLIP_SECONDS), words = LINES[li].words;
  let cur = -1; tl.forEach(n => { if (lt >= n.start - .05) cur = n.word; });
  const size = card ? 76 : tall ? 52 : 40, max = card ? W - 120 : tall ? W - 88 : W - 560, y = card ? H / 2 : tall ? 1122 : 684;
  x.save(); x.font = ff(font, size); x.textBaseline = 'alphabetic';
  const space = x.measureText(' ').width, ws = words.map(w => x.measureText(w).width);
  const total = ws.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  const scale = Math.min(1, max / total); x.font = ff(font, size * scale);
  let px = W / 2 - total * scale / 2;
  words.forEach((w, i) => { x.fillStyle = i === cur ? CANDLE : i < cur ? CREAM : 'rgba(251,239,223,.4)'; x.fillText(w, px, y); px += (ws[i] + space) * scale; });
  x.restore();
}

/** 結尾卡：Merry X'mas ＋ 片名（片名只在這裡出現） */
function drawEnd(x: Ctx, R: Ratio, font: FilmFont, a: number, glow: number) {
  const W = R.w, H = R.h;
  x.save(); x.globalAlpha = a; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillStyle = CREAM; x.font = ff(font, 132);
  const fit = Math.min(1, (W - 100) / x.measureText("Merry X’mas").width); // 直的畫面字縮小放得下
  if (fit < 1) x.font = ff(font, 132 * fit);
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

function drawCast(x: Ctx, R: Ratio, font: FilmFont, a: number, names: string[]) {
  const W = R.w, H = R.h;
  x.save(); x.globalAlpha = a; x.textAlign = 'center'; const f = sans();
  x.font = `400 16px ${f}`; spacing(x, 8); x.fillStyle = 'rgba(251,239,223,.5)';
  const per = H > W ? 2 : 3; const rows: string[][] = []; names.forEach((n, i) => { (rows[Math.floor(i / per)] ||= []).push(n); });
  const top = H / 2 - (rows.length * 64) / 2;
  x.fillText('STARRING', W / 2, top - 30);
  x.font = ff(font, 46); spacing(x, 1); x.fillStyle = CREAM;
  rows.forEach((r, i) => x.fillText(r.join('     '), W / 2, top + 40 + i * 64));
  x.restore();
}
