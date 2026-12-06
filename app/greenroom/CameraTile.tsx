'use client';
import { useEffect, useState } from 'react';

type Row = { id: string; name: string; shot: number; uploaded: number };

/** 後台：每個人的底片用了幾張 */
export default function CameraTile() {
  const [d, setD] = useState<{ test: boolean; roll: number; people: Row[] } | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => fetch('/api/admin/photos', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(setD).catch(() => { });
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  async function clear() {
    const r = await fetch('/api/admin/photos', { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? `清掉 ${j.removed} 張測試照片` : j.error || '失敗'); load(); setTimeout(() => setMsg(''), 3000);
  }
  if (!d) return <div className="skel" style={{ width: 120 }} />;
  return (
    <div>
      <p className="faint" style={{ fontSize: 12, margin: '0 0 10px' }}>12/25 報到後手機多一個 CAMERA 分頁。這裡只看張數，照片要等 LIVE 按「結束」才沖洗。{d.test ? '目前是模擬日期，拍的都算測試照片。' : ''}</p>
      {d.people.map(p => (
        <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--hair)' }}>
          <span style={{ flex: 1, fontSize: 14 }}>{p.name}</span>
          <span className="faint" style={{ fontSize: 11 }}>{p.uploaded < p.shot ? `傳送中 ${p.shot - p.uploaded}` : ''}</span>
          <span className="thin" style={{ fontSize: 20, width: 64, textAlign: 'right' }}>{p.shot}<span className="faint" style={{ fontSize: 11 }}> / {d.roll}</span></span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
        <button className="btn small line" onClick={clear}>清除測試照片</button>
        <span className="faint" style={{ fontSize: 12 }}>{msg}</span>
      </div>
    </div>
  );
}
