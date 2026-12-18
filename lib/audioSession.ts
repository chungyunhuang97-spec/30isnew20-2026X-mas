type AS = { type: string };
function session(): AS | undefined {
  return (navigator as Navigator & { audioSession?: AS }).audioSession;
}

/**
 * iPhone 靜音鍵打開時，網頁用 Web Audio 發出的聲音會被靜音。
 * iOS 17 起可以把網頁的音訊類型設成 playback，跟音樂 app 一樣不受靜音鍵影響。
 * 要在使用者按下按鈕的當下呼叫。
 * 注意：playback 會讓網頁拿不到麥克風，所以錄影頁已經切成 play-and-record 時不要改回來。
 */
export function playThroughSilentSwitch() {
  try {
    const s = session();
    if (s && s.type !== 'playback' && s.type !== 'play-and-record') s.type = 'playback';
  } catch { /* 舊版 iOS 或其他瀏覽器沒有這個設定 */ }
}

/** 錄影前呼叫：可以同時播放與收音，一樣不受靜音鍵影響。 */
export function allowMicrophone() {
  try {
    const s = session();
    if (s && s.type !== 'play-and-record') s.type = 'play-and-record';
  } catch { /* 沒有這個設定就照瀏覽器預設 */ }
}

/** 還是拿不到麥克風時，交回瀏覽器自動決定。 */
export function resetAudioSession() {
  try {
    const s = session();
    if (s) s.type = 'auto';
  } catch { }
}
