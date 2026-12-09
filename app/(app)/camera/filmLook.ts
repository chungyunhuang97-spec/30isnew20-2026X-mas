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
export function fujiLut(size = 33): Lut {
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
 * 數位直閃（後鏡頭沒有補光燈時，例如 iPhone 網頁）：Joe 12/9 實拍發現舊版 soft-light 會把暗部洗白。
 * 1. 自動黑白點：暗室裡手機自動曝光會讓黑色浮起，拉回來讓暗部夠深。
 * 2. 乘法衰減：中間被閃光打亮、邊緣快速掉光，黑色維持黑。
 * 3. 中間的偏色往中性拉一半，像閃光的白光蓋過室內黃光。
 * 對照圖：/mnt/project-files/plan/濾鏡色調對照/閃光對照.jpg
 */
export function digitalFlash(x: CanvasRenderingContext2D, w: number, h: number) {
  const img = x.getImageData(0, 0, w, h), d = img.data, n = w * h;
  const hist = new Uint32Array(256); let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < d.length; i += 4) {
    hist[Math.round(.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2])]++;
    sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
  }
  const pct = (p: number) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * p) return v / 255; } return 1; };
  const lo = Math.min(pct(.005), .3), hi = Math.max(pct(.996), .6);
  const m = (sr + sg + sb) / 3 / n;
  const wr = Math.sqrt(m / Math.max(1, sr / n)), wg = Math.sqrt(m / Math.max(1, sg / n)), wb = Math.sqrt(m / Math.max(1, sb / n));
  const ss = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const span = hi - lo, cx = w / 2, cy = h * .44;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const i = (y * w + xx) * 4;
    const dx = (xx - cx) / w, dy = (y - cy) / h;
    const t = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy * .45) / .5 - .15) / .85));
    const k = 1 - ss(0, 1, t), g = 1.12 - .62 * ss(0, 1, t);
    const lv = (v: number) => (Math.min(1, Math.max(0, (v / 255 - lo) / span)) * .905 + .045);
    let r = lv(d[i]), gg = lv(d[i + 1]), b = lv(d[i + 2]);
    r *= (1 - k + wr * k) * g * .99; gg *= (1 - k + wg * k) * g; b *= (1 - k + wb * k) * g * 1.02;
    d[i] = Math.min(255, r * 255); d[i + 1] = Math.min(255, gg * 255); d[i + 2] = Math.min(255, b * 255);
  }
  x.putImageData(img, 0, 0);
}
