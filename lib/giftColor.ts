/** 6 色絨毛禮物盒。依交換者在名單裡的順序分配，6 個人剛好各一色（前台樹下和後台首映夜一致） */
export const GIFT_COLORS = ['red', 'green', 'blue', 'pink', 'ivory', 'choco'] as const;
export type GiftColor = typeof GIFT_COLORS[number];
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
export function giftColorOf(id: string, orderedPlayerIds: string[]): GiftColor {
  const i = orderedPlayerIds.indexOf(id);
  return GIFT_COLORS[(i >= 0 ? i : hash(id)) % GIFT_COLORS.length];
}
