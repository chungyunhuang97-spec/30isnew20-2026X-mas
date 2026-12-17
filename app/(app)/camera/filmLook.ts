
const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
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

/**
 * 光暈（halation）：底片的感光層後面會反光，亮的地方（閃光打亮的臉、燈、白衣服）外圍暈出一圈偏紅橘的光。
 * 做法：抓亮部、縮小到 1/8 糊開、染成暖紅，用 screen 疊回去。
 */
export function halation(x: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  if (!amt || amt <= 0) return;
  const sw = Math.max(8, Math.round(w / 8)), sh = Math.max(8, Math.round(h / 8));
  const a = document.createElement('canvas'); a.width = sw; a.height = sh;
  const ax = a.getContext('2d')!; ax.imageSmoothingQuality = 'high';
  ax.drawImage(x.canvas, 0, 0, sw, sh);
  const img = ax.getImageData(0, 0, sw, sh), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = (.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) / 255;
    const k = Math.min(1, Math.max(0, (L - .62) / .3));
    const v = k * k * 255;
    d[i] = v; d[i + 1] = v * .42; d[i + 2] = v * .22; d[i + 3] = 255;
  }
  ax.putImageData(img, 0, 0);
  // 再縮小一次放大，糊得更開
  const b = document.createElement('canvas'); b.width = Math.max(4, Math.round(sw / 3)); b.height = Math.max(4, Math.round(sh / 3));
  const bx = b.getContext('2d')!; bx.imageSmoothingQuality = 'high'; bx.drawImage(a, 0, 0, b.width, b.height);
  x.save();
  x.globalCompositeOperation = 'screen';
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.globalAlpha = Math.min(1, amt * .9); x.drawImage(a, 0, 0, w, h);
  x.globalAlpha = Math.min(1, amt * .7); x.drawImage(b, 0, 0, w, h);
  x.restore();
}

/**
 * 自動白平衡（部分）：室內黃燈會讓整張偏黃。用中間亮度、不太飽和的像素平均當成「應該是灰色」的參考，
 * 往中性拉 amt（0 不動、1 完全拉成中性）。只拉一部分，保留現場的暖氣氛。
 */
export function autoWhite(x: CanvasRenderingContext2D, w: number, h: number, amt: number) {
  if (!amt || amt <= 0) return;
  const img = x.getImageData(0, 0, w, h), d = img.data;
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) {
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx < 40 || mx > 245 || mx - mn > 90) continue;
    sr += r; sg += g; sb += b; n++;
  }
  if (n < 50) return;
  const m = (sr + sg + sb) / 3;
  const k = (v: number) => Math.pow(m / Math.max(1, v), amt);
  const kr = k(sr), kg = k(sg), kb = k(sb);
  // 保持整體亮度不變
  const norm = 3 / (kr + kg + kb);
  const lr = kr * norm, lg = kg * norm, lb = kb * norm;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.min(255, d[i] * lr); d[i + 1] = Math.min(255, d[i + 1] * lg); d[i + 2] = Math.min(255, d[i + 2] * lb);
  }
  x.putImageData(img, 0, 0);
}
