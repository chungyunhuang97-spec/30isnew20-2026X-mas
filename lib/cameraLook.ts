import type { Lut } from '@/lib/filmgl';
import { gradePixel, type Grade } from '@/lib/grade';
import { fujiPixel, PARTY_FUJI } from '@/lib/partyLut';

/**
 * 底片相機的成像參數。相機（CameraView）和後台的濾鏡設定器（/greenroom/tuner）都讀這裡，
 * 設定器調好按「複製參數」貼給 Claude，直接換掉下面的 CAMERA_LOOK 就好。
 * 設定器的「目前相機」就是 CAMERA_LOOK；GRADE_NEUTRAL 是不調色。
 *
 * 調色分兩層：先（可選）套富士底片感，再疊一層 grade 微調（GRADE_NEUTRAL 等於不調）。
 * 其他數字：smooth 磨皮、spot 去痘倍數、film 暗角、sharp 銳利、glGrain 細顆粒、clarity 局部對比、grain 粗顆粒。
 */
export type CameraLook = {
  fuji: boolean;
  grade: Grade;
  smooth: number; spot: number; film: number; sharp: number; glGrain: number; clarity: number; grain: number;
};

export const GRADE_NEUTRAL: Grade = {
  sat: 1, contrast: 0, lift: 0, white: 1, shadow: [0, 0, 0], mid: [0, 0, 0], high: [0, 0, 0],
  split: 0, teal: 0, skin: 0, neutral: [0, 0, 0], crush: 0, expo: 1,
};

/**
 * 12/16 Joe 用濾鏡設定器（/greenroom/tuner）調的室內閃光版：富士底色＋低對比、亮部柔肩 .75、黑位壓深，
 * 暗部整體壓暗、亮部偏冷，磨皮 .25、去痘 1.4，不加暗角。
 * 改版前（12/14）是 fuji＋GRADE_NEUTRAL，smooth .08、spot 1、film .45、sharp .35、glGrain .2、clarity 0、grain .26。
 */
export const CAMERA_LOOK: CameraLook = {
  fuji: true,
  grade: {
    sat: 1.04, contrast: -.49, lift: 0, white: .75,
    shadow: [-.08, -.08, -.08], mid: [-.016, -.002, -.032], high: [-.062, -.08, .08],
    split: .44, teal: 0, skin: 1, neutral: [-.004, .008, .038], crush: .095, expo: 1.03,
  },
  smooth: .25, spot: 1.4, film: 0, sharp: .21, glGrain: .31, clarity: .08, grain: .11,
};

const isNeutral = (g: Grade) => JSON.stringify(g) === JSON.stringify(GRADE_NEUTRAL);

/** 把富士與 grade 合成一個 3D LUT（排法跟 filmgl 一樣：寬 size*size、高 size） */
export function cameraLut(look: CameraLook, size = 33): Lut {
  const data = new Uint8Array(size * size * size * 4);
  const plain = isNeutral(look.grade);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    let c: [number, number, number] = [r / (size - 1), g / (size - 1), b / (size - 1)];
    if (look.fuji) c = fujiPixel(c[0], c[1], c[2], PARTY_FUJI);
    if (!plain) c = gradePixel(c[0], c[1], c[2], look.grade);
    const j = (g * size * size + b * size + r) * 4;
    data[j] = Math.round(c[0] * 255); data[j + 1] = Math.round(c[1] * 255); data[j + 2] = Math.round(c[2] * 255); data[j + 3] = 255;
  }
  return { size, data };
}
