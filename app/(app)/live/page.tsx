import { redirect } from 'next/navigation';
import { me, getSettings, liveOpenFor } from '@/lib/state';
import { getLive } from '@/lib/live';
import LiveView from './LiveView';

export const dynamic = 'force-dynamic';

export default async function LivePage() {
  const p = await me();
  if (!p) redirect('/'); // 帳號被刪或解綁時，版面和頁面同時渲染，這裡要自己擋
  const [s, live] = await Promise.all([getSettings(), getLive()]);
  if (!liveOpenFor(live.phase, s, p)) redirect('/home');
  return <LiveView kind={p.kind} />;
}
