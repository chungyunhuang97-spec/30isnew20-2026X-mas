'use client';
import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { SCHEDULE } from '@/lib/config';
import { LINES } from '@/lib/lyrics';
import FilmPlayer from '@/components/FilmPlayer';

type P = { id: string; kind: 'player' | 'guest'; name: string; line_user_id: string | null; line_name: string | null; avatar_url: string | null; last_seen_at: string | null };
type Card = { participant_id: string; kw1: string; kw2: string; kw3: string; kw4: string; line: string; updated_at: string };
type Clip = { id: string; participant_id: string; line_no: number; url: string | null; is_test: boolean; created_at: string; mime: string | null; offset_ms?: number };
type Data = {
  people: P[]; cards: Card[]; clips: Clip[];
  settings: { card_lock_at: string; card_locked_manual: boolean | null; manual_login: boolean; sim_date: string | null; star_lit: boolean };
  today: { date: string; line: number | null; simulated: boolean }; tree: { lit: number; total: number }; locked: boolean;
};

const H = ({ en, zh }: { en: string; zh: string }) => (
  <div className="row" style={{ margin: '44px 0 12px' }}><h2 className="disp" style={{ fontSize: 26, margin: 0 }}>{en}</h2><span className="cap">{zh}</span></div>
);
const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--hair)' };
const fmt = (s: string | null) => s ? new Date(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';

/** 一支一支下載（先抓成檔案再存，檔名寫好第幾句和名字） */
async function downloadAll(files: { url: string; name: string }[]) {
  for (const f of files) {
    try {
      const b = await (await fetch(f.url)).blob();
      const u = URL.createObjectURL(b), a = document.createElement('a');
      a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
      await new Promise(r => setTimeout(r, 400));
    } catch { }
  }
}

export default function AdminDashboard() {
  const [d, setD] = useState<Data | null>(null);
  const [name, setName] = useState('');
  const [qr, setQr] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/data', { cache: 'no-store' });
    if (r.status === 401) { window.location.reload(); return; }
    setD(await r.json());
  }, []);
  useEffect(() => { load(); QRCode.toDataURL(`${window.location.origin}/`, { margin: 1, width: 480, color: { dark: '#0B0708', light: '#FBEFDF' } }).then(setQr); }, [load]);

  async function post(url: string, body: object, ok?: string) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error || '失敗了'); } else if (ok) setMsg(ok);
    setTimeout(() => setMsg(''), 2500);
    await load();
  }
  const roster = (b: object, ok?: string) => post('/api/admin/roster', b, ok);
  const setting = (key: string, value: unknown) => post('/api/admin/settings', { key, value }, '已更新');

  if (!d) return <main className="wrap" style={{ paddingTop: 60 }}><span className="cap">Loading</span></main>;
  const players = d.people.filter(p => p.kind === 'player');
  const guests = d.people.filter(p => p.kind === 'guest');
  const cardOf = (id: string) => d.cards.find(c => c.participant_id === id);
  const nameOf = (id: string) => d.people.find(p => p.id === id)?.name || '已刪除';
  const lockLocal = d.settings.card_lock_at.slice(0, 16);

  return (
    <main className="wrap" style={{ paddingTop: 22, paddingBottom: 80, maxWidth: 720 }}>
      <div className="row"><span className="cap">Greenroom · 主辦後台</span>
        <button className="btn small line" onClick={async () => { await fetch('/api/admin/logout', { method: 'POST' }); location.reload(); }}>登出</button></div>
      <h1 className="disp" style={{ fontSize: 40, margin: '16px 0 4px' }}>Back<span className="it brick">stage</span></h1>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>
        今天 {d.today.date}{d.today.simulated ? '（模擬）' : ''}・{d.today.line ? `第 ${d.today.line} 句` : '非錄影日'}・樹 {d.tree.lit} / {d.tree.total}・小卡{d.locked ? '已鎖定' : '開放中'}
      </p>

      <a href="/greenroom/live" className="btn solid" style={{ marginTop: 22 }}>當天控制台 Live</a>

      <H en="Cast" zh="交換者名單" />
      <p className="faint" style={{ fontSize: 12, margin: '0 0 8px' }}>先建好名字，朋友第一次 LINE 登入時會選自己的名字綁定。</p>
      {players.map((p, i) => {
        const c = cardOf(p.id); const filled = c && c.kw1 && c.kw2 && c.kw3 && c.kw4 && c.line;
        const n = d.clips.filter(x => x.participant_id === p.id && !x.is_test && x.line_no <= 6).length;
        return (
          <div key={p.id} style={rowStyle}>
            <span className="cap" style={{ width: 20 }}>{String(i + 1).padStart(2, '0')}</span>
            {p.avatar_url ? <img src={p.avatar_url} alt="" width={28} height={28} style={{ borderRadius: 99 }} /> : <span style={{ width: 28, height: 28, borderRadius: 99, border: '1px solid var(--hair)' }} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 16, letterSpacing: '.1em' }}>{p.name}</div>
              <div className="faint" style={{ fontSize: 11 }}>{p.line_user_id ? `LINE：${p.line_name || '已綁定'}` : '尚未綁定 LINE'}・小卡{filled ? '已填' : c ? '未完成' : '未填'}・影片 {n}/6</div>
            </div>
            <button className="btn small line" onClick={() => { const v = prompt('改名', p.name); if (v) roster({ action: 'rename', id: p.id, name: v }); }}>改名</button>
            {p.line_user_id && <button className="btn small line" onClick={() => confirm(`解除 ${p.name} 的 LINE 綁定？`) && roster({ action: 'unbind', id: p.id }, '已解除')}>解綁</button>}
            <button className="btn small line" onClick={() => confirm(`刪除 ${p.name}？小卡和影片也會一起刪掉。`) && roster({ action: 'delete', id: p.id }, '已刪除')}>刪除</button>
          </div>
        );
      })}
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) { roster({ action: 'add', name }, '已新增'); setName(''); } }} style={{ display: 'flex', gap: 12, marginTop: 12 }}>
        <label className="field" style={{ flex: 1, padding: '4px 0 8px' }}><input value={name} onChange={e => setName(e.target.value)} placeholder="新增名字" maxLength={16} /></label>
        <button className="btn small solid" disabled={!name.trim()}>新增</button>
      </form>

      <H en="Settings" zh="設定" />
      <div style={rowStyle}>
        <div style={{ flex: 1 }}><div>小卡鎖定</div><div className="faint" style={{ fontSize: 11 }}>自動：到時間就鎖。目前{d.locked ? '已鎖定' : '開放'}</div></div>
        {(['auto', 'open', 'lock'] as const).map(k => {
          const cur = d.settings.card_locked_manual === null ? 'auto' : d.settings.card_locked_manual ? 'lock' : 'open';
          return <button key={k} className={`btn small ${cur === k ? 'solid' : 'line'}`} onClick={() => setting('card_locked_manual', k === 'auto' ? null : k === 'lock')}>{{ auto: '自動', open: '開放', lock: '鎖定' }[k]}</button>;
        })}
      </div>
      <div style={rowStyle}>
        <div style={{ flex: 1 }}><div>自動鎖定時間</div><div className="faint" style={{ fontSize: 11 }}>台北時間</div></div>
        <input type="datetime-local" defaultValue={lockLocal} onBlur={e => e.target.value && e.target.value !== lockLocal && setting('card_lock_at', `${e.target.value}:00+08:00`)}
          style={{ background: 'transparent', border: '1px solid var(--hair)', borderRadius: 6, padding: '6px 8px', colorScheme: 'dark' }} />
      </div>
      <div style={rowStyle}>
        <div style={{ flex: 1 }}><div>手動登入備案</div><div className="faint" style={{ fontSize: 11 }}>打開後，已綁 LINE 的名字也能手動選。當天 LINE 出問題再開。</div></div>
        <button className={`btn small ${d.settings.manual_login ? 'solid' : 'line'}`} onClick={() => setting('manual_login', !d.settings.manual_login)}>{d.settings.manual_login ? '已開啟' : '關閉中'}</button>
      </div>
      <div style={rowStyle}>
        <div style={{ flex: 1 }}><div>星星</div><div className="faint" style={{ fontSize: 11 }}>12/25 最後一句錄完再點亮（之後會自動）</div></div>
        <button className={`btn small ${d.settings.star_lit ? 'solid' : 'line'}`} onClick={() => setting('star_lit', !d.settings.star_lit)}>{d.settings.star_lit ? '已點亮' : '未點亮'}</button>
      </div>
      <div style={rowStyle}>
        <div style={{ flex: 1 }}><div>模擬日期（測試用）</div><div className="faint" style={{ fontSize: 11 }}>設定後全站當作這一天，錄的影片標為測試，可一鍵清除。正式前記得關掉。</div></div>
        <select value={d.settings.sim_date || ''} onChange={e => setting('sim_date', e.target.value || null)}
          style={{ background: 'transparent', border: '1px solid var(--hair)', borderRadius: 6, padding: '6px 8px', colorScheme: 'dark' }}>
          <option value="">關閉</option>
          {SCHEDULE.map(s => <option key={s.date} value={s.date}>{s.date}</option>)}
        </select>
      </div>

      <div style={rowStyle}>
        <div style={{ flex: 1 }}><div>清空測試資料</div><div className="faint" style={{ fontSize: 11 }}>給朋友網址前按一次。刪掉所有影片、小卡、來賓，解除 LINE 綁定，只留下名單。無法復原。</div></div>
        <button className="btn small line" onClick={() => { const v = prompt('輸入「清空」確認'); if (v === '清空') post('/api/admin/reset', { confirm: v }, '已清空'); }}>清空</button>
      </div>

      <H en="Film" zh="接起來的完整合唱" />
      <p className="muted" style={{ fontSize: 12, margin: '0 0 12px' }}>{d.settings.sim_date ? '模擬日期中，播放的是測試影片。' : '播放正式影片。'}每一句把所有人的畫面排成格子一起播。聲音會依每個人的第一拍對齊、拉平音量，底下墊輕鋼琴伴奏。12/25 會在全員錄完最後一句後自動播。</p>
      <FilmPlayer clips={d.clips.filter(c => c.url && c.is_test === !!d.settings.sim_date).map(c => ({ line_no: c.line_no, url: c.url!, name: nameOf(c.participant_id), offset: c.offset_ms || 0 }))} />

      <H en="Chorus" zh="倒數合唱影片" />
      <div className="row" style={{ marginBottom: 8 }}>
        <span className="faint" style={{ fontSize: 12 }}>共 {d.clips.filter(c => !c.is_test).length} 段，測試 {d.clips.filter(c => c.is_test).length} 段</span>
        <button className="btn small line" onClick={() => downloadAll(d.clips.filter(c => c.url && c.is_test === !!d.settings.sim_date).map(c => ({ url: c.url!, name: `第${c.line_no}句-${nameOf(c.participant_id)}.${(c.mime || '').includes('webm') ? 'webm' : 'mp4'}` })))}>全部下載</button>
        {d.clips.some(c => c.is_test) && <button className="btn small line" onClick={() => confirm('清除所有測試影片？') && post('/api/admin/clip', { clearTest: true }, '已清除')}>清除測試影片</button>}
      </div>
      {SCHEDULE.slice(0, 6).map(s => {
        const cs = d.clips.filter(c => c.line_no === s.line);
        return (
          <div key={s.line} style={{ padding: '14px 0', borderBottom: '1px solid var(--hair)' }}>
            <div className="row"><span style={{ fontFamily: 'var(--en)', fontSize: 14 }}>{s.date.slice(5).replace('-', '/')} · {LINES[s.line - 1].text}</span><span className="cap">{cs.filter(c => !c.is_test).length}/{players.length}</span></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8, marginTop: 10 }}>
              {cs.map(c => (
                <figure key={c.id} style={{ margin: 0 }}>
                  {c.url ? <video src={c.url} playsInline controls preload="metadata" style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', background: '#000' }} /> : <div style={{ aspectRatio: '4/3', background: '#000' }} />}
                  <figcaption className="row" style={{ fontSize: 11 }}>
                    <span>{nameOf(c.participant_id)}{c.is_test ? '・測試' : ''}</span>
                    <button style={{ all: 'unset', cursor: 'pointer', color: 'var(--t3)' }} onClick={() => confirm('刪除這段？') && post('/api/admin/clip', { id: c.id }, '已刪除')}>刪除</button>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        );
      })}

      <H en="Cards" zh="禮物小卡（含第四個）" />
      {players.map(p => { const c = cardOf(p.id); return (
        <div key={p.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--hair)' }}>
          <div className="row"><span style={{ letterSpacing: '.1em' }}>{p.name}</span><span className="faint" style={{ fontSize: 11 }}>{c ? fmt(c.updated_at) : '未填'}</span></div>
          {c && <div className="muted" style={{ fontSize: 13 }}>#{c.kw1} #{c.kw2} #{c.kw3} <span className="candle">#{c.kw4}</span>・「{c.line}」</div>}
        </div>); })}

      <H en="Guests" zh="特別來賓" />
      <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {qr && <img src={qr} alt="來賓入場 QR" width={180} height={180} style={{ borderRadius: 4 }} />}
        <div style={{ flex: 1, minWidth: 200 }}>
          <p className="faint" style={{ fontSize: 12, margin: '0 0 8px' }}>來賓掃這個 QR 用 LINE 登入，第一次按「我是來賓」。有人選錯身分就按刪除，他重新登入就能再選一次。</p>
          {guests.map(g => (
            <div key={g.id} style={{ ...rowStyle, padding: '8px 0' }}>
              <span style={{ flex: 1 }}>{g.name}</span><span className="faint" style={{ fontSize: 11 }}>{fmt(g.last_seen_at)}</span>
              <button style={{ all: 'unset', cursor: 'pointer', color: 'var(--t3)', fontSize: 11 }} onClick={() => confirm(`刪除 ${g.name}？`) && roster({ action: 'delete', id: g.id })}>刪除</button>
            </div>
          ))}
          {!guests.length && <p className="faint" style={{ fontSize: 12 }}>還沒有來賓。</p>}
        </div>
      </div>
      {msg && <div className="toast">{msg}</div>}
    </main>
  );
}
