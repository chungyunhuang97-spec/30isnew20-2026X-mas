import { redirect } from 'next/navigation';
import { me, getSettings, liveOpenFor } from '@/lib/state';
import { getLive } from '@/lib/live';
import LiveView from './LiveView';

export const dynamic = 'force-dynamic';

export default async function LivePage() {
  const p = (await me())!;
  const [s, live] = await Promise.all([getSettings(), getLive()]);
  if (!liveOpenFor(live.phase, s, p)) redirect('/home');
  return <LiveView kind={p.kind} />;
}
