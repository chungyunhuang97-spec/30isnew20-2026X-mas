import { redirect } from 'next/navigation';
import TabBar from '@/components/TabBar';
import { me, getSettings, today } from '@/lib/state';
import { EVENT_DATE } from '@/lib/config';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const p = await me();
  if (!p) redirect('/');
  const eventDay = p.kind === 'player' && today(await getSettings(), p).date >= EVENT_DATE;
  return (<>
    <div className={p.kind === 'guest' ? '' : 'page'} style={p.kind === 'guest' ? { paddingBottom: 40 } : undefined}>{children}</div>
    {p.kind === 'player' && <TabBar eventDay={eventDay} />}
  </>);
}
