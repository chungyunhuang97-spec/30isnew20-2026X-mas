import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import FilmTry from './FilmTry';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '選片試用', robots: { index: false, follow: false } };

/** 合唱影片選片頁的試用版：只在測試站和本機開，不用登入，影片是假的，不讀也不寫資料庫 */
export default function Page() {
  if (process.env.VERCEL_ENV === 'production') notFound();
  return <FilmTry />;
}
