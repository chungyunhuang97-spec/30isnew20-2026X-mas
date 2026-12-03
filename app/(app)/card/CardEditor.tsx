'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Sheet from '@/components/Sheet';

type C = { kw1: string; kw2: string; kw3: string; kw4: string; line: string };
const EMPTY: C = { kw1: '', kw2: '', kw3: '', kw4: '', line: '' };
const EX = { kws: ['週末早晨', '儀式感', '會上癮', '冬天限定'], line: '有了它，你會開始期待每天早上起床的時刻' };

export default function CardEditor({ initial, updatedAt, locked, lockText }: { initial: C | null; updatedAt: string | null; locked: boolean; lockText: string }) {
  const router = useRouter();
  const [c, setC] = useState<C>(initial || EMPTY);
  const [saved, setSaved] = useState<C>(initial || EMPTY);
  const [at, setAt] = useState(updatedAt);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const complete = !!(c.kw1 && c.kw2 && c.kw3 && c.kw4 && c.line);
  const [intro, setIntro] = useState(!locked && !(initial && initial.kw1 && initial.kw2 && initial.kw3 && initial.kw4 && initial.line));
  const [preview, setPreview] = useState(false);
  const dirty = JSON.stringify(c) !== JSON.stringify(saved);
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
    router.refresh();
    setMsg(complete ? '存好了' : '先存起來了，記得填完');
    setTimeout(() => setMsg(''), 2400);
  }
  const time = at ? new Date(at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  const filled = [c.kw1, c.kw2, c.kw3, c.kw4, c.line].filter(Boolean).length;

  return (<>
    <div className="row" style={{ marginTop: 6 }}>
      <span className="faint" style={{ fontSize: 12 }}>已完成 {filled} / 5</span>
      <button onClick={() => setIntro(true)} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, color: 'var(--t2)', borderBottom: '1px solid var(--hair)' }}>怎麼寫</button>
    </div>

    <div style={{ marginTop: 8 }}>
      {(['kw1', 'kw2', 'kw3', 'kw4'] as const).map((k, i) => (
        <label key={k} className="field">
          <span><span className="cap">Keyword {String(i + 1).padStart(2, '0')}</span><span className="faint" style={{ fontSize: 11 }}>{c[k].length ? `${c[k].length} / 10` : ''}</span></span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span style={{ fontSize: 19, color: c[k] ? 'var(--t2)' : 'var(--t3)' }}>#</span>
            <input value={c[k]} onChange={set(k)} maxLength={10} disabled={locked} enterKeyHint="next" aria-label={`關鍵字 ${i + 1}`} />
          </div>
        </label>
      ))}
      <label className="field">
        <span><span className="cap">Tagline</span><span className="faint" style={{ fontSize: 11 }}>{c.line.length ? `${c.line.length} / 40` : ''}</span></span>
        <textarea rows={2} value={c.line} onChange={set('line')} maxLength={40} disabled={locked} aria-label="推銷台詞" style={{ fontSize: 16, letterSpacing: '.06em', lineHeight: 1.7 }} />
      </label>
    </div>

    <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: locked ? '1fr' : '1fr 1.4fr', gap: 10 }}>
      <button className="btn line" onClick={() => setPreview(true)}>預覽</button>
      {!locked && <button className="btn solid" onClick={save} disabled={busy || !dirty}>{busy ? '儲存中' : dirty ? '存起來' : '已儲存'}</button>}
    </div>
    {!locked && <p className="faint" style={{ fontSize: 11, textAlign: 'center', margin: '10px 0 0', minHeight: 18 }}>{msg || (time ? `上次儲存 ${time}` : '')}</p>}
    <div style={{ height: 30 }} />

    <Sheet open={intro} onClose={() => setIntro(false)} label="小卡怎麼寫">
      <span className="cap">How it works</span>
      <h2 className="disp" style={{ fontSize: 30, margin: '10px 0 14px' }}>Pitch <span className="it brick">your gift</span></h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>競標當天大家看不到禮物，也不知道是誰準備的，只能靠這張小卡出價。</p>
      <ol style={{ margin: '18px 0 0', padding: 0, listStyle: 'none', fontSize: 14 }}>
        {[['四個關鍵字', '描述禮物給人的感覺，每個 10 字以內，不用打 #。'], ['一句台詞', '推銷它，但不要直接說出是什麼。'], ['鎖定時間', `${lockText} 之後就不能改。`]].map(([a, b], i) => (
          <li key={i} style={{ display: 'grid', gridTemplateColumns: '28px 1fr', padding: '12px 0', borderTop: '1px solid var(--hair)' }}>
            <span className="cap" style={{ paddingTop: 3 }}>0{i + 1}</span>
            <span><span style={{ color: 'var(--t1)' }}>{a}</span><br /><span className="muted" style={{ fontSize: 13 }}>{b}</span></span>
          </li>
        ))}
      </ol>
      <div style={{ marginTop: 6, padding: '16px 0', borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)' }}>
        <span className="cap">Example</span>
        <div style={{ marginTop: 8, fontSize: 15, letterSpacing: '.1em' }}>{EX.kws.map(k => `#${k}`).join('　')}</div>
        <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>「{EX.line}」</div>
      </div>
      <button className="btn solid" style={{ marginTop: 22 }} onClick={() => setIntro(false)}>開始寫</button>
    </Sheet>

    <Sheet open={preview} onClose={() => setPreview(false)} label="競標畫面預覽">
      <div className="row"><span className="cap">Lot preview</span><span className="faint" style={{ fontSize: 11 }}>競標時大家看到的樣子</span></div>
      <div style={{ marginTop: 14, borderTop: '1px solid var(--hair)', borderBottom: '1px solid var(--hair)', padding: '20px 0 22px' }}>
        <div className="row"><span className="thin" style={{ fontSize: 60 }}>No.??</span><span className="cap">主人不公開</span></div>
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[c.kw1, c.kw2, c.kw3].map((k, i) => (
            <span key={i} style={{ display: 'flex', gap: 14, alignItems: 'baseline', fontSize: 19, letterSpacing: '.12em', color: k ? 'var(--t1)' : 'var(--t3)' }}>
              <small style={{ fontFamily: 'var(--en)', fontSize: 9, letterSpacing: '.2em', color: 'var(--t3)', width: 16 }}>0{i + 1}</small>{k || '尚未填寫'}
            </span>
          ))}
        </div>
        <p style={{ margin: '18px 0 0', fontSize: 14, color: c.line ? 'var(--t2)' : 'var(--t3)', lineHeight: 1.8 }}>「{c.line || '尚未填寫台詞'}」</p>
      </div>
      <button className="btn line" style={{ marginTop: 22 }} onClick={() => setPreview(false)}>關閉</button>
    </Sheet>
  </>);
}
