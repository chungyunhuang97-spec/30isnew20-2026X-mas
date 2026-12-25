/**
 * 12/26 定案的聲音：木吉他配樂，全片同一個調。調接近的人當主唱，整句移最多約 3 個半音、快慢不動；差太多的人放小聲。
 * 這些在瀏覽器裡做音質不夠好，所以事先混好一整條。只有素材跟混音時用的完全一樣才能用，多一支、少一支或重錄都要重混。
 */
const MADE_FROM = [
  '1-1797940588679.mp4', '1-1797940877120.mp4', '1-1797942588589.mp4', '1-1797946166142.mp4', '1-1797948438297.mp4', '1-1798039314585.mp4', '1-1798121767406.mp4',
  '2-1797960182862.mp4', '2-1798036824774.mp4', '2-1798038582070.mp4', '2-1798038649431.mp4', '2-1798039818112.mp4', '2-1798087792491.mp4', '2-1798121851769.mp4',
  '3-1798121926453.mp4', '3-1798122192701.mp4', '3-1798124252381.mp4', '3-1798124501955.mp4', '3-1798126165780.mp4', '3-1798143728040.mp4', '3-1798184365689.mp4',
  '4-1798201361457.mp4',
];

/** 素材對得上就回傳混好的聲音，對不上回 null，照原本的方式用大家的原音混 */
export async function finalSound(urls: string[]): Promise<AudioBuffer | null> {
  const files = urls.map(u => new URL(u).pathname.split('/').pop()!).sort();
  if (files.join() !== [...MADE_FROM].sort().join()) return null;
  const r = await fetch('/api/admin/film/sound'); if (!r.ok) throw new Error('配樂下載失敗，請重新整理再試');
  return new OfflineAudioContext(2, 1, 48000).decodeAudioData(await r.arrayBuffer());
}
