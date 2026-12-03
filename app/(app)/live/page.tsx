import { me } from '@/lib/state';
import LiveView from './LiveView';

export const dynamic = 'force-dynamic';

export default async function LivePage() {
  const p = (await me())!;
  return <LiveView kind={p.kind} />;
}
