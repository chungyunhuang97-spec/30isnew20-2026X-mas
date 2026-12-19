'use client';
import { useEffect } from 'react';
import { storedHandoff, pollHandoff } from '@/lib/handoff-client';

/** 主畫面 App 被 iOS 重開回到首頁時：如果剛剛已經去 LINE 登入過，直接接手登入狀態 */
export default function HandoffResume() {
  useEffect(() => {
    const check = async () => {
      const c = storedHandoff();
      if (!c) return;
      const next = await pollHandoff(c);
      if (next) window.location.replace(next);
    };
    check();
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return null;
}
