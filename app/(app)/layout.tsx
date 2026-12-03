import { redirect } from 'next/navigation';
import TabBar from '@/components/TabBar';
import { me } from '@/lib/state';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const p = await me();
  if (!p) redirect('/');
  return (<>
    <div className={p.kind === 'guest' ? '' : 'page'} style={p.kind === 'guest' ? { paddingBottom: 40 } : undefined}>{children}</div>
    {p.kind === 'player' && <TabBar />}
  </>);
}
