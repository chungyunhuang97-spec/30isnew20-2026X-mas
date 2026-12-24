import FilmPicker from '@/components/FilmPicker';
import { me, canJoin } from '@/lib/state';

export const dynamic = 'force-dynamic';

/** 合唱影片：大合唱錄完後，大家在這裡挑版型、挑尺寸、存到相簿。來賓當晚會被導到 /live，謝幕畫面也連到這裡 */
export default async function FilmPage() {
  return <FilmPicker nav={canJoin(await me())} />;
}
