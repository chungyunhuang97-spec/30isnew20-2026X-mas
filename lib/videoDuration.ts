/**
 * 瀏覽器錄出來的影片（MediaRecorder）常常沒寫長度，duration 會是 Infinity 或只算到第一段。
 * 一律先跳到最後面，讓瀏覽器讀完整支算出真正長度，再跳回原位。
 */
export function fixDuration(v: HTMLVideoElement, done: (d: number) => void) {
  const back = v.currentTime;
  let finished = false;
  const finish = () => {
    if (finished) return;
    const d = v.duration;
    if (!Number.isFinite(d) || d <= 0) return;
    finished = true;
    v.removeEventListener('seeked', finish);
    v.currentTime = back; done(d);
  };
  // 跳到最後時 durationchange 可能比 seeked 晚到，晚到的也收
  const late = () => { if (!finished) return; const d = v.duration; if (Number.isFinite(d) && d > 0) done(d); };
  v.addEventListener('seeked', finish);
  v.addEventListener('durationchange', late);
  v.currentTime = 1e7;
  setTimeout(() => { if (!finished && Number.isFinite(v.duration) && v.duration > 0) finish(); }, 3000);
}
