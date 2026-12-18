/**
 * iPhone 靜音鍵打開時，網頁用 Web Audio 發出的聲音會被靜音。
 * iOS 17 起可以把網頁的音訊類型設成 playback，跟音樂 app 一樣不受靜音鍵影響。
 * 要在使用者按下按鈕的當下呼叫。
 */
export function playThroughSilentSwitch() {
  try {
    const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (s && s.type !== 'playback') s.type = 'playback';
  } catch { /* 舊版 iOS 或其他瀏覽器沒有這個設定 */ }
}

/** 從影片的聲音找出開始唱的時間（毫秒）：10ms 一格算能量，取背景以上持續變大的第一個點 */
export async function findSingingStart(file: Blob): Promise<number> {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return 0;
  const ac = new AC();
  try {
    const buf = await ac.decodeAudioData(await file.arrayBuffer());
    const ch = buf.getChannelData(0), hop = Math.floor(buf.sampleRate * .01);
    const env: number[] = [];
    for (let i = 0; i + hop <= ch.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j += 2) s += ch[j] * ch[j]; env.push(Math.sqrt(s / (hop / 2))); }
    if (env.length < 50) return 0;
    const sorted = [...env].sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * .2)], peak = sorted[Math.floor(sorted.length * .97)];
    if (!(peak > floor * 2.2 && peak > .008)) return 0;
    const th = floor + (peak - floor) * .28;
    for (let i = 0; i < env.length - 3; i++) if (env[i] > th && env[i + 1] > th && env[i + 2] > th) return Math.max(0, i * 10 - 80);
    return 0;
  } catch { return 0; } finally { ac.close().catch(() => { }); }
}
