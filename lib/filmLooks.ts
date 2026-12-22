import type { Lut } from '@/lib/filmgl';
import { GRADES, gradeLut } from '@/lib/grade';

/**
 * 合唱成片的濾鏡。12/14 起流程改成：先產生不調色的完整影片，再在後台即時切換濾鏡比較，選好再存成正式的完整影片。
 * 調色數字在 lib/grade.ts。之後底片相機也會從這裡面挑一組。
 */
export type FilmLook = { id: string; label: string; note: string; lut: () => Lut | null; amount: number; film: number; sharp: number };

const cache = new Map<string, Lut>();
export const FILM_LOOKS: FilmLook[] = [
  { id: 'clean', label: '原色', note: '不調色', lut: () => null, amount: 0, film: 0, sharp: 0 },
  // 純黑維持純黑，字幕帶和片尾的黑底才不會被濾鏡染色
  ...GRADES.map(g => ({
    id: g.id, label: g.label, note: g.note, amount: 1, film: g.film, sharp: g.sharp ?? 0,
    lut: () => { let l = cache.get(g.id); if (!l) { l = gradeLut(g.g); l.data.fill(0, 0, 3); cache.set(g.id, l); } return l; },
  })),
];
export const lookOf = (id?: string | null) => FILM_LOOKS.find(l => l.id === id) || FILM_LOOKS[0];
