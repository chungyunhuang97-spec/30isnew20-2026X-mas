'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import Sheet from '@/components/Sheet';

const GiftFloat3D = dynamic(() => import('@/components/GiftFloat3D'), { ssr: false });
import Safe3D from '@/components/Safe3D';
import Countdown from '@/components/Countdown';

type C = { kw1: string; kw2: string; kw3: string; kw4: string; line: string };
const EMPTY: C = { kw1: '', kw2: '', kw3: '', kw4: '', line: '' };
const EX = { kws: ['週末早晨', '儀式感', '會上癮', '冬天限定'], line: '有了它，你會開始期待每天早上起床的時刻' };
const kw = (s: string) => s.replace(/[#＃\s]+/g, '');
const done = (c: C) => !!(kw(c.kw1) && kw(c.kw2) && kw(c.kw3) && kw(c.kw4) && c.line.trim());
const PH = ['關鍵字一', '關鍵字二', '關鍵字三', '關鍵字四'];

/**
 * 小卡頁（12/14 改版）：一個畫面放完、不捲動。上面是自己顏色的禮物盒（漂浮，手指滑動會傾斜）。
 * 還沒填完：下面是填寫卡片，四個關鍵字加一句台詞，不用打 #。
 * 填完：小卡疊在禮物下方，按「編輯」回到填寫。
 */
export default function CardEditor({ initial, updatedAt, locked, lockText, lockAt, color }: { initial: C | null; updatedAt: string | null; locked: boolean; lockText: string; lockAt: string; color: string }) {
  const router = useRouter();
  const [c, setC] = useState<C>(initial || EMPTY);
  const [saved, setSaved] = useState<C>(initial || EMPTY);
  const [at, setAt] = useState(updatedAt);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(!locked && !done(initial || EMPTY));
  const [intro, setIntro] = useState(!locked && !done(initial || EMPTY) && !(initial && (initial.kw1 || initial.line)));
  const dirty = JSON.stringify(c) !== JSON.stringify(saved);
  // 輸入時照打的原樣存（注音選字中不能改字，不然會變成一串注音符號）；存檔時才把 # 和空白拿掉
  const set = (k: keyof C) => (e: React.ChangeEvent<HTMLInputElement>) => setC({ ...c, [k]: e.target.value });
  const clean = (v: C): C => ({ kw1: kw(v.kw1), kw2: kw(v.kw2), kw3: kw(v.kw3), kw4: kw(v.kw4), line: v.line.trim() });
  const filled = [c.kw1, c.kw2, c.kw3, c.kw4, c.line].filter(Boolean).length;

  async function save() {
    if (JSON.stringify(clean(c)) === JSON.stringify(saved)) { setC(saved); if (done(saved)) setEditing(false); return; }
    setBusy(true); setMsg('');
    const r = await fetch('/api/card', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(clean(c)) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) { setMsg(j.error || '儲存失敗'); return; }
    const wasDone = done(saved);
    const next = { kw1: j.card.kw1, kw2: j.card.kw2, kw3: j.card.kw3, kw4: j.card.kw4, line: j.card.line };
    setC(next); setSaved(next); setAt(j.card.updated_at);
    if (done(next)) setEditing(false);
    // 第一次填完：回到樹，看自己的禮物從天上掉下來
    // 先清掉瀏覽器裡暫存的舊頁面（不然回到小卡頁會看到存檔前的空白小卡）
    router.refresh();
    if (done(next) && !wasDone) { setMsg('填好了，禮物放到樹下'); setTimeout(() => router.push('/home?gift=1'), 1200); return; }
    setMsg(done(next) ? '存好了' : '先存起來了，記得填完');
    setTimeout(() => setMsg(''), 2400);
  }
  const time = at ? new Date(at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  const kws = [saved.kw1, saved.kw2, saved.kw3, saved.kw4].filter(Boolean);

  return (<>

    <div className="cp-mid">
      <div className={`cp-stack${editing ? ' ed' : ''}`}>
        <div className="cp-head">
          <h1 className="disp cp-title">Pitch your <span className="it brick">gift.</span></h1>
          <div className="cp-lock">{locked ? <span className="cap">Locked · 當天大家看到的樣子</span> : <><span className="cap">Lock in</span><Countdown className="cp-cd" to={lockAt} /></>}</div>
        </div>
        <div className="cp-gw">
          <i className="cp-spot" aria-hidden /><i className="cp-pool" aria-hidden />
          <Safe3D fallback={null}><GiftFloat3D color={color} className="cp-gift" /></Safe3D>
        </div>
        {!editing && (
          <div className="cp-card">
            <div className="cp-kw">{[kws.slice(0, 2), kws.slice(2)].filter(r => r.length).map((r, i) => <div key={i}>{r.map(k => <span key={k}>#{k}</span>)}</div>)}</div>
            {saved.line && <p className="cp-line">「{saved.line}」</p>}
            <div className="cp-ft">
              <span className="cap">{locked ? '已鎖定，當天大家看到的樣子' : `${lockText} 前可改`}</span>
              {!locked && <button className="cp-edit" onClick={() => setEditing(true)}>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden><path d="M9.5 2.2l2.3 2.3L5 11.3l-2.9.6.6-2.9 6.8-6.8z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>編輯
              </button>}
            </div>
          </div>
        )}
      </div>
      {!editing && msg && <p className="cp-msg">{msg}</p>}
    </div>

    {editing && (
      <div className="cp-sheet">
        <div className="cp-sh-hd">
          <span>寫你的小卡</span>
          <button onClick={() => setIntro(true)}>{filled} / 5・怎麼寫</button>
        </div>
        <div className="cp-grid">
          {(['kw1', 'kw2', 'kw3', 'kw4'] as const).map((k, i) => (
            <input key={k} value={c[k]} onChange={set(k)} maxLength={10} placeholder={PH[i]} enterKeyHint="next" aria-label={`關鍵字 ${i + 1}`} />
          ))}
          <input className="full" value={c.line} onChange={set('line')} maxLength={40} placeholder="一句不破題的推銷台詞" enterKeyHint="done" aria-label="推銷台詞" />
          {done(saved) && <button className="cp-ghost" onClick={() => { setC(saved); setEditing(false); }} disabled={busy}>取消</button>}
          <button className={`cp-save${done(saved) ? '' : ' full'}`} onClick={save} disabled={busy || (!dirty && !done(c))}>{busy ? '儲存中' : done(c) ? '完成' : '先存起來'}</button>
        </div>
        <p className="cp-note">{msg || (time ? `上次儲存 ${time}` : '每個關鍵字 10 字以內，台詞 40 字以內')}</p>
      </div>
    )}

    <Sheet open={intro} onClose={() => setIntro(false)} label="小卡怎麼寫">
      <span className="cap">How it works</span>
      <h2 className="disp" style={{ fontSize: 30, margin: '10px 0 14px' }}>Pitch <span className="it brick">your gift</span></h2>
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>競標當天大家看不到禮物，也不知道是誰準備的，只能靠這張小卡出價。</p>
      <ol style={{ margin: '18px 0 0', padding: 0, listStyle: 'none', fontSize: 14 }}>
        {[['四個關鍵字', '描述禮物給人的感覺，每個 10 字以內。'], ['一句台詞', '推銷它，但不要直接說出是什麼。'], ['鎖定時間', `${lockText} 之後就不能改。`]].map(([a, b], i) => (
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
    <style>{CSS}</style>
  </>);
}

const CSS = `
.page:has(> .card-page){padding-bottom:0}
.card-page{height:100dvh;overflow:hidden;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top,0px) + 22px) 0 var(--nav-clear)}
.cp-mid{flex:1;min-height:0;touch-action:none;display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative}
.cp-stack{position:relative;width:min(320px,calc(100% - 48px));display:flex;flex-direction:column;align-items:center}
.cp-head{position:relative;z-index:3;text-align:center;margin-bottom:6px}
.cp-title{font-size:32px;line-height:1.05;margin:0}
.cp-lock{display:flex;justify-content:center;align-items:baseline;gap:10px;margin-top:10px}
.cp-cd{font-family:var(--en);font-weight:300;font-size:17px;letter-spacing:.08em;color:var(--candle)}.cp-cd .cd-u{font-size:12px;color:var(--t2)}
.cp-stack.ed .cp-head{margin-bottom:0}.cp-stack.ed .cp-title{font-size:26px}.cp-stack.ed .cp-lock{margin-top:6px}
.cp-gw{position:relative;z-index:2;margin-bottom:-38px}
.cp-stack.ed .cp-gw{margin:0}
.cp-gift{position:relative;width:200px;height:190px}
.cp-stack.ed .cp-gift{width:min(240px,62vw);height:min(230px,30dvh)}
.cp-spot{position:absolute;left:50%;bottom:16%;width:420px;height:min(460px,62dvh);transform:translateX(-50%);pointer-events:none;
  background:linear-gradient(180deg,rgba(255,228,180,.20),rgba(242,201,138,.04) 80%,transparent);clip-path:polygon(44% 0,56% 0,82% 100%,18% 100%);filter:blur(6px);animation:cpSpot 6s ease-in-out infinite}
.cp-pool{position:absolute;left:50%;bottom:6%;width:300px;height:70px;transform:translateX(-50%);border-radius:50%;pointer-events:none;
  background:radial-gradient(closest-side,rgba(255,214,160,.28),rgba(242,201,138,.06) 70%,transparent);animation:cpSpot 6s ease-in-out infinite}
@keyframes cpSpot{0%,100%{opacity:1}50%{opacity:.82}}
.cp-card{position:relative;z-index:1;width:100%;border-radius:18px;padding:48px 20px 12px;text-align:center;border:1px solid rgba(251,239,223,.16);
  background:radial-gradient(90% 80% at 50% 0%,rgba(160,50,62,.35),transparent 70%),rgba(30,14,18,.78);box-shadow:0 20px 50px rgba(0,0,0,.35)}
.cp-kw{font-size:19px;font-weight:300;line-height:1.6;letter-spacing:.04em}
.cp-kw>div{display:flex;flex-wrap:wrap;justify-content:center;column-gap:16px}
.cp-line{font-size:12.5px;color:var(--t2);margin:8px 0 0;line-height:1.6}
.cp-ft{display:flex;justify-content:space-between;align-items:center;border-top:1px solid rgba(251,239,223,.12);margin-top:14px;padding-top:8px}
.cp-edit{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--candle,#F2C98A);padding:6px 0 6px 10px}
.cp-msg{position:absolute;bottom:4px;left:0;right:0;text-align:center;font-size:11.5px;color:var(--t3);margin:0}
.cp-sheet{margin:0 12px 8px;border-radius:24px;padding:16px 16px 10px;background:rgba(20,10,12,.62);border:1px solid rgba(251,239,223,.1);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.cp-sh-hd{display:flex;justify-content:space-between;align-items:center;margin:0 2px 12px;font-size:13px}
.cp-sh-hd button{all:unset;cursor:pointer;font-size:11px;letter-spacing:.08em;color:var(--t3)}
.cp-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.cp-grid input{min-width:0;height:44px;border-radius:12px;border:1px solid rgba(251,239,223,.14);background:rgba(255,255,255,.04);padding:0 14px;font-size:16px;color:var(--t1);outline:0;letter-spacing:.04em;transition:border-color .15s,background .15s}
.cp-grid input::placeholder{color:rgba(251,239,223,.3)}
.cp-grid input:focus{border-color:rgba(242,201,138,.6);background:rgba(242,201,138,.06)}
.cp-grid .full{grid-column:1/3}
.cp-save,.cp-ghost{all:unset;box-sizing:border-box;cursor:pointer;height:44px;border-radius:22px;display:flex;align-items:center;justify-content:center;font-size:14px;letter-spacing:.16em;margin-top:4px}
.cp-save{background:#fbefdf;color:#1a0d10}.cp-save:disabled{opacity:.45;cursor:default}
.cp-ghost{border:1px solid rgba(251,239,223,.2);color:var(--t2)}
.cp-note{text-align:center;font-size:11px;color:var(--t3);margin:8px 0 0;min-height:16px}
@media (max-height:700px){.cp-stack.ed .cp-gift{height:min(170px,24dvh)}.cp-gift{width:170px;height:160px}.cp-gw{margin-bottom:-32px}.cp-stack.ed .cp-gw{margin:0}}
`;
