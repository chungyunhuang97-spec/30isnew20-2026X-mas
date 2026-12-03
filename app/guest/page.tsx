import { redirect } from 'next/navigation';
import GuestForm from './GuestForm';
import { me } from '@/lib/state';
export const dynamic = 'force-dynamic';

export default async function Guest() {
  if (await me()) redirect('/home');
  return (
    <main className="wrap" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingBottom: 60 }}>
      <span className="cap">Special guest</span>
      <h1 className="disp" style={{ fontSize: 40, margin: '14px 0 8px' }}>Welcome <span className="it brick">in</span></h1>
      <p className="muted" style={{ fontSize: 13, margin: '0 0 30px' }}>特別來賓不用登入 LINE，留個暱稱就能一起合唱、一起點亮聖誕樹。</p>
      <GuestForm />
    </main>
  );
}
