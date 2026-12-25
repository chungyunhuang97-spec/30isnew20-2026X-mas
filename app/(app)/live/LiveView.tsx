'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import TiltCard from '@/components/TiltCard';
import GiftCard from '@/components/GiftCard';
import Sheet from '@/components/Sheet';
import PeekNotice from '@/components/PeekNotice';
import LiveTour, { TOUR_KEY } from '@/components/LiveTour';
import { useLive, useCountdown, useWakeLock } from '@/components/useLive';
import type { LiveState } from '@/lib/live';

import Safe3D from '@/components/Safe3D';
import LoadNote from '@/components/LoadNote';
const FeeEnvelope3D = dynamic(() => import('@/components/FeeEnvelope3D'), { ssr: false });
const kw = (k: string[]) => k.filter(Boolean).map(x => `#${x}`).join(' ') || '（沒填關鍵字）';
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
  const { s, load, now, stale } = useLive();
  // 首映夜進行中螢幕不要自己暗掉（開場前與謝幕後不用）
  useWakeLock(!!s && s.phase !== 'pre' && s.phase !== 'done');
  const [toast, setToast] = useState('');
  const [flash, setFlash] = useState(false);
  const prevPhase = useRef<string | null>(null);
  // 導覽：12/25 中午起第一次點進 LIVE（開場前、報到、抽片酬）就先跳完整 4 步，最後按「我了解了，進入首映會」；
  // 開標後才第一次進來只看「怎麼出價」
  const [tour, setTour] = useState<number[] | null>(null);
  const tourDone = useRef(false);
  useEffect(() => {
    if (!s || tourDone.current) return;
    tourDone.current = true;
    let seen = false; try { seen = localStorage.getItem(TOUR_KEY) === '1'; } catch { /* ignore */ }
    if (seen) return;
    if (s.phase === 'pre' || s.phase === 'checkin' || s.phase === 'draw') setTour([0, 1, 2, 3]);
    else if (s.phase === 'auction') setTour([1]);
    else return;
    try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* ignore */ }
  }, [s, kind]);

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

  if (!s) return <main className="wrap" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', paddingBottom: 'var(--nav-clear)' }}><LoadNote zh="連上首映夜現場" /></main>;

  const fix = s.phase === 'auction' && !!s.lot;
  return (
    <main className={fix ? 'lv-fix' : undefined} style={{ minHeight: '100dvh', paddingTop: fix ? undefined : 'env(safe-area-inset-top,0px)' }}>
      {!fix && <div className="wrap row" style={{ paddingTop: 22 }}>
        <span className="cap">Premiere night · Live</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="cap">{PHASE_EN[s.phase]}</span>
          <HelpBtn onClick={() => setTour([0, 1, 2, 3])} />
        </span>
      </div>}
      {s.phase === 'pre' && <Pre />}
      {s.phase === 'checkin' && <Checkin s={s} kind={kind} act={act} />}
      {s.phase === 'draw' && <Draw s={s} kind={kind} />}
      {s.phase === 'auction' && <Auction s={s} kind={kind} act={act} now={now} load={load} onHelp={() => setTour([0, 1, 2, 3])} />}
      {s.phase === 'settled' && <Settled s={s} kind={kind} />}
      {s.phase === 'endgame' && <Endgame s={s} kind={kind} act={act} now={now} />}
      {(s.phase === 'unwrap' || s.phase === 'done') && <Unwrap s={s} kind={kind} />}
      <LiveTour open={!!tour} steps={tour || []} last={tour && tour.length > 1 ? '我了解了，進入首映會' : '開始'} onClose={() => setTour(null)} onLast={() => setTour(null)} />
      <PeekNotice s={s} />
      {toast && <div className="toast" role="status">{toast}</div>}
      {stale && <div className="lv-net" role="status"><i aria-hidden />重新連線中</div>}
      {flash && <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 90, background: '#fff', animation: 'flashOut 1.4s ease-out forwards', pointerEvents: 'none' }} />}
      <style>{`@keyframes flashOut{0%{opacity:.95}15%{opacity:.2}30%{opacity:.85}100%{opacity:0}}
      @keyframes rise{from{opacity:0;transform:translateY(14px)}}
      .rise{animation:rise .6s var(--ease-enter) both}
      .lv-net{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translateX(-50%);z-index:80;display:flex;align-items:center;gap:8px;height:30px;padding:0 14px;border-radius:99px;font-size:12px;letter-spacing:.12em;color:var(--t1);background:rgba(20,8,9,.72);border:1px solid rgba(251,239,223,.18);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);animation:rise .4s ease both;pointer-events:none}
      .lv-net i{width:6px;height:6px;border-radius:99px;background:var(--candle);animation:netBlink 1.2s ease-in-out infinite}
      @keyframes netBlink{50%{opacity:.25}}
      .lv-fix{position:fixed;inset:0;height:100dvh;overflow:hidden;overscroll-behavior:none;display:flex;flex-direction:column;padding-top:calc(env(safe-area-inset-top,0px) + 14px);padding-bottom:var(--nav-clear)}
      html:has(main.lv-fix),body:has(main.lv-fix){overflow:hidden;overscroll-behavior:none;height:100%}
      .page:has(> main.lv-fix){padding-bottom:0}
      .au{flex:1;min-height:0;display:flex;flex-direction:column}
      .au-top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--hair)}
      .au-no{font-size:32px;line-height:1.05}
      .au-amt{display:inline-block;position:relative;transition:color .4s ease}
      .au-amt.mine{color:var(--candle)}
      .au-amt.win{background:linear-gradient(100deg,var(--candle) 36%,#fffdf6 50%,var(--candle) 64%) 100% 0/320% 100% no-repeat;-webkit-background-clip:text;background-clip:text;color:transparent;animation:amtUp var(--dur-enter) var(--ease-pop) both,amtShine 1.1s var(--ease-enter) .1s both}
      .au-amt.lost{animation:amtShake .42s ease both}
      .au-amt.tick{animation:amtUp var(--dur-pop) var(--ease-enter) both}
      .au-who{animation:rise .5s var(--ease-enter) both}
      @keyframes amtUp{from{opacity:0;transform:translateY(14px)}}
      @keyframes amtShine{from{background-position:100% 0}to{background-position:0 0}}
      @keyframes amtShake{0%,100%{transform:none}20%{transform:translateX(-6px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(2px)}}
      @media (prefers-reduced-motion:reduce){.au-amt,.au-who{animation:none!important}}
      .au-ring{position:relative;width:60px;height:60px;flex:0 0 auto}
      @keyframes ringPulse{50%{transform:scale(1.06)}}
      .au-body{flex:1;min-height:0;display:flex;flex-direction:column;padding-bottom:10px}
      .au-panel{flex:1;min-height:0;display:flex;flex-direction:column;border-radius:22px;border:1px solid rgba(251,239,223,.14);background:rgba(20,10,12,.55);padding:14px 18px 16px;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
      .au-hist{min-height:0;overflow:hidden}
      .au-step{flex:1;min-height:0;margin:6px 0 10px}
      .au-step .thin{font-size:52px!important;line-height:1.05}
      .au-card{margin:0 -6px}
      @media (max-height:720px){.au-step .thin{font-size:40px!important}.au-step{margin:2px 0 8px}.au-card{margin:-6px -6px -10px}.au-hist{display:none}.au-panel{padding:10px 16px 12px}.au-top{padding-bottom:8px;margin-bottom:8px}.au-no{font-size:28px}}`}</style>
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
              {mode === 'checkin' ? (on ? 'Here' : 'On the way') : (on ? r.giftKws : '—')}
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
  const key = `xmas-fee-seen3-${me?.id}-${me?.baseFee}`;
  const pkey = `xmas-prop-seen3-${me?.id}-${me?.prop}`;
  const [propSeen, setPropSeen] = useState(false);
  useEffect(() => { try { setPropSeen(localStorage.getItem(pkey) === '1'); } catch { /* ignore */ } }, [pkey]);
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
      <Safe3D fallback={<FeeFallback fee={me.baseFee} name={s.roster.find(r => r.id === me.id)?.name || ''} prop={me.prop} onReveal={reveal} />}>
        <FeeEnvelope3D fee={me.baseFee} name={s.roster.find(r => r.id === me.id)?.name || ''} seen={seenInit} onReveal={reveal}
          prop={me.prop} propSeen={propSeen} onPropSeen={() => { setPropSeen(true); try { localStorage.setItem(pkey, '1'); } catch { /* ignore */ } }} />
      </Safe3D>
      <p className="faint" style={{ fontSize: 12, marginTop: 22, textAlign: 'center' }}>主辦開出第一件禮物後，畫面會自動切換。</p>
    </div>
  );
}

/** 手機顯示不了 3D 信封時：直接用平面卡片給片酬和道具卡，流程照常 */
function FeeFallback({ fee, name, prop, onReveal }: { fee: number; name: string; prop: 'peek' | 'swap' | null; onReveal: () => void }) {
  useEffect(() => { onReveal(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{ padding: '28px 22px', borderRadius: 18, textAlign: 'center', border: '1px solid rgba(242,201,138,.4)', background: 'linear-gradient(160deg,rgba(251,239,223,.1),rgba(251,239,223,.02))', animation: 'propFlip .7s var(--ease-enter) both' }}>
        <span className="cap">For {name}</span>
        <div style={{ fontFamily: 'var(--en)', fontWeight: 200, fontSize: 64, lineHeight: 1.1, color: 'var(--candle)', marginTop: 8 }}>{wan(fee)}<span style={{ fontSize: 18, marginLeft: 6, color: 'var(--t2)' }}>萬</span></div>
      </div>
      <PropCard prop={prop} />
    </div>
  );
}

function PropCard({ prop, used }: { prop: 'peek' | 'swap' | null; used?: boolean }) {
  if (!prop) return null;
  const t = prop === 'peek'
    ? { en: 'Peek', zh: '偷看卡', d: '競標時按「使用道具卡」，可以看到這份禮物沒公開的第四個關鍵字。整場只能用一次，倒數最後 5 秒不能用，這件結標後就看不到了。' }
    : { en: 'Swap', zh: '換物卡', d: '全部禮物分完後有 60 秒終局，畫面會跳出來問你要不要用。選一個人，你們的禮物立刻交換，對方不能拒絕。不能換到你自己準備的禮物。' };
  return (
    <div style={{ marginTop: 18, padding: '18px 20px', border: '1px solid rgba(242,201,138,.35)', borderRadius: 16, opacity: used ? .45 : 1, background: 'linear-gradient(135deg,rgba(251,239,223,.08),rgba(251,239,223,.02))', animation: 'propFlip .7s var(--ease-enter) both', transformOrigin: '50% 50%' }}>
      <style>{`@keyframes propFlip{from{opacity:0;transform:perspective(800px) rotateY(-80deg)}}`}</style>
      <div className="row"><span className="disp" style={{ fontSize: 22 }}>{t.en}<span className="it brick" style={{ marginLeft: 6 }}>card</span></span><span className="cap">{used ? 'Used' : t.zh}</span></div>
      <p className="muted" style={{ fontSize: 12.5, margin: '8px 0 0', lineHeight: 1.8 }}>{t.d}</p>
    </div>
  );
}

function HelpBtn({ onClick }: { onClick: () => void }) {
  // 看起來是 22px 的小圓，但可以按的範圍是 44px（外圈透明），手指比較好按
  return <button onClick={onClick} aria-label="今晚怎麼玩"
    style={{ all: 'unset', cursor: 'pointer', width: 44, height: 44, margin: -11, display: 'grid', placeItems: 'center', WebkitTapHighlightColor: 'transparent' }}>
    <span style={{ width: 22, height: 22, borderRadius: 99, background: 'var(--cream)', boxShadow: '0 0 0 3px rgba(251,239,223,.12)', display: 'grid', placeItems: 'center', fontFamily: 'var(--en)', fontWeight: 700, fontSize: 12, color: '#1a0c10' }}>?</span>
  </button>;
}

function Auction({ s, kind, act, now, load, onHelp }: P & { act: Act; now: () => number; load: () => void; onHelp: () => void }) {
  const lot = s.lot;
  const left = useCountdown(lot?.state === 'open' ? lot.endsAt : null, now);
  const top = lot?.bids[0] || null;
  const minBid = (top?.amount || 0) + STEP;
  const [amt, setAmt] = useState(minBid);
  const [sending, setSending] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);
  const me = s.me;

  // 出價回饋：自己成為最高價時數字帶一道金光往上跳；原本是我、被別人超過時輕抖一下；其他人出價只輕輕浮起
  const [fx, setFx] = useState<'' | 'win' | 'lost' | 'tick'>(''); const [fxN, setFxN] = useState(0);
  const prevTop = useRef<{ lot: number | undefined; amount: number; mine: boolean } | null>(null);
  useEffect(() => {
    const cur = top ? { lot: lot?.no, amount: top.amount, mine: !!top.mine } : null;
    const prev = prevTop.current; prevTop.current = cur;
    if (!cur || !prev || prev.lot !== cur.lot || prev.amount === cur.amount) return;
    setFxN(n => n + 1);
    if (cur.mine) setFx('win');
    else if (prev.mine) { setFx('lost'); try { navigator.vibrate?.([40, 40, 40]); } catch { /* ignore */ } }
    else setFx('tick');
  }, [top?.amount, top?.mine, lot?.no]); // eslint-disable-line react-hooks/exhaustive-deps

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
  /** 禮物亮出來了，主辦還沒按開始 */
  const waiting = lot.state === 'open' && !lot.endsAt;
  const urgent = lot.state === 'open' && !waiting && secs <= 5;
  const fee = me?.fee ?? 0;
  let block: string | null = null;
  if (waiting) block = '先看小卡，主辦按開始後就能出價';
  else if (kind === 'guest') block = 'guest';
  else if (!me?.fee && me?.fee !== 0) block = '你沒有入座';
  else if (lot.isMine) block = '這是你準備的禮物';
  else if (me?.gift) block = `你已經標到 ${kw(me.gift.card.kws)} 的禮物`;
  else if (top?.mine) block = '你目前出價最高';
  else if (fee < minBid) block = '片酬不夠這一件';

  const canPeek = kind === 'player' && me?.prop === 'peek' && !me.propUsed && !me.gift && !lot.isMine && lot.state === 'open' && left > 5000;
  const bid = async () => {
    setSending(true);
    const j = await act('/api/live/bid', { amount: amt });
    setSending(false);
    if (j) navigator.vibrate?.(30);
  };

  const total = lot.extended ? 8000 : 30000;
  const prog = waiting ? 1 : lot.state === 'open' ? Math.min(1, left / total) : 0;
  const sold = s.results.filter(r => r.status === 'sold').length;

  return (
    <div className="au">
      <div className="wrap"><TiltCard className="au-card"><GiftCard kws={lot.card.kws} line={lot.card.line} /></TiltCard></div>

      <div className="wrap au-body">
        <div className="au-panel">
          <div className="au-top">
            <div style={{ minWidth: 0 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="cap" style={{ color: lot.round > 1 ? 'var(--candle)' : undefined }}>{lot.round > 1 ? 'Second call' : 'Now bidding'}</span>
                <HelpBtn onClick={onHelp} />
              </span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 2 }}>
                {lot.round > 1 ? <span className="it au-no" style={{ color: 'var(--candle)' }}>Encore</span>
                  : <span className="thin au-no">{pad(lot.no)}<span style={{ fontSize: 14, color: 'var(--t3)', marginLeft: 5 }}>/ {pad(s.totalLots)}</span></span>}
                {sold > 0 && <span className="cap" style={{ color: 'var(--t3)' }}>已拍出 {sold} 件</span>}
              </div>
            </div>
            <Ring prog={prog} urgent={urgent} dim={waiting || lot.state !== 'open'}
              top={waiting ? 'Ready' : lot.state === 'open' ? (lot.extended ? `+${lot.extended}` : 'sec') : 'Closed'}
              mid={waiting ? '30' : lot.state === 'open' ? String(secs).padStart(2, '0') : '00'} />
          </div>
          {me?.peek && (
            <div className="rise" style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 8, marginBottom: 8, borderBottom: '1px solid var(--hair)' }}>
              <span className="cap" style={{ color: 'var(--candle)' }}>Peek</span>
              <span style={{ fontSize: 16, letterSpacing: '.1em' }}>#{me.peek}</span>
              <span className="faint" style={{ fontSize: 11, marginLeft: 'auto' }}>只有你看得到</span>
            </div>
          )}
          {lot.state === 'closed' && s.lastResult ? <Hammer r={s.lastResult} /> : waiting ? (<>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 6 }}>
              <span className="cap" style={{ color: 'var(--candle)' }}>Get ready</span>
              <p style={{ margin: 0, fontSize: 15 }}>主辦按開始後就能出價</p>
              <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>{kind === 'player' ? '先看看小卡，想好要出多少' : '先看看小卡，等一下跟著看大家出價'}</p>
            </div>
            {kind === 'player' && me?.fee != null && <>
              <div className="row" style={{ alignItems: 'center' }}><span className="cap">你的片酬</span><span className="thin" style={{ fontSize: 26 }}>{wan(me.fee)}<span style={{ fontSize: 12, marginLeft: 4 }}>萬</span></span></div>
              <button className="btn solid" disabled style={{ marginTop: 10 }}>等待開始</button>
            </>}
          </>) : (<>
            <div className="row"><span className="cap">Current bid</span><span className="cap">{lot.bids.length} bids</span></div>
            <div className="row" style={{ alignItems: 'baseline' }}>
              <span key={fxN} className={`thin au-amt ${fx}${top?.mine ? ' mine' : ''}`} style={{ fontSize: 44 }}>{top ? wan(top.amount) : '—'}<span style={{ fontSize: 14, marginLeft: 6, fontWeight: 300 }}>{top ? '萬' : ''}</span></span>
              <span key={`n${fxN}`} className={top ? 'au-who' : undefined} style={{ fontSize: 14, color: top?.mine ? 'var(--candle)' : 'var(--t2)' }}>{top ? (top.mine ? '你' : top.name) : '還沒有人出價'}</span>
            </div>
            <div className="au-hist">
              {lot.bids.slice(1, 4).map((b, i) => (
                <div key={i} className="row" style={{ fontSize: 12.5, color: 'var(--t3)', padding: '3px 0' }}>
                  <span>{b.mine ? '你' : b.name}</span><span style={{ fontFamily: 'var(--en)' }}>{wan(b.amount)}</span>
                </div>
              ))}
            </div>
            {kind === 'player' && (block ? (
              <div className="row" style={{ padding: '12px 0 2px', borderTop: '1px solid var(--hair)' }}>
                <span className="muted" style={{ fontSize: 14 }}>{block}</span>
                <span className="cap">Fee {wan(me?.fee)}</span>
              </div>
            ) : (<>
              <div className="row au-step" style={{ alignItems: 'center' }}>
                <button className="btn small line" style={{ width: 52 }} aria-label="少 50" disabled={amt - STEP < minBid} onClick={() => setAmt(a => a - STEP)}>−</button>
                <div style={{ textAlign: 'center' }}>
                  <div className="thin" style={{ fontSize: 34 }}>{wan(amt)}</div>
                  <div className="cap">你的片酬 {wan(fee)}</div>
                </div>
                <button className="btn small line" style={{ width: 52 }} aria-label="多 50" disabled={amt + STEP > fee} onClick={() => setAmt(a => a + STEP)}>+</button>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {canPeek && <button className="btn line" style={{ width: 'auto', flex: '0 0 auto', padding: '0 16px', letterSpacing: '.12em' }} onClick={() => setPeekOpen(true)}>使用道具卡</button>}
                <button className="btn solid" disabled={sending || amt > fee || amt < minBid} onClick={bid}>出價 {wan(amt)} 萬</button>
              </div>
            </>))}
          </>)}
        </div>
      </div>

      <Sheet center open={peekOpen} onClose={() => setPeekOpen(false)} label="使用偷看卡">
        <span className="cap">Peek card</span>
        <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 6px' }}>Use it <span className="it brick">now?</span></h2>
        <p style={{ fontSize: 15, margin: '0 0 6px' }}>使用偷看卡</p>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>用了會看到 {kw(lot.card.kws)} 這份禮物沒公開的第四個關鍵字，只有你看得到。整場只能用一次，這件結標後就看不到了。</p>
        <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>大家會收到「有人使用了偷看卡」的通知，不會寫是你。</p>
        <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
          <button className="btn line" onClick={() => setPeekOpen(false)}>先不要</button>
          <button className="btn solid" onClick={async () => { setPeekOpen(false); await act('/api/live/peek'); }}>使用</button>
        </div>
      </Sheet>
    </div>
  );
}

/** 倒數圓環：一圈慢慢收掉，中間是秒數，最後 5 秒變燭光色 */
function Ring({ prog, urgent, dim, top, mid }: { prog: number; urgent: boolean; dim: boolean; top: string; mid: string }) {
  const R = 38, L = 2 * Math.PI * R;
  return (
    <div className="au-ring" style={{ animation: urgent ? 'ringPulse 1s ease-in-out infinite' : undefined }}>
      <svg width="100%" height="100%" viewBox="0 0 88 88" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
        <circle cx="44" cy="44" r={R} fill="none" stroke="rgba(251,239,223,.1)" strokeWidth="2.6" />
        <circle cx="44" cy="44" r={R} fill="none" stroke={dim ? 'rgba(251,239,223,.28)' : urgent ? 'var(--candle)' : 'var(--cream)'} strokeWidth="2.6"
          strokeDasharray={L} strokeDashoffset={L * (1 - prog)} strokeLinecap="round" style={{ transition: 'stroke-dashoffset .2s linear, stroke .3s' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span className="thin" style={{ fontSize: 23, lineHeight: 1, color: dim ? 'var(--t3)' : urgent ? 'var(--candle)' : 'var(--cream)' }}>{mid}</span>
        <span className="cap" style={{ fontSize: 8, marginTop: 3, letterSpacing: '.16em' }}>{top}</span>
      </div>
    </div>
  );
}

function Hammer({ r }: { r: NonNullable<LiveState['lastResult']> }) {
  return (
    <div className="rise" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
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
      <div className="row"><span className="cap">Gifts so far</span><span className="cap">{s.pendingCount + (s.rerunCount || 0)} to go</span></div>
      {s.results.map(r => (
        <div key={r.no} className="row" style={{ padding: '10px 0', borderBottom: '1px solid var(--hair)', fontSize: 13 }}>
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
      <div style={{ margin: '0 -6px' }}><GiftCard kws={g.card.kws} line={g.card.line} owner={g.from ? `來自 ${g.from}` : '主人不公開'} /></div>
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
                <span style={{ fontSize: 16 }}>{t.name}</span><span className="muted" style={{ fontSize: 12, textAlign: 'right', flex: 1, marginLeft: 12 }}>手上是 {t.giftKws} 的禮物</span>
              </button>
            ))}
          </div>
          <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => setAsk(false)}>先不要</button>
        </>) : (<>
          <span className="cap">Swap card</span>
          <h2 className="disp" style={{ fontSize: 28, margin: '8px 0 6px' }}>Swap <span className="it brick">with</span> <span className="zhname">{target.name}</span></h2>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>你會拿到 {target.giftKws} 的禮物，{target.name} 拿走你手上的。按下去就換，不能反悔，全場都會看到。</p>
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
        <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>你現在拿到的是 {kw(s.me?.gift?.card.kws || [])} 的禮物。</p>
        {s.me?.gift && <div style={{ margin: '6px -6px 0' }}><GiftCard kws={s.me.gift.card.kws} line={s.me.gift.card.line} /></div>}
        <button className="btn solid" style={{ marginTop: 6 }} onClick={() => setHit(false)}>好</button>
      </Sheet>
    </div>
  );
}

/** 謝幕：主辦按「結束」後，給大家往完整合唱、沖洗照片的入口 */
function Curtain({ player }: { player: boolean }) {
  return (
    <div className="rise" style={{ marginTop: 22, padding: '20px 20px 18px', borderRadius: 18, border: '1px solid rgba(242,201,138,.35)', background: 'linear-gradient(160deg,rgba(251,239,223,.08),rgba(251,239,223,.02))' }}>
      <div className="row"><span className="cap" style={{ color: 'var(--candle)' }}>Curtain call</span><span className="cap">12.25.2026</span></div>
      <p style={{ fontSize: 14, margin: '10px 0 16px' }}>謝謝今晚的每一位主角。</p>
      <a className="btn solid" href="/film">看完整合唱影片</a>
      {player && <a className="btn line" href="/camera" style={{ marginTop: 10 }}>底片沖洗進度</a>}
    </div>
  );
}

function Unwrap({ s, kind }: { s: LiveState; kind: 'player' | 'guest' }) {
  const mine = s.me?.gift;
  return (
    <div className="wrap" style={{ paddingBottom: 40 }}>
      <Title en="Starring" it="everyone." sub="拆吧。每份禮物是誰準備的，現在公開。" />
      {s.phase === 'done' && <Curtain player={kind === 'player'} />}
      {mine && <MyGift s={s} />}
      <div style={{ marginTop: 30 }}>
        {(s.unwrap || []).map(u => (
          <div key={u.no ?? u.from} className="rise" style={{ padding: '18px 0', borderTop: '1px solid var(--hair)', textAlign: 'center' }}>
            <span className="cap">Gift</span>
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
