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
