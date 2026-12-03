'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE } from '@/lib/config';
import type { LiveState } from '@/lib/live';

/** 即時狀態：Supabase Realtime 推播觸發重抓，另有輪詢備援。回傳伺服器時間校正後的 now() */
export function useLive(asAdmin = false) {
  const [s, setS] = useState<LiveState | null>(null);
  const [online, setOnline] = useState(false);
  const offset = useRef(0);
  const busy = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      const t0 = Date.now();
      const r = await fetch(`/api/live/state${asAdmin ? '?as=admin' : ''}`, { cache: 'no-store' });
      if (r.status === 401) { location.href = asAdmin ? '/greenroom' : '/'; return; }
      if (r.ok) {
        const j = await r.json() as LiveState;
        const t1 = Date.now();
        offset.current = j.serverNow - (t0 + t1) / 2;
        setS(prev => (prev && prev.version === j.version && prev.serverNow > j.serverNow ? prev : j));
      }
    } catch { /* 網路抖一下，下次輪詢再來 */ }
    finally {
      busy.current = false;
      if (again.current) { again.current = false; load(); }
    }
  }, [asAdmin]);

  // 推播
  useEffect(() => {
    let ws: WebSocket | null = null; let hb: ReturnType<typeof setInterval> | undefined; let retry: ReturnType<typeof setTimeout> | undefined;
    let stop = false; let ref = 0;
    const connect = () => {
      if (stop) return;
      const url = SUPABASE_URL.replace(/^http/, 'ws') + `/realtime/v1/websocket?apikey=${SUPABASE_PUBLISHABLE}&vsn=1.0.0`;
      ws = new WebSocket(url);
      ws.onopen = () => {
        ws!.send(JSON.stringify({ topic: 'realtime:xmas-live', event: 'phx_join', ref: String(++ref), payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } } }));
        hb = setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) })), 25000);
      };
      ws.onmessage = ev => {
        try {
          const m = JSON.parse(ev.data);
          if (m.event === 'phx_reply' && m.topic === 'realtime:xmas-live') setOnline(m.payload?.status === 'ok');
          if (m.event === 'broadcast') load();
        } catch { /* ignore */ }
      };
      ws.onclose = () => { setOnline(false); clearInterval(hb); if (!stop) retry = setTimeout(connect, 3000); };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => { stop = true; clearInterval(hb); clearTimeout(retry); ws?.close(); };
  }, [load]);

  // 輪詢：開標中比較密，推播連上時放慢
  const open = s?.lot?.state === 'open' || s?.phase === 'endgame';
  useEffect(() => {
    load();
    const ms = open ? (online ? 2500 : 1200) : (online ? 8000 : 3000);
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, ms);
    const vis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [load, open, online]);

  const now = useCallback(() => Date.now() + offset.current, []);
  return { s, load, now, online };
}

/** 每 200ms 更新的倒數秒數 */
export function useCountdown(endsAt: string | null | undefined, now: () => number) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!endsAt) { setLeft(0); return; }
    const end = Date.parse(endsAt);
    const tick = () => setLeft(Math.max(0, end - now()));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [endsAt, now]);
  return left;
}
