'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import GiftCard from '@/components/GiftCard';
import Sheet from '@/components/Sheet';
import { useLive, useCountdown } from '@/components/useLive';
import type { LiveState } from '@/lib/live';

const FeeEnvelope3D = dynamic(() => import('@/components/FeeEnvelope3D'), { ssr: false });
const STEP = 50;
const pad = (n: number | null | undefined) => (n ? String(n).padStart(2, '0') : '--');
const wan = (n: number | null | undefined) => (n == null ? '--' : n.toLocaleString('en-US'));

async function post(url: string, body: object = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '失敗了');
  return j;
}

/** 進入終局時：Android 震動；iPhone 不支援震動，改閃屏加提示音 */
function alarm() {
  try { navigator.vibrate?.([220, 120, 220, 120, 420]); } catch { /* ignore */ }
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    [0, .18, .36].forEach((t, i) => {
      const o = ac.createOscillator(); const g = ac.createGain();
      o.type = 'sine'; o.frequency.value = [660, 880, 1320][i];
      g.gain.setValueAtTime(0, ac.currentTime + t);
      g.gain.linearRampToValueAtTime(.18, ac.currentTime + t + .02);
      g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + t + .3);
      o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + .32);
    });
  } catch { /* ignore */ }
}

export default function LiveView({ kind }: { kind: 'player' | 'guest' }) {
  const { s, load, now } = useLive();
  const [toast, setToast] = useState('');
  const [flash, setFlash] = useState(false);
  const prevPhase = useRef<string | null>(null);

  useEffect(() => {
    if (!s) return;
    if (prevPhase.current && prevPhase.current !== 'endgame' && s.phase === 'endgame') {
      alarm(); setFlash(true); setTimeout(() => setFlash(false), 1400);
    }
    prevPhase.current = s.phase;
  }, [s]);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2200); };
  const act = async (url: string, body: object = {}, okMsg?: string) => {
    try { const j = await post(url, body); if (okMsg) say(okMsg); await load(); return j; }
    catch (e) { say((e as Error).message); await load(); return null; }
  };

  if (!s) return <main className="wrap" style={{ paddingTop: 60 }}><div className="skel" style={{ width: 120 }} /><div className="skel" style={{ width: '70%', marginTop: 18, height: 40 }} /></main>;

  return (
    <main style={{ minHeight: '100dvh' }}>
      <div className="wrap row" style={{ paddingTop: 22 }}>
        <span className="cap">Premiere night · Live</span>
        <span className="cap">{PHASE_EN[s.phase]}</span>
      </div>
      {s.phase === 'pre' && <Pre />}
      {s.phase === 'checkin' && <Checkin s={s} kind={kind} act={act} />}
      {s.phase === 'draw' && <Draw s={s} kind={kind} />}
      {s.phase === 'auction' && <Auction s={s} kind={kind} act={act} now={now} load={load} />}
      {s.phase === 'settled' && <Settled s={s} kind={kind} />}
      {s.phase === 'endgame' && <Endgame s={s} kind={kind} act={act} now={now} />}
      {(s.phase === 'unwrap' || s.phase === 'done') && <Unwrap s={s} />}
      {toast && <div className="toast" role="status">{toast}</div>}
      {flash && <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 90, background: '#fff', animation: 'flashOut 1.4s ease-out forwards', pointerEvents: 'none' }} />}
      <style>{`@keyframes flashOut{0%{opacity:.95}15%{opacity:.2}30%{opacity:.85}100%{opacity:0}}
      @keyframes rise{from{opacity:0;transform:translateY(14px)}}
      .rise{animation:rise .6s cubic-bezier(.2,.8,.2,1) both}`}</style>
    </main>
  );
}

const PHASE_EN: Record<string, string> = {
  pre: 'Doors 19:30', checkin: 'Check-in', draw: 'Casting', auction: 'Auction', settled: 'Hammer down',
  endgame: 'Final call', unwrap: 'Credits', done: 'Credits',
};

type Act = (url: string, body?: object, okMsg?: string) => Promise<unknown>;
type P = { s: LiveState; kind: 'player' | 'guest' };

function Title({ en, it, sub }: { en: string; it?: string; sub?: string }) {
  return (
    <div style={{ marginTop: 28 }}>
      <h1 className="disp rise" style={{ fontSize: 'clamp(38px,11vw,52px)', margin: 0 }}>{en}{it && <> <span className="it brick">{it}</span></>}</h1>
      {sub && <p className="muted rise" style={{ fontSize: 13, margin: '10px 0 0', animationDelay: '.08s' }}>{sub}</p>}
    </div>
  );
}

function Pre() {
  return (
    <div className="wrap">
      <Title en="Tonight," it="19:30" sub="12/25 在 DOMANI。開場後這一頁會自動切換成報到、抽片酬和競標，不用重新整理。" />
      <hr className="hair" style={{ margin: '34px 0 16px' }} />
      <ol className="muted" style={{ fontSize: 13, paddingLeft: 18, margin: 0, lineHeight: 2.1 }}>
        <li>到場按「我到了」報到</li>
        <li>抽出你的片酬和一張道具卡</li>
        <li>禮物依序開標，用片酬出價</li>
        <li>最後 60 秒終局，然後拆禮物</li>
      </ol>
    </div>
  );
}

function Roster({ s, mode }: { s: LiveState; mode: 'checkin' | 'gift' }) {
  return (
    <div style={{ marginTop: 26 }}>
      {s.roster.map(r => {
        const on = mode === 'checkin' ? r.checkedIn : r.hasGift;
        return (
          <div key={r.id} className="row" style={{ padding: '11px 0', borderBottom: '1px solid var(--hair)', alignItems: 'center' }}>
            <span style={{ fontSize: 15, color: on ? 'var(--t1)' : 'var(--t3)' }}>{r.name}</span>
            <span className="cap" style={{ color: on ? 'var(--candle)' : 'var(--t3)' }}>
              {mode === 'checkin' ? (on ? 'Here' : 'On the way') : (on ? `Lot ${pad(r.giftNo)}` : '—')}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Checkin({ s, kind, act }: P & { act: Act }) {
  const here = s.roster.filter(r => r.checkedIn).length;
  return (
    <div className="wrap">
      <Title en="You made" it="it." sub={kind === 'guest' ? '交換者正在報到，等一下競標開始時這頁會跟著直播。' : s.me?.checkedIn ? '報到完成。等大家到齊，主辦就會開始抽片酬。' : '到了現場再按，主辦會看到你已入座。'} />
      {kind === 'player' && !s.me?.checkedIn && (
        <button className="btn solid rise" style={{ marginTop: 26 }} onClick={() => act('/api/live/checkin', {}, '報到完成')}>我到了</button>
      )}
      <div className="row" style={{ marginTop: 34 }}><span className="cap">Cast</span><span className="cap">{here} / {s.roster.length}</span></div>
      <Roster s={s} mode="checkin" />
    </div>
  );
}

function Draw({ s, kind }: P) {
  const me = s.me;
  const key = `xmas-fee-seen-${me?.id}-${me?.baseFee}`;
  const [shown, setShown] = useState(false);
  const [seenInit, setSeenInit] = useState(false);
  useEffect(() => { try { const v = localStorage.getItem(key) === '1'; setShown(v); setSeenInit(v); } catch { /* ignore */ } }, [key]);
  const reveal = () => { setShown(true); try { localStorage.setItem(key, '1'); } catch { /* ignore */ } };

  if (kind === 'guest' || !me?.baseFee) return (
    <div className="wrap"><Title en="Casting" it="fees" sub={kind === 'guest' ? '交換者正在看自己的片酬和道具卡。片酬多少只有本人知道。' : '這一輪你沒有入座，等主辦處理。'} /></div>
  );
  return (
    <div className="wrap">
      <Title en="Your" it="casting fee" sub="片酬只有你自己看得到。每一輪沒得標，片酬再加 100 萬。" />
      <FeeEnvelope3D fee={me.baseFee} name={s.roster.find(r => r.id === me.id)?.name || ''} seen={seenInit} onReveal={reveal} />
      {shown && <PropReveal prop={me.prop} pid={me.id} />}
      <p className="faint" style={{ fontSize: 12, marginTop: 22 }}>主辦開出第一件禮物後，畫面會自動切換。</p>
    </div>
  );
}

/** 片酬揭曉後，再按一下才翻出道具卡，讓大家好好讀規則 */
function PropReveal({ prop, pid }: { prop: 'peek' | 'swap' | null; pid: string }) {
  const key = `xmas-prop-seen-${pid}-${prop}`;
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(key) === '1'); } catch { /* ignore */ } }, [key]);
  if (!prop) return null;
  if (open) return <PropCard prop={prop} />;
  return (
    <button className="rise" onClick={() => { setOpen(true); try { localStorage.setItem(key, '1'); } catch { /* ignore */ } }}
      style={{ all: 'unset', boxSizing: 'border-box', display: 'block', width: '100%', marginTop: 18, padding: '18px 20px', borderRadius: 16, cursor: 'pointer', animationDelay: '.5s',
        background: 'linear-gradient(135deg,rgba(251,239,223,.09),rgba(251,239,223,.03) 55%,rgba(251,239,223,.06))', border: '1px solid rgba(242,201,138,.42)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.14), 0 0 0 0 rgba(242,201,138,.3)', animation: 'rise .6s cubic-bezier(.2,.8,.2,1) .5s both, propPulse 2.4s ease-in-out 1.2s infinite' }}>
      <div className="row" style={{ alignItems: 'center' }}>
        <span><span className="cap" style={{ color: 'var(--candle)' }}>One more envelope</span>
          <span style={{ display: 'block', fontSize: 16, marginTop: 6, color: 'var(--t1)' }}>你還有一張道具卡</span></span>
        <span className="cap" style={{ color: 'var(--t1)', border: '1px solid rgba(251,239,223,.3)', borderRadius: 99, padding: '8px 14px' }}>翻開</span>
      </div>
      <style>{`@keyframes propPulse{0%,100%{box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 0 0 0 rgba(242,201,138,0)}50%{box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 0 0 6px rgba(242,201,138,.1)}}`}</style>
    </button>
  );
}

function PropCard({ prop, used }: { prop: 'peek' | 'swap' | null; used?: boolean }) {
  if (!prop) return null;
  const t = prop === 'peek'
    ? { en: 'Peek', zh: '偷看卡', d: '競標時按「使用道具卡」，可以看到這份禮物沒公開的第四個關鍵字。整場只能用一次，倒數最後 5 秒不能用，這件結標後就看不到了。' }
    : { en: 'Swap', zh: '換物卡', d: '全部禮物分完後有 60 秒終局，畫面會跳出來問你要不要用。選一個人，你們的禮物立刻交換，對方不能拒絕。不能換到你自己準備的禮物。' };
  return (
    <div style={{ marginTop: 18, padding: '18px 20px', border: '1px solid rgba(242,201,138,.35)', borderRadius: 16, opacity: used ? .45 : 1, background: 'linear-gradient(135deg,rgba(251,239,223,.08),rgba(251,239,223,.02))', animation: 'propFlip .7s cubic-bezier(.2,.8,.2,1) both', transformOrigin: '50% 50%' }}>
      <style>{`@keyframes propFlip{from{opacity:0;transform:perspective(800px) rotateY(-80deg)}}`}</style>
      <div className="row"><span className="disp" style={{ fontSize: 22 }}>{t.en}<span className="it brick" style={{ marginLeft: 6 }}>card</span></span><span className="cap">{used ? 'Used' : t.zh}</span></div>
      <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0', lineHeight: 1.8 }}>{t.d}</p>
    </div>
  );
}

function Auction({ s, kind, act, now, load }: P & { act: Act; now: () => number; load: () => void }) {
  const lot = s.lot;
  const left = useCountdown(lot?.state === 'open' ? lot.endsAt : null, now);
  const top = lot?.bids[0] || null;
  const minBid = (top?.amount || 0) + STEP;
  const [amt, setAmt] = useState(minBid);
  const [sending, setSending] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);
  const me = s.me;

  // 別人出價後，把我的金額推到最低可出價
  useEffect(() => { setAmt(a => Math.max(a, minBid)); }, [minBid]);
  useEffect(() => { setAmt(minBid); }, [lot?.no]); // eslint-disable-line react-hooks/exhaustive-deps
  // 時間到時立刻抓一次，讓結標快一點出現
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (lot?.state === 'open' && left === 0 && lot.endsAt && fired.current !== lot.endsAt) {
      fired.current = lot.endsAt; setTimeout(load, 250);
    }
  }, [left, lot, load]);

  if (!lot) return (
    <div className="wrap"><Title en="Next" it="lot" sub="主辦正在準備下一件禮物。" />{s.results.length > 0 && <Results s={s} />}</div>
  );

  const secs = Math.ceil(left / 1000);
  const urgent = lot.state === 'open' && secs <= 5;
  const fee = me?.fee ?? 0;
  let block: string | null = null;
  if (kind === 'guest') block = 'guest';
  else if (!me?.fee && me?.fee !== 0) block = '你沒有入座';
  else if (lot.isMine) block = '這是你準備的禮物';
  else if (me?.gift) block = `你已得標 Lot ${pad(me.gift.no)}`;
  else if (top?.mine) block = '你目前出價最高';
  else if (fee < minBid) block = '片酬不夠這一件';

  const canPeek = kind === 'player' && me?.prop === 'peek' && !me.propUsed && !me.gift && !lot.isMine && lot.state === 'open' && left > 5000;
  const bid = async () => {
    setSending(true);
    const j = await act('/api/live/bid', { amount: amt });
    setSending(false);
    if (j) navigator.vibrate?.(30);
  };

  return (
    <div className="wrap" style={{ paddingBottom: kind === 'player' ? 210 : 40 }}>
      <div className="row" style={{ marginTop: 22, alignItems: 'flex-end' }}>
        <div>
          <span className="cap" style={{ color: lot.round > 1 ? 'var(--candle)' : undefined }}>{lot.round > 1 ? 'Lot · Second call' : 'Lot'}</span>
          <div className="thin" style={{ fontSize: 64 }}>{pad(lot.no)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className="cap">{lot.state === 'open' ? (lot.extended ? `Extended ×${lot.extended}` : 'Closing in') : 'Closed'}</span>
          <div className="thin" style={{ fontSize: 64, color: urgent ? 'var(--candle)' : 'var(--cream)', transition: 'color .3s' }}>
            {lot.state === 'open' ? String(secs).padStart(2, '0') : '00'}
          </div>
        </div>
      </div>
      <div style={{ height: 1, background: 'var(--hair)', marginTop: 6, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, background: urgent ? 'var(--candle)' : 'var(--t2)', transformOrigin: 'left', transform: `scaleX(${lot.state === 'open' ? Math.min(1, left / 30000) : 0})`, transition: 'transform .2s linear' }} />
      </div>

      <div style={{ margin: '10px -6px 0' }}><GiftCard kws={lot.card.kws} line={lot.card.line} no={lot.no} /></div>

      {me?.peek && (
        <div className="rise" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--hair)' }}>
          <span className="cap" style={{ color: 'var(--candle)' }}>Peek</span>
          <span style={{ fontSize: 17, letterSpacing: '.1em' }}>#{me.peek}</span>
          <span className="faint" style={{ fontSize: 11, marginLeft: 'auto' }}>只有你看得到</span>
        </div>
      )}

      {lot.state === 'closed' && s.lastResult ? <Hammer r={s.lastResult} /> : (
        <div style={{ marginTop: 14 }}>
          <div className="row"><span className="cap">Current bid</span><span className="cap">{lot.bids.length} bids</span></div>
          <div className="row" style={{ alignItems: 'baseline', marginTop: 2 }}>
            <span className="thin" style={{ fontSize: 52 }}>{top ? wan(top.amount) : '—'}<span style={{ fontSize: 16, marginLeft: 6, fontWeight: 300 }}>{top ? '萬' : ''}</span></span>
            <span style={{ fontSize: 15, color: top?.mine ? 'var(--candle)' : 'var(--t2)' }}>{top ? (top.mine ? '你' : top.name) : '還沒有人出價'}</span>
          </div>
          {lot.bids.slice(1, 5).map((b, i) => (
            <div key={i} className="row" style={{ fontSize: 13, color: 'var(--t3)', padding: '5px 0', borderTop: i === 0 ? '1px solid var(--hair)' : 0 }}>
              <span>{b.mine ? '你' : b.name}</span><span style={{ fontFamily: 'var(--en)' }}>{wan(b.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {s.results.length > 0 && <Results s={s} />}

      {kind === 'player' && lot.state === 'open' && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(64px + var(--safe-b))', zIndex: 40, background: 'linear-gradient(180deg,rgba(11,7,8,0),rgba(11,7,8,.94) 22%)', paddingTop: 26 }}>
          <div className="wrap" style={{ paddingBottom: 12 }}>
            {block ? (
              <div className="row" style={{ padding: '14px 0', borderTop: '1px solid var(--hair)' }}>
                <span className="muted" style={{ fontSize: 14 }}>{block}</span>
                <span className="cap">Fee {wan(me?.fee)}</span>
              </div>
            ) : (<>
              <div className="row" style={{ alignItems: 'center', marginBottom: 10 }}>
                <button className="btn small line" style={{ width: 52 }} aria-label="少 50" disabled={amt - STEP < minBid} onClick={() => setAmt(a => a - STEP)}>−</button>
                <div style={{ textAlign: 'center' }}>
                  <div className="thin" style={{ fontSize: 40 }}>{wan(amt)}</div>
                  <div className="cap" style={{ marginTop: 2 }}>你的片酬 {wan(fee)}</div>
                </div>
                <button className="btn small line" style={{ width: 52 }} aria-label="多 50" disabled={amt + STEP > fee} onClick={() => setAmt(a => a + STEP)}>+</button>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {canPeek && <button className="btn line" style={{ width: 'auto', flex: '0 0 auto', padding: '0 18px' }} onClick={() => setPeekOpen(true)}>使用道具卡</button>}
                <button className="btn solid" disabled={sending || amt > fee || amt < minBid} onClick={bid}>出價 {wan(amt)} 萬</button>
              </div>
            </>)}
          </div>
        </div>
      )}

      <Sheet center open={peekOpen} onClose={() => setPeekOpen(false)} label="使用偷看卡">
        <span className="cap">Peek card</span>
        <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 6px' }}>Use it <span className="it brick">now?</span></h2>
        <p style={{ fontSize: 15, margin: '0 0 6px' }}>使用偷看卡</p>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>用了會看到 Lot {pad(lot.no)} 沒公開的第四個關鍵字，只有你看得到。整場只能用一次，這件結標後就看不到了。</p>
        <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
          <button className="btn line" onClick={() => setPeekOpen(false)}>先不要</button>
          <button className="btn solid" onClick={async () => { setPeekOpen(false); await act('/api/live/peek'); }}>使用</button>
        </div>
      </Sheet>
    </div>
  );
}

function Hammer({ r }: { r: NonNullable<LiveState['lastResult']> }) {
  return (
    <div className="rise" style={{ marginTop: 14, padding: '18px 0', borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)' }}>
      <span className="cap" style={{ color: r.sold ? 'var(--candle)' : 'var(--t3)' }}>{r.sold ? 'Sold' : 'Passed'}</span>
      {r.sold ? (
        <div className="row" style={{ alignItems: 'baseline' }}>
          <span className={r.winnerIsMe ? 'disp' : 'zhname'} style={{ fontSize: r.winnerIsMe ? 34 : 28 }}>{r.winnerIsMe ? <>You <span className="it brick">got it</span></> : r.winner}</span>
          <span className="thin" style={{ fontSize: 34 }}>{wan(r.price)}<span style={{ fontSize: 14, marginLeft: 4 }}>萬</span></span>
        </div>
      ) : <div className="zhname" style={{ fontSize: 30 }}>流標<span className="muted" style={{ fontSize: 13, fontFamily: 'var(--zh)', fontWeight: 300, marginLeft: 10, letterSpacing: '.04em' }}>全部開完後，流標的禮物會再拍一次</span></div>}
      <p className="faint" style={{ fontSize: 12, margin: '8px 0 0' }}>還沒得標的人片酬各加 100 萬，等主辦開下一件。</p>
    </div>
  );
}

function Results({ s }: { s: LiveState }) {
  return (
    <div style={{ marginTop: 34 }}>
      <div className="row"><span className="cap">Lots so far</span><span className="cap">{s.pendingCount + (s.rerunCount || 0)} to go</span></div>
      {s.results.map(r => (
        <div key={r.no} className="row" style={{ padding: '10px 0', borderBottom: '1px solid var(--hair)', fontSize: 13 }}>
          <span style={{ fontFamily: 'var(--en)', color: 'var(--t3)', width: 34 }}>{pad(r.no)}</span>
          <span className="muted" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.card.kws.filter(Boolean).map(k => `#${k}`).join(' ')}</span>
          <span>{r.status === 'sold' ? `${r.winner} · ${wan(r.price)}` : r.status === 'assigned' ? `${r.winner} · 補位` : r.round > 1 ? '再流標' : '流標，稍後再拍'}</span>
        </div>
      ))}
    </div>
  );
}

function MyGift({ s }: { s: LiveState }) {
  const g = s.me?.gift;
  if (!g) return null;
  return (
    <div style={{ marginTop: 18 }}>
      <div className="row"><span className="cap">Your gift</span><span className="cap">{g.price ? `${wan(g.price)} 萬` : '補位'}</span></div>
      <div style={{ margin: '0 -6px' }}><GiftCard kws={g.card.kws} line={g.card.line} no={g.no} owner={g.from ? `來自 ${g.from}` : '主人不公開'} /></div>
    </div>
  );
}

function Settled({ s, kind }: P) {
  return (
    <div className="wrap">
      <Title en="Hammer" it="down." sub="每份禮物都有主人了。主辦按下終局後，有 60 秒的最後機會。" />
      {kind === 'player' && <MyGift s={s} />}
      <Results s={s} />
    </div>
  );
}

function Endgame({ s, kind, act, now }: P & { act: Act; now: () => number }) {
  const e = s.endgame!;
  const left = useCountdown(e.endsAt, now);
  const secs = Math.ceil(left / 1000);
  const sw = e.swap;
  const done = sw?.state === 'accepted';
  const canUse = e.holderIsMe && !e.holderUsed && !done && left > 0;
  const [ask, setAsk] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [hit, setHit] = useState(false);
  const target = useMemo(() => e.targets.find(t => t.id === pick), [e.targets, pick]);

  // 持有人：進終局自動跳出詢問（每場只自動跳一次）
  useEffect(() => {
    if (!canUse) return;
    const k = `xmas-swap-ask-${e.endsAt}`;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { /* ignore */ }
    const id = setTimeout(() => setAsk(true), 900);
    return () => clearTimeout(id);
  }, [canUse, e.endsAt]);
  useEffect(() => { if (!canUse) { setAsk(false); setPick(null); } }, [canUse]);
  // 被換的人：跳出通知
  useEffect(() => {
    if (!done || !sw?.toMe) return;
    const k = `xmas-swap-hit-${sw.at}`;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { /* ignore */ }
    setHit(true); try { navigator.vibrate?.([200, 80, 200]); } catch { /* ignore */ }
  }, [done, sw?.toMe, sw?.at]);

  return (
    <div className="wrap" style={{ paddingBottom: 40 }}>
      <div style={{ marginTop: 26, textAlign: 'center' }}>
        <span className="cap">Final call</span>
        <div className="thin" style={{ fontSize: 'clamp(110px,36vw,170px)', color: secs <= 10 ? 'var(--candle)' : 'var(--cream)' }}>{String(secs).padStart(2, '0')}</div>
      </div>
      {done && sw ? (
        <div className="rise" style={{ padding: '16px 0', borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)', textAlign: 'center' }}>
          <span className="cap" style={{ color: 'var(--candle)' }}>Swap card played</span>
          <div style={{ fontSize: 17, marginTop: 6 }}>{sw.fromMe ? '你' : sw.from} 用換物卡換走了 {sw.toMe ? '你' : sw.to} 的禮物</div>
        </div>
      ) : (
        <p className="muted" style={{ textAlign: 'center', fontSize: 13 }}>{e.holderIsMe ? (canUse ? '你手上有換物卡，60 秒內可以用。' : '時間到了，換物卡沒有用。') : '有人手上握著換物卡。最後 60 秒，任何事都可能發生。'}</p>
      )}
      {canUse && <button className="btn solid rise" style={{ marginTop: 14 }} onClick={() => setAsk(true)}>使用換物卡</button>}
      {kind === 'player' && <MyGift s={s} />}

      <Sheet center open={ask && canUse} onClose={() => { setAsk(false); setPick(null); }} label="使用換物卡">
        {!target ? (<>
          <span className="cap">Swap card · {String(secs).padStart(2, '0')}s</span>
          <h2 className="disp" style={{ fontSize: 30, margin: '8px 0 6px' }}>Use it <span className="it brick">now?</span></h2>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>選一個人，你們的禮物會立刻交換，對方不能拒絕。不用的話關掉就好。</p>
          <div style={{ marginTop: 14 }}>
            {e.targets.length === 0 && <p className="faint" style={{ fontSize: 13 }}>現在沒有可以交換的對象。</p>}
            {e.targets.map(t => (
              <button key={t.id} onClick={() => setPick(t.id)} className="row"
                style={{ width: '100%', padding: '14px 0', background: 'transparent', border: 0, borderBottom: '1px solid var(--hair)', textAlign: 'left', cursor: 'pointer', alignItems: 'center' }}>
                <span style={{ fontSize: 16 }}>{t.name}</span><span className="cap">手上是 Lot {pad(t.giftNo)}</span>
              </button>
            ))}
          </div>
          <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => setAsk(false)}>先不要</button>
        </>) : (<>
          <span className="cap">Swap card</span>
          <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 6px' }}>Swap <span className="it brick">with</span> <span className="zhname">{target.name}</span></h2>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>你的禮物會換成 Lot {pad(target.giftNo)}，{target.name} 拿走你手上的。按下去就換，不能反悔，全場都會看到。</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
            <button className="btn line" onClick={() => setPick(null)}>換別人</button>
            <button className="btn solid" onClick={async () => { const id = pick; setAsk(false); setPick(null); await act('/api/live/swap', { action: 'use', target: id }, '交換完成'); }}>確定交換</button>
          </div>
        </>)}
      </Sheet>

      <Sheet center open={hit} onClose={() => setHit(false)} label="你的禮物被換走了">
        <span className="cap" style={{ color: 'var(--candle)' }}>Swap card</span>
        <h2 className="disp" style={{ fontSize: 30, margin: '8px 0 6px' }}>Plot <span className="it brick">twist.</span></h2>
        <p style={{ fontSize: 15, margin: 0 }}>{sw?.from} 用換物卡換走了你的禮物。</p>
        <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>你現在拿到的是 Lot {pad(s.me?.gift?.no)}。</p>
        {s.me?.gift && <div style={{ margin: '6px -6px 0' }}><GiftCard kws={s.me.gift.card.kws} line={s.me.gift.card.line} no={s.me.gift.no} /></div>}
        <button className="btn solid" style={{ marginTop: 6 }} onClick={() => setHit(false)}>好</button>
      </Sheet>
    </div>
  );
}

function Unwrap({ s }: { s: LiveState }) {
  const mine = s.me?.gift;
  return (
    <div className="wrap" style={{ paddingBottom: 40 }}>
      <Title en="Starring" it="everyone." sub="拆吧。每份禮物是誰準備的，現在公開。" />
      {mine && <MyGift s={s} />}
      <div style={{ marginTop: 30 }}>
        {(s.unwrap || []).map(u => (
          <div key={u.no ?? u.from} className="rise" style={{ padding: '18px 0', borderTop: '1px solid var(--hair)', textAlign: 'center' }}>
            <span className="cap">Lot {pad(u.no)}</span>
            <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{[...u.card.kws, u.kw4].filter(Boolean).map(k => `#${k}`).join('  ')}</div>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: 14, marginTop: 10 }}>
              <span style={{ fontSize: 13, color: 'var(--t3)' }}>Gift by</span><span className="zhname" style={{ fontSize: 20 }}>{u.from}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: 14 }}>
              <span style={{ fontSize: 13, color: 'var(--t3)' }}>Taken by</span><span className="zhname" style={{ fontSize: 20 }}>{u.to}</span>
              {u.price ? <span className="faint" style={{ fontSize: 12 }}>{wan(u.price)} 萬</span> : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
