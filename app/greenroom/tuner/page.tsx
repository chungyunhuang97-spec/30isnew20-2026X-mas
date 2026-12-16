import type { Metadata } from 'next';
import { isAdmin } from '@/lib/session';
import AdminLogin from '../AdminLogin';
import Tuner from './Tuner';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Darkroom tuner', robots: { index: false, follow: false } };

/** 底片相機濾鏡設定器：上傳照片、拉滑桿即時看成像，調好複製參數 */
export default async function TunerPage() {
  return (await isAdmin()) ? <Tuner /> : <AdminLogin />;
}
