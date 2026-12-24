'use client';
import { useEffect, useRef, useState } from 'react';
import { CUTS, ratioOf, type CutId } from '@/lib/filmEdit';
import { gradeFilm } from '@/lib/filmRender';
import { lookOf } from '@/lib/filmLooks';
import { baseOf, tagOf } from '@/lib/filmTag';
import { DESK_KEY, FILM_LOCK, uploadFilm } from '@/lib/filmUpload';

export type ShareDraft = { cut: CutId; ratio: string; font: string; blob: Blob; key: string };
const idOf = (d: ShareDraft) => `${d.cut}-${d.ratio}`;

/**
 * 把剪好的每個版型、每個尺寸套上濾鏡，傳給大家在手機上挑（/film）。
 * 一支一支傳，傳好一支朋友就看得到一支；內容和濾鏡都沒變的不會重傳。
 */
export default function FilmShare({ drafts, look, hasFinal, busy }: { drafts: ShareDraft[]; look: string; hasFinal: boolean; busy: boolean }) {
  const [tags, setTags] = useState<Record<string, string> | null>(null);
  const [todo, setTodo] = useState<{ d: ShareDraft; tag: string }[]>([]);
  const [run, setRun] = useState<{ i: number; n: number; p: number; d: ShareDraft } | null>(null);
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
    Promise.all(drafts.map(async d => ({ d, tag: await tagOf(d.key, look) }))).then(all => { if (!stop) setTodo(all.filter(x => tags[idOf(x.d)] !== x.tag)); });
    return () => { stop = true; };
  }, [drafts, look, tags]);

  async function share() {
    const list = todo, n = list.length; setMsg(''); setRun({ i: 0, n, p: 0, d: list[0].d });
    localStorage.setItem(DESK_KEY, '1');
    try {
      await navigator.locks.request(FILM_LOCK, async () => {
        for (const [i, { d, tag }] of list.entries()) {
          if (!alive.current) return;
          setRun({ i, n, p: 0, d });
          const film = await gradeFilm(d.blob, look, p => setRun({ i, n, p: p * .8, d }));
          await uploadFilm(film, { cut: d.cut, ratio: d.ratio, font: d.font, look, tag, base: await baseOf(d.key, look), final: hasFinal });
          setTags(t => ({ ...t, [idOf(d)]: tag }));
        }
      });
      setMsg(!hasFinal ? '全部傳好了，用你的手機打開合唱頁，按「試看合唱影片」。想試換字體，這台筆電的後台要繼續開著' : '全部傳好了，大家在手機的合唱頁就能挑版型和下載。想讓朋友換字體，這台筆電的後台要繼續開著');
    } catch (e) { console.error('share', e); setMsg(e instanceof Error ? e.message : '上傳失敗，請再按一次'); }
    setRun(null);
  }

  return (
    <div>
      <div className="fp-row">
        <button className="fp-cta" disabled={busy || !!run || !todo.length} onClick={share}>
          {run ? `上傳中，第 ${run.i + 1} / ${run.n} 支` : drafts.length && !todo.length && tags ? (hasFinal ? '大家的手機已是最新版' : '你的手機已是最新版') : `用「${lookOf(look).label}」${hasFinal ? '傳給大家' : '先傳給自己試看'}${todo.length ? `（${todo.length} 支）` : ''}`}
        </button>
        <span className="fnt">{run ? `${CUTS.find(c => c.id === run.d.cut)?.label} ${ratioOf(run.d.ratio).label}，請停在這頁` : !drafts.length ? '先按上面的更新，把版型補上最新的影片' : hasFinal ? '傳好一支，大家的手機就會多一支' : '大合唱還沒錄，傳了只有你自己的帳號在合唱頁看得到，朋友看不到'}</span>
      </div>
      {run && <div className="fp-bar"><i style={{ width: `${(run.i + run.p) / run.n * 100}%` }} /></div>}
      {msg && <p className="fnt" style={{ margin: '0 0 12px' }} role="status">{msg}</p>}
    </div>
  );
}
