'use client';
import { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmDialog';

type St = { configured: boolean; connected: boolean; email: string | null; folderUrl: string | null; pending: number };
const NOTE: Record<string, string> = { ok: '已連結 Google 雲端', cancel: '取消了授權', state: '授權逾時，請再按一次', fail: '連結失敗，請再試一次', login: '請先登入後台' };

/** 後台：Google 雲端連結狀態、補傳 */
export default function DrivePanel() {
  const [s, setS] = useState<St | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const { ask, node: confirmNode } = useConfirm();
  const load = () => fetch('/api/admin/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"status"}' }).then(r => r.json()).then(setS).catch(() => { });
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('drive');
    if (q && NOTE[q]) { setMsg(NOTE[q]); history.replaceState(null, '', location.pathname); }
    load();
  }, []);
  const act = async (action: string) => {
    setBusy(true); setMsg('');
    const r = await fetch('/api/admin/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    const j = await r.json(); setBusy(false);
    if (!r.ok) setMsg(j.error); else if (action === 'sync') setMsg(j.left ? `已上傳 ${j.done} 段，還有 ${j.left} 段，再按一次` : `已上傳 ${j.done} 段`);
    load();
  };
  if (!s) return null;
  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--hair)' };
  return (
    <div>
      {confirmNode}
      <div style={row}>
        <div style={{ flex: 1 }}>
          <div>Google 雲端自動存檔</div>
          <div className="faint" style={{ fontSize: 11 }}>
            {!s.configured ? '還沒設定 Google 金鑰，照設定步驟做完就會出現連結按鈕。'
              : s.connected ? `已連結 ${s.email || ''}。每段短片交出去、完整影片產生後都會自動存進去。`
                : '按一次連結並同意授權，之後就全自動。網站只能碰它自己建立的檔案。'}
          </div>
        </div>
        {s.configured && !s.connected && <a className="btn small solid" href="/api/admin/google">連結 Google 雲端</a>}
        {s.connected && s.folderUrl && <a className="btn small line" href={s.folderUrl} target="_blank" rel="noreferrer">開啟資料夾</a>}
      </div>
      {s.connected && (
        <div style={row}>
          <div style={{ flex: 1 }}><div>還沒上雲端的影片和照片</div><div className="faint" style={{ fontSize: 11 }}>{s.pending} 個。通常是連結之前交的，或上傳時網路斷掉。</div></div>
          {s.pending > 0 && <button className="btn small line" disabled={busy} onClick={() => act('sync')}>{busy ? '上傳中' : '補傳'}</button>}
          <button className="btn small line" disabled={busy} onClick={async () => (await ask({ title: '中斷 Google 雲端連結？', body: '已上傳的檔案會留著。', ok: '中斷' })) && act('disconnect')}>中斷</button>
        </div>
      )}
      {msg && <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>{msg}</p>}
    </div>
  );
}
