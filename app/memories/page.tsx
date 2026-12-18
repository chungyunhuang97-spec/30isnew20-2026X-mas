import { redirect } from 'next/navigation';
import { me } from '@/lib/state';
import { isAdmin } from '@/lib/session';
import { memoriesFor } from '@/lib/camera';
import MemoriesView from './MemoriesView';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Memories · 30 is the New 20' };

export default async function MemoriesPage() {
  const [p, admin] = await Promise.all([me(), isAdmin()]);
  if (!p && !admin) redirect('/');
  const m = await memoriesFor(p, admin);
  return <MemoriesView open={m.open} test={m.test} admin={admin && !p} player={p?.kind === 'player'} photos={m.photos} />;
}
