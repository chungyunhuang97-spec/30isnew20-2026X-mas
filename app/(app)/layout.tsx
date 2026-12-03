import { redirect } from 'next/navigation';
import TabBar from '@/components/TabBar';
import { me } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const p = await me();
  if (!p) redirect('/');
  return (<>
    <div className="page">{children}</div>
    <TabBar guest={p.kind === 'guest'} />
  </>);
}
