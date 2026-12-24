'use client';
import { useEffect, useRef, useState } from 'react';
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';
import { CUTS, ratioOf, type CutId } from '@/lib/filmEdit';
import { gradeFilm } from '@/lib/filmRender';
import { lookOf } from '@/lib/filmLooks';

export type ShareDraft = { cut: CutId; ratio: string; blob: Blob; key: string };
const idOf = (d: ShareDraft) => `${d.cut}-${d.ratio}`;

async function tagOf(d: ShareDraft, look: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${look}|${d.key}`));
  return Array.from(new Uint8Array(h, 0, 8), b => b.toString(16).padStart(2, '0')).join('');
}

/** 手機上選版型用的小封面：第一句唱到 Christmas、全員都在的那格 */
async function posterOf(film: Blob): Promise<Blob> {
  const track = await new Input({ source: new BlobSource(film), formats: ALL_FORMATS }).getPrimaryVideoTrack();
  const f = track && await new CanvasSink(track, { width: 480 }).getCanvas(2.4);
  if (!f) throw new Error('封面做不出來，請再按一次');
  const c = document.createElement('canvas'); c.width = f.canvas.width; c.height = f.canvas.height; c.getContext('2d')!.drawImage(f.canvas, 0, 0);
  return new Promise((yes, no) => c.toBlob(b => b ? yes(b) : no(new Error('封面做不出來，請再按一次')), 'image/jpeg', .8));
}

async function post(body: object) {
  const r = await fetch('/api/admin/films', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
}
/** 現場網路不穩，斷掉時多試兩次 */
async function put(url: string, blob: Blob, type: string) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'true' }, body: blob }).catch(() => null);
    if (r?.ok) return;
    if (i === 2) throw new Error('上傳中斷了，再按一次會從沒傳完的那支接著傳');
    await new Promise(z => setTimeout(z, 1500 * (i + 1)));
  }
}

/**
 * 把剪好的每個版型、每個尺寸套上濾鏡，傳給大家在手機上挑（/film）。
 * 一支一支傳，傳好一支朋友就看得到一支；內容和濾鏡都沒變的不會重傳。
 */
export default function FilmShare({ drafts, look, hasFinal, busy }: { drafts: ShareDraft[]; look: string; hasFinal: boolean; busy: boolean }) {
  const [tags, setTags] = useState<Record<string, string> | null>(null);
  const [todo, setTodo] = useState<{ d: ShareDraft; tag: string }[]>([]);
  const [run, setRun] = useState<{ i: number; n: number; p: number } | null>(null);
  const [msg, setMsg] = useState('');
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    fetch('/api/admin/films').then(r => r.json()).then(j => setTags(j.tags || {})).catch(() => setMsg('讀不到上傳紀錄，請重新整理'));
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (!tags) return;
    let stop = false;
    Promise.all(drafts.map(async d => ({ d, tag: await tagOf(d, look) }))).then(all => { if (!stop) setTodo(all.filter(x => tags[idOf(x.d)] !== x.tag)); });
    return () => { stop = true; };
  }, [drafts, look, tags]);

  async function share() {
    const list = todo, n = list.length; setMsg('');
    try {
      for (const [i, { d, tag }] of list.entries()) {
        if (!alive.current) return;
        setRun({ i, n, p: 0 });
        const film = await gradeFilm(d.blob, look, p => setRun({ i, n, p: p * .8 })), poster = await posterOf(film);
        const j = await post({ cut: d.cut, ratio: d.ratio });
        await Promise.all([put(j.videoUrl, film, 'video/mp4'), put(j.posterUrl, poster, 'image/jpeg')]);
        await post({ cut: d.cut, ratio: d.ratio, path: j.path, poster: j.poster, tag });
        setTags(t => ({ ...t, [idOf(d)]: tag }));
      }
      setMsg('全部傳好了，大家在手機的合唱頁就能挑版型和下載');
    } catch (e) { console.error('share', e); setMsg(e instanceof Error ? e.message : '上傳失敗，請再按一次'); }
    setRun(null);
  }

  const now = run && todo.length ? todo.find(x => tags?.[idOf(x.d)] !== x.tag)?.d : null;
  return (
    <div>
      <div className="fp-row">
        <button className="fp-cta" disabled={!hasFinal || busy || !!run || !todo.length} onClick={share}>
          {run ? `上傳中，第 ${run.i + 1} / ${run.n} 支` : drafts.length && !todo.length && tags ? '大家的手機已是最新版' : `用「${lookOf(look).label}」傳給大家${todo.length ? `（${todo.length} 支）` : ''}`}
        </button>
        <span className="fnt">{!hasFinal ? '大合唱交出去、更新版型之後才能傳' : !run && !drafts.length ? '先按上面的更新，把版型補上最新的影片' : run ? `${now ? `${CUTS.find(c => c.id === now.cut)?.label} ${ratioOf(now.ratio).label}，` : ''}請停在這頁` : '傳好一支，大家的手機就會多一支'}</span>
      </div>
      {run && <div className="fp-bar"><i style={{ width: `${(run.i + run.p) / run.n * 100}%` }} /></div>}
      {msg && <p className="fnt" style={{ margin: '0 0 12px' }} role="status">{msg}</p>}
    </div>
  );
}
