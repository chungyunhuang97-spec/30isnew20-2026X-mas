'use client';
import { useEffect, useRef, useState } from 'react';
import type { LiveState } from '@/lib/live';

const SHOW_MS = 8000; // 跟 globals.css 的 peekNote 動畫一樣長
const KEY = 'xmas-peeks-seen';

/** 有人用掉偷看卡時，畫面正中跳出彈窗。Android 會震動；iPhone 網頁不支援震動，用彈窗抖動代替。
 *  只知道用了幾張，不知道是誰、看了哪一份。
 *  看過的張數記在這個分頁裡，切去別頁或拍照回來也補得到 */
export default function PeekNotice({ s }: { s: LiveState | null }) {
  const [n, setN] = useState(0);
  const seen = useRef<number | null>(null);
  const used = s?.phase === 'auction' ? s.peeksUsed : s ? 0 : null;
  useEffect(() => {
    if (used === null) return;
    if (seen.current === null) {
      try { const v = sessionStorage.getItem(KEY); if (v !== null) seen.current = Number(v); } catch { /* ignore */ }
    }
    const before = seen.current ?? used;
    seen.current = used;
    try { sessionStorage.setItem(KEY, String(used)); } catch { /* ignore */ }
    if (used <= before) return;
    setN(used - before);
    try { navigator.vibrate?.([180, 90, 180, 90, 320]); } catch { /* ignore */ }
  }, [used]);
  // 圖先載好，跳出來時才不會空一塊
  useEffect(() => { new Image().src = '/props/peek.png'; }, []);
  // 換下一次通知時重新計時
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => setN(0), SHOW_MS);
    return () => clearTimeout(t);
  }, [n, used]);
  if (!n) return null;
  // 按「確定」關掉；沒按的話 8 秒後自己消失（主辦的大畫面才不會卡住）。彈窗以外照樣可以按
  return (
    <div key={used} className="peek-note" role="status">
      <div className="pn-box">
        <span className="cap">Prop card</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/props/peek.png" alt="" width={108} height={108} />
        <div className="disp pn-en">Peek <span className="it brick">card</span></div>
        <p className="pn-zh">{n > 1 ? `有 ${n} 個人使用了偷看卡` : '有人使用了偷看卡'}</p>
        <p className="pn-sub">正在偷看沒公開的關鍵字</p>
        <button className="btn solid" onClick={() => setN(0)}>確定</button>
      </div>
    </div>
  );
}
