import { redirect } from 'next/navigation';
import TabBar from '@/components/TabBar';
import { me, getSettings, today, liveOpenFor } from '@/lib/state';
import { EVENT_DATE } from '@/lib/config';
import { getLive } from '@/lib/live';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const p = await me();
  if (!p) redirect('/');
  const [settings, live] = await Promise.all([getSettings(), getLive()]);
  const eventDay = p.kind === 'player' && today(settings, p).date >= EVENT_DATE;
  return (<>
    <div className={p.kind === 'guest' ? '' : 'page'} style={p.kind === 'guest' ? { paddingBottom: 40 } : undefined}>{children}</div>
    {p.kind === 'player' && <TabBar eventDay={eventDay} liveOpen={liveOpenFor(live.phase, settings, p)} />}
  </>);
}
