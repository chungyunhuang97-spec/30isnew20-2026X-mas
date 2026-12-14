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

/**
 * 濾鏡（12/14 第二版）：用 Joe 的實際畫面調，每一組的臉部亮度都跟原色差不多，不會忽暗忽亮。
 * 地鐵青橙、柔光人像是 Joe 說最好的兩組（各加一個變化），其他三組是新的方向。sharp 是清晰度（0 到 1）。
 */
export const GRADES: { id: string; label: string; note: string; film: number; sharp?: number; g: Grade }[] = [
  { id: 'metro', label: '地鐵青橙', note: '參考里斯本地鐵：牆面與暗部青綠、膚色暖，對比強', film: .4, sharp: .4, g: {
    sat: .8, contrast: .78, lift: .03, white: .96, shadow: [-.06, .04, .06], mid: [.018, .01, -.024], high: [.045, .022, -.04], split: 1, teal: .9, skin: .75, neutral: [-.07, .035, .035], crush: .035, expo: 1.04 } },
  { id: 'metro2', label: '地鐵青橙・淡', note: '同一個方向、力道減半，比較日常', film: .3, sharp: .35, g: {
    sat: .88, contrast: .45, lift: .03, white: .96, shadow: [-.03, .02, .03], mid: [.01, .005, -.012], high: [.022, .011, -.02], split: .55, teal: .5, skin: .8, neutral: [-.035, .018, .018], crush: .015, expo: 1.02 } },
  { id: 'portra', label: '柔光人像', note: '像 Portra 底片：膚色乾淨、亮部奶油，清晰度加強', film: .25, sharp: .85, g: {
    sat: .92, contrast: .28, lift: .025, white: .94, shadow: [-.01, .01, .03], mid: [.02, .01, -.012], high: [.03, .024, .004], split: .25, teal: .35, skin: .9, expo: 1 } },
  { id: 'portra2', label: '柔光人像・暖', note: '柔光人像再暖一點，像傍晚的室內光', film: .25, sharp: .85, g: {
    sat: .95, contrast: .3, lift: .025, white: .94, shadow: [.005, .005, .02], mid: [.035, .016, -.025], high: [.04, .03, -.01], split: .3, teal: .15, skin: .9, expo: 1 } },
  { id: 'gold', label: '金色膠片', note: '像 Kodak Gold：黃金色調、紅色飽和，對比適中', film: .4, sharp: .5, g: {
    sat: 1.05, contrast: .4, lift: .035, white: .95, shadow: [.01, 0, -.01], mid: [.035, .025, -.04], high: [.04, .035, -.03], split: .2, teal: 0, skin: .7, crush: .01, expo: 1.01 } },
  { id: 'mist', label: '冷調霧青', note: '亮部帶一點青、黑位微霧，乾淨安靜但不灰暗', film: .3, sharp: .5, g: {
    sat: .78, contrast: .3, lift: .05, white: .95, shadow: [-.02, .015, .03], mid: [-.012, .008, .012], high: [-.02, .012, .025], split: .3, teal: .5, skin: .8, neutral: [-.02, .012, .02], expo: 1 } },
  { id: 'cine', label: '電影夜色', note: '青橙分離、黑色深，但臉維持亮度', film: .35, sharp: .45, g: {
    sat: .9, contrast: .6, lift: .01, white: .97, shadow: [-.045, .015, .055], mid: [.02, .004, -.02], high: [.045, .02, -.035], split: 1, teal: .55, skin: .75, crush: .04, expo: 1.07 } },
];
