import type { Metadata } from 'next';
import { isAdmin } from '@/lib/session';
import { me } from '@/lib/state';
import { canLab } from '@/lib/lab';
import AdminLogin from '../AdminLogin';
import Tuner from './Tuner';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Darkroom tuner', robots: { index: false, follow: false } };

/** 底片相機濾鏡設定器：上傳照片、拉滑桿即時看成像，調好複製參數 */
export default async function TunerPage() {
  // 主辦登入後台，或用主辦的 LINE 帳號（/lab 測試頁連過來）都能用
  return (await isAdmin()) || canLab(await me()) ? <Tuner /> : <AdminLogin />;
}
