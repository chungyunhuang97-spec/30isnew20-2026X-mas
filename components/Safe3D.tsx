'use client';
import { Component, type ReactNode } from 'react';

/**
 * 3D 畫面的保險：手機建立不了 WebGL（LINE 內建瀏覽器、低電量模式、舊手機、
 * 同時開太多 3D 被系統收回）時，只把這一塊換成備用畫面，頁面其他功能照常。
 */
export default class Safe3D extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn('3D 無法顯示，改用備用畫面', e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** 聖誕樹的備用畫面：靜態樹圖加一行說明 */
export function TreeFallback({ note = true }: { note?: boolean }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, pointerEvents: 'none' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/nav/tree-on.webp" alt="" width={168} height={168} style={{ width: 'min(42vw,168px)', height: 'auto', filter: 'drop-shadow(0 0 26px rgba(242,201,138,.32))' }} />
      {note && <p style={{ margin: 0, fontSize: 12, letterSpacing: '.08em', color: 'var(--t3)', textAlign: 'center', lineHeight: 1.7 }}>這支手機暫時顯示不了 3D 聖誕樹<br />不影響錄影、小卡和競標</p>}
    </div>
  );
}
