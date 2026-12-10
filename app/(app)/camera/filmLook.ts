import type { Lut } from '@/lib/filmgl';

const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const curve = (x: number) => {
  x = Math.min(1, Math.max(0, x));
  const s = x * x * (3 - 2 * x);
  let y = .055 + (x * .4 + s * .6) * .9; // 黑位抬起、中間調對比
  if (y > .78) y = .78 + (y - .78) * .62;   // 亮部柔肩，不會死白
  return y;
};

/**
 * 富士負片感（Superia / Fujicolor 方向）：
 * 稍微降飽和、綠往青、紅往洋紅；黑位抬起、亮部柔；陰影偏青綠、亮部偏奶油暖。
 * 調色只改這裡。
 */
export function fujiLut(size = 33, opt: { wine?: number; matteLo?: number; matteHi?: number } = {}): Lut {
  const { wine = 0, matteLo = 0, matteHi = 1 } = opt;
  const data = new Uint8Array(size * size * size * 4);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    let R = r / (size - 1), G = g / (size - 1), B = b / (size - 1);
    let L = .299 * R + .587 * G + .114 * B;
    const sat = .86;
    R = L + (R - L) * sat; G = L + (G - L) * sat; B = L + (B - L) * sat;
    const gdom = Math.max(0, G - Math.max(R, B)), rdom = Math.max(0, R - Math.max(G, B));
    B += gdom * .35; R -= gdom * .12;   // 綠色帶青
    B += rdom * .1; G -= rdom * .04;    // 紅與膚色帶一點洋紅
    R = curve(R); G = curve(G); B = curve(B);
    L = .299 * R + .587 * G + .114 * B;
    const lo = Math.pow(1 - ss(0, .5, L), 1.5), hi = ss(.55, 1, L);
    R += -lo * .035 + hi * .02;
    G += lo * .02 + hi * .012;
    B += lo * .03 - hi * .035;
    if (wine) {
      // 熱紅酒：暗部一點酒紅、中間調微粉、亮部奶油暖
      R = Math.min(1, Math.max(0, R)); G = Math.min(1, Math.max(0, G)); B = Math.min(1, Math.max(0, B));
      L = .299 * R + .587 * G + .114 * B;
      const wl = 1 - ss(0, .45, L), wm = ss(.15, .5, L) * (1 - ss(.55, .9, L)), wh = ss(.6, 1, L);
      R += wine * (wl * .045 + wm * .03 + wh * .012);
      G -= wine * (wl * .03 + wm * .022 - wh * .004);
      B += wine * (wl * .03 + wm * .012 - wh * .02);
    }
    // 霧黑：黑不到全黑、白不到全白
    R = Math.min(1, Math.max(0, R)) * (matteHi - matteLo) + matteLo;
    G = Math.min(1, Math.max(0, G)) * (matteHi - matteLo) + matteLo;
    B = Math.min(1, Math.max(0, B)) * (matteHi - matteLo) + matteLo;
    const x = b * size + r, y = g, j = (y * size * size + x) * 4;
    data[j] = Math.round(Math.min(1, Math.max(0, R)) * 255);
    data[j + 1] = Math.round(Math.min(1, Math.max(0, G)) * 255);
    data[j + 2] = Math.round(Math.min(1, Math.max(0, B)) * 255);
    data[j + 3] = 255;
  }
  return { size, data };
}

/** 底片顆粒：粗顆粒（放大的雜訊，有團塊感）＋細顆粒，用 overlay 疊，中間調最明顯 */
export function addGrain(x: CanvasRenderingContext2D, w: number, h: number, strength = 1) {
  const layer = (cw: number, ch: number, std: number, alpha: number) => {
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d')!;
    const img = g.createImageData(cw, ch);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      // 近似常態分布
      const n = (Math.random() + Math.random() + Math.random() - 1.5) * 2;
      const v = Math.max(0, Math.min(255, 128 + n * std));
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = alpha * strength;
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'medium';
    x.drawImage(c, 0, 0, w, h);
    x.restore();
  };
  layer(Math.round(w / 2.6), Math.round(h / 2.6), 46, .3);
  layer(w, h, 34, .16);
}

/**
 * 閃光的底片感（後鏡頭開閃光時一律套用；iPhone 的補光燈很弱、手機又會自動拉亮，拍出來會灰灰平平的）。
 * 1. 自動黑白點：把浮起的黑色拉回來、白色推到頂。
 * 2. S 曲線加對比，像直閃的硬光。
 * 3. 乘法衰減：中間被閃光打亮、邊緣掉光，黑色維持黑。
 * 4. 中間的室內黃光往中性拉，像閃光的白光蓋過去。
 * 對照圖：/mnt/project-files/plan/濾鏡色調對照/閃光加強對照.jpg（Joe 12/9）
 */
export const FLASH = { center: 1.15, edge: .38, contrast: .5 };
export function digitalFlash(x: CanvasRenderingContext2D, w: number, h: number) {
  const img = x.getImageData(0, 0, w, h), d = img.data, n = w * h;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2])]++;
  const pct = (p: number) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * p) return v / 255; } return 1; };
  const lo = Math.min(pct(.005), .3), hi = Math.max(pct(.996), .6), span = hi - lo;
  const ss = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const tone = (v: number) => { let c = Math.min(1, Math.max(0, (v / 255 - lo) / span)); c = c * (1 - FLASH.contrast) + c * c * (3 - 2 * c) * FLASH.contrast; return c * .93 + .035; };
  // 白平衡參考值用調過黑白點之後的平均
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < d.length; i += 16) { sr += tone(d[i]); sg += tone(d[i + 1]); sb += tone(d[i + 2]); }
  const m = (sr + sg + sb) / 3;
  const wr = Math.pow(m / Math.max(1e-6, sr), .6), wg = Math.pow(m / Math.max(1e-6, sg), .6), wb = Math.pow(m / Math.max(1e-6, sb), .6);
  const cx = w / 2, cy = h * .46;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = (y * w + xx) * 4;
    const dx = (xx - cx) / w, dy = (y - cy) / h;
    const t = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy * .45) / .5 - .1) / .9));
    const f = ss(0, 1, t), k = 1 - f, g = FLASH.center - (FLASH.center - FLASH.edge) * f;
    d[i] = Math.min(255, tone(d[i]) * (1 - k + wr * k) * g * 255);
    d[i + 1] = Math.min(255, tone(d[i + 1]) * (1 - k + wg * k) * g * 255);
    d[i + 2] = Math.min(255, tone(d[i + 2]) * (1 - k + wb * k) * g * 255);
  }
  x.putImageData(img, 0, 0);
}

/** 局部對比（clarity）：跟大範圍模糊後的亮度比，把中間調的明暗差拉開，五官比較立體 */
export function clarity(x: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  if (amt <= 0) return;
  // 先縮小兩次再放大，近似半徑約 18px 的高斯模糊（不靠 ctx.filter，iPhone 也能用）
  const mk = (cw: number, ch: number) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const cx = c.getContext('2d')!; cx.imageSmoothingQuality = 'high'; return [c, cx] as const; };
  const [a, ax] = mk(Math.round(w / 4), Math.round(h / 4)); ax.drawImage(x.canvas, 0, 0, a.width, a.height);
  const [b, bx] = mk(Math.round(w / 16), Math.round(h / 16)); bx.drawImage(a, 0, 0, b.width, b.height);
  ax.clearRect(0, 0, a.width, a.height); ax.drawImage(b, 0, 0, a.width, a.height);
  const [, fx] = mk(w, h); fx.drawImage(a, 0, 0, w, h);
  const blur = fx.getImageData(0, 0, w, h).data;
  const img = x.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = (.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) / 255;
    const Lb = (.299 * blur[i] + .587 * blur[i + 1] + .114 * blur[i + 2]) / 255;
    const k = (L - Lb) * amt * Math.min(1, Math.max(0, 1 - Math.abs(L - .5) * 1.2)) * 255;
    d[i] = Math.min(255, Math.max(0, d[i] + k)); d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + k)); d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + k));
  }
  x.putImageData(img, 0, 0);
}
