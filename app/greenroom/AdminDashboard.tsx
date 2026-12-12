'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { SCHEDULE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
import FilmPlayer from '@/components/FilmPlayer';
import DrivePanel from '@/components/DrivePanel';
import CameraTile from './CameraTile';

type P = { id: string; kind: 'player' | 'guest'; name: string; line_user_id: string | null; line_name: string | null; avatar_url: string | null; last_seen_at: string | null };
type Card = { participant_id: string; kw1: string; kw2: string; kw3: string; kw4: string; line: string; updated_at: string };
type Clip = { id: string; participant_id: string; line_no: number; url: string | null; is_test: boolean; created_at: string; mime: string | null; offset_ms?: number };
type Data = {
  people: P[]; cards: Card[]; clips: Clip[];
  settings: { card_lock_at: string; card_locked_manual: boolean | null; manual_login: boolean; sim_date: string | null; star_lit: boolean };
  today: { date: string; line: number | null; simulated: boolean }; tree: { lit: number; total: number }; locked: boolean;
};

/** bento 磚：span 是 12 欄裡佔幾欄，手機一律滿版 */
const Tile = ({ span, en, zh, right, children, style }: { span: number; en?: string; zh?: string; right?: React.ReactNode; children: React.ReactNode; style?: React.CSSProperties }) => (
  <section className={`tile s${span}`} style={style}>
    {(en || right) && <div className="row" style={{ marginBottom: 12, alignItems: 'baseline' }}>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>{en && <h2 className="disp" style={{ fontSize: 22, margin: 0 }}>{en}</h2>}{zh && <span className="cap">{zh}</span>}</span>{right}
    </div>}
    {children}
  </section>
);
const Stat = ({ n, of, label }: { n: number | string; of?: number; label: string }) => (
  <div style={{ flex: 1, minWidth: 0 }}>
    <div className="disp" style={{ fontSize: 34 }}>{n}{of !== undefined && <span style={{ fontSize: 16, color: 'var(--t3)', fontWeight: 400 }}> / {of}</span>}</div>
    <div className="faint" style={{ fontSize: 11, marginTop: 6 }}>{label}</div>
  </div>
);
const CSS = `
.bento{display:grid;grid-template-columns:repeat(12,1fr);gap:12px;margin-top:20px}
.tile{grid-column:span 12;border:1px solid var(--hair);border-radius:16px;padding:18px;background:linear-gradient(180deg,rgba(251,239,223,.035),rgba(251,239,223,.012));min-width:0}
@media(min-width:760px){.tile.s4{grid-column:span 4}.tile.s5{grid-column:span 5}.tile.s6{grid-column:span 6}.tile.s7{grid-column:span 7}.tile.s8{grid-column:span 8}}
.mx{display:grid;gap:6px;align-items:center}
.mx .cell{aspect-ratio:4/3;border-radius:6px;overflow:hidden;background:rgba(251,239,223,.04);border:1px dashed rgba(251,239,223,.12);position:relative;padding:0;cursor:pointer;color:inherit}
.mx .cell.has{border:0;background:#000}
.mx .cell video{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.mx .cell.today{outline:1px solid var(--candle);outline-offset:1px}
`;
const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '11px 0', borderBottom: '1px solid var(--hair)', flexWrap: 'wrap' };
const fmt = (s: string | null) => s ? new Date(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';

export default function AdminDashboard() {
  const [d, setD] = useState<Data | null>(null);
  const [name, setName] = useState('');
  const [qr, setQr] = useState('');
  const [msg, setMsg] = useState('');
  const [view, setView] = useState<Clip | null>(null);
  const [showTest, setShowTest] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  async function saveName() {
    if (!edit) return;
    const v = edit.name.trim(); if (!v) return;
    setSaving(true);
    const okd = await post('/api/admin/roster', { action: 'rename', id: edit.id, name: v }, '已儲存');
    setSaving(false); if (okd) setEdit(null);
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
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/data', { cache: 'no-store' });
    if (r.status === 401) { window.location.reload(); return; }
    setD(await r.json());
  }, []);
  useEffect(() => { load(); QRCode.toDataURL(`${window.location.origin}/`, { margin: 1, width: 480, color: { dark: '#0B0708', light: '#FBEFDF' } }).then(setQr); }, [load]);

  async function post(url: string, body: object, ok?: string) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error || `失敗了（${r.status}）`); } else if (ok) setMsg(ok);
    setTimeout(() => setMsg(''), r.ok ? 2500 : 6000);
    await load();
    return r.ok;
  }
  const roster = (b: object, ok?: string) => post('/api/admin/roster', b, ok);
  const setting = (key: string, value: unknown) => post('/api/admin/settings', { key, value }, '已更新');

  if (!d) return <main className="wrap" style={{ paddingTop: 60 }}><span className="cap">Loading</span></main>;
  const players = d.people.filter(p => p.kind === 'player');
  const guests = d.people.filter(p => p.kind === 'guest');
  const cardOf = (id: string) => d.cards.find(c => c.participant_id === id);
  const nameOf = (id: string) => d.people.find(p => p.id === id)?.name || '已刪除';
  const lockLocal = d.settings.card_lock_at.slice(0, 16);

  const sim = !!d.settings.sim_date;
  const useTest = showTest || sim;
  const live = d.clips.filter(c => c.is_test === useTest);
  const cardsDone = players.filter(p => { const c = cardOf(p.id); return c && c.kw1 && c.kw2 && c.kw3 && c.kw4 && c.line; }).length;
  const todayLine = d.today.line && d.today.line <= 6 ? d.today.line : null;
  const todayDone = todayLine ? new Set(live.filter(c => c.line_no === todayLine).map(c => c.participant_id)) : new Set<string>();
  const clipAt = (pid: string, line: number) => live.find(c => c.participant_id === pid && c.line_no === line);

  return (
    <main className="wrap" style={{ paddingTop: 22, paddingBottom: 80, maxWidth: 1120 }}>
      <style>{CSS}</style>
      <div className="row"><span className="cap">Greenroom · 主辦後台</span>
        <button className="btn small line" onClick={async () => { await fetch('/api/admin/logout', { method: 'POST' }); location.reload(); }}>登出</button></div>

      <div className="bento">
        <Tile span={8}>
          <h1 className="disp" style={{ fontSize: 40, margin: '0 0 4px' }}>Back<span className="it brick">stage</span></h1>
          <p className="muted" style={{ fontSize: 13, margin: '0 0 22px' }}>今天 {d.today.date.slice(5).replace('-', '/')}{d.today.simulated ? '（模擬）' : ''}・{d.today.line ? `第 ${d.today.line} 句` : '非錄影日'}・小卡{d.locked ? '已鎖定' : '開放中'}</p>
          <div style={{ display: 'flex', gap: 16 }}>
            <Stat n={d.tree.lit} of={d.tree.total} label="樹上亮的燈" />
            <Stat n={cardsDone} of={players.length} label="小卡填完" />
            <Stat n={todayLine ? todayDone.size : '－'} of={todayLine ? players.length : undefined} label="今天交的影片" />
            <Stat n={guests.length} label="來賓" />
          </div>
        </Tile>
        <Tile span={4} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div><span className="cap">Tonight</span><p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>12/25 現場競標、開標順序、進入終局都在這裡控制。</p></div>
          <a href="/greenroom/live" className="btn solid">當天控制台</a>
        </Tile>

        <Tile span={12} en="Chorus" zh="倒數合唱影片" right={
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {!sim && d.clips.some(c => c.is_test) && <button className={`btn small ${showTest ? 'solid' : 'line'}`} onClick={() => setShowTest(!showTest)}>{showTest ? '看測試' : '看正式'}</button>}
            {d.clips.some(c => c.is_test) && <button className="btn small line" onClick={() => confirm('清除所有測試影片？') && post('/api/admin/clip', { clearTest: true }, '已清除')}>清除測試</button>}
            {players.some(p => p.name.startsWith('測試')) && <button className="btn small line" disabled={seeding} onClick={seed}>{seeding ? '放入中' : '放入預覽用假影片'}</button>}
          </span>}>
          <p className="faint" style={{ fontSize: 12, margin: '-4px 0 14px' }}>每一列是一個人，每一欄是一天，第 7 句 12/25 現場全員一起錄。點格子放大播放。{useTest ? '目前顯示測試影片。' : ''}共 {live.length} 段。</p>
          <div style={{ overflowX: 'auto' }}>
            <div className="mx" style={{ gridTemplateColumns: `minmax(64px,90px) repeat(7,minmax(84px,1fr))`, minWidth: 680 }}>
              <span />
              {SCHEDULE.slice(0, 6).map(s => (
                <div key={s.line} style={{ textAlign: 'center' }}>
                  <div className="cap" style={{ color: s.line === todayLine ? 'var(--candle)' : undefined }}>{s.date.slice(5).replace('-', '/')}</div>
                  <div className="faint" style={{ fontSize: 10, marginTop: 4 }}>{live.filter(c => c.line_no === s.line).length}/{players.length}</div>
                </div>
              ))}
              <div style={{ textAlign: 'center' }}>
                <div className="cap" style={{ color: d.today.line === 7 ? 'var(--candle)' : undefined }}>12/25</div>
                <div className="faint" style={{ fontSize: 10, marginTop: 4 }}>現場</div>
              </div>
              {(() => { const fin = live.find(c => c.line_no === 7); return (
                <button className={`cell${fin?.url ? ' has' : ''}`} disabled={!fin?.url} onClick={() => fin && setView(fin)} style={{ gridColumn: 8, gridRow: `2 / span ${Math.max(1, players.length)}`, aspectRatio: 'auto', height: '100%', display: 'grid', placeItems: 'center' }}>
                  {fin?.url ? <video src={`${fin.url}#t=0.6`} muted playsInline preload="metadata" /> : <span className="faint" style={{ fontSize: 11, lineHeight: 1.8, padding: 8 }}>第 7 句<br />全員一支手機<br />現場一起錄</span>}
                </button>); })()}
              {players.map(p => (<Fragment key={p.id}>
                <div style={{ fontSize: 13, letterSpacing: '.08em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                {SCHEDULE.slice(0, 6).map(s => {
                  const c = clipAt(p.id, s.line);
                  return (
                    <button key={s.line} className={`cell${c?.url ? ' has' : ''}${s.line === todayLine ? ' today' : ''}`} disabled={!c?.url} onClick={() => c && setView(c)} aria-label={`${p.name} ${s.date}`}>
                      {c?.url && <video src={`${c.url}#t=0.6`} muted playsInline preload="metadata" />}
                    </button>
                  );
                })}
              </Fragment>))}
            </div>
          </div>
        </Tile>

        <Tile span={7} en="Film" zh="自動剪輯的完整合唱">
          <p className="faint" style={{ fontSize: 12, margin: '-4px 0 12px' }}>純人聲、對齊拍子、拉平音量，每句在宮格與獨唱之間切換，獨唱輪流平均，裁切以臉為中心；某句沒人交會借同段歌詞的畫面與聲音。先選字體，再按「產生完整影片」，約 28 秒，剪好會自動存檔並同步雲端，請停留在這頁。</p>
          <FilmPlayer admin clips={live.filter(c => c.url).map(c => ({ line_no: c.line_no, url: c.url!, name: nameOf(c.participant_id), offset: c.offset_ms || 0 }))} />
        </Tile>
        <Tile span={5} en="Drive" zh="Google 雲端">
          <DrivePanel />
        </Tile>

        <Tile span={6} en="Cast" zh="交換者名單">
          {players.map((p, i) => {
            const c = cardOf(p.id); const filled = c && c.kw1 && c.kw2 && c.kw3 && c.kw4 && c.line;
            const n = d.clips.filter(x => x.participant_id === p.id && !x.is_test && x.line_no <= 6).length;
            return (
              <div key={p.id} style={rowStyle}>
                <span className="cap" style={{ width: 18 }}>{String(i + 1).padStart(2, '0')}</span>
                {p.avatar_url ? <img src={p.avatar_url} alt="" width={26} height={26} style={{ borderRadius: 99 }} /> : <span style={{ width: 26, height: 26, borderRadius: 99, border: '1px solid var(--hair)' }} />}
                <div style={{ flex: 1, minWidth: 120 }}>
                  {edit?.id === p.id
                    ? <form onSubmit={e => { e.preventDefault(); saveName(); }} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input autoFocus value={edit.name} maxLength={16} onChange={e => setEdit({ id: p.id, name: e.target.value })} onKeyDown={e => e.key === 'Escape' && setEdit(null)}
                          style={{ flex: 1, minWidth: 0, fontSize: 15, letterSpacing: '.1em', background: 'transparent', color: 'inherit', border: '1px solid var(--candle)', borderRadius: 6, padding: '4px 8px' }} />
                        <button className="btn small solid" disabled={saving || !edit.name.trim()}>{saving ? '儲存中' : '儲存'}</button>
                        <button type="button" className="btn small line" onClick={() => setEdit(null)}>取消</button>
                      </form>
                    : <div style={{ fontSize: 15, letterSpacing: '.1em' }}>{p.name}</div>}
                  <div className="faint" style={{ fontSize: 11 }}>{p.line_user_id ? `LINE ${p.line_name || '已綁定'}` : '尚未綁定 LINE'}・小卡{filled ? '已填' : c ? '未完成' : '未填'}・影片 {n}/6</div>
                </div>
                <span style={{ display: 'flex', gap: 6 }}>
                  {edit?.id !== p.id && <button className="btn small line" onClick={() => setEdit({ id: p.id, name: p.name })}>改名</button>}
                  {p.line_user_id && <button className="btn small line" onClick={() => confirm(`解除 ${p.name} 的 LINE 綁定？`) && roster({ action: 'unbind', id: p.id }, '已解除')}>解綁</button>}
                  <button className="btn small line" onClick={() => confirm(`刪除 ${p.name}？小卡和影片也會一起刪掉。`) && roster({ action: 'delete', id: p.id }, '已刪除')}>刪除</button>
                </span>
              </div>
            );
          })}
          <form onSubmit={e => { e.preventDefault(); if (name.trim()) { roster({ action: 'add', name }, '已新增'); setName(''); } }} style={{ display: 'flex', gap: 12, marginTop: 10 }}>
            <label className="field" style={{ flex: 1, padding: '4px 0 8px' }}><input value={name} onChange={e => setName(e.target.value)} placeholder="新增名字" maxLength={16} /></label>
            <button className="btn small solid" disabled={!name.trim()}>新增</button>
          </form>
        </Tile>

        <Tile span={6} en="Cards" zh="禮物小卡">
          {players.map(p => { const c = cardOf(p.id); return (
            <div key={p.id} style={{ padding: '11px 0', borderBottom: '1px solid var(--hair)' }}>
              <div className="row"><span style={{ letterSpacing: '.1em' }}>{p.name}</span><span className="faint" style={{ fontSize: 11 }}>{c ? fmt(c.updated_at) : '未填'}</span></div>
              {c && <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>#{c.kw1} #{c.kw2} #{c.kw3} <span className="candle">#{c.kw4}</span>・「{c.line}」</div>}
            </div>); })}
        </Tile>

        <Tile span={6} en="Settings" zh="設定">
          <div style={rowStyle}>
            <div style={{ flex: 1, minWidth: 140 }}><div>小卡鎖定</div><div className="faint" style={{ fontSize: 11 }}>自動：到時間就鎖。目前{d.locked ? '已鎖定' : '開放'}</div></div>
            <span style={{ display: 'flex', gap: 6 }}>{(['auto', 'open', 'lock'] as const).map(k => {
              const cur = d.settings.card_locked_manual === null ? 'auto' : d.settings.card_locked_manual ? 'lock' : 'open';
              return <button key={k} className={`btn small ${cur === k ? 'solid' : 'line'}`} onClick={() => setting('card_locked_manual', k === 'auto' ? null : k === 'lock')}>{{ auto: '自動', open: '開放', lock: '鎖定' }[k]}</button>;
            })}</span>
          </div>
          <div style={rowStyle}>
            <div style={{ flex: 1, minWidth: 140 }}><div>自動鎖定時間</div><div className="faint" style={{ fontSize: 11 }}>台北時間</div></div>
            <input type="datetime-local" defaultValue={lockLocal} onBlur={e => e.target.value && e.target.value !== lockLocal && setting('card_lock_at', `${e.target.value}:00+08:00`)}
              style={{ background: 'transparent', border: '1px solid var(--hair)', borderRadius: 6, padding: '6px 8px', colorScheme: 'dark' }} />
          </div>
          <div style={rowStyle}>
            <div style={{ flex: 1, minWidth: 140 }}><div>手動登入備案</div><div className="faint" style={{ fontSize: 11 }}>當天 LINE 出問題再開</div></div>
            <button className={`btn small ${d.settings.manual_login ? 'solid' : 'line'}`} onClick={() => setting('manual_login', !d.settings.manual_login)}>{d.settings.manual_login ? '已開啟' : '關閉中'}</button>
          </div>
          <div style={rowStyle}>
            <div style={{ flex: 1, minWidth: 140 }}><div>星星</div><div className="faint" style={{ fontSize: 11 }}>12/25 最後一句錄完再點亮</div></div>
            <button className={`btn small ${d.settings.star_lit ? 'solid' : 'line'}`} onClick={() => setting('star_lit', !d.settings.star_lit)}>{d.settings.star_lit ? '已點亮' : '未點亮'}</button>
          </div>
          <div style={{ ...rowStyle, borderBottom: 0 }}>
            <div style={{ flex: 1, minWidth: 140 }}><div>模擬日期</div><div className="faint" style={{ fontSize: 11 }}>測試用，正式前記得關掉</div></div>
            <select value={d.settings.sim_date || ''} onChange={e => setting('sim_date', e.target.value || null)}
              style={{ background: 'transparent', border: '1px solid var(--hair)', borderRadius: 6, padding: '6px 8px', colorScheme: 'dark' }}>
              <option value="">關閉</option>
              {SCHEDULE.map(s => <option key={s.date} value={s.date}>{s.date}</option>)}
            </select>
          </div>
        </Tile>

        <Tile span={6} en="Guests" zh="特別來賓">
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {qr && <img src={qr} alt="來賓入場 QR" width={128} height={128} style={{ borderRadius: 6 }} />}
            <div style={{ flex: 1, minWidth: 160 }}>
              <p className="faint" style={{ fontSize: 12, margin: '0 0 6px' }}>來賓掃 QR 用 LINE 登入，第一次按「我是來賓」。選錯身分就刪除，重新登入可再選。</p>
              {guests.map(g => (
                <div key={g.id} style={{ ...rowStyle, padding: '7px 0' }}>
                  <span style={{ flex: 1 }}>{g.name}</span><span className="faint" style={{ fontSize: 11 }}>{fmt(g.last_seen_at)}</span>
                  <button style={{ all: 'unset', cursor: 'pointer', color: 'var(--t3)', fontSize: 11 }} onClick={() => confirm(`刪除 ${g.name}？`) && roster({ action: 'delete', id: g.id })}>刪除</button>
                </div>
              ))}
              {!guests.length && <p className="faint" style={{ fontSize: 12 }}>還沒有來賓。</p>}
            </div>
          </div>
          <div style={{ ...rowStyle, borderTop: '1px solid var(--hair)', borderBottom: 0, marginTop: 14 }}>
            <div style={{ flex: 1, minWidth: 140 }}><div>清空測試資料</div><div className="faint" style={{ fontSize: 11 }}>給朋友網址前按一次。刪掉所有影片、小卡、來賓，解除 LINE 綁定，只留名單。無法復原。</div></div>
            <button className="btn small line" onClick={() => { const v = prompt('輸入「清空」確認'); if (v === '清空') post('/api/admin/reset', { confirm: v }, '已清空'); }}>清空</button>
          </div>
        </Tile>

        <Tile span={6} en="Camera" zh="底片相機"><CameraTile /></Tile>
      </div>

      {view && view.url && (
        <div onClick={() => setView(null)} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(8,4,5,.88)', display: 'grid', placeItems: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(720px,100%)' }}>
            <video src={view.url} autoPlay controls playsInline loop style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', background: '#000', borderRadius: 10 }} />
            <div className="row" style={{ marginTop: 12, alignItems: 'center' }}>
              <span><span style={{ letterSpacing: '.1em' }}>{nameOf(view.participant_id)}</span><span className="faint" style={{ fontSize: 12, marginLeft: 10 }}>第 {view.line_no} 句・{fmt(view.created_at)}{view.is_test ? '・測試' : ''}</span></span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn small line" onClick={() => { if (confirm('刪除這段？')) { post('/api/admin/clip', { id: view.id }, '已刪除'); setView(null); } }}>刪除</button>
                <button className="btn small solid" onClick={() => setView(null)}>關閉</button>
              </span>
            </div>
          </div>
        </div>
      )}
      {msg && <div className="toast">{msg}</div>}
    </main>
  );
}
