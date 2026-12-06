import { redirect } from 'next/navigation';
import { me } from '@/lib/state';
import { cameraState } from '@/lib/camera';
import CameraView from './CameraView';

export const dynamic = 'force-dynamic';

export default async function CameraPage() {
  const p = await me();
  if (!p) redirect('/');
  if (p.kind !== 'player') redirect('/live');
  return <CameraView initial={await cameraState(p)} />;
}
