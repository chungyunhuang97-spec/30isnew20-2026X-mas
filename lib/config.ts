export const SUPABASE_URL = process.env.SUPABASE_URL || 'https://ydrhbolrhuwywdetfqzt.supabase.co';
export const LINE_CHANNEL_ID = process.env.LINE_CHANNEL_ID || '2012944772';
export const LIFF_ID = process.env.NEXT_PUBLIC_LIFF_ID || '2012944772-fcKDjkFX';
export const BUCKET = 'xmas-clips';
export const TZ = 'Asia/Taipei';

/** 倒數合唱：日期 → 第幾句。前 3 句每人每天各錄一句；第 4 句 12/25 當晚在現場用一支手機錄全員。 */
export const SCHEDULE: { date: string; line: number }[] = [
  { date: '2026-12-22', line: 1 },
  { date: '2026-12-23', line: 2 },
  { date: '2026-12-24', line: 3 },
  { date: '2026-12-25', line: 4 },
];
/** 每人各自錄的句數 */
export const DAILY_LINES = 3;
/** 最後一句（現場全員合唱）是第幾句 */
export const FINAL_LINE = 4;
/** 樹上的燈串數；每錄一天亮 STRANDS / DAILY_LINES 段 */
export const STRANDS = 6;
export const EVENT_DATE = '2026-12-25';
/** 首映夜開演時間（台北） */
export const EVENT_START = '2026-12-25T19:30:00+08:00';
export const CLIP_SECONDS = 3;

/** Supabase publishable key：只用來收即時推播，本來就是公開的 */
export const SUPABASE_PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Q1FPnXZSw3U9YCojNEginw_5RHvwjul';
