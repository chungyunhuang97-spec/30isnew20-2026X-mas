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
type FujiOpt = { wine: number; matteLo: number; matteHi: number; sat?: number; lift?: number; magenta?: number; shadow?: number };
function fujiLut(size: number, opt: FujiOpt): Lut {
  const { wine, matteLo, matteHi, sat = .86, lift = 0, magenta = 1, shadow = 1 } = opt;
  const data = new Uint8Array(size * size * size * 4);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    let R = r / (size - 1), G = g / (size - 1), B = b / (size - 1);
    let L = .299 * R + .587 * G + .114 * B;
    R = L + (R - L) * sat; G = L + (G - L) * sat; B = L + (B - L) * sat;
    const gdom = Math.max(0, G - Math.max(R, B)), rdom = Math.max(0, R - Math.max(G, B));
    B += gdom * .35; R -= gdom * .12;   // 綠色帶青
    B += rdom * .1 * magenta; G -= rdom * .04 * magenta; // 紅與膚色帶一點洋紅
    if (lift) { R += lift * (1 - R); G += lift * (1 - G); B += lift * (1 - B); } // 提亮
    R = curve(R); G = curve(G); B = curve(B);
    L = .299 * R + .587 * G + .114 * B;
    const lo = Math.pow(1 - ss(0, .5, L), 1.5), hi = ss(.55, 1, L);
    R += -lo * .035 * shadow + hi * .02;
    G += lo * .02 * shadow + hi * .012;
    B += lo * .03 * shadow - hi * .035;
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


/**
 * 相機與合唱錄影共用的色調。
 * 12/11 Joe 自拍試拍後選「A 富士提亮」：保留富士底片感，但少霧黑、亮一點、膚色乾淨。
 * 對照圖：/mnt/project-files/plan/濾鏡色調對照/自拍-色調與美肌對照.jpg
 * （前一版「4 富士底片感」是 { wine: .3, matteLo: .05, matteHi: .92 }）
 */
export function partyLut(size = 33): Lut {
  return fujiLut(size, { wine: .2, matteLo: .025, matteHi: .965, sat: .95, lift: .06, magenta: .6, shadow: .6 });
}
