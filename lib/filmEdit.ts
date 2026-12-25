import { LINES, timeline } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';
import { drawStage, type Stage } from '@/lib/filmShapes';
import { drawBars, drawWindow, type Around } from '@/lib/filmFull';

/**
 * 合唱成片的剪輯與畫面。這裡只管「某一秒該畫什麼」，解碼、聲音、輸出在 lib/filmRender.ts。
 * 畫面分成影片區和字幕帶：日期、句數、歌詞都放在黑色的帶子上，不壓在臉上。
 */

/** 標題、歌詞用的字體，主辦在後台 Film 區幫每個版型各選一個。heft 是細字體壓在影片上時要補粗多少 */
export const FILM_FONTS = [
  { id: 'bodoni', label: 'Bodoni', family: `'Bodoni Moda', 'Instrument Serif', serif`, style: 'italic', weight: 400, size: 1, heft: .02 },
  { id: 'helvetica', label: 'Helvetica', family: `'Helvetica Neue', Helvetica, 'Inter Tight', Arial, sans-serif`, style: 'normal', weight: 300, size: .9, heft: .035 },
  { id: 'limelight', label: 'Limelight', family: `'Limelight', serif`, style: 'normal', weight: 400, size: .82, heft: 0 },
  { id: 'poiret', label: 'Poiret One', family: `'Poiret One', sans-serif`, style: 'normal', weight: 400, size: .95, heft: .05 },
  { id: 'italiana', label: 'Italiana', family: `'Italiana', serif`, style: 'normal', weight: 400, size: .95, heft: .04 },
  { id: 'anton', label: 'Anton', family: `'Anton', sans-serif`, style: 'normal', weight: 400, size: .9, heft: 0 },
  { id: 'syne', label: 'Syne', family: `'Syne', sans-serif`, style: 'normal', weight: 800, size: .72, heft: 0 },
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

/** 版型：同一批素材的幾種剪法 */
export const CUTS = [
  { id: 'grid', label: '合唱交替', note: '大家一起唱和近景輪流，每句切一刀' },
  { id: 'stack', label: '逐格點亮', note: '格子跟著每個字一格一格亮起來，聲音也一個一個加入' },
  { id: 'beat', label: '卡點快剪', note: '每個字換一張臉，句尾全員到齊' },
  { id: 'poster', label: '紅色海報', note: '酒紅底配超大歌詞，每拍重排一次版面，主角輪流放大' },
  { id: 'shape', label: '形狀舞台', note: '奶油白底，每個人住在圓、花、拱門裡，唱到的人彈出來長大' },
  { id: 'window', label: '形狀開窗', note: '影片滿版，下一個人從花、圓、拱門裡出現，再撐開到整個畫面' },
  { id: 'bars', label: '大字橫條', note: '超大的字夾在人和背景中間，換人時橫帶左右滑進來' },
] as const;
export type CutId = typeof CUTS[number]['id'];
/** 每個版型用哪個字體：自己選過的優先，兩個滿版版型預設粗體，其他沿用以前共用的那個設定 */
export const fontFor = (cut: CutId, own?: Record<string, string> | null, shared?: string | null) => fontOf(own?.[cut] || (cut === 'window' ? 'syne' : cut === 'bars' ? 'anton' : shared)).id;

const LAST = LINES.length - 1;
/**
 * 每句錄 3 秒，但大家實際唱完一句（6 拍）只要約 2.45 秒，照 3 秒接會每句空半秒，不像一首歌。
 * 成片改成每句剛好 6 拍，下一句的第一個字落在下一拍。最後一句是現場大合唱，照原聲不拉拍子，留完整長度
 */
export const LINE_SECONDS = 2.8;
/** 句尾提早這麼多秒收掉，像換一口氣。留 0 會聽起來上一句還沒唱完就被下一句蓋過去（Joe 12/23） */
export const REST = .3;
export const BEAT = LINE_SECONDS / 6;
export const lineLen = (li: number) => li === LAST ? CLIP_SECONDS : LINE_SECONDS;
export const lineAt = (li: number) => li * LINE_SECONDS;
export const SING = lineAt(LAST) + CLIP_SECONDS;
/** 每個音在這句的第幾秒。timeline 會留 6% 尾巴，這裡要唱滿（大合唱實際也是一拍約半秒） */
export const notesAt = (li: number) => timeline(LINES[li], lineLen(li) / .94);
/** 大合唱最後一個字「Year」在這句的第幾秒開始 */
export const LAST_NOTE = notesAt(LAST)[LINES[LAST].notes.length - 1].start;
/** 黑畫面 0.4 秒，片尾 3.2 秒 */
const BLACK = .4, END = 3.2;
export const TOTAL = SING + BLACK + END;

/** each：同一支影片有好幾個人時，每個人各自的臉；外框是全部人的範圍 */
export type Face = { cx: number; cy: number; w: number; h: number; each?: Face[] };
export const DEFAULT_FACE: Face = { cx: .5, cy: .42, w: .34, h: .5 };
/** 剪輯需要知道的素材資訊 */
export type Voice = { name: string; voiced: boolean };
export type Shot = { t0: number; t1: number; who: number[]; push?: number };
export type Img = HTMLCanvasElement | OffscreenCanvas;
/** matte 是去背遮罩（只有要用的版型才算），head 是連頭髮的左右邊，單位是畫面寬 */
export type Frame = { img: Img; face: Face; matte?: Img; head?: [number, number] } | null;

/** 大合唱開唱前至少安靜這麼久，單位是 10ms */
const HUSH = 25;
/**
 * 找開口：10ms 一格算能量，取背景噪音以上明顯變大的第一個點。
 * 大合唱（group）現場會有人出聲數「3、2、1」再一起唱，開唱常比畫面倒數晚，
 * 所以改找倒數前後最後一次「先安靜、再出聲」的點，數拍的聲音才不會被當成開唱
 */
export function analyse(buf: AudioBuffer, offsetMs: number, group = false) {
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
  let start = Math.max(0, Math.min(off + .6, Math.max(off - .25, onset - .04)));
  if (voiced && group) {
    for (let i = a, quiet = env.slice(Math.max(0, a - HUSH), a).filter(v => v <= th).length; i < Math.min(env.length - 3, Math.floor((off + 1.3) * 100)); i++) {
      if (env[i] <= th) { quiet++; continue; }
      if (quiet >= HUSH && env[i + 1] > th && env[i + 2] > th) start = Math.max(0, i / 100 - .04);
      quiet = 0;
    }
  }
  let s = 0, n = 0; for (let i = Math.floor(start * 100); i < Math.min(env.length, Math.floor((start + CLIP_SECONDS) * 100)); i++) if (env[i] > th) { s += env[i] * env[i]; n++; }
  return { start, rms: n ? Math.sqrt(s / n) : .05, voiced };
}

/** 這句每個字開始的時間 */
function wordStarts(li: number) {
  const tl = notesAt(li);
  return tl.filter((n, i) => i === 0 || n.word !== tl[i - 1].word).map(n => n.start);
}

/**
 * 把特寫的時段平均分給所有人：每個人出現的次數一樣，除不盡時有幾個時段放兩個人，
 * 不會有人多一次、有人少一次。per 是每個時段至少幾個人。回傳每個時段拍誰
 */
function deal(people: number, slots: number, per: number): number[][] {
  const total = people * Math.ceil(slots * per / people), at = (i: number) => Math.floor(total * i / slots);
  // 人數是雙數時每輪錯開一個人，不會每次都是同一對
  const who = (i: number) => (i + (per > 1 && people % 2 === 0 ? Math.floor(i / people) % 2 : 0)) % people;
  return Array.from({ length: slots }, (_, i) => Array.from({ length: at(i + 1) - at(i) }, (_, k) => who(at(i) + k)));
}

/** 逐格點亮：越早亮的人出現越久。每句把亮最久的位置給目前累積最少的人，再兩兩對調到最平均 */
function lightOrder(people: number, lines: number, secs: number[]): number[][] {
  const sum = Array(people).fill(0), orders: number[][] = [];
  for (let l = 0; l < lines; l++) {
    const o = sum.map((_, i) => i).sort((a, b) => sum[a] - sum[b] || a - b);
    o.forEach((p, k) => { sum[p] += secs[k]; }); orders.push(o);
  }
  for (let moved = true; moved;) {
    moved = false;
    for (const o of orders) for (let i = 0; i < people; i++) for (let j = i + 1; j < people; j++) {
      const d = secs[i] - secs[j], gap = sum[o[i]] - sum[o[j]]; // 對調後前者少 d 秒、後者多 d 秒
      if (d * (gap - d) > 1e-6) { sum[o[i]] -= d; sum[o[j]] += d; [o[i], o[j]] = [o[j], o[i]]; moved = true; }
    }
  }
  return orders;
}

/** 排鏡頭：每種版型每一句要拍誰、從幾秒到幾秒。切點都落在字的開頭，每個人的特寫秒數相同。
 * 直的畫面一個人滿版太近，特寫都是兩個人一組（Joe 12/24） */
export function planCut(cut: CutId, lines: Voice[][], ratio: Ratio): Shot[][] {
  const D = LINE_SECONDS, half = BEAT * 3, n = lines[0].length, turn = (li: number) => Array.from({ length: n }, (_, i) => (i + li) % n);
  /** 卡點用的一拍一刀：We、wish、you a、Merry，最後的 Christmas 兩拍留給全員 */
  const beats = [0, 1, 2, 3].map(b => b * BEAT);
  const starts = wordStarts(0), step = Math.max(1, Math.ceil(n / starts.length));
  const order = cut === 'stack' ? lightOrder(n, LAST, turn(0).map(i => D - starts[Math.floor(i / step)])) : [];
  const turns = n ? deal(n, LAST * (cut === 'grid' ? 1 : cut === 'window' ? 2 : beats.length), ratio.h > ratio.w ? 2 : 1) : [];
  return lines.map((srcs, li) => {
    const all = srcs.map((_, i) => i);
    if (li === LAST) return [{ t0: 0, t1: lineLen(li), who: all, push: all.length > 1 ? -.05 : 0 }];
    if (n <= 1) return [{ t0: 0, t1: D, who: all, push: n ? .06 : 0 }];
    if (cut === 'window') return [...[0, 1].map(k => ({ t0: k * 2 * BEAT, t1: (k + 1) * 2 * BEAT, who: turns[li * 2 + k] })), { t0: 4 * BEAT, t1: D, who: turn(li) }];
    if (cut === 'stack') return starts.map((t0, i) => ({ t0, t1: starts[i + 1] ?? D, who: order[li].slice(0, (i + 1) * step) }));
    if (cut === 'beat' || cut === 'poster' || cut === 'shape' || cut === 'bars') return [
      ...beats.map((t0, k) => ({ t0, t1: t0 + BEAT, who: turns[li * beats.length + k], push: .04 })),
      { t0: 4 * BEAT, t1: D, who: turn(li), push: -.06 }];
    return li % 2 === 0 ? [{ t0: 0, t1: half, who: turn(li) }, { t0: half, t1: D, who: turns[li], push: .07 }]
      : [{ t0: 0, t1: half, who: turns[li], push: .07 }, { t0: half, t1: D, who: turn(li) }];
  });
}

/** 某個人在某個鏡頭裡的音量：特寫的人往前，逐格點亮還沒亮的人不出聲 */
export function voiceLevel(cut: CutId, sh: Shot, idx: number, n: number) {
  const on = sh.who.includes(idx);
  if (cut === 'stack') return on ? Math.sqrt(n / sh.who.length) : 0;
  if (['beat', 'poster', 'shape', 'window', 'bars'].includes(cut) || sh.who.length >= n) return 1;
  return on ? 1.35 : .45;
}

export type Ctx = CanvasRenderingContext2D;
export type Rect = [number, number, number, number];
/** 影片區：直的上下留帶子，橫的只留下面 */
const areaOf = (r: Ratio): Rect => r.h > r.w ? [0, 112, r.w, 928] : [0, 0, r.w, 624];

/**
 * 裁切：影片一定填滿格子，不留模糊邊。臉放得下就稍微偏上、四周留一成；
 * 放不下時保住下巴和嘴，頭髮可以出格
 */
export function drawFocus(x: Ctx, v: Img, f: Face, dx: number, dy: number, dw: number, dh: number, zoom = 1) {
  if (v.width && v.height) x.drawImage(v, ...focusRect(v.width, v.height, f, dw, dh, zoom), dx, dy, dw, dh);
}
/** 要取影片的哪一塊 */
export function focusRect(vw: number, vh: number, f: Face, dw: number, dh: number, zoom = 1): Rect {
  const a = dw / dh, full = vw / a > vh ? vh * a : vw, cw = full / zoom, ch = cw / a;
  const fw = f.w * vw, fh = f.h * vh, mx = Math.max(0, Math.min(cw * .1, (cw - fw) / 2)), my = Math.max(0, Math.min(ch * .1, (ch - fh) / 2));
  let sx = f.cx * vw - cw / 2, sy = f.cy * vh - ch * .45;
  if (fw < cw) sx = Math.max(Math.min(sx, f.cx * vw - fw / 2 - mx), f.cx * vw + fw / 2 + mx - cw);
  sy = Math.max(Math.min(sy, f.cy * vh - fh / 2 - my), f.cy * vh + fh / 2 + my - ch);
  return [Math.min(vw - cw, Math.max(0, sx)), Math.min(vh - ch, Math.max(0, sy)), cw, ch];
}

/** 現場大合照：f 框住所有人的臉。滿版裁得下全部的人就滿版，不行就整張放進黑底，才不會切掉旁邊的人 */
export function drawGroup(x: Ctx, v: HTMLCanvasElement | OffscreenCanvas, f: Face, dx: number, dy: number, dw: number, dh: number) {
  const vw = v.width, vh = v.height, cw = Math.min(vw, vh * dw / dh);
  if (f.w * vw <= cw && f.h * vh <= cw * dh / dw) return drawFocus(x, v, f, dx, dy, dw, dh);
  const s = Math.min(dw / vw, dh / vh), w = vw * s, h = vh * s;
  x.drawImage(v, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
}

/** 排格子：挑排數讓每格都接近方形，不會有一格特別扁（臉塞不下）。每排撐滿，不留空格 */
export function gridRects(n: number, [ax, ay, aw, ah]: Rect, g = 4): Rect[] {
  const rowsOf = (r: number) => Array.from({ length: r }, (_, i) => Math.floor((n + i) / r));
  const cell = (r: number, k: number) => [(aw - g * (k - 1)) / k, (ah - g * (r - 1)) / r];
  const worst = (r: number) => Math.max(...rowsOf(r).map(k => { const [w, h] = cell(r, k); return Math.abs(Math.log(w / h)); }));
  const r = Array.from({ length: n }, (_, i) => i + 1).reduce((b, c) => worst(c) < worst(b) ? c : b, 1);
  return rowsOf(r).flatMap((k, row) => { const [w, h] = cell(r, k); return Array.from({ length: k }, (_, c): Rect => [ax + c * (w + g), ay + row * (h + g), w, h]); });
}

function sans() { return getComputedStyle(document.documentElement).getPropertyValue('--en').trim() || 'system-ui'; }
function spacing(x: Ctx, px: number) { if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; }

/** 開剪前要載好的字體，沒載好 canvas 會畫成預設字 */
export const loadFilmFonts = (f: FilmFont) => Promise.all([ff(f, 80), `italic 30px 'Instrument Serif'`, `300 26px ${sans()}`].map(s => document.fonts.load(s).catch(() => { })));

function drawShot(x: Ctx, cut: CutId, R: Ratio, li: number, sh: Shot, lt: number, frames: Frame[]) {
  const prog = (lt - sh.t0) / Math.max(.01, sh.t1 - sh.t0), p = sh.push || 0;
  const zoom = p > 0 ? 1 + p * prog : 1 - p * (1 - prog);
  const area = areaOf(R);
  const cell = (i: number, r: Rect) => { const f = frames[i]; if (f) drawFocus(x, f.img, f.face, ...r, zoom); };
  if (frames.length === 1 && li === LAST) { const f = frames[0]; if (f) drawGroup(x, f.img, f.face, ...area); }
  else if (cut === 'stack') gridRects(frames.length, area).forEach((r, i) => { if (sh.who.includes(i)) cell(i, r); else { x.fillStyle = '#1c0d10'; x.fillRect(...r); } });
  else gridRects(sh.who.length, area).forEach((r, k) => cell(sh.who[k], r));
}

const RED = '#7C1622', PAPER = '#F3E9DA', INK = '#0b0708';
/** 每句換一次底色 */
const SHEETS = [{ bg: RED, ink: PAPER }, { bg: PAPER, ink: RED }, { bg: INK, ink: PAPER }, { bg: RED, ink: PAPER }];

let grainTile: HTMLCanvasElement | null = null;
/** 印刷噪點。每拍挪一次位置，像換了一張印好的紙，同一拍內不閃 */
export function drawPaper(x: Ctx, R: Ratio, bg: string, seed: number) {
  x.fillStyle = bg; x.fillRect(0, 0, R.w, R.h);
  if (!grainTile) {
    grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 384;
    const g = grainTile.getContext('2d')!, d = g.createImageData(384, 384);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(); d.data[i] = d.data[i + 1] = d.data[i + 2] = v < .5 ? 0 : 255; d.data[i + 3] = Math.random() ** 2 * 58; }
    g.putImageData(d, 0, 0);
  }
  const ox = seed * 137 % 384, oy = seed * 211 % 384;
  for (let py = -oy; py < R.h * SCALE; py += 384) for (let px = -ox; px < R.w * SCALE; px += 384) x.drawImage(grainTile, px / SCALE, py / SCALE, 384 / SCALE, 384 / SCALE);
}

/** 把字撐滿一塊區域：量實際字形的邊，貼齊格線的左邊和底邊 */
function drawBigWord(x: Ctx, font: FilmFont, word: string, [bx, by, bw, bh]: Rect, ink: string, rise: number) {
  x.save(); x.beginPath(); x.rect(0, by - 12, bx + bw + 60, bh + 24); x.clip();
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = ink; spacing(x, 0);
  x.font = ff(font, 200); const m = x.measureText(word), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const px = 200 * Math.min(bw / w, bh / h); x.font = ff(font, px);
  const q = x.measureText(word);
  x.fillText(word, bx + q.actualBoundingBoxLeft, by + bh - q.actualBoundingBoxDescent + (1 - rise) * bh);
  x.restore();
}

/**
 * 紅色海報：整面平塗底色，影片照嚴格的方格排，唱到的字放到最大。
 * 每一拍換一次版面，主角輪流放大，其他人縮成小格一直都在。直的 4 欄 7 列、橫的 8 欄 4 列，格子都是正方形
 */
function drawPoster(x: Ctx, R: Ratio, font: FilmFont, li: number, k: number, sh: Shot, lt: number, frames: Frame[]) {
  const tall = R.h > R.w, { bg, ink } = SHEETS[li % SHEETS.length], g = 10, m = 36, top = tall ? 104 : 36, cols = tall ? 4 : 8;
  const c = (R.w - m * 2 - g * (cols - 1)) / cols;
  const at = (cx: number, cy: number, w: number, h: number): Rect => [m + cx * (c + g), top + cy * (c + g), w * c + (w - 1) * g, h * c + (h - 1) * g];
  const p = Math.min(1, (lt - sh.t0) / .16), ease = 1 - .6 * (1 - p) ** 3, prog = (lt - sh.t0) / (sh.t1 - sh.t0), push = sh.push || 0;
  const zoom = push > 0 ? 1 + push * prog : 1 - push * (1 - prog);
  drawPaper(x, R, bg, li * 8 + k);
  /** 影片格從下往上掀開，第一格就先開四成，切換時不會閃一格空白 */
  const tile = (i: number, r: Rect, z = 1, open = 1) => {
    const f = frames[i]; if (!f) return;
    x.save(); x.beginPath(); x.rect(r[0], r[1] + r[3] * (1 - open), r[2], r[3] * open); x.clip(); drawFocus(x, f.img, f.face, ...r, z); x.restore();
  };
  const cells = (cx: number, cy: number, w: number, h: number) => Array.from({ length: w * h }, (_, i) => at(cx + i % w, cy + Math.floor(i / w), 1, 1));
  let word: Rect;
  if (!frames.length) word = tall ? at(0, 2, 4, 3) : at(0, 1, 8, 2);
  else if (li === LAST) {
    word = tall ? at(0, 5, 4, 2) : at(0, 0, 3, 4);
    const f = frames[0], [ax, ay, aw, ah] = tall ? at(0, 0, 4, 5) : at(3, 0, 5, 4);
    if (f && frames.length === 1) { // 大合照不裁切，照原比例放
      const s = Math.min(aw / f.img.width, ah / f.img.height), w = f.img.width * s, h = f.img.height * s;
      x.drawImage(f.img, ax + aw - w, ay + (tall ? ah - h : 0), w, h);
    } else gridRects(frames.length, [ax, ay, aw, ah], g).forEach((r, i) => tile(i, r, zoom));
  } else if (sh.who.length >= frames.length) { // 句尾全員
    word = tall ? at(0, 5, 4, 2) : at(0, 2, 8, 2);
    const box = tall ? at(0, 0, 4, 5) : at(0, 0, 8, 2);
    let rects = gridRects(sh.who.length, box, g);
    if (rects.every(r => r[1] === box[1])) { // 排成一排時格子很窄，兩個人同框的那格放寬，才不會切掉一個
      const share = sh.who.map(i => frames[i]?.face.each ? 1.7 : 1), unit = (box[2] - g * (share.length - 1)) / share.reduce((a, b) => a + b, 0); let left = box[0];
      rects = rects.map((r, i): Rect => { const w = share[i] * unit, q: Rect = [left, r[1], w, r[3]]; left += w + g; return q; });
    }
    rects.forEach((r, i) => tile(sh.who[i], r, zoom, ease));
  } else {
    // 三種版面輪流：主角在右、在左、在上（橫的在下），字和小格跟著換邊
    // 直的主角是兩個人，第三種版面讓他們一上一下錯開，字夾在中間
    const duo = sh.who.length === 2 && frames.length <= 6;
    const T = (tall ? [
      { hero: at(1, 0, 3, 4), word: at(0, 5, 4, 2), side: [...cells(0, 0, 1, 4).reverse(), ...cells(0, 4, 4, 1)] },
      { hero: at(0, 3, 3, 4), word: at(0, 0, 4, 2), side: [...cells(3, 3, 1, 4), ...cells(0, 2, 4, 1).reverse()] },
      duo ? { hero: at(0, 0, 3, 2), pair: at(1, 5, 3, 2), word: at(0, 2, 4, 3), side: [...cells(3, 0, 1, 2), ...cells(0, 5, 1, 2)] }
        : { hero: at(0, 0, 4, 3), word: at(0, 3, 4, 2), side: cells(0, 5, 4, 2) },
    ] : [
      { hero: at(4, 0, 4, 4), word: at(0, 0, 4, 2), side: [...cells(0, 3, 4, 1), ...cells(0, 2, 4, 1)] },
      { hero: at(0, 0, 4, 4), word: at(4, 2, 4, 2), side: [...cells(4, 0, 4, 1), ...cells(4, 1, 4, 1)] },
      { hero: at(5, 2, 3, 2), word: at(0, 0, 8, 2), side: [...cells(0, 3, 5, 1), ...cells(0, 2, 5, 1)] },
    ] as { hero: Rect; pair?: Rect; word: Rect; side: Rect[] }[])[(k + li) % 3];
    word = T.word;
    frames.map((_, i) => i).filter(i => !sh.who.includes(i)).slice(0, T.side.length).forEach((i, s) => tile(i, T.side[s]));
    const [hx, hy, hw, hh] = T.hero, n = sh.who.length, each = (hh - g * (n - 1)) / n, wide = hw >= hh; // 主角有兩人時對半分
    sh.who.forEach((i, s) => tile(i, T.pair ? [T.hero, T.pair][s] : wide ? [hx + s * ((hw - g * (n - 1)) / n + g), hy, (hw - g * (n - 1)) / n, hh] : [hx, hy + s * (each + g), hw, each], zoom, ease));
  }
  const tl = notesAt(li), words = LINES[li].words, cur = tl.reduce((b, n) => lt >= n.start - .02 ? n : b, tl[0]);
  const first = tl.find(n => n.word === cur.word)!, w = Math.min(1, (lt - first.start + .02) / .16);
  drawBigWord(x, font, words[cur.word], word, ink, 1 - (1 - w) ** 3);
  drawAnchors(x, R, li, ink);
}

export type DrawOpts = { cut: CutId; ratio: Ratio; font: FilmFont; shots: Shot[][]; stage?: Stage & Around };

/** 畫第 t 秒。frames 是這一句每個人目前那一格 */
export function drawFilm(x: Ctx, t: number, frames: Frame[], o: DrawOpts) {
  const { ratio: R, font } = o, W = R.w, H = R.h;
  x.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (o.cut === 'window') { drawWindow(x, t, frames, o); return; }
  if (o.cut === 'bars') { drawBars(x, t, frames, o); return; }
  if (o.cut === 'shape') { drawStage(x, t, frames, o); return; }
  if (t < SING) {
    const li = Math.min(LAST, Math.floor(t / LINE_SECONDS)), lt = t - lineAt(li), shots = o.shots[li];
    const k = Math.max(0, shots.findIndex(s => lt < s.t1));
    if (o.cut === 'poster') { drawPoster(x, R, font, li, k, shots[k], lt, frames); return; }
    if (frames.length) drawShot(x, o.cut, R, li, shots[k], lt, frames);
    drawAnchors(x, R, li);
    drawLyric(x, R, font, li, lt, !frames.length);
  } else if (t >= SING + BLACK) { const et = t - SING - BLACK; drawEnd(x, R, font, Math.min(1, et / .8) * Math.min(1, (END - et) / .5), .5 + .5 * Math.sin(et * 1.3)); }
}

/** 固定錨點：左邊日期，右邊句數。字位整支不動（不顯示名字，方便發 IG） */
export function drawAnchors(x: Ctx, R: Ratio, li: number, ink?: string, top = false) {
  const y = R.h > R.w ? 70 : top ? 44 : 678, m = ink ? 36 : 44;
  x.save();
  x.font = `400 17px ${sans()}`; spacing(x, 4); x.fillStyle = ink || 'rgba(251,239,223,.72)'; x.textBaseline = 'alphabetic';
  x.textAlign = 'left'; x.fillText('( 2026.12.25 )*', m, y);
  x.textAlign = 'right'; x.fillText(`${String(li + 1).padStart(2, '0')} / ${String(LINES.length).padStart(2, '0')}`, R.w - m, y);
  x.restore();
}

/** 歌詞放在影片區下面的帶子；這句還沒有影片時放大放中間 */
function drawLyric(x: Ctx, R: Ratio, font: FilmFont, li: number, lt: number, card: boolean) {
  const W = R.w, H = R.h, tall = H > W, tl = notesAt(li), words = LINES[li].words;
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
