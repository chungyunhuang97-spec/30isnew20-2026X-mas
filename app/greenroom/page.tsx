import type { Metadata } from 'next';
import { isAdmin } from '@/lib/session';
import AdminLogin from './AdminLogin';
import AdminDashboard from './AdminDashboard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Greenroom', robots: { index: false, follow: false } };

export default async function Greenroom() {
  return (await isAdmin()) ? <AdminDashboard /> : <AdminLogin />;
}
