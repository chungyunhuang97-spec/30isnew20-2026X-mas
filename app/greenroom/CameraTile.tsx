'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useConfirm } from '@/components/ConfirmDialog';

type Row = { id: string; name: string; shot: number; uploaded: number };
type Photo = { id: string; pid: string; name: string; no: number; at: string; url: string };

/** 後台：每個人的底片用了幾張，加上「看全部照片」 */
export default function CameraTile() {
  const [d, setD] = useState<{ test: boolean; roll: number; people: Row[] } | null>(null);
  const [msg, setMsg] = useState('');
  const [gallery, setGallery] = useState<{ developed: boolean; photos: Photo[] } | null>(null);
  const [who, setWho] = useState<string>('all');
  const [big, setBig] = useState<Photo | null>(null);
  const { ask, node } = useConfirm();
  const load = () => fetch('/api/admin/photos', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(setD).catch(() => { });
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  async function open() {
    setMsg('載入中');
    const r = await fetch('/api/admin/photos?list=1', { cache: 'no-store' });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) { setMsg('載入失敗'); return; }
    setMsg(''); setWho('all'); setGallery(j);
  }
  async function clear() {
    if (!(await ask({ title: '清除所有測試照片？', body: '模擬日期拍的照片會全部刪掉，正式照片不受影響。', ok: '清除' }))) return;
    const r = await fetch('/api/admin/photos', { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? `清掉 ${j.removed} 張測試照片` : j.error || '失敗'); load(); setTimeout(() => setMsg(''), 3000);
  }
  if (!d) return <div className="skel" style={{ width: 120 }} />;
  const total = d.people.reduce((n, p) => n + p.uploaded, 0);
  const shown = gallery ? gallery.photos.filter(p => who === 'all' || p.pid === who) : [];
  return (
    <div>
      <p className="fnt" style={{ margin: '0 0 10px' }}>12/25 報到後手機多一個 CAMERA 分頁。大家的照片要等首映夜按「結束」才沖洗，主辦這裡隨時可以先看。{d.test ? '目前是模擬日期，拍的都算測試照片。' : ''}</p>
      {d.people.map(p => (
        <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid rgba(255,244,230,.07)' }}>
          <span style={{ flex: 1, fontSize: 14 }}>{p.name}</span>
          <span className="fnt">{p.uploaded < p.shot ? `傳送中 ${p.shot - p.uploaded}` : ''}</span>
          <span style={{ fontFamily: 'var(--en)', fontWeight: 300, fontSize: 20, width: 64, textAlign: 'right' }}>{p.shot}<span className="fnt"> / {d.roll}</span></span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn sm g" disabled={!total} onClick={open}>看全部照片（{total} 張）</button>
        {d.test && <button className="btn sm" onClick={clear}>清除測試照片</button>}
        <a className="btn sm" href="/greenroom/tuner">濾鏡設定器</a>
        <span className="fnt">{msg}</span>
      </div>

      {gallery && createPortal(
        <div className="modal" onClick={() => { setGallery(null); setBig(null); }} style={{ alignItems: 'stretch', placeItems: 'stretch' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(1200px,100%)', margin: '0 auto', display: 'flex', flexDirection: 'column', minHeight: 0, maxHeight: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              <span className="en" style={{ marginRight: 8 }}>Darkroom</span>
              {['all', ...d.people.map(p => p.id)].map(id => (
                <button key={id} className={`btn sm${who === id ? ' s' : ''}`} onClick={() => setWho(id)}>
                  {id === 'all' ? `全部 ${gallery.photos.length}` : `${d.people.find(p => p.id === id)?.name} ${gallery.photos.filter(x => x.pid === id).length}`}
                </button>
              ))}
              <span className="fnt" style={{ marginLeft: 'auto' }}>{gallery.developed ? '已沖洗，大家也看得到' : '還沒沖洗，只有你看得到'}</span>
              <a className="btn sm" href="/memories" target="_blank" rel="noreferrer">預覽回憶頁</a>
              <button className="btn sm" onClick={() => setGallery(null)}>關閉</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: 8, alignContent: 'start' }}>
              {shown.map(p => (
                <button key={p.id} onClick={() => setBig(p)} style={{ all: 'unset', cursor: 'pointer', position: 'relative', aspectRatio: '3/4', borderRadius: 8, overflow: 'hidden', background: '#000' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`${p.name} 第 ${p.no} 張`} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  <span style={{ position: 'absolute', left: 8, bottom: 6, fontSize: 11, textShadow: '0 1px 4px #000' }}>{p.name}・{String(p.no).padStart(2, '0')}</span>
                </button>
              ))}
              {!shown.length && <p className="fnt">還沒有照片。</p>}
            </div>
          </div>
          {big && (
            <div onClick={e => { e.stopPropagation(); setBig(null); }} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.92)', display: 'grid', placeItems: 'center', padding: 20 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={big.url} alt="" style={{ maxWidth: '100%', maxHeight: 'calc(100% - 60px)', objectFit: 'contain', borderRadius: 6 }} />
              <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12 }}>
                <span className="fnt">{big.name}・第 {big.no} 張</span>
                <a className="btn sm" href={big.url} target="_blank" rel="noreferrer">開新分頁（可存檔）</a>
                <button className="btn sm s" onClick={() => setBig(null)}>關閉</button>
              </div>
            </div>
          )}
        </div>, document.querySelector('.bs') || document.body
      )}
      {node}
    </div>
  );
}
