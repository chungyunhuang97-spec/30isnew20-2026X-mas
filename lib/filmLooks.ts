import { warmFilmLut, type Lut } from '@/lib/filmgl';
import { partyLut } from '@/lib/partyLut';

/**
 * 合唱成片的濾鏡。12/13 起錄影只留美肌，色調改在剪輯完整影片時選。
 * party 就是 12/13 以前錄影燒進去的那組（相機也還在用），其他是給 Joe 挑的替代方案。
 */
export type FilmLook = { id: string; label: string; note: string; lut: () => Lut | null; amount: number; film: number };

/** 霧面冷調：降飽和、黑位抬高、暗部偏青、亮部微暖，比較安靜 */
function softLut(size = 25): Lut {
  const data = new Uint8Array(size * size * size * 4);
  const curve = (x: number) => { const s = x * x * (3 - 2 * x); let y = .07 + (x * .55 + s * .45) * .86; if (y > .82) y = .82 + (y - .82) * .5; return y; };
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    let R = r / (size - 1), G = g / (size - 1), B = b / (size - 1);
    const L0 = .299 * R + .587 * G + .114 * B;
    R = L0 + (R - L0) * .78; G = L0 + (G - L0) * .8; B = L0 + (B - L0) * .82;
    R = curve(R); G = curve(G); B = curve(B);
    const L = .299 * R + .587 * G + .114 * B;
    const lo = Math.max(0, .45 - L) / .45, hi = Math.max(0, L - .6) / .4;
    R += -lo * .02 + hi * .018; G += lo * .008 + hi * .01; B += lo * .03 - hi * .02;
    const j = (g * size * size + b * size + r) * 4;
    data[j] = Math.round(Math.min(1, Math.max(0, R)) * 255);
    data[j + 1] = Math.round(Math.min(1, Math.max(0, G)) * 255);
    data[j + 2] = Math.round(Math.min(1, Math.max(0, B)) * 255);
    data[j + 3] = 255;
  }
  return { size, data };
}

export const FILM_LOOKS: FilmLook[] = [
  { id: 'party', label: '富士派對', note: '錄影原本的濾鏡，也是相機的色調', lut: () => partyLut(), amount: 1, film: 1 },
  { id: 'warm', label: '暖底片', note: '暖一點、對比高一點', lut: () => warmFilmLut(), amount: 1, film: .6 },
  { id: 'soft', label: '霧面冷調', note: '降飽和、比較安靜', lut: () => softLut(), amount: 1, film: .5 },
  { id: 'clean', label: '原色', note: '只有美肌，不調色', lut: () => null, amount: 0, film: 0 },
];
export const lookOf = (id?: string | null) => FILM_LOOKS.find(l => l.id === id) || FILM_LOOKS[0];
