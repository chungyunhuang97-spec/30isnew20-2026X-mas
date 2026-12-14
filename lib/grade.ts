import type { Lut } from '@/lib/filmgl';

/**
 * 合唱成片的調色。每一組濾鏡都是同一套參數做出來的 3D LUT，改色只要改下面 GRADES 的數字。
 * 12/14 依 Joe 給的參考圖（里斯本地鐵、圖書館、倫敦夜景）重做。
 */
export type Grade = {
  /** 飽和度，1 不變 */
  sat: number;
  /** 中間調對比，0 不變，正數拉高 */
  contrast: number;
  /** 黑位抬高（霧面），0 到 .15 */
  lift: number;
  /** 亮部壓低（柔肩），1 不變 */
  white: number;
  /** 暗部、中間、亮部各自偏的顏色（RGB 加減，約 -.08 到 .08） */
  shadow: [number, number, number];
  mid: [number, number, number];
  high: [number, number, number];
  /** 青橙分離：暖色（膚色、燈）往橘、冷色往青，0 到 1 */
  split: number;
  /** 綠色往青綠偏，0 到 1 */
  teal: number;
  /** 膚色保護：膚色區少吃一點色偏，0 到 1 */
  skin: number;
  /** 灰色、白牆這種沒什麼顏色的地方偏向的顏色（參考圖裡牆面、天空偏青就是這個） */
  neutral?: [number, number, number];
  /** 黑位壓深，0 到 .1（夜景用） */
  crush?: number;
  /** 黑白 */
  mono?: boolean;
  /** 整體曝光，1 不變 */
  expo?: number;
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ss = (e0: number, e1: number, x: number) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

/** 單一顏色套調色（0 到 1）。LUT 和預覽圖都用這個 */
export function gradePixel(R: number, G: number, B: number, p: Grade): [number, number, number] {
  const e = p.expo ?? 1;
  R *= e; G *= e; B *= e;
  let L = .2126 * R + .7152 * G + .0722 * B;
  // 膚色程度：紅大於綠大於藍、且不太飽和
  const skinW = p.skin * clamp((R - G) * 6) * clamp((G - B) * 5) * (1 - clamp((R - B - .45) * 4));
  if (p.mono) { R = G = B = L; }
  else {
    // 青橙分離：依色相把暖色推向橘、冷色推向青
    if (p.split) {
      const warm = clamp((R - B) * 2.2), cool = clamp((B - R) * 2.2 + (G - R) * 1.2);
      const k = p.split * (1 - skinW * .6);
      R += (warm * .06 - cool * .07) * k; G += (warm * .015 + cool * .02) * k; B += (-warm * .07 + cool * .06) * k;
    }
    if (p.neutral) {
      const ch = Math.max(R, G, B) - Math.min(R, G, B), w = clamp(1 - ch * 3.5) * (1 - skinW) * ss(.05, .35, L);
      R += p.neutral[0] * w; G += p.neutral[1] * w; B += p.neutral[2] * w;
    }
    if (p.teal) { const gd = Math.max(0, G - Math.max(R, B)); B += gd * .55 * p.teal; R -= gd * .2 * p.teal; }
    L = .2126 * R + .7152 * G + .0722 * B;
    const sat = p.sat + skinW * (1 - p.sat) * .5;
    R = L + (R - L) * sat; G = L + (G - L) * sat; B = L + (B - L) * sat;
  }
  // 對比：S 曲線
  const curve = (x: number) => {
    x = clamp(x);
    const s = x * x * (3 - 2 * x);
    let y = x + (s - x) * p.contrast;
    if (p.crush) y = clamp((y - p.crush) / (1 - p.crush));
    y = p.lift + y * (1 - p.lift);
    if (y > .75) y = .75 + (y - .75) * (p.white - .75) / .25;
    return y;
  };
  R = curve(R); G = curve(G); B = curve(B);
  L = .2126 * R + .7152 * G + .0722 * B;
  const lo = Math.pow(1 - ss(0, .5, L), 1.4), hi = ss(.55, 1, L), md = 1 - lo - hi * .8;
  const keep = 1 - skinW * .5;
  R += (p.shadow[0] * lo + p.mid[0] * md * keep + p.high[0] * hi);
  G += (p.shadow[1] * lo + p.mid[1] * md * keep + p.high[1] * hi);
  B += (p.shadow[2] * lo + p.mid[2] * md * keep + p.high[2] * hi);
  return [clamp(R), clamp(G), clamp(B)];
}

export function gradeLut(p: Grade, size = 33): Lut {
  const data = new Uint8Array(size * size * size * 4);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const [R, G, B] = gradePixel(r / (size - 1), g / (size - 1), b / (size - 1), p);
    const j = (g * size * size + b * size + r) * 4;
    data[j] = Math.round(R * 255); data[j + 1] = Math.round(G * 255); data[j + 2] = Math.round(B * 255); data[j + 3] = 255;
  }
  return { size, data };
}

/** 八組濾鏡（加上原色共九個選項）。film 是顆粒與暗角的量 */
export const GRADES: { id: string; label: string; note: string; film: number; g: Grade }[] = [
  { id: 'metro', label: '地鐵青橙', note: '參考里斯本地鐵：牆面與暗部青綠、膚色暖、黑位微霧', film: .45, g: {
    sat: .72, contrast: .4, lift: .07, white: .92, shadow: [-.05, .035, .05], mid: [.015, .01, -.02], high: [.04, .02, -.035], split: 1, teal: .9, skin: .75, neutral: [-.06, .03, .03] } },
  { id: 'library', label: '圖書館霧綠', note: '參考圖書館：低飽和、冷灰綠、很安靜', film: .4, g: {
    sat: .45, contrast: .18, lift: .1, white: .88, shadow: [-.03, .025, .018], mid: [-.025, .018, .005], high: [-.02, .012, .02], split: .2, teal: .7, skin: .55, neutral: [-.03, .02, .012], expo: 1.04 } },
  { id: 'london', label: '倫敦夜色', note: '參考倫敦夜景：黑很深、燈光橘、暗部藍綠', film: .35, g: {
    sat: .9, contrast: .75, lift: .0, white: .95, shadow: [-.05, .02, .07], mid: [.02, 0, -.03], high: [.06, .025, -.05], split: 1, teal: .6, skin: .6, crush: .06, expo: .9, neutral: [-.04, .01, .04] } },
  { id: 'tungsten', label: '酒館燭光', note: '跟網站一樣的酒紅與燭光金：暗部酒紅、亮部琥珀', film: .45, g: {
    sat: .85, contrast: .45, lift: .04, white: .92, shadow: [.06, -.02, .01], mid: [.035, .012, -.035], high: [.05, .03, -.03], split: .3, teal: 0, skin: .7, crush: .02 } },
  { id: 'portra', label: '柔光人像', note: '像 Portra 底片：膚色乾淨、亮部奶油、對比低', film: .35, g: {
    sat: .85, contrast: .1, lift: .05, white: .9, shadow: [-.01, .01, .035], mid: [.02, .01, -.012], high: [.035, .028, .005], split: .25, teal: .35, skin: .9, expo: 1.05 } },
  { id: 'forest', label: '森林綠電影', note: '黃綠中間調、降飽和、對比高，電影感最重', film: .5, g: {
    sat: .6, contrast: .6, lift: .03, white: .92, shadow: [-.035, .035, .015], mid: [.005, .035, -.045], high: [.03, .03, -.04], split: .3, teal: .2, skin: .55, neutral: [-.01, .03, -.015], crush: .03 } },
  { id: 'faded', label: '褪色拍立得', note: '黑位很霧、暗部帶洋紅、亮部偏青，像舊照片', film: .55, g: {
    sat: .68, contrast: .05, lift: .16, white: .86, shadow: [.045, -.01, .045], mid: [.015, 0, -.01], high: [-.025, .02, .03], split: .1, teal: .2, skin: .5 } },
  { id: 'mono', label: '黑白', note: '高反差黑白，顆粒重一點', film: .65, g: {
    sat: 0, contrast: .65, lift: .03, white: .95, shadow: [0, 0, 0], mid: [0, 0, 0], high: [0, 0, 0], split: 0, teal: 0, skin: 0, mono: true, crush: .03 } },
];
