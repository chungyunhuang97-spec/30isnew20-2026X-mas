import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/session';
import HostPanel from './HostPanel';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Greenroom Live', robots: { index: false, follow: false } };

export default async function GreenroomLive() {
  if (!(await isAdmin())) redirect('/greenroom');
  return <HostPanel />;
}
