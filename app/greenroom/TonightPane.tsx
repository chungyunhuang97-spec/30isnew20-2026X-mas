'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useCountdown } from '@/components/useLive';
import { useConfirm } from '@/components/ConfirmDialog';
import type { LiveState } from '@/lib/live';

const GiftFloat3D = dynamic(() => import('@/components/GiftFloat3D'), { ssr: false });
import Safe3D from '@/components/Safe3D';

const wan = (n: number | null | undefined) => (n == null ? '--' : n.toLocaleString('en-US'));
const LOT_SECONDS = 30, ENDGAME_SECONDS = 60;
export const STEPS: { phase: string; en: string; zh: string }[] = [
  { phase: 'pre', en: 'Doors', zh: '開場前' },
  { phase: 'checkin', en: 'Check-in', zh: '報到' },
  { phase: 'draw', en: 'Casting', zh: '抽片酬' },
  { phase: 'auction', en: 'Auction', zh: '競標' },
  { phase: 'settled', en: 'Hammer', zh: '競標結束' },
  { phase: 'endgame', en: 'Final call', zh: '終局' },
  { phase: 'unwrap', en: 'Credits', zh: '拆禮物' },
];
export const phaseZh = (p?: string) => p === 'done' ? '已結束' : STEPS.find(x => x.phase === p)?.zh || '開場前';
/** 小盒子的代表色（對應 6 色絨毛禮物盒） */
const SWATCH: Record<string, string> = { red: '#7a1a24', green: '#1f4a34', blue: '#1c2a55', pink: '#d4a0a6', ivory: '#ece3d3', choco: '#4a2c20' };

/**
 * 首映夜分頁：整個畫面直接給大家看。主辦專屬資訊（誰準備的、換物卡在誰手上、片酬）
 * 只在「按住查看」和「名單與報到」裡出現。
 */
export default function TonightPane({ s, now, online, load, eventOpen, today, simulated }: { s: LiveState | null; now: () => number; online: boolean; load: () => Promise<void>; eventOpen: boolean; today: string; simulated: boolean }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [peek, setPeek] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const { ask, node: confirmNode } = useConfirm();
  const lot = s?.lot;
  const endsAt = lot?.state === 'open' ? lot.endsAt : s?.phase === 'endgame' ? s.endgame?.endsAt : null;
  const left = useCountdown(endsAt, now);

  const act = async (action: string, extra: object = {}) => {
    setBusy(true);
    try {
      const r = await fetch('/api/admin/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg(j.error || '失敗了'); setTimeout(() => setMsg(''), 3500); }
    } finally { setBusy(false); await load(); }
  };

  if (!s) return <section className="pane on"><div className="t s12"><span className="cap">Loading</span></div></section>;

  // 日期還沒到 12/25：不顯示資料庫裡之前測試留下的狀態，前台也看不到
  if (!eventOpen) {
    const left = s.phase !== 'pre';
    return (
      <section className="pane flow on">
        <div className="t" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: 14, padding: '56px 24px' }}>
          <div className="en">Tonight</div>
          <div className="brand" style={{ flex: 'none', alignItems: 'center' }}><div className="ttl">30 is the</div><div className="neon">NEW 20</div></div>
          <p className="mut" style={{ fontSize: 16 }}>首映夜 12/25 才開始。今天是 {today.slice(5).replace('-', '/')}{simulated ? '（模擬）' : ''}，前台的 LIVE 分頁也還鎖著。</p>
          <p className="fnt">要測當晚流程，到設定把模擬日期改成 12/25。</p>
          {left && <>
            <p className="fnt" style={{ maxWidth: 520 }}>資料庫裡還留著之前測試跑到「{phaseZh(s.phase)}」的紀錄，不影響前台。12/25 前記得重設，當晚才會從開場前開始。</p>
            <button className="btn" disabled={busy} onClick={async () => { if (await ask({ title: '重設整場競標？', body: '會刪掉報到、片酬、出價和得標紀錄，回到開場前。小卡和影片不受影響。', ok: '重設' })) act('reset'); }}>重設整場競標</button>
          </>}
          {msg && <span className="err">{msg}</span>}
        </div>
        {confirmNode}
      </section>
    );
  }

  const idx = STEPS.findIndex(x => x.phase === (s.phase === 'done' ? 'unwrap' : s.phase));
  const secs = Math.ceil(left / 1000);
  const total = (s.phase === 'endgame' ? ENDGAME_SECONDS : LOT_SECONDS) * 1000;
  const frac = endsAt ? Math.max(0, Math.min(1, left / total)) : 0;
  const here = s.roster.filter(r => r.checkedIn).length;
  const top = lot?.bids[0];
  const lotsSorted = [...(s.lotColors || [])].sort((a, b) => (a.no ?? 99) - (b.no ?? 99));
  const swapHolder = s.endgame?.holder || s.roster.find(r => r.prop === 'swap')?.name || null;

  // 右上：倒數（沒有倒數時是空的圈）
  const ring = (
    <div className="cd">
      <svg viewBox="0 0 200 200" aria-hidden><circle cx="100" cy="100" r="92" className="tr" /><circle cx="100" cy="100" r="92" className="pg" style={{ strokeDashoffset: 578 * (1 - frac) }} /></svg>
      <div className={`cdn${endsAt && secs <= 5 ? ' hot' : ''}`}>{endsAt ? String(secs).padStart(2, '0') : '--'}</div>
    </div>
  );
  // 左上：目前階段
  const phaseNote = s.phase === 'checkin' ? `${here} / ${s.roster.length} 已報到`
    : s.phase === 'auction' && lot?.no ? `第 ${lot.no} 份・共 ${s.totalLots} 份`
    : s.phase === 'draw' ? '片酬已發出，各自在手機上翻開' : STEPS[Math.max(0, idx)]?.en;
  const lotStatus = (l: { status: string; winner?: string | null; price?: number | null }) =>
    l.status === 'open' ? '競標中' : l.status === 'sold' ? `${l.winner || ''}・${wan(l.price)}` : l.status === 'assigned' ? `${l.winner || ''}・補位` : l.status === 'unsold' ? '流標，待重拍' : '';

  // 右上：禮物
  let lotBody: React.ReactNode;
  if (s.phase === 'auction' && lot) {
    lotBody = (
      <div className="stage">
        {lot.round > 1 && <span className="en" style={{ color: 'var(--candle)' }}>Second call</span>}
        <Safe3D fallback={null}><GiftFloat3D color={lot.color} className="giftbox" /></Safe3D>
        <div className="k">{lot.card.kws.filter(Boolean).map(k => <span key={k}>#{k}</span>)}</div>
        {lot.card.line && <p className="line">「{lot.card.line}」</p>}
        {lot.state === 'open' && !lot.endsAt
          ? <button className="btn s go" disabled={busy} onClick={() => act('start')}>開始競標</button>
          : <p className="foot">送禮人拆開時公開</p>}
      </div>
    );
  } else if (s.phase === 'endgame' && s.endgame?.swap?.state === 'accepted') {
    const sw = s.endgame.swap;
    lotBody = <div className="twist"><div className="en" style={{ color: 'var(--candle)' }}>Swap card played</div>
      <div className="ttl">Plot twist.</div>
      <p className="mut" style={{ fontSize: 20 }}>{sw.from} 用換物卡換走了 {sw.to} 的禮物</p>
      <p className="fnt">{sw.from} 拿到 {sw.fromKws}・{sw.to} 拿到 {sw.toKws}</p></div>;
  } else if (s.phase === 'endgame') {
    lotBody = <div className="twist"><div className="en">Final call</div><div className="ttl">最後 60 秒</div><p className="mut" style={{ fontSize: 18 }}>拿到換物卡的人，可以在這段時間換走別人的禮物。</p></div>;
  } else if ((s.phase === 'unwrap' || s.phase === 'done') && s.unwrap) {
    lotBody = <div className="scroll"><div className="ttl" style={{ marginBottom: 10 }}>Starring everyone.</div>
      {s.unwrap.map(u => <div key={u.no ?? u.from} className="urow"><span>{u.from}<span className="fnt"> 送給 </span>{u.to}</span><span className="fnt">{u.card.kws.filter(Boolean).map(k => `#${k}`).join(' ')}</span><span className="en">{u.price ? `${wan(u.price)} 萬` : '補位'}</span></div>)}</div>;
  } else if (s.phase === 'settled') {
    lotBody = <div className="scroll"><div className="ttl" style={{ marginBottom: 10 }}>Hammer down.</div><Results s={s} /></div>;
  } else {
    lotBody = <div className="brand"><div className="ttl">30 is the</div><div className="neon">NEW 20</div><p className="mut">2026 聖誕首映夜</p></div>;
  }

  // 右下：出價
  let bidBody: React.ReactNode;
  if (s.phase === 'auction' && lot && lot.state === 'closed' && s.lastResult) {
    bidBody = <><div className="en" style={{ color: s.lastResult.sold ? 'var(--candle)' : undefined }}>{s.lastResult.sold ? 'Sold' : 'Passed'}</div>
      <div className="bid">{s.lastResult.sold ? <>{wan(s.lastResult.price)}<small> 萬</small></> : '流標'}</div>
      <p className="mut">{s.lastResult.sold ? `${s.lastResult.winner} 得標` : '稍後再拍一輪'}</p></>;
  } else if (s.phase === 'auction' && lot) {
    bidBody = <><div className="bid">{top ? <>{wan(top.amount)}<small> 萬・{top.name}</small></> : '—'}</div>
      <p className="fnt" style={{ margin: '4px 0 8px' }}>{top ? (lot.extended ? `已延長 ${lot.extended} 次` : '\u00a0') : '等待第一個出價'}</p>
      <div className="hist">{lot.bids.slice(1, 6).map((b, i) => <div key={i}><span>{b.name}</span><span>{wan(b.amount)}</span></div>)}</div></>;
  } else {
    bidBody = <p className="mut">開標後這裡會顯示目前出價。</p>;
  }

  // 按鈕用函式產生，不是元件：倒數每秒重畫時按鈕不會被換掉，按下去才不會漏掉
  const B = (a: string, label: React.ReactNode, solid = false, extra?: object) => (
    <button key={a} className={`btn ${solid ? 's' : ''}`} disabled={busy} onClick={() => act(a, extra)}>{label}</button>
  );
  const controls = <>
    {s.phase === 'pre' && B('open-checkin', '開放報到', true)}
    {s.phase === 'checkin' && <><span className="fnt">{here} 人已報到{here === 5 ? '，5 人會拿掉 200 萬那支籤' : ''}</span>{B('draw', '抽片酬與道具卡', true)}</>}
    {s.phase === 'draw' && B('open', '開出第一件禮物', true)}
    {s.phase === 'auction' && lot?.state === 'open' && !lot.endsAt && <span className="fnt hint">大家看完小卡、準備好了再按開始</span>}
    {s.phase === 'auction' && lot?.state === 'open' && !!lot.endsAt && <>{B('add-time', '加 10 秒', false, { seconds: 10 })}{B('close-now', '立刻結標')}</>}
    {s.phase === 'auction' && lot?.state !== 'open' && (s.hasNext
      ? B('open', s.pendingCount > 0 || !s.rerunCount ? '開下一件' : '流標的禮物再拍一次', true)
      : B('settle', '結束競標，補位分配', true))}
    {s.phase === 'settled' && B('endgame', '進入終局（全員震動）', true)}
    {s.phase === 'endgame' && B('unwrap', '拆禮物，公開送禮人', true)}
    {s.phase === 'unwrap' && B('done', '結束（沖洗照片）')}
  </>;

  return (
    <section className="pane tn on">
      <div className="g3">
        <div className="col">
          <div className="t"><h3><span>Phase</span><i>目前階段</i></h3>
            <div className="ph-zh">{phaseZh(s.phase)}</div>
            <p className="fnt">{phaseNote}</p>
            <div className="util"><span style={{ position: 'relative' }}>
                  <button className="btn g" onPointerDown={() => setPeek(true)} onPointerUp={() => setPeek(false)} onPointerLeave={() => setPeek(false)} onPointerCancel={() => setPeek(false)} onContextMenu={e => e.preventDefault()} style={{ userSelect: 'none', WebkitUserSelect: 'none', touchAction: 'none' }}>按住查看主辦資訊</button>
                  {peek && <div className="peek">
                    <div><span className="fnt">這件禮物是</span> {lot?.owner || '－'} <span className="fnt">準備的</span></div>
                    <div><span className="fnt">換物卡在</span> {swapHolder || '還沒抽'}{s.endgame?.holderUsed ? <span className="fnt">（已用）</span> : ''}</div>
                  </div>}
                </span>
                <button className="btn" onClick={() => setDrawer(true)}>名單與報到</button></div></div>
          <div className="t grow"><h3><span>Gifts</span><i>今晚的禮物</i></h3>
            <div className="glist">{lotsSorted.length ? lotsSorted.map((l, i) => (
              <div key={i} className={l.status === 'open' ? 'on' : l.status === 'sold' || l.status === 'assigned' ? 'done' : ''}>
                <i style={{ background: l.color ? SWATCH[l.color] : undefined }} /><b>{l.no ? `第 ${l.no} 份` : '待開'}</b><small>{lotStatus(l)}</small>
              </div>
            )) : <p className="fnt">抽完片酬後會列出今晚的 {s.roster.length || 6} 份禮物</p>}</div>
            <p className="fnt live"><span style={{ color: online ? 'var(--candle)' : undefined }}>{online ? '即時連線' : '輪詢中'}</span></p>
          </div>
        </div>
        <div className="t lot"><h3><span>{s.phase === 'auction' ? 'Now bidding' : 'On stage'}</span><i>{s.phase === 'auction' ? '這份禮物' : phaseZh(s.phase)}</i></h3>{lotBody}
    <div className="cbar in">
                <span className="stp">{String(idx + 1).padStart(2, '0')} {phaseZh(s.phase)}</span>
                {controls}
                {msg && <span className="err" role="alert" style={{ fontSize: 13 }}>{msg}</span>}
        
              </div>
        </div>
        <div className="col">
          <div className="t"><h3><span>{endsAt ? (lot?.extended ? `Extended ×${lot.extended}` : s.phase === 'endgame' ? 'Final call' : 'Closing in') : 'Countdown'}</span><i>倒數</i></h3>
            {ring}
            <p className="fnt" style={{ textAlign: 'center' }}>{endsAt && s.phase === 'auction' ? '最後 5 秒出價延長到 8 秒' : endsAt ? '倒數結束自動進下一步' : '開標後開始倒數'}</p></div>
          <div className="t grow"><h3><span>Bids</span><i>出價紀錄</i></h3>{bidBody}</div>
        </div>
      </div>



      {drawer && (
        <div className="drawer" onClick={() => setDrawer(false)}>
          <div className="t" onClick={e => e.stopPropagation()}>
            <h3><span>Cast</span><i>{here} / {s.roster.length} 已報到</i></h3>
            <div className="list" style={{ overflow: 'auto' }}>
              {s.roster.map(r => (
                <div key={r.id} style={{ color: r.checkedIn ? 'var(--t1)' : 'var(--t3)' }}>
                  <span style={{ flex: 1 }}>{r.name}</span>
                  {r.fee != null && <span className="fnt">{wan(r.fee)} 萬</span>}
                  {r.prop && <span className="fnt" style={{ color: r.prop === 'swap' ? 'var(--candle)' : undefined }}>{r.prop === 'swap' ? '換物卡' : '偷看卡'}</span>}
                  {r.hasGift && <span className="fnt">{r.giftKws}</span>}
                  {s.phase === 'checkin' && (r.checkedIn
                    ? <button className="btn sm" onClick={() => act('uncheck', { pid: r.id })}>取消</button>
                    : <button className="btn sm" onClick={() => act('checkin-for', { pid: r.id })}>代報到</button>)}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 'auto', paddingTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="btn" disabled={busy} onClick={async () => { if (await ask({ title: '重設整場競標？', body: '彩排後用。會刪掉報到、片酬、出價和得標紀錄，回到開場前。小卡和影片不受影響。', ok: '重設' })) act('reset'); }}>重設整場競標（彩排後用）</button>
              <button className="btn s" style={{ marginLeft: 'auto' }} onClick={() => setDrawer(false)}>關閉</button>
            </div>
          </div>
        </div>
      )}
      {confirmNode}
    </section>
  );
}

function Results({ s }: { s: LiveState }) {
  if (!s.results.length) return <p className="fnt">還沒有結果。</p>;
  return <>{s.results.map(r => (
    <div key={r.no} className="urow">
      <span className="fnt">{r.card.kws.filter(Boolean).map(k => `#${k}`).join(' ')}</span>
      <span>{r.status === 'sold' ? `${r.winner}・${wan(r.price)} 萬` : r.status === 'assigned' ? `${r.winner}・補位` : r.round > 1 ? '再流標' : '流標'}</span>
    </div>
  ))}</>;
}
