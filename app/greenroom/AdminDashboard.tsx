'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { SCHEDULE, EVENT_DATE, DAILY_LINES, FINAL_LINE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
import FilmPlayer from '@/components/FilmPlayer';
import FilmFontDesk from '@/components/FilmFontDesk';
import DrivePanel from '@/components/DrivePanel';
import { useLive } from '@/components/useLive';
import PeekNotice from '@/components/PeekNotice';
import { useConfirm } from '@/components/ConfirmDialog';
import CameraTile from './CameraTile';
import TonightPane, { phaseZh } from './TonightPane';
import { ADMIN_CSS } from './adminCss';

type P = { id: string; kind: 'player' | 'guest'; name: string; line_user_id: string | null; line_name: string | null; avatar_url: string | null; last_seen_at: string | null };
type Card = { participant_id: string; done: boolean; updated_at: string };
type Clip = { id: string; participant_id: string; line_no: number; url: string | null; is_test: boolean; created_at: string; mime: string | null; offset_ms?: number };
type Data = {
  people: P[]; cards: Card[]; clips: Clip[];
  settings: { card_lock_at: string; card_locked_manual: boolean | null; manual_login: boolean; sim_date: string | null; star_lit: boolean; film_path?: string | null; film_raw_path?: string | null; films?: object | null; max_people?: number };
  today: { date: string; line: number | null; simulated: boolean; daysToEvent?: number }; tree: { lit: number; total: number }; locked: boolean;
};

const TABS = [
  { id: 'overview', zh: '總覽' },
  { id: 'chorus', zh: '合唱' },
  { id: 'exchange', zh: '交換禮物' },
  { id: 'tonight', zh: '首映夜' },
  { id: 'settings', zh: '設定' },
] as const;
type Tab = typeof TABS[number]['id'];

const fmt = (s: string | null) => s ? new Date(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const filled = (c?: Card) => !!c?.done;

/** 主辦後台：五個分頁、橫向 bento（電腦與平板為主，手機一欄），石墨色加液態金屬邊 */
export default function AdminDashboard() {
  const [d, setD] = useState<Data | null>(null);
  /** 側邊選單收合（首映夜放大用），記在這台電腦 */
  const [fold, setFold] = useState(false);
  useEffect(() => { try { setFold(localStorage.getItem('xmas-admin-fold') === '1'); } catch { /* ignore */ } }, []);
  const setFoldSaved = (v: boolean) => { setFold(v); try { localStorage.setItem('xmas-admin-fold', v ? '1' : '0'); } catch { /* ignore */ } };
  const [tab, setTab] = useState<Tab>('overview');
  const [name, setName] = useState('');
  const [qr, setQr] = useState('');
  const [msg, setMsg] = useState('');
  const [view, setView] = useState<Clip | null>(null);
  const [showTest, setShowTest] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const live = useLive(true);
  const { ask, node: confirmNode } = useConfirm();

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/data', { cache: 'no-store' });
    if (r.status === 401) { window.location.reload(); return; }
    setD(await r.json());
  }, []);
  useEffect(() => { load(); QRCode.toDataURL(`${window.location.origin}/`, { margin: 1, width: 480, color: { dark: '#0B0708', light: '#FBEFDF' } }).then(setQr); }, [load]);

  // 分頁跟網址的 #，重新整理或分享連結會回到同一頁；12/25 開場後預設首映夜
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1) as Tab; if (TABS.some(t => t.id === h)) setTab(h); };
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const [autoed, setAutoed] = useState(false);
  const eventOpen = !!d && d.today.date >= EVENT_DATE; // 日期（含模擬日期）到 12/25 才算首映夜
  useEffect(() => {
    if (autoed || !live.s || !d) return; setAutoed(true);
    if (!location.hash && eventOpen && live.s.phase !== 'pre') setTab('tonight');
  }, [live.s, autoed, d, eventOpen]);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', `#${t}`); };

  async function post(url: string, body: object, ok?: string) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(j.error || `失敗了（${r.status}）`); else if (ok) setMsg(ok);
    setTimeout(() => setMsg(''), r.ok ? 2500 : 6000);
    await load();
    return r.ok;
  }
  const roster = (b: object, ok?: string) => post('/api/admin/roster', b, ok);
  const setting = (key: string, value: unknown) => post('/api/admin/settings', { key, value }, '已更新');
  async function saveName() {
    if (!edit) return; const v = edit.name.trim(); if (!v) return;
    setSaving(true); const okd = await roster({ action: 'rename', id: edit.id, name: v }, '已儲存'); setSaving(false);
    if (okd) setEdit(null);
  }
  async function seed() {
    setSeeding(true); setMsg('');
    try {
      const r = await fetch('/api/admin/seed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || '失敗');
      const done: { file: string; path: string }[] = []; let fail = 0;
      await Promise.all((j.uploads as { file: string; path: string; uploadUrl: string }[]).map(async u => {
        try {
          const blob = await (await fetch(`/seed/${u.file}.mp4`)).blob();
          const up = await fetch(u.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true' }, body: blob });
          if (up.ok) done.push({ file: u.file, path: u.path }); else fail++;
        } catch { fail++; }
      }));
      if (!done.length) throw new Error('影片都沒有上傳成功');
      const r2 = await fetch('/api/admin/seed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done }) });
      const j2 = await r2.json(); if (!r2.ok) throw new Error(j2.error || '寫入失敗');
      setMsg(`已放入 ${j2.added} 段假影片${fail ? `，${fail} 段失敗` : ''}`); setShowTest(true); await load();
    } catch (e) { setMsg(e instanceof Error ? e.message : '失敗'); }
    setSeeding(false); setTimeout(() => setMsg(''), 4000);
  }

  if (!d) return <main className="bs"><style>{ADMIN_CSS}</style><div style={{ padding: 40 }}><span className="en">Loading</span></div></main>;

  const players = d.people.filter(p => p.kind === 'player');
  const guests = d.people.filter(p => p.kind === 'guest');
  const pids = new Set(players.map(p => p.id));
  const cardOf = (id: string) => d.cards.find(c => c.participant_id === id);
  const nameOf = (id: string) => d.people.find(p => p.id === id)?.name || '已刪除';
  const lockLocal = d.settings.card_lock_at.slice(0, 16);
  const sim = !!d.settings.sim_date;
  const useTest = showTest || sim;
  const clips = d.clips.filter(c => c.is_test === useTest);
  const filmClips = clips.filter(c => c.url && c.line_no <= FINAL_LINE).map(c => ({ line_no: c.line_no, url: c.url!, name: nameOf(c.participant_id), offset: c.offset_ms || 0 }));
  const cardsDone = players.filter(p => filled(cardOf(p.id)));
  const todayLine = d.today.line && d.today.line <= DAILY_LINES ? d.today.line : null;
  const todayDone = todayLine ? new Set(clips.filter(c => c.line_no === todayLine).map(c => c.participant_id)) : new Set<string>();
  // 來賓：用 LINE 登入（能錄）或已經交過影片的，列在合唱表格下面，不算進度
  const singers = guests.filter(g => g.line_user_id || clips.some(c => c.participant_id === g.id));
  const clipAt = (pid: string, line: number) => clips.find(c => c.participant_id === pid && c.line_no === line);
  const latest = [...clips].filter(c => c.url).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);
  const testers = players.filter(p => p.name.startsWith('測試'));
  const hasJoe = players.some(p => p.name.trim().toLowerCase() === 'joe');
  const dt = new Date(`${d.today.date}T12:00:00+08:00`);
  const daysTo = Math.round((Date.parse(`${EVENT_DATE}T00:00:00+08:00`) - Date.parse(`${d.today.date}T00:00:00+08:00`)) / 864e5);
  const dayNo = SCHEDULE.findIndex(s => s.date === d.today.date) + 1;
  const phase = live.s?.phase;

  const todo: string[] = [];
  if (todayLine) { const miss = players.filter(p => !todayDone.has(p.id)).map(p => p.name); if (miss.length) todo.push(`${miss.join('、')} 還沒交今天的影片`); }
  const cardMiss = players.filter(p => !filled(cardOf(p.id))).map(p => p.name);
  if (cardMiss.length && !d.locked) todo.push(`${cardMiss.join('、')} 的小卡還沒填完`);
  const unbound = players.filter(p => !p.line_user_id).map(p => p.name);
  if (unbound.length) todo.push(`${unbound.join('、')} 還沒綁 LINE`);
  if (testers.length) todo.push(`名單裡還有 ${testers.map(p => p.name).join('、')}`);
  if (sim) todo.push('模擬日期開啟中，正式前要關');

  const launch: { ok: boolean; text: string }[] = [
    { ok: !testers.length, text: testers.length ? `刪掉 ${testers.map(p => p.name).join('、')}` : '名單裡沒有測試帳號' },
    { ok: !sim, text: sim ? '關掉模擬日期' : '模擬日期已關閉' },
    { ok: hasJoe, text: hasJoe ? `名單裡有「Joe」，第 ${FINAL_LINE} 句可以錄` : `名單要有「Joe」，第 ${FINAL_LINE} 句才錄得了` },
    { ok: !d.clips.some(c => c.is_test), text: d.clips.some(c => c.is_test) ? '清掉測試影片' : '沒有測試影片' },
  ];

  const navNote: Record<Tab, string> = {
    overview: d.today.date.slice(5).replace('-', '/'),
    chorus: todayLine ? `${players.filter(p => todayDone.has(p.id)).length}/${players.length}` : '',
    exchange: `${cardsDone.length}/${players.length}`,
    tonight: eventOpen ? phaseZh(phase) : '12/25',
    settings: '',
  };

  const Stat = ({ en, zh, n, of, note }: { en: string; zh: string; n: number | string; of?: number; note?: string }) => (
    <><h3><span>{en}</span><i>{zh}</i></h3>
      <div className="big">{n}{of !== undefined && <small> / {of}</small>}</div>
      {note && <p className="fnt" style={{ marginTop: 10 }}>{note}</p>}
      {typeof n === 'number' && of ? <div className="bar"><i style={{ width: `${Math.min(100, n / of * 100)}%` }} /></div> : null}</>
  );

  return (
    <main className="bs">
      <style>{ADMIN_CSS}</style>
      <PeekNotice s={live.s} />
      <FilmFontDesk clips={filmClips} hold={eventOpen && ['draw', 'auction', 'endgame'].includes(live.s?.phase || '')} />
      {fold && <button className="sb-open" onClick={() => setFoldSaved(false)} aria-label="展開選單"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M2.5 4h11M2.5 8h11M2.5 12h11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>選單</button>}
      <aside className={`sb${fold ? ' folded' : ''}`}>
        <div className="sb-hd"><div className="logo">Back<span>stage</span></div>
          <button className="sb-fold" onClick={() => setFoldSaved(true)} aria-label="收合選單" title="收合選單"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg></button></div>
        <nav className="nav" aria-label="後台分頁">
          {TABS.map(t => <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <span>{t.zh}{t.id === 'tonight' && eventOpen && phase && phase !== 'pre' && phase !== 'done' && <i className="live" aria-hidden />}</span>
            <small>{navNote[t.id]}</small>
          </button>)}
        </nav>
        <div className="sb-ft">
          {sim && <span className="chip">模擬 {d.settings.sim_date!.slice(5).replace('-', '/')}</span>}
          <button className="lnk" onClick={async () => { await fetch('/api/admin/logout', { method: 'POST' }); location.reload(); }}>登出</button>
        </div>
      </aside>
      <div className="mn">

      {tab === 'overview' && (
        <section className="pane ov flow on">
          <div className="ttl-row">
            <span className="en">Today · {d.today.date.slice(5).replace('-', '/')} 週{WEEK[dt.getDay()]}{d.today.simulated ? '（模擬）' : ''}</span>
            <div className="hero">{dayNo > 0 && dayNo <= DAILY_LINES ? <>Day {String(dayNo).padStart(2, '0')}<small> / {String(DAILY_LINES).padStart(2, '0')}</small></> : daysTo === 0 ? 'Tonight' : daysTo > 0 ? 'Soon' : 'The end'}</div>
            <p className="mut">{d.today.line ? `今天唱第 ${d.today.line} 句「${LINES[d.today.line - 1]?.text ?? ''}」` : '今天不是錄影日'}{daysTo > 0 ? `・距離首映 ${daysTo} 天` : daysTo === 0 ? '・首映夜就是今晚' : ''}</p>
          </div>
          <div className="t"><h3><span>Progress</span><i>進度</i></h3>
            <div className="prog">
              <div><span>今天的影片</span>{todayLine ? <><div className="bar"><i style={{ width: `${todayDone.size / Math.max(1, players.length) * 100}%` }} /></div><b>{todayDone.size} / {players.length}</b></> : <><span className="fnt">今天不是錄影日</span><b /></>}</div>
              <div><span>小卡</span><div className="bar"><i style={{ width: `${cardsDone.length / Math.max(1, players.length) * 100}%` }} /></div><b>{cardsDone.length} / {players.length}</b></div>
              <div><span>樹上的燈</span><div className="bar"><i style={{ width: `${d.tree.lit / Math.max(1, d.tree.total) * 100}%` }} /></div><b>{d.tree.lit} / {d.tree.total} 天</b></div>
              <div><span>小卡鎖定</span><span className="fnt">{d.locked ? '已鎖定' : `開放中，${fmt(d.settings.card_lock_at)} 自動鎖定`}</span><b /></div>
            </div></div>
          <div className="t"><h3><span>Latest takes</span><i>最新交的影片</i></h3>
            <div className="thumbs">{Array.from({ length: 6 }, (_, i) => { const c = latest[i]; return c
              ? <button key={c.id} className="thumb" onClick={() => setView(c)}><video src={`${c.url}#t=0.6`} muted playsInline preload="metadata" /><span>{nameOf(c.participant_id)}・第 {c.line_no} 句</span></button>
              : <span key={i} className="thumb e" />; })}</div></div>
          <div className="t"><h3><span>To do</span><i>待處理</i></h3>
            <div className="list">{todo.length ? todo.map((x, i) => <div key={i}><span className="dot" />{x}</div>) : <div className="fnt">目前沒有待處理的事</div>}</div></div>
        </section>
      )}

      {tab === 'chorus' && (
        <section className="pane ch flow on">
          <div className="t c1"><h3><span>Daily takes</span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {!sim && d.clips.some(c => c.is_test) && <button className="btn sm" onClick={() => setShowTest(!showTest)}>{showTest ? '看正式' : '看測試'}</button>}
              <i>每日影片・點格子播放{useTest ? '・測試影片' : ''}・共 {clips.length} 段</i></span></h3>
            <div className="scroll">
              <div className="mx" style={{ gridTemplateColumns: `minmax(56px,84px) repeat(${DAILY_LINES},minmax(70px,1fr)) minmax(80px,1.1fr)` }}>
                <span />
                {SCHEDULE.slice(0, DAILY_LINES).map(s => <div key={s.line} className={`d${s.line === todayLine ? ' on' : ''}`}>{s.date.slice(5).replace('-', '/')}<b>{clips.filter(c => c.line_no === s.line && pids.has(c.participant_id)).length}/{players.length}{(() => { const g = clips.filter(c => c.line_no === s.line && !pids.has(c.participant_id)).length; return g ? <small style={{ color: 'var(--t3)', marginLeft: 4 }}>+{g}</small> : null; })()}</b></div>)}
                <div className={`d${d.today.line === FINAL_LINE ? ' on' : ''}`}>12/25<b>現場</b></div>
                {(() => { const fin = clips.find(c => c.line_no === FINAL_LINE); return (
                  <button className={`c${fin?.url ? ' h' : ''}`} disabled={!fin?.url} onClick={() => fin && setView(fin)} style={{ gridColumn: DAILY_LINES + 2, gridRow: `2 / span ${Math.max(1, players.length + (singers.length ? singers.length + 1 : 0))}`, aspectRatio: 'auto', height: '100%' }}>
                    {fin?.url ? <video src={`${fin.url}#t=0.6`} muted playsInline preload="metadata" /> : <span className="fnt">第 {FINAL_LINE} 句<br />現場全員</span>}
                  </button>); })()}
                {players.map(p => (<Fragment key={p.id}>
                  <div className="n">{p.name}</div>
                  {SCHEDULE.slice(0, DAILY_LINES).map(s => { const c = clipAt(p.id, s.line); return (
                    <button key={s.line} className={`c${c?.url ? ' h' : ''}${s.line === todayLine ? ' td' : ''}`} disabled={!c?.url} onClick={() => c && setView(c)} aria-label={`${p.name} ${s.date}`}>
                      {c?.url && <video src={`${c.url}#t=0.6`} muted playsInline preload="metadata" />}
                    </button>); })}
                </Fragment>))}
                {singers.length > 0 && <div className="fnt" style={{ gridColumn: `1 / span ${DAILY_LINES + 1}`, paddingTop: 8, borderTop: '1px solid var(--hair)' }}>來賓・不算進度，有交的會一起剪進完整影片</div>}
                {singers.map(p => (<Fragment key={p.id}>
                  <div className="n" style={{ color: 'var(--t2)' }}>{p.name}</div>
                  {SCHEDULE.slice(0, DAILY_LINES).map(s => { const c = clipAt(p.id, s.line); return (
                    <button key={s.line} className={`c${c?.url ? ' h' : ''}`} disabled={!c?.url} onClick={() => c && setView(c)} aria-label={`${p.name} ${s.date}`}>
                      {c?.url && <video src={`${c.url}#t=0.6`} muted playsInline preload="metadata" />}
                    </button>); })}
                </Fragment>))}
              </div>
            </div></div>
          <div className="t c2"><h3><span>Film</span><i>完整影片</i></h3>
            <div className="scroll">
              <p className="fnt" style={{ marginBottom: 12 }}>一次剪出全部版型，暫存在這台電腦的瀏覽器。有新影片再按更新，大合唱交出去後選好濾鏡，按「傳給大家」，朋友就能在手機挑版型、挑尺寸下載，也會同步雲端。</p>
              <FilmPlayer hasFilm={!!d.settings.film_path} clips={filmClips} />
            </div></div>
        </section>
      )}

      {tab === 'exchange' && (
        <section className="pane ex flow on">
          <div className="t g1"><h3><span>Cast &amp; cards</span><i>名單與小卡・{players.length} 位交換者・{guests.length} 位來賓</i></h3>
            <div className="scroll">
              <table className="tbl"><thead><tr><th>名字</th><th>LINE</th><th>小卡</th><th>影片</th><th /></tr></thead>
                <tbody>
                  {players.map(p => { const c = cardOf(p.id); const n = d.clips.filter(x => x.participant_id === p.id && !x.is_test && x.line_no <= DAILY_LINES).length; return (
                    <tr key={p.id}>
                      <td>{edit?.id === p.id
                        ? <form onSubmit={e => { e.preventDefault(); saveName(); }} className="edit">
                            <input autoFocus value={edit.name} maxLength={16} onChange={e => setEdit({ id: p.id, name: e.target.value })} onKeyDown={e => e.key === 'Escape' && setEdit(null)} />
                            <button className="btn sm s" disabled={saving || !edit.name.trim()}>{saving ? '儲存中' : '儲存'}</button>
                            <button type="button" className="btn sm" onClick={() => setEdit(null)}>取消</button></form>
                        : p.name}</td>
                      <td className={p.line_user_id ? '' : 'no'}>{p.line_user_id ? (p.line_name || '已綁定') : '未綁定'}</td>
                      <td className={filled(c) ? '' : 'no'}>{filled(c) ? <>已填好<div className="fnt">{fmt(c!.updated_at)}</div></> : c ? '填到一半' : '未填'}</td>
                      <td>{n}/{DAILY_LINES}</td>
                      <td className="act">
                        {edit?.id !== p.id && <button className="btn sm" onClick={() => setEdit({ id: p.id, name: p.name })}>改名</button>}
                        {p.line_user_id && <button className="btn sm" onClick={async () => (await ask({ title: `解除 ${p.name} 的 LINE 綁定？`, body: '對方下次登入要重新選名字。', ok: '解除' })) && roster({ action: 'unbind', id: p.id }, '已解除')}>解綁</button>}
                        <button className="btn sm" onClick={async () => (await ask({ title: `刪除 ${p.name}？`, body: '小卡和影片也會一起刪掉，無法復原。', ok: '刪除' })) && roster({ action: 'delete', id: p.id }, '已刪除')}>刪除</button>
                      </td>
                    </tr>); })}
                  {guests.map(g => (
                    <tr key={g.id}>
                      <td>{g.name}<span className="tg">來賓</span></td>
                      <td>{g.line_user_id ? (g.line_name || '已綁定') : '未綁定'}</td>
                      <td className="no">最後上線 {fmt(g.last_seen_at) || '－'}</td><td className="no">－</td>
                      <td className="act"><button className="btn sm" onClick={async () => (await ask({ title: `刪除來賓 ${g.name}？`, body: '對方重新登入可以再選身分。', ok: '刪除' })) && roster({ action: 'delete', id: g.id }, '已刪除')}>刪除</button></td>
                    </tr>))}
                </tbody></table>
            </div>
            <form onSubmit={e => { e.preventDefault(); if (name.trim()) { roster({ action: 'add', name }, '已新增'); setName(''); } }} className="add">
              <input value={name} onChange={e => setName(e.target.value)} placeholder="新增交換者名字" maxLength={16} />
              <button className="btn s" disabled={!name.trim()}>新增</button>
            </form></div>
          <div className="t g2"><h3><span>Tonight</span><i>首映夜進度</i></h3>
            <div className="big md">{eventOpen ? phaseZh(phase) : '12/25 開始'}</div>
            <p className="fnt" style={{ marginTop: 8 }}>{live.s && eventOpen ? `${live.s.roster.filter(r => r.checkedIn).length} / ${live.s.roster.length} 已報到・${live.s.results.length} 件已開` : ''}</p>
            <button className="btn g" style={{ marginTop: 'auto' }} onClick={() => go('tonight')}>前往首映夜</button></div>
          <div className="t g3"><h3><span>Guests</span><i>來賓入場</i></h3>
            <div className="qrw">{qr && <img src={qr} alt="來賓入場 QR" />}<p className="fnt">來賓掃 QR 用 LINE 登入，第一次按「我是來賓」。來賓會出現在左邊名單，選錯身分就刪除，重新登入可再選。</p></div></div>
          <div className="t g4"><h3><span>Camera</span><i>底片相機</i></h3><div className="scroll"><CameraTile /></div></div>
        </section>
      )}

      {tab === 'tonight' && <TonightPane s={live.s} now={live.now} online={live.online} load={live.load} eventOpen={eventOpen} today={d.today.date} simulated={sim} />}

      {tab === 'settings' && (
        <section className="pane st flow on">
          <div className="t s1"><h3><span>Event</span><i>活動設定</i></h3>
            <div className="set">
              <div><div className="l"><div>小卡鎖定</div><div className="fnt">自動：到時間就鎖。目前{d.locked ? '已鎖定' : '開放'}</div></div>
                <div className="tg2">{(['auto', 'open', 'lock'] as const).map(k => { const cur = d.settings.card_locked_manual === null ? 'auto' : d.settings.card_locked_manual ? 'lock' : 'open';
                  return <button key={k} className={cur === k ? 'on' : ''} onClick={() => setting('card_locked_manual', k === 'auto' ? null : k === 'lock')}>{{ auto: '自動', open: '開放', lock: '鎖定' }[k]}</button>; })}</div></div>
              <div><div className="l"><div>自動鎖定時間</div><div className="fnt">台北時間</div></div>
                <input type="datetime-local" defaultValue={lockLocal} onBlur={e => e.target.value && e.target.value !== lockLocal && setting('card_lock_at', `${e.target.value}:00+08:00`)} /></div>
              <div><div className="l"><div>星星</div><div className="fnt">12/25 大合唱交出後自動點亮，也可以在這裡手動切換</div></div>
                <div className="tg2"><button className={!d.settings.star_lit ? 'on' : ''} onClick={() => d.settings.star_lit && setting('star_lit', false)}>未點亮</button><button className={d.settings.star_lit ? 'on' : ''} onClick={() => !d.settings.star_lit && setting('star_lit', true)}>點亮</button></div></div>
              <div><div className="l"><div>總人數上限</div><div className="fnt">交換者加來賓。目前 {d.people.length} 人，滿了新來賓就不能按「我是來賓」</div></div>
                <input type="number" min={1} max={60} defaultValue={d.settings.max_people ?? 15} style={{ width: 80 }} onBlur={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n !== (d.settings.max_people ?? 15)) setting('max_people', n); }} /></div>
              <div><div className="l"><div>手動登入備案</div><div className="fnt">LINE 出問題再開。開啟後登入頁才會出現「手動選名字」</div></div>
                <div className="tg2"><button className={!d.settings.manual_login ? 'on' : ''} onClick={() => d.settings.manual_login && setting('manual_login', false)}>關閉</button><button className={d.settings.manual_login ? 'on' : ''} onClick={() => !d.settings.manual_login && setting('manual_login', true)}>開啟</button></div></div>
            </div></div>
          <div className="t s2"><h3><span>Google Drive</span><i>雲端存檔</i></h3><div className="scroll"><DrivePanel /></div></div>
          <div className="t s3"><h3><span>Before launch</span><i>給朋友連結前</i></h3>
            <div className="list">{launch.map((x, i) => <div key={i} style={{ color: x.ok ? 'var(--t3)' : undefined }}><span className={`dot${x.ok ? ' ok' : ''}`} />{x.text}</div>)}</div></div>
          <div className="t s4 warn"><h3><span>Testing</span><i>測試工具</i></h3>
            <div className="tools">
              <div><div>模擬日期</div><div className="fnt">只能選 12/22 到 12/25，期間錄的都算測試</div>
                <select value={d.settings.sim_date || ''} onChange={e => setting('sim_date', e.target.value || null)}>
                  <option value="">關閉</option>{SCHEDULE.map(s => <option key={s.date} value={s.date}>{s.date.slice(5).replace('-', '/')}</option>)}</select></div>
              <div><div>預覽用假影片</div><div className="fnt">名字開頭是「測試」的人才會放</div>
                <button className="btn" disabled={seeding || !testers.length} onClick={seed}>{seeding ? '放入中' : '放入'}</button></div>
              <div><div>測試影片</div><div className="fnt">共 {d.clips.filter(c => c.is_test).length} 段{d.settings.film_path || d.settings.film_raw_path || d.settings.films ? '，另有剪好的完整影片' : ''}</div>
                <button className="btn" disabled={!d.clips.some(c => c.is_test) && !d.settings.film_path && !d.settings.film_raw_path && !d.settings.films} onClick={async () => (await ask({ title: '清除測試影片？', body: '模擬日期錄的影片和已產生的完整影片會全部刪掉，正式錄的素材不受影響。', ok: '清除' })) && post('/api/admin/clip', { clearTest: true }, '已清除')}>清除</button></div>
              <div><div>清空測試資料</div><div className="fnt">刪掉所有影片、小卡、來賓，解除 LINE 綁定，只留名單</div>
                <button className="btn danger" onClick={async () => { if (await ask({ title: '清空測試資料？', body: '會刪掉所有影片（含完整影片）、照片、小卡、小人和來賓，解除所有 LINE 綁定，關掉模擬日期，並重設首映夜。只留交換者名單。無法復原。', type: '清空', ok: '清空' })) post('/api/admin/reset', { confirm: '清空' }, '已清空'); }}>清空，無法復原</button></div>
            </div></div>
        </section>
      )}

      {view && view.url && (
        <div className="modal" onClick={() => setView(null)}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(760px,100%)' }}>
            <video src={view.url} autoPlay controls playsInline loop style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', background: '#000', borderRadius: 12 }} />
            <div className="row" style={{ marginTop: 12 }}>
              <span>{nameOf(view.participant_id)}<span className="fnt" style={{ marginLeft: 10 }}>第 {view.line_no} 句・{fmt(view.created_at)}{view.is_test ? '・測試' : ''}</span></span>
              <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                <button className="btn" onClick={async () => { if (await ask({ title: '刪除這段影片？', body: '無法復原。', ok: '刪除' })) { post('/api/admin/clip', { id: view.id }, '已刪除'); setView(null); } }}>刪除</button>
                <button className="btn s" onClick={() => setView(null)}>關閉</button>
              </span>
            </div>
          </div>
        </div>
      )}
      {msg && <div className="toast">{msg}</div>}
      {confirmNode}
      </div>
    </main>
  );
}
