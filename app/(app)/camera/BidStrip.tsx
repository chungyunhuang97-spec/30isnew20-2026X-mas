'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useCountdown } from '@/components/useLive';
import type { LiveState } from '@/lib/live';

const STEP = 50;
const kw = (k: string[]) => k.filter(Boolean).map(x => `#${x}`).join(' ') || '（沒填關鍵字）';

/** 相機頂端浮動的出價列：只在開標中、或有人要跟你換禮物時出現，平常不佔位置（Joe 12/10：拍照頁不要 header） */
export default function BidStrip({ s, now, load }: { s: LiveState; now: () => number; load: () => void }) {
  const lot = s.lot;
  const open = s.phase === 'auction' && lot?.state === 'open';
  const left = useCountdown(open ? lot!.endsAt : s.phase === 'endgame' ? s.endgame?.endsAt : null, now);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (open && left === 0 && lot?.endsAt && fired.current !== lot.endsAt) { fired.current = lot.endsAt; setTimeout(load, 250); }
  }, [open, left, lot, load]);

  const swapToMe = s.endgame?.swap?.state === 'pending' && s.endgame.swap.toMe;
  if (swapToMe) return (
    <Link href="/live" className="bidstrip urgent"><span className="cap" style={{ color: 'var(--candle)' }}>Swap</span><span style={{ flex: 1 }}>{s.endgame!.swap!.from} 想跟你換禮物</span><span className="bs-go">回 LIVE</span></Link>
  );
  if (!open || !lot) return null;

  const me = s.me;
  const top = lot.bids[0] || null;
  const minBid = (top?.amount || 0) + STEP;
  const secs = Math.ceil(left / 1000);
  const fee = me?.fee ?? 0;
  let block: string | null = null;
  const waiting = !lot.endsAt;
  if (waiting) block = '等待開始';
  else if (me?.fee == null) block = '沒有入座';
  else if (lot.isMine) block = '你的禮物';
  else if (me.gift) block = '已得標';
  else if (top?.mine) block = '你最高';
  else if (fee < minBid) block = '片酬不夠';

  const bid = async () => {
    setSending(true); setMsg('');
    try {
      const r = await fetch('/api/live/bid', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: minBid }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || '沒出到'); else navigator.vibrate?.(30);
    } catch { setMsg('網路不穩'); }
    setSending(false); load();
    setTimeout(() => setMsg(''), 2000);
  };

  return (
    <div className={`bidstrip${secs <= 5 ? ' urgent' : ''}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="bs-kw">{msg || kw(lot.card.kws)}</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginTop: 2 }}>
          <span className="thin" style={{ fontSize: 22 }}>{top ? top.amount.toLocaleString('en-US') : '—'}</span>
          <span className="faint" style={{ fontSize: 11 }}>{top ? `萬 · ${top.mine ? '你' : top.name}` : '還沒人出價'}</span>
        </div>
      </div>
      <span className="thin" style={{ fontSize: 30, color: secs <= 5 ? 'var(--candle)' : 'var(--cream)', minWidth: 38, textAlign: 'right' }}>{waiting ? '--' : String(secs).padStart(2, '0')}</span>
      <button className="bs-bid" disabled={!!block || sending} onClick={bid}>{block || `出 ${minBid.toLocaleString('en-US')}`}</button>
      <div className="bs-bar" style={{ transform: `scaleX(${waiting ? 1 : Math.min(1, left / 30000)})` }} />
    </div>
  );
}
