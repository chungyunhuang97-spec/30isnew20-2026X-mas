'use client';
import { useState } from 'react';
import GiftCard from '@/components/GiftCard';
import { useLive, useCountdown } from '@/components/useLive';
import type { LiveState } from '@/lib/live';

const pad = (n: number | null | undefined) => (n ? String(n).padStart(2, '0') : '--');
const wan = (n: number | null | undefined) => (n == null ? '--' : n.toLocaleString('en-US'));

const STEPS: { phase: string; en: string; zh: string }[] = [
  { phase: 'pre', en: 'Doors', zh: '開場前' },
  { phase: 'checkin', en: 'Check-in', zh: '報到' },
  { phase: 'draw', en: 'Casting', zh: '抽片酬' },
  { phase: 'auction', en: 'Auction', zh: '競標' },
  { phase: 'settled', en: 'Hammer', zh: '競標結束' },
  { phase: 'endgame', en: 'Final call', zh: '終局' },
  { phase: 'unwrap', en: 'Credits', zh: '拆禮物' },
];

/** 主辦平板：左邊是大畫面，右邊是控制 */
export default function HostPanel() {
  const { s, load, now, online } = useLive(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const act = async (action: string, extra: object = {}) => {
    setBusy(true);
    try {
      const r = await fetch('/api/admin/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error || '失敗了'); setTimeout(() => setMsg(''), 3000); }
    } finally { setBusy(false); await load(); }
  };

  if (!s) return <main className="wrap" style={{ paddingTop: 60 }}><span className="cap">Loading</span></main>;
  const idx = STEPS.findIndex(x => x.phase === (s.phase === 'done' ? 'unwrap' : s.phase));

  return (
    <main className="host">
      <style>{`
        .host{min-height:100dvh;display:grid;grid-template-columns:1fr;gap:0}
        @media (min-width:900px){.host{grid-template-columns:minmax(0,1.5fr) minmax(320px,1fr)}.host .ctrl{border-left:1px solid var(--hair);height:100dvh;overflow-y:auto;position:sticky;top:0}}
        .host .stage{padding:26px clamp(20px,4vw,48px) 40px}
        .host .ctrl{padding:26px 24px 60px;background:rgba(11,7,8,.35)}
        .host .act{display:flex;flex-direction:column;gap:10px;margin-top:14px}
        .host .rrow{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--hair);font-size:14px}
      `}</style>

      <section className="stage">
        <div className="row"><span className="cap">Greenroom · Live</span><span className="cap" style={{ color: online ? 'var(--candle)' : 'var(--t3)' }}>{online ? 'Realtime on' : 'Polling'}</span></div>
        <Stage s={s} now={now} />
      </section>

      <aside className="ctrl">
        <div className="row"><span className="cap">Run of show</span><a className="cap" href="/greenroom">Backstage</a></div>
        <ol style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
          {STEPS.map((x, i) => (
            <li key={x.phase} className="row" style={{ padding: '6px 0', color: i === idx ? 'var(--candle)' : i < idx ? 'var(--t2)' : 'var(--t3)', fontSize: 13 }}>
              <span style={{ fontFamily: 'var(--en)', letterSpacing: '.04em' }}>{String(i + 1).padStart(2, '0')}  {x.en}</span><span>{x.zh}</span>
            </li>
          ))}
        </ol>

        <hr className="hair" style={{ margin: '18px 0 0' }} />
        <Controls s={s} act={act} busy={busy} />
        {msg && <p className="err" role="alert" style={{ marginTop: 12 }}>{msg}</p>}

        <div className="row" style={{ marginTop: 30 }}><span className="cap">Cast</span><span className="cap">{s.roster.filter(r => r.checkedIn).length} here</span></div>
        {s.roster.map(r => (
          <div key={r.id} className="rrow">
            <span style={{ flex: 1, color: r.checkedIn ? 'var(--t1)' : 'var(--t3)' }}>{r.name}</span>
            {r.fee != null && <span className="faint" style={{ fontFamily: 'var(--en)', fontSize: 12 }}>{wan(r.fee)}</span>}
            {r.prop && <span className="cap" style={{ color: r.prop === 'swap' ? 'var(--candle)' : 'var(--t3)' }}>{r.prop}</span>}
            {r.hasGift && <span className="faint" style={{ fontSize: 12 }}>{r.giftKws}</span>}
            {s.phase === 'checkin' && (r.checkedIn
              ? <button className="btn small ghost" onClick={() => act('uncheck', { pid: r.id })}>取消</button>
              : <button className="btn small line" onClick={() => act('checkin-for', { pid: r.id })}>代報到</button>)}
          </div>
        ))}

        <div style={{ marginTop: 40 }}>
          {!confirmReset
            ? <button className="btn ghost" onClick={() => setConfirmReset(true)}>重設整場競標（彩排後用）</button>
            : <div className="act">
              <p className="muted" style={{ fontSize: 12, margin: 0 }}>會刪掉報到、片酬、出價和得標紀錄，回到開場前。小卡和影片不受影響。</p>
              <button className="btn line" onClick={async () => { setConfirmReset(false); await act('reset'); }}>確定重設</button>
              <button className="btn ghost" onClick={() => setConfirmReset(false)}>取消</button>
            </div>}
        </div>
      </aside>
    </main>
  );
}

function Controls({ s, act, busy }: { s: LiveState; act: (a: string, e?: object) => Promise<void>; busy: boolean }) {
  const lot = s.lot;
  const B = ({ a, children, solid, extra }: { a: string; children: React.ReactNode; solid?: boolean; extra?: object }) => (
    <button className={`btn ${solid ? 'solid' : 'line'}`} disabled={busy} onClick={() => act(a, extra)}>{children}</button>
  );
  const here = s.roster.filter(r => r.checkedIn).length;
  return (
    <div className="act">
      {s.phase === 'pre' && <B a="open-checkin" solid>開放報到</B>}
      {s.phase === 'checkin' && <>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>{here} 人已報到。抽片酬後只有已報到的人會入座，{here === 5 ? '5 人會拿掉 200 萬那支籤。' : '籤池 200 到 1200 萬。'}</p>
        <B a="draw" solid>抽片酬與道具卡</B>
      </>}
      {s.phase === 'draw' && <>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>大家正在看自己的片酬。準備好就開第一件，第一件隨機。</p>
        <B a="open" solid>開出第一件禮物</B>
      </>}
      {lot?.owner && s.phase === 'auction' && <p className="faint" style={{ fontSize: 12, margin: 0 }}>這件是 {lot.owner} 準備的（只在控制欄顯示）</p>}
      {s.phase === 'auction' && lot?.state === 'open' && <>
        <B a="add-time" extra={{ seconds: 10 }}>加 10 秒</B>
        <B a="close-now">立刻結標</B>
      </>}
      {s.phase === 'auction' && lot?.state !== 'open' && (s.hasNext
        ? <B a="open" solid>{s.pendingCount > 0 || !s.rerunCount ? '開下一件' : '流標的禮物再拍一次'}</B>
        : <>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>全部開完了，流標的也已經再拍過一輪。還沒禮物的人會補到剩下的禮物，不會拿到自己的。</p>
          <B a="settle" solid>結束競標</B>
        </>)}
      {s.phase === 'settled' && <>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>按下去全員手機震動或閃屏，開始 60 秒終局。</p>
        <B a="endgame" solid>進入終局</B>
      </>}
      {s.phase === 'endgame' && <B a="unwrap" solid>拆禮物，公開送禮人</B>}
      {s.phase === 'unwrap' && <B a="done">結束</B>}
    </div>
  );
}

function Stage({ s, now }: { s: LiveState; now: () => number }) {
  const lot = s.lot;
  const left = useCountdown(lot?.state === 'open' ? lot.endsAt : s.phase === 'endgame' ? s.endgame?.endsAt : null, now);
  const secs = Math.ceil(left / 1000);
  const big: React.CSSProperties = { fontSize: 'clamp(90px,14vw,190px)' };

  if (s.phase === 'auction' && lot) {
    const top = lot.bids[0];
    return (
      <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 'clamp(16px,3vw,40px)', alignItems: 'end', marginTop: 18 }}>
          <div><span className="cap" style={{ color: lot.round > 1 ? 'var(--candle)' : undefined }}>{lot.round > 1 ? 'Second call' : 'Now bidding'}</span>{lot.round > 1 ? <div className="it" style={{ ...big, fontSize: 'clamp(70px,11vw,150px)', color: 'var(--candle)' }}>Encore</div> : <div className="thin" style={big}>{pad(lot.no)}<span style={{ fontSize: '.25em', color: 'var(--t3)', marginLeft: 8 }}>/ {pad(s.totalLots)}</span></div>}</div>
          <div style={{ textAlign: 'right' }}><span className="cap">{lot.state === 'open' ? (lot.extended ? `Extended ×${lot.extended}` : 'Closing in') : 'Closed'}</span>
            <div className="thin" style={{ ...big, color: lot.state === 'open' && secs <= 5 ? 'var(--candle)' : 'var(--cream)' }}>{lot.state === 'open' ? String(secs).padStart(2, '0') : '00'}</div></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 'clamp(16px,3vw,40px)', marginTop: 12 }}>
          <div><GiftCard kws={lot.card.kws} line={lot.card.line} /></div>
          <div>
            {lot.state === 'closed' && s.lastResult ? (<>
              <span className="cap" style={{ color: s.lastResult.sold ? 'var(--candle)' : 'var(--t3)' }}>{s.lastResult.sold ? 'Sold' : 'Passed'}</span>
              <div className="zhname" style={{ fontSize: 'clamp(36px,5vw,60px)', marginTop: 4 }}>{s.lastResult.sold ? s.lastResult.winner : '流標'}</div>
              {s.lastResult.sold && <div className="thin" style={{ fontSize: 'clamp(40px,6vw,72px)' }}>{wan(s.lastResult.price)}<span style={{ fontSize: 20, marginLeft: 6 }}>萬</span></div>}
            </>) : (<>
              <span className="cap">Current bid</span>
              <div className="thin" style={{ fontSize: 'clamp(56px,8vw,104px)' }}>{top ? wan(top.amount) : '—'}</div>
              <div className="zhname" style={{ fontSize: 'clamp(22px,2.6vw,32px)' }}>{top?.name || '等待出價'}</div>
              <div style={{ marginTop: 14 }}>
                {lot.bids.slice(1, 6).map((b, i) => (
                  <div key={i} className="row" style={{ padding: '6px 0', borderTop: '1px solid var(--hair)', color: 'var(--t3)', fontSize: 14 }}><span>{b.name}</span><span style={{ fontFamily: 'var(--en)' }}>{wan(b.amount)}</span></div>
                ))}
              </div>
            </>)}
          </div>
        </div>
        <ResultList s={s} />
      </div>
    );
  }

  if (s.phase === 'endgame') {
    const sw = s.endgame?.swap;
    if (sw?.state === 'accepted') return (
      <div key={sw.at} style={{ textAlign: 'center', marginTop: 40, animation: 'swapIn 1.1s cubic-bezier(.2,.8,.2,1) both' }}>
        <span className="cap" style={{ color: 'var(--candle)' }}>Swap card played · {String(secs).padStart(2, '0')}</span>
        <h1 className="disp" style={{ fontSize: 'clamp(64px,10vw,140px)', margin: '14px 0 0' }}>Plot <span className="it brick">twist.</span></h1>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 'clamp(18px,4vw,56px)', marginTop: 30 }}>
          <div><div className="zhname" style={{ fontSize: 'clamp(34px,5vw,64px)' }}>{sw.from}</div><div className="muted" style={{ fontSize: 15, marginTop: 6 }}>拿到 {sw.fromKws}</div></div>
          <span className="it" style={{ fontSize: 'clamp(40px,6vw,80px)', color: 'var(--candle)' }}>swaps</span>
          <div><div className="zhname" style={{ fontSize: 'clamp(34px,5vw,64px)' }}>{sw.to}</div><div className="muted" style={{ fontSize: 15, marginTop: 6 }}>拿到 {sw.toKws}</div></div>
        </div>
        <p className="muted" style={{ fontSize: 15, marginTop: 26 }}>{sw.from} 用換物卡換走了 {sw.to} 的禮物，不能拒絕。</p>
        <style>{`@keyframes swapIn{0%{opacity:0;transform:scale(.9);filter:blur(8px)}60%{opacity:1;filter:none}100%{transform:none}}`}</style>
      </div>
    );
    return (
      <div style={{ textAlign: 'center', marginTop: 30 }}>
        <span className="cap">Final call</span>
        <div className="thin" style={{ fontSize: 'clamp(140px,22vw,300px)', color: secs <= 10 ? 'var(--candle)' : 'var(--cream)' }}>{String(secs).padStart(2, '0')}</div>
        <p className="muted" style={{ fontSize: 15 }}>換物卡在 {s.endgame?.holder || '某人'} 手上{s.endgame?.holderUsed ? '' : '，還沒用'}（只有主辦看得到）</p>
      </div>
    );
  }

  if (s.phase === 'unwrap' || s.phase === 'done' || s.phase === 'settled') {
    return (
      <div style={{ marginTop: 22 }}>
        <h1 className="disp" style={{ fontSize: 'clamp(44px,7vw,84px)', margin: 0 }}>{s.phase === 'settled' ? <>Hammer <span className="it brick">down.</span></> : <>Starring <span className="it brick">everyone.</span></>}</h1>
        {s.phase === 'settled' ? <ResultList s={s} /> : <div style={{ marginTop: 24 }}>
          {(s.unwrap || []).map(u => (
            <div key={u.no ?? u.from} className="row" style={{ padding: '14px 0', borderTop: '1px solid var(--hair)', alignItems: 'baseline' }}>
              <span style={{ flex: 1 }}>{u.from} <span className="faint">to</span> {u.to}</span>
              <span className="faint" style={{ fontFamily: 'var(--en)' }}>{u.price ? wan(u.price) : '補位'}</span>
            </div>
          ))}
        </div>}
      </div>
    );
  }

  const here = s.roster.filter(r => r.checkedIn).length;
  return (
    <div style={{ marginTop: 22 }}>
      <h1 className="disp" style={{ fontSize: 'clamp(54px,9vw,120px)', margin: 0, lineHeight: .92 }}>30 is the<br /><span className="neon" style={{ fontFamily: 'var(--en)' }}>NEW 20</span></h1>
      <p className="muted" style={{ marginTop: 20 }}>
        {s.phase === 'pre' && '開場前。按右邊「開放報到」開始。'}
        {s.phase === 'checkin' && `${here} / ${s.roster.length} 已報到`}
        {s.phase === 'draw' && '片酬已發出，各自在手機上翻開。'}
        {s.phase === 'auction' && '等待開下一件。'}
      </p>
      {s.phase === 'auction' && <ResultList s={s} />}
    </div>
  );
}

function ResultList({ s }: { s: LiveState }) {
  if (!s.results.length) return null;
  return (
    <div style={{ marginTop: 30 }}>
      <div className="row"><span className="cap">Gifts so far</span><span className="cap">{s.pendingCount} to go</span></div>
      {s.results.map(r => (
        <div key={r.no} className="row" style={{ padding: '9px 0', borderBottom: '1px solid var(--hair)', fontSize: 14 }}>
          <span className="muted" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.card.kws.filter(Boolean).map(k => `#${k}`).join(' ')}</span>
          <span>{r.status === 'sold' ? `${r.winner} · ${wan(r.price)}` : r.status === 'assigned' ? `${r.winner} · 補位` : r.round > 1 ? '再流標' : '流標，稍後再拍'}</span>
        </div>
      ))}
    </div>
  );
}
