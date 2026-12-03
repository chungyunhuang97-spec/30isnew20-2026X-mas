export const SUPABASE_URL = process.env.SUPABASE_URL || 'https://ydrhbolrhuwywdetfqzt.supabase.co';
export const LINE_CHANNEL_ID = process.env.LINE_CHANNEL_ID || '2012944772';
export const LIFF_ID = process.env.NEXT_PUBLIC_LIFF_ID || '2012944772-fcKDjkFX';
export const BUCKET = 'xmas-clips';
export const TZ = 'Asia/Taipei';

/** 倒數合唱：日期 → 第幾句。第 7 句 12/25 當天全員一支手機一起錄（第二階段）。 */
export const SCHEDULE: { date: string; line: number }[] = [
  { date: '2026-12-19', line: 1 },
  { date: '2026-12-20', line: 2 },
  { date: '2026-12-21', line: 3 },
  { date: '2026-12-22', line: 4 },
  { date: '2026-12-23', line: 5 },
  { date: '2026-12-24', line: 6 },
  { date: '2026-12-25', line: 7 },
];
export const DAILY_LINES = 6;
export const EVENT_DATE = '2026-12-25';
export const CLIP_SECONDS = 3;

/** Supabase publishable key：只用來收即時推播，本來就是公開的 */
export const SUPABASE_PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Q1FPnXZSw3U9YCojNEginw_5RHvwjul';
