import type { Lut } from '@/lib/filmgl';

const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const curve = (x: number) => {
  x = clamp(x);
  const s = x * x * (3 - 2 * x);
  const y = .018 + (x * .5 + s * .5) * .96; // 黑位只抬一點、對比比較立體
  return y > .82 ? .82 + (y - .82) * .72 : y; // 亮部柔肩
};

/**
 * 相機與合唱錄影共用的色調。
 * 12/9 Joe 選「C 淡富士＋熱紅酒 輕」；12/10 戶外試拍回饋太黃、太粉、不立體，改成「收黃收粉」版：
 * 淡富士：飽和 .95、綠帶一點青、色溫幾乎中性、黑位壓低。
 * 熱紅酒：暗部一點酒紅、中間調微粉、亮部奶油暖，強度 WINE（.6 → .25）。
 * 對照圖：/mnt/project-files/plan/濾鏡色調對照/清晰度與色調對照-含閃光.jpg
 */
const WINE = .25;
export function partyLut(size = 33): Lut {
  const data = new Uint8Array(size * size * size * 4);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    let R = r / (size - 1), G = g / (size - 1), B = b / (size - 1);
    let L = .299 * R + .587 * G + .114 * B;
    R = L + (R - L) * .95; G = L + (G - L) * .95; B = L + (B - L) * .95;
    const gd = Math.max(0, G - Math.max(R, B));
    B += gd * .2; R -= gd * .06;
    R *= 1.005; B *= .995;
    R = curve(R); G = curve(G); B = curve(B);
    L = .299 * R + .587 * G + .114 * B;
    const lo = 1 - ss(0, .45, L), mid = ss(.15, .5, L) * (1 - ss(.55, .9, L)), hi = ss(.6, 1, L);
    R += WINE * (lo * .045 + mid * .03 + hi * .012);
    G -= WINE * (lo * .03 + mid * .022 - hi * .004);
    B += WINE * (lo * .03 + mid * .012 - hi * .02);
    const j = (g * size * size + b * size + r) * 4;
    data[j] = Math.round(clamp(R) * 255);
    data[j + 1] = Math.round(clamp(G) * 255);
    data[j + 2] = Math.round(clamp(B) * 255);
    data[j + 3] = 255;
  }
  return { size, data };
}
