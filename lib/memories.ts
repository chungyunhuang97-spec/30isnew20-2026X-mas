/**
 * 回憶頁拼貼：把照片畫成一張 1080x1920 的限動圖。
 * 版面照 /mnt/project-files/plan/回憶頁視覺稿/v15/回憶頁編輯器v15.html（Joe 12/18 定案），
 * 座標沿用稿子的單位：寬 100、高 177.8，1 單位 = 10.8px。
 * 預覽畫 1080x1920；存檔用同一套座標放大畫（SAVE_SCALES），小格照片才留得住細節。
 */

export const OUT_W = 1080, OUT_H = 1920;
/** 存檔的放大倍率，記憶體不夠就往下退。最大 2880x5120，沒超過 iPhone Safari 單張畫布 16,777,216 像素的上限 */
export const SAVE_SCALES = [8 / 3, 2, 1];
const U = OUT_W / 100;
const H = 177.8;

export const PALS = {
  red: { bg: '#7C1622', tx: '#FBEFDF', ac: '#F2C98A', sub: 'rgba(251,239,223,.6)', line: 'rgba(251,239,223,.28)' },
  black: { bg: '#0e0c0d', tx: '#FBEFDF', ac: '#F2C98A', sub: 'rgba(251,239,223,.5)', line: 'rgba(251,239,223,.28)' },
  cream: { bg: '#f1ebe1', tx: '#2a1a1c', ac: '#7C1622', sub: 'rgba(42,26,28,.5)', line: 'rgba(42,26,28,.28)' },
} as const;
export type PalKey = keyof typeof PALS;
type Pal = (typeof PALS)[PalKey];

/** 日期與聖誕共用的字體庫。sc 是視覺大小校正，wide 是粗細變寬時再縮小的量 */
export const FONTS = {
  anton: { name: 'Anton', f: "'Anton'", min: 400, max: 400, ls: 0, sc: 1, wide: 0, lh: .86 },
  syne: { name: 'Syne', f: "'Syne'", min: 400, max: 800, ls: -.04, sc: .74, wide: .2, lh: .86 },
  italiana: { name: 'Italiana', f: "'Italiana'", min: 400, max: 400, ls: 0, sc: 1, wide: 0, lh: .9 },
  shoulders: { name: 'Big Shoulders', f: "'Big Shoulders Display'", min: 100, max: 900, ls: 0, sc: 1.08, wide: 0, lh: .84 },
  helvetica: { name: 'Helvetica', f: "'Helvetica Neue',Helvetica,Arial", min: 300, max: 700, ls: -.04, sc: .86, wide: 0, lh: .86 },
} as const;
export type FontKey = keyof typeof FONTS;
export const clampW = (k: FontKey, w: number) => { const f = FONTS[k]; return Math.min(f.max, Math.max(f.min, Math.round(w / 100) * 100)); };

/** 回憶頁要用到的 Google 字體（只在回憶頁載入） */
export const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Anton&family=Syne:wght@400..800&family=Italiana&family=Big+Shoulders+Display:wght@100..900&family=IBM+Plex+Mono:wght@400&display=swap';

export const LAYOUTS = ['月曆', '聖誕樹格', '留白大圖', '階梯編號', '索引海報', '直排 Xmas'] as const;

export type Opts = {
  layout: number; seed: number; pal: PalKey;
  date: boolean; xmas: boolean; wm: boolean;
  font: FontKey; weight: number;
};

/** 先把字體載好，canvas 才不會畫成預設字 */
export async function loadFonts(o: Pick<Opts, 'font' | 'weight'>) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const f = FONTS[o.font], w = clampW(o.font, o.weight);
  const list = [`${w} 100px ${f.f}`, `300 100px 'Raleway'`, `700 100px 'Raleway'`, `400 100px 'IBM Plex Mono'`];
  await Promise.all(list.map(s => document.fonts.load(s).catch(() => [])));
}

function rng(seed: number) { let s = (seed * 7919 + 13) % 2147483647; if (s <= 0) s += 2147483646; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

const TILE = 240, GRAIN = .22;
let noise: Float32Array | null = null;
const inks = new Map<string, HTMLCanvasElement>();
/** 帶噪點的顏色：底色、字、線條都用它上色，照片直接畫所以不會沾到。顆粒用 overlay 疊，跟著畫布一起放大 */
function ink(x: CanvasRenderingContext2D, color: string): CanvasPattern {
  let c = inks.get(color);
  if (!c) {
    noise ??= Float32Array.from({ length: TILE * TILE }, () => .5 + (Math.random() + Math.random() - 1) * 120 / 255);
    c = document.createElement('canvas'); c.width = c.height = TILE;
    const t = c.getContext('2d')!; t.fillStyle = color; t.fillRect(0, 0, TILE, TILE);
    const d = t.getImageData(0, 0, TILE, TILE);
    for (let i = 0; i < d.data.length; i++) {
      if (i % 4 === 3) continue;
      const b = d.data[i] / 255, n = noise[i >> 2];
      const over = b < .5 ? 2 * b * n : 1 - 2 * (1 - b) * (1 - n);
      d.data[i] = (b + (over - b) * GRAIN) * 255;
    }
    t.putImageData(d, 0, 0); inks.set(color, c);
  }
  return x.createPattern(c, 'repeat')!;
}

type Img = CanvasImageSource & { width: number; height: number };

/** 圖上的一格照片：i 是第幾格，位置是佔整張圖的百分比（給點照片更換用） */
export type Slot = { i: number; x: number; y: number; w: number; h: number };

/** 聖誕樹格最少要這麼多格，照片不夠時會重複用 */
export const TREE = 1, TREE_MIN = 15;

class Painter {
  slots: Slot[] = [];
  constructor(public x: CanvasRenderingContext2D, public p: Pal, public o: Opts, public ph: (Img | null)[], public R: () => number, public k: number) { }
  shuffle<T>(a: T[]) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  rect(x: number, y: number, w: number, h: number, c: string) { this.x.fillStyle = ink(this.x, c); this.x.fillRect(x * U, y * U, w * U, h * U); }
  img(i: number, x: number, y: number, w: number, h: number) {
    this.slots.push({ i: i % this.ph.length, x, y: y / H * 100, w, h: h / H * 100 });
    const im = this.ph[i % this.ph.length]; if (!im) return;
    const X = x * U, Y = y * U, W = w * U, Hh = h * U;
    const s = Math.max(W / im.width, Hh / im.height), sw = W / s, sh = Hh / s;
    this.x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, X, Y, W, Hh);
  }
  /** 日期／聖誕用的字：size 是稿子裡的 cqw，top 是字框上緣 */
  font(size: number) {
    const k = this.o.font, f = FONTS[k], w = clampW(k, this.o.weight);
    const sc = f.wide ? f.sc - (w - 400) / 400 * f.wide : f.sc;
    const px = size * sc * U;
    return { css: `${w} ${px}px ${f.f}, sans-serif`, px, lh: f.lh, ls: f.ls };
  }
  text(t: string, x: number, top: number, size: number, color: string, align: CanvasTextAlign = 'left', shadow = false) {
    const f = this.font(size), c = this.x;
    c.save(); c.font = f.css; c.fillStyle = ink(c, color); c.textAlign = align; c.textBaseline = 'alphabetic';
    (c as unknown as { letterSpacing: string }).letterSpacing = `${f.ls * f.px}px`;
    if (shadow) { c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 3 * U * this.k; c.shadowOffsetY = .6 * U * this.k; }
    c.fillText(t, x * U, top * U + f.px * (f.lh / 2 + .36)); c.restore();
    return f;
  }
  /** 直排字：up=true 由下往上讀（轉 -90 度），false 由上往下讀 */
  vtext(t: string, cx: number, cy: number, size: number, color: string, up: boolean, align: CanvasTextAlign = 'center') {
    const f = this.font(size), c = this.x;
    c.save(); c.translate(cx * U, cy * U); c.rotate(up ? -Math.PI / 2 : Math.PI / 2);
    c.font = f.css; c.fillStyle = ink(c, color); c.textAlign = align; c.textBaseline = 'middle';
    (c as unknown as { letterSpacing: string }).letterSpacing = `${f.ls * f.px}px`;
    c.fillText(t, 0, 0); c.restore();
  }
  mono(t: string, x: number, top: number, size: number, color: string, align: CanvasTextAlign = 'left', shadow = false) {
    const c = this.x; c.save(); c.font = `400 ${size * U}px 'IBM Plex Mono', monospace`; c.fillStyle = ink(c, color); c.textAlign = align; c.textBaseline = 'top';
    if (shadow) { c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = U * this.k; }
    c.fillText(t, x * U, top * U); c.restore();
  }
  /** 水標：固定用網站標準字 Raleway，細 + 粗 */
  wm(color: string, where: 'center' | 'left' | 'right' = 'center', alpha = .62) {
    if (!this.o.wm) return;
    const c = this.x, px = 3.4 * U, y = (H - H * .026) * U - px * .25;
    c.save(); c.globalAlpha = alpha; c.fillStyle = ink(c, color); c.textBaseline = 'alphabetic';
    c.font = `300 ${px}px 'Raleway', sans-serif`; const a = '30 is the ', wa = c.measureText(a).width;
    c.font = `700 ${px}px 'Raleway', sans-serif`; const b = 'NEW 20', wb = c.measureText(b).width;
    const tot = wa + wb;
    let x0 = where === 'center' ? (OUT_W - tot) / 2 : where === 'left' ? 7 * U : OUT_W - 6 * U - tot;
    c.font = `300 ${px}px 'Raleway', sans-serif`; c.textAlign = 'left'; c.fillText(a, x0, y);
    c.font = `700 ${px}px 'Raleway', sans-serif`; c.fillText(b, x0 + wa, y); c.restore();
  }
}

/* 1 月曆：2026 年 12 月，細格線，25 號 2x2 大格（蓋掉 26 號與月底空格） */
function calendar(P: Painter, N: number) {
  const { p, o } = P; const cw = 88 / 7, ch = cw * 1.42, x0 = 6, y0 = o.xmas ? 44 : 50, rows = 5, start = 2;
  if (o.date) {
    const top = y0 - 26;
    const big = P.font(13), sm = P.font(9);
    // 兩個字基線對齊
    P.text('December', x0, top, 13, p.tx);
    P.text('2026', 94, top + (big.px * (big.lh / 2 + .36) - sm.px * (sm.lh / 2 + .36)) / U, 9, p.tx, 'right');
  }
  'SMTWTFS'.split('').forEach((d, i) => P.mono(d, x0 + i * cw + cw / 2, y0 - 5 + .6, 2.4, p.sub, 'center'));
  const days = [...Array(31)].map((_, i) => i + 1).filter(d => d !== 25 && d !== 26);
  const fill = new Set(P.shuffle(days).slice(0, N - 1)); let k = 0;
  // 大格
  const bx = x0 + 5 * cw, by = y0 + 3 * ch;
  P.img(k++, bx + .5, by + .5, 2 * cw - 1, 2 * ch - 1);
  days.forEach(d => {
    const idx = start + d - 1, c = idx % 7, rr = Math.floor(idx / 7), x = x0 + c * cw, y = y0 + rr * ch;
    if (fill.has(d)) { P.img(k++, x, y, cw, ch); P.mono(String(d), x + 1, y + 1, 2.4, '#fff', 'left', true); }
    else P.mono(String(d), x + 1, y + 1, 2.4, p.sub);
  });
  // 格線
  const c = P.x; c.save(); c.strokeStyle = ink(c, p.line); c.lineWidth = .22 * U; c.beginPath();
  for (let i = 0; i <= 7; i++) { c.moveTo((x0 + i * cw) * U, y0 * U); c.lineTo((x0 + i * cw) * U, (y0 + rows * ch) * U); }
  for (let j = 0; j <= rows; j++) { c.moveTo(x0 * U, (y0 + j * ch) * U); c.lineTo((x0 + 88) * U, (y0 + j * ch) * U); }
  c.stroke(); c.restore();
  c.save(); c.strokeStyle = ink(c, p.ac); c.lineWidth = .7 * U; c.strokeRect((bx + .35) * U, (by + .35) * U, (2 * cw - .7) * U, (2 * ch - .7) * U); c.restore();
  P.mono('25', bx + 1.4, by + 1.2, 4.2, '#fff', 'left', true);
  if (o.xmas) P.text('Xmas', 6, y0 + rows * ch + 6, 24, p.ac);
  P.wm(p.tx, o.xmas ? 'right' : 'center');
}

/* 2 聖誕樹格：最少 15 張排成 1 到 5，每排錯開，細樹幹 */
function treegrid(P: Painter, N0: number) {
  const { p, o } = P; const N = Math.max(TREE_MIN, N0); const rows = [1, 2, 3, 4, 5]; if (N > TREE_MIN) rows[4] += N - TREE_MIN;
  const mx = Math.max(...rows), g = 1.4, cw = Math.min(15, (86 - (mx - 1) * g) / mx), ch = cw * 1.36;
  const tot = rows.length * (ch + g) + 10 + (o.xmas ? 30 : 0); const top = (H - tot) / 2 + (o.date ? 4 : 0); let k = 0;
  if (o.date) P.text('Dec 2026', 7, 6, 7, p.tx);
  rows.forEach((n, i) => { const w = n * cw + (n - 1) * g, y = top + i * (ch + g), sh = (i % 2 ? 1 : -1) * cw * .18; for (let q = 0; q < n; q++) P.img(k++, 50 - w / 2 + q * (cw + g) + sh, y, cw, ch); });
  const ty = top + rows.length * (ch + g); P.rect(49.5, ty, 1, 9, p.ac);
  if (o.xmas) P.text('Xmas', 50, ty + 13, 26, p.ac, 'center');
  P.wm(p.tx);
}

/* 3 留白大圖：上方直幅小圖，下方一張大圖 */
function editorial(P: Painter, N: number) {
  const { p, o } = P; const big = H * .36, nc = N - 1, cols = nc <= 8 ? 4 : 5, rws = Math.ceil(nc / cols), g = 1.6, cw = cols === 4 ? 17 : 14.2, ch = cw * 1.36;
  const blockH = rws * ch + (rws - 1) * g; const y0 = (H - big) / 2 - blockH / 2 + (o.date ? 5 : 0); let k = 1;
  if (o.date) P.text('Dec 2026', 7, 7, 7, p.tx);
  for (let rr = 0; rr < rws; rr++) { const n = Math.min(cols, nc - rr * cols), w = n * cw + (n - 1) * g; for (let i = 0; i < n; i++) P.img(k++, 50 - w / 2 + i * (cw + g), y0 + rr * (ch + g), cw, ch); }
  P.img(0, 0, H - big, 100, big);
  if (o.xmas) { const f = P.font(24); P.text('Xmas', 6, H - H * .06 - f.px * f.lh / U, 24, '#FBEFDF', 'left', true); }
  P.wm('#FBEFDF', o.xmas ? 'right' : 'center', .8);
}

/* 4 階梯編號：5 欄格子往下長成階梯，空格寫第幾張 */
function stair(P: Painter, N: number) {
  const { p, o } = P; const cw = 20, ch = 22, y0 = 22; const cells: { c: number; rr: number }[] = [];
  for (let rr = 0; rr < 6; rr++) for (let c = Math.max(0, 4 - rr); c < 5; c++) cells.push({ c, rr });
  const photo = new Set(P.shuffle(cells.map((_, i) => i)).slice(0, Math.min(N, cells.length - 3)));
  const ink = new Set([...cells.keys()].filter(i => !photo.has(i)).slice(0, 2)); let k = 0;
  cells.forEach((q, i) => {
    const x = q.c * cw, y = y0 + q.rr * ch;
    if (photo.has(i)) P.img(k++, x, y, cw, ch);
    else if (ink.has(i)) P.rect(x, y, cw, ch, p.ac);
    else P.mono(`[${String(Math.floor((i + 1) * 96 / cells.length)).padStart(2, '0')}]`, x + 1.4, y + 1.6, 4.2, p.tx);
  });
  if (o.date) P.text('Dec 2026', 6, 6, 7, p.tx);
  if (o.xmas) P.text('Xmas', 6, y0 + 4, 20, p.ac);
  P.wm(p.tx);
}

/* 5 索引海報：大 Dec、直排 2026，下方 4 欄小圖 */
function indexposter(P: Painter, N: number) {
  const { p, o } = P; const m = 7, cols = 4, g = 1.2, W = 100 - 2 * m, rows = Math.ceil(N / cols), yb = H - (o.wm ? 12 : 8);
  let cw = (W - (cols - 1) * g) / cols, ch = cw * 1.3; const top = o.date || o.xmas ? (o.xmas ? 70 : 56) : 24;
  if (yb - rows * ch - (rows - 1) * g < top) { ch = (yb - top - (rows - 1) * g) / rows; cw = ch / 1.3; }
  const y0 = yb - rows * ch - (rows - 1) * g, gx = (W - cols * cw) / (cols - 1);
  if (o.date) {
    P.text('Dec', m - 1, 7, 44, p.tx);
    const f = P.font(8); P.vtext('2026', 100 - m - f.px * f.lh / 2 / U, 9, 8, p.ac, false, 'left');
  }
  if (o.xmas) P.text('Xmas', 100 - m, y0 - 21, 16, p.ac, 'right');
  const c = P.x; c.save(); c.globalAlpha = .5; c.fillStyle = ink(c, p.tx); c.fillRect(m * U, (y0 - 4) * U, W * U, 2); c.restore();
  for (let i = 0; i < N; i++) P.img(i, m + (i % cols) * (cw + gx), y0 + Math.floor(i / cols) * (ch + g), cw, ch);
  P.wm(p.tx, 'left');
}

/* 6 直排 Xmas：左側一整條直排大字，右側照片兩欄錯開 */
function sidebar(P: Painter, N: number) {
  const { p, o } = P;
  if (o.xmas) P.vtext('Xmas', 14, H / 2, 40, p.ac, true);
  const x0 = o.xmas ? 34 : 14, W = o.xmas ? 60 : 72, g = 1.6, cw = (W - g) / 2, ch = cw * 1.3, n2 = Math.ceil(N / 2);
  const per = Math.min(ch, (H * .82 - (n2 - 1) * g - ch * .5) / n2), w = per / 1.3;
  for (let i = 0; i < N; i++) { const c = i % 2, rr = Math.floor(i / 2); P.img(i, x0 + c * (w + g) + (cw - w), H * .09 + rr * (per + g) + (c ? per * .5 : 0), w, per); }
  if (o.date) P.text('Dec 2026', 94, 3.5, 5.6, p.tx, 'right');
  P.wm(p.tx, 'right');
}

const DRAW = [calendar, treegrid, editorial, stair, indexposter, sidebar];

/** 畫一張。photos 的順序就是第幾格放哪張（讀不到的是 null，留空格）；seed 只決定月曆填哪幾天、階梯空哪幾格。scale 是輸出放大倍率。回傳每格的位置 */
export function render(canvas: HTMLCanvasElement, photos: (Img | null)[], o: Opts, scale = 1): Slot[] {
  canvas.width = Math.round(OUT_W * scale); canvas.height = Math.round(OUT_H * scale);
  const x = canvas.getContext('2d')!; const p = PALS[o.pal];
  x.scale(scale, scale);
  x.imageSmoothingQuality = 'high'; // 照片縮進小格時才不會鋸齒
  x.fillStyle = ink(x, p.bg); x.fillRect(0, 0, OUT_W, OUT_H);
  const R = rng(o.seed + 1);
  const P = new Painter(x, p, o, photos, R, scale);
  if (photos.length) DRAW[o.layout](P, photos.length);
  return P.slots;
}
