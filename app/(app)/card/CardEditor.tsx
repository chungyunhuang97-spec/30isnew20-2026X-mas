'use client';
import { useState } from 'react';

type C = { kw1: string; kw2: string; kw3: string; kw4: string; line: string };
const EMPTY: C = { kw1: '', kw2: '', kw3: '', kw4: '', line: '' };
const HINTS = ['週末早晨', '儀式感', '會上癮', '冬天限定'];

export default function CardEditor({ initial, updatedAt, locked }: { initial: C | null; updatedAt: string | null; locked: boolean }) {
  const [c, setC] = useState<C>(initial || EMPTY);
  const [saved, setSaved] = useState<C>(initial || EMPTY);
  const [at, setAt] = useState(updatedAt);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const dirty = JSON.stringify(c) !== JSON.stringify(saved);
  const complete = !!(c.kw1 && c.kw2 && c.kw3 && c.kw4 && c.line);
  const set = (k: keyof C) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setC({ ...c, [k]: k === 'line' ? e.target.value : e.target.value.replace(/^[#＃\s]+/, '').replace(/\s/g, '') });

  async function save() {
    setBusy(true); setMsg('');
    const r = await fetch('/api/card', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) { setMsg(j.error || '儲存失敗'); return; }
    const next = { kw1: j.card.kw1, kw2: j.card.kw2, kw3: j.card.kw3, kw4: j.card.kw4, line: j.card.line };
    setC(next); setSaved(next); setAt(j.card.updated_at);
    setMsg(complete ? '存好了' : '先存起來了，記得填完');
    setTimeout(() => setMsg(''), 2400);
  }

  const time = at ? new Date(at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : null;

  return (<>
    <div style={{ marginTop: 18 }}>
      {(['kw1', 'kw2', 'kw3', 'kw4'] as const).map((k, i) => (
        <label key={k} className="field">
          <span><span className="cap">Keyword {String(i + 1).padStart(2, '0')}</span></span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span className="faint" style={{ fontSize: 19 }}>#</span>
            <input value={c[k]} onChange={set(k)} maxLength={10} placeholder={HINTS[i]} disabled={locked} enterKeyHint="next" />
          </div>
        </label>
      ))}
      <label className="field">
        <span><span className="cap">Tagline</span><span className="faint" style={{ fontSize: 11 }}>{c.line.length} / 40</span></span>
        <textarea rows={2} value={c.line} onChange={set('line')} maxLength={40} placeholder="有了它，你會開始期待每天早上起床的時刻" disabled={locked} style={{ fontSize: 16, letterSpacing: '.06em', lineHeight: 1.7 }} />
      </label>
    </div>

    {!locked && (
      <div style={{ marginTop: 22 }}>
        <button className="btn solid" onClick={save} disabled={busy || !dirty}>{busy ? '儲存中' : dirty ? '存起來' : '已儲存'}</button>
        <p className="faint" style={{ fontSize: 11, textAlign: 'center', margin: '10px 0 0', minHeight: 18 }}>{msg || (time ? `上次儲存 ${time}` : '')}</p>
      </div>
    )}

    <section style={{ marginTop: 34 }}>
      <div className="row"><span className="cap">Lot preview</span><span className="faint" style={{ fontSize: 11 }}>競標時大家看到的樣子</span></div>
      <div style={{ marginTop: 12, borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)', padding: '20px 0 22px' }}>
        <div className="row"><span className="thin" style={{ fontSize: 60 }}>No.??</span><span className="cap">主人不公開</span></div>
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[c.kw1, c.kw2, c.kw3].map((k, i) => (
            <span key={i} style={{ display: 'flex', gap: 14, alignItems: 'baseline', fontSize: 19, letterSpacing: '.12em', color: k ? 'var(--t1)' : 'var(--t3)' }}>
              <small style={{ fontFamily: 'var(--en)', fontSize: 9, letterSpacing: '.2em', color: 'var(--t3)', width: 16 }}>0{i + 1}</small>{k || HINTS[i]}
            </span>
          ))}
        </div>
        <p style={{ margin: '18px 0 0', fontSize: 14, color: 'var(--t2)', lineHeight: 1.8 }}>「{c.line || '一句不破題的推銷台詞'}」</p>
      </div>
    </section>
    <div style={{ height: 30 }} />
  </>);
}
