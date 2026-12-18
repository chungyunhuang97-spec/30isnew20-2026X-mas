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
