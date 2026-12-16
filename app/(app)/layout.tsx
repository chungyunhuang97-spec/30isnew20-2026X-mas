import { redirect } from 'next/navigation';
import TabBar from '@/components/TabBar';
import { me, canJoin, getSettings, today, liveOpenFor } from '@/lib/state';
import { EVENT_DATE } from '@/lib/config';
import { getLive } from '@/lib/live';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const p = await me();
  if (!p) redirect('/');
  const [settings, live] = await Promise.all([getSettings(), getLive()]);
  const eventDay = p.kind === 'player' && today(settings, p).date >= EVENT_DATE;
  // 交換者和用 LINE 登入的來賓有導覽列；來賓只有合唱、聖誕樹、LIVE
  const nav = canJoin(p);
  return (<>
    <div className={nav ? 'page' : ''} style={nav ? undefined : { paddingBottom: 40 }}>{children}</div>
    {nav && <TabBar guest={p.kind === 'guest'} eventDay={eventDay} liveOpen={liveOpenFor(live.phase, settings, p)} />}
  </>);
}
