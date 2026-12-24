'use client';
import { useRef } from 'react';
import FilmPicker, { type FilmApi } from '@/components/FilmPicker';
import { CUTS, FILM_FONTS, RATIOS } from '@/lib/filmEdit';

/** 試用時假裝筆電剪一支要多久。真的要看主辦的筆電 */
const FAKE_MS = 8000;
/** 只有這支預先剪了每一種字體 */
const SWAP = { cut: 'window', ratio: '9x16' };
const MAIN: Record<string, string> = { bars: 'anton', window: 'syne' };
const mainFont = (cut: string) => MAIN[cut] || 'poiret';

export default function FilmTry() {
  const done = useRef<string[]>([]), asks = useRef<string[]>([]);
  const api = useRef<FilmApi>(async init => {
    if (init?.method === 'POST') {
      const b = JSON.parse(String(init.body)) as { cut: string; ratio: string; font: string }, id = `${b.cut}-${b.ratio}-${b.font}`;
      if (b.cut !== SWAP.cut || b.ratio !== SWAP.ratio) return Response.json({ error: '試用頁只有「形狀開窗」直式可以換字體' }, { status: 400 });
      if (!asks.current.includes(id)) {
        asks.current.push(id);
        setTimeout(() => { asks.current = asks.current.filter(a => a !== id); done.current.push(id); }, FAKE_MS * asks.current.length);
      }
      return Response.json({ ok: true });
    }
    const film = (cut: string, label: string, ratio: string, font: string) => {
      const main = font === mainFont(cut), url = `/film-try/${cut}-${ratio}${main ? '' : `-${font}`}.mp4`;
      return { cut, label, ratio, font, main, path: url, url: `${url}?v=1`, poster: url.replace('.mp4', '.jpg') };
    };
    const films = CUTS.flatMap(c => RATIOS.flatMap(r => [
      film(c.id, c.label, r.id, mainFont(c.id)),
      ...FILM_FONTS.filter(f => done.current.includes(`${c.id}-${r.id}-${f.id}`)).map(f => film(c.id, c.label, r.id, f.id)),
    ]));
    return Response.json({
      state: 'ready', films, total: CUTS.length * RATIOS.length, asks: asks.current, desk: 'on',
      fonts: FILM_FONTS.map(f => ({ id: f.id, label: f.label, family: f.family, style: f.style, weight: f.weight })),
    });
  });
  return <FilmPicker nav={false} api={api.current} />;
}
