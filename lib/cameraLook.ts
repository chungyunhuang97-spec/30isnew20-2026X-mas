import type { Lut } from '@/lib/filmgl';
import { gradePixel, type Grade } from '@/lib/grade';
import { fujiPixel, PARTY_FUJI } from '@/lib/partyLut';

/**
 * 底片相機的成像參數。相機（CameraView）和後台的濾鏡設定器（/greenroom/tuner）都讀這裡，
 * 設定器調好按「複製參數」貼給 Claude，直接換掉下面的 CAMERA_LOOK 就好。
 * 設定器的「目前相機」就是 CAMERA_LOOK；GRADE_NEUTRAL 是不調色。
 *
 * 調色分兩層：先（可選）套富士底片感，再疊一層 grade 微調（GRADE_NEUTRAL 等於不調）。
 * 其他數字：smooth 磨皮、spot 去痘倍數、film 暗角、sharp 銳利、glGrain 細顆粒、clarity 局部對比、grain 粗顆粒、
 * halation 光暈（亮處往外暈一圈暖紅，底片的高光溢出，沒寫就是 0）。
 */
export type CameraLook = {
  fuji: boolean;
  grade: Grade;
  smooth: number; spot: number; film: number; sharp: number; glGrain: number; clarity: number; grain: number;
  halation?: number;
  /** 膚色上的銳化比例（1 照常、0 膚色不銳化，避免磨掉的痘疤被拉回來；沒寫就是 1） */
  skinSharp?: number;
  /** 自動白平衡強度（0 不動、1 拉成全中性），室內黃燈用；沒寫就是 0 */
  wb?: number;
  /** 冷暖（-1 偏冷藍、0 不動、1 偏暖黃），在調色最後做；沒寫就是 0 */
  temp?: number;
  /** 色調（-1 偏綠、0 不動、1 偏洋紅），跟冷暖一起在最後做；沒寫就是 0 */
  tint?: number;
  /** 底片濃度：整組調色（富士底色＋grade＋冷暖）跟原色混合的比例，0 是原色、1 是全套；沒寫就是 1 */
  strength?: number;
  /** 自動曝光：照臉（沒臉看整張）的亮度補曝光，0 關、1 全補；閃光照幾乎不動、室內沒閃光的會補亮。沒寫就是 0 */
  autoExpo?: number;
};

export const GRADE_NEUTRAL: Grade = {
  sat: 1, contrast: 0, lift: 0, white: 1, shadow: [0, 0, 0], mid: [0, 0, 0], high: [0, 0, 0],
  split: 0, teal: 0, skin: 0, neutral: [0, 0, 0], crush: 0, expo: 1,
};


/**
 * 12/16 Joe 說實拍「感覺好但沒有底片感」，色調方向的預設（濾鏡設定器「從這裡開始」可直接選來比）。
 * 共同做法：黑位不再壓死改成霧面抬起、亮部柔肩帶奶油色、暗部偏青綠（底片的色彩交叉）、加回暗角與光暈。
 * 質感（磨皮、去痘、顆粒）沿用 Joe 目前的數字。
 */
const KEEP = { smooth: .25, spot: 1.4, sharp: .21, glGrain: .31, clarity: .08, grain: .11 };
export const FILM_PRESETS: { id: string; label: string; look: CameraLook }[] = [
  // 12/25 DOMANI 現場開閃光偏黃：目前相機只收冷暖、偏色、光暈，其他不動
  { id: 'venue', label: '餐廳中性白', look: { fuji: true, smooth: .52, spot: 6.05, sharp: .31, glGrain: .08, clarity: .23, grain: .01, film: 0, halation: .3, strength: .67, grade: {
    sat: 1.02, contrast: .28, lift: .01, white: .84, shadow: [0, .004, .004], mid: [.004, .002, -.002], high: [.012, .008, .008],
    split: 0, teal: 0, skin: 1, neutral: [-.004, .004, .004], crush: .035, expo: 1.33 }, wb: .85, temp: -.15, autoExpo: 1 } },
  // 12/22 Joe 覺得富士、柯達調都太 over：淡底片兩款，濃度只用一半，膚色保護全開，對比、飽和都收
  { id: 'portra', label: '淡底片 Portra', look: { fuji: true, ...KEEP, film: .2, halation: .25, strength: .55, grade: {
    sat: .94, contrast: .08, lift: .03, white: .9, shadow: [.004, 0, -.004], mid: [.012, .006, -.012], high: [.018, .012, -.012],
    split: .15, teal: .15, skin: 1, neutral: [.004, .002, -.004], crush: .015, expo: 1 } } },
  { id: 'pro400h', label: '淡底片 400H', look: { fuji: true, ...KEEP, film: .2, halation: .2, strength: .5, grade: {
    sat: .9, contrast: -.04, lift: .04, white: .88, shadow: [-.012, .008, .014], mid: [0, .006, -.004], high: [.01, .014, -.004],
    split: .2, teal: .5, skin: 1, neutral: [-.004, .004, .004], crush: .01, expo: 1.02 } } },
  { id: 'instax', label: '拍立得', look: { fuji: true, ...KEEP, sharp: .12, film: .6, halation: .35, grade: {
    sat: .86, contrast: -.25, lift: .075, white: .82, shadow: [-.025, .012, .035], mid: [.012, .01, -.012], high: [.035, .028, -.025],
    split: .2, teal: .2, skin: .9, neutral: [-.01, .008, .016], crush: 0, expo: 1.05 } } },
  { id: 'superia', label: '富士閃光', look: { fuji: true, ...KEEP, film: .45, halation: .22, grade: {
    sat: .95, contrast: .05, lift: .045, white: .8, shadow: [-.03, .03, .012], mid: [.008, .004, -.01], high: [.025, .022, -.015],
    split: .3, teal: .45, skin: .9, neutral: [-.012, .014, .006], crush: .015, expo: 1.02 } } },
  { id: 'gold', label: '柯達暖金', look: { fuji: true, ...KEEP, film: .4, halation: .3, grade: {
    sat: 1, contrast: 0, lift: .05, white: .8, shadow: [.012, 0, -.012], mid: [.03, .016, -.03], high: [.045, .032, -.03],
    split: .15, teal: 0, skin: .8, neutral: [.008, .004, -.01], crush: .01, expo: 1.03 } } },
  { id: 'cinestill', label: '夜拍電影', look: { fuji: true, ...KEEP, film: .5, halation: .55, grade: {
    sat: .92, contrast: .2, lift: .04, white: .84, shadow: [-.035, .01, .04], mid: [.01, .002, -.008], high: [.04, .02, -.02],
    split: .5, teal: .3, skin: .85, neutral: [-.015, .004, .02], crush: .02, expo: 1.03 } } },
];


/**
 * 12/16 晚 Joe 實拍比較後選「夜拍電影」，磨皮去痘選 A 輕（磨皮 .45、去痘 2、膚色銳化 .3，對照 磨皮去痘-強度對照.jpg），
 * 並要臉部線條不要被磨掉：局部對比 clarity .22、對比 .26（對照 磨皮A-臉部線條對照.jpg）；顆粒調輕（grain .06、glGrain .18）。
 * 再之前（12/16 下午）是 Joe 用濾鏡設定器（/greenroom/tuner）調的室內閃光版：富士底色＋低對比、亮部柔肩 .75、黑位壓深，
 * 暗部整體壓暗、亮部偏冷，磨皮 .25、去痘 1.4，不加暗角。
 * 改版前（12/14）是 fuji＋GRADE_NEUTRAL，smooth .08、spot 1、film .45、sharp .35、glGrain .2、clarity 0、grain .26。
 */
// 12/17 下午 Joe 調整器的參數，12/18 依 DOMANI 現場（整排燈泡、暖黃木頭、窗戶）調：光暈 .85→.55、亮部 .96→.84、冷暖 -.88→-.45、白平衡 .99→.65
// 12/22 Joe 用設定器在自己給的戶外閃光照上調好（淡底片方向，濃度 .67）
export const CAMERA_LOOK: CameraLook = {
  fuji: true, smooth: .52, spot: 6.05, sharp: .31, glGrain: .08, clarity: .23, grain: .01, film: 0, halation: .78, strength: .67,
  grade: {
    sat: 1.02, contrast: .28, lift: .01, white: .84, shadow: [.024, .008, -.08], mid: [.018, .004, -.026], high: [.062, .026, -.004],
    split: 0, teal: 0, skin: 1, neutral: [-.004, .004, .004], crush: .035, expo: 1.33,
  },
  wb: .56, temp: .32, autoExpo: 1,
};

const isNeutral = (g: Grade) => JSON.stringify(g) === JSON.stringify(GRADE_NEUTRAL);

/** 把富士與 grade 合成一個 3D LUT（排法跟 filmgl 一樣：寬 size*size、高 size） */
export function cameraLut(look: CameraLook, size = 33): Lut {
  const data = new Uint8Array(size * size * size * 4);
  const plain = isNeutral(look.grade);
  const t = look.temp ?? 0, ti = look.tint ?? 0, k = Math.max(0, Math.min(1, look.strength ?? 1));
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const c0: [number, number, number] = [r / (size - 1), g / (size - 1), b / (size - 1)];
    let c: [number, number, number] = [...c0];
    if (look.fuji) c = fujiPixel(c[0], c[1], c[2], PARTY_FUJI);
    if (!plain) c = gradePixel(c[0], c[1], c[2], look.grade);
    if (t) c = [Math.min(1, c[0] * (1 + t * .07)), Math.min(1, c[1] * (1 + t * .012)), Math.min(1, c[2] * (1 - t * .08))];
    if (ti) c = [Math.min(1, c[0] * (1 + ti * .03)), Math.min(1, c[1] * (1 - ti * .06)), Math.min(1, c[2] * (1 + ti * .03))];
    if (k < 1) c = [c0[0] + (c[0] - c0[0]) * k, c0[1] + (c[1] - c0[1]) * k, c0[2] + (c[2] - c0[2]) * k];
    const j = (g * size * size + b * size + r) * 4;
    data[j] = Math.round(c[0] * 255); data[j + 1] = Math.round(c[1] * 255); data[j + 2] = Math.round(c[2] * 255); data[j + 3] = 255;
  }
  return { size, data };
}
