'use client';
import { useEffect, useRef, useState } from 'react';
import { FILM_FONTS, CUTS, type CutId } from '@/lib/filmEdit';
import { filmKey, gradeFilm, renderOne, type FilmClip } from '@/lib/filmRender';
import { baseOf, tagOf } from '@/lib/filmTag';
import { DESK_KEY, FILM_LOCK, postFilms, uploadFilm } from '@/lib/filmUpload';

type Ask = { id: string; cut: CutId; ratio: string; font: string; look: string; base: string };
/** 換字體的版本會有很多支，用小一點的檔案，儲存空間才夠 */
const BITRATE = 6_000_000;

/**
 * 朋友在手機上選了還沒剪過的字體，由傳片的那台筆電自動剪好傳回去。後台開在哪個分頁都會做。
 * hold：抽片酬、競標、終局進行中先不剪，免得主持畫面變慢，結束後自動接著做。
 */
export default function FilmFontDesk({ clips, hold }: { clips: FilmClip[]; hold: boolean }) {
  const now = useRef({ clips, hold }); now.current = { clips, hold };
  const [doing, setDoing] = useState('');

  useEffect(() => {
    let stop = false, busy = false;
    async function tick() {
      if (busy || localStorage.getItem(DESK_KEY) !== '1') return;
      busy = true;
      try {
        const { clips, hold } = now.current;
        const r = await fetch(`/api/admin/films?desk=${hold ? 'hold' : 'on'}`, { cache: 'no-store' }); if (!r.ok) return;
        const { asks } = await r.json() as { asks: Ask[] };
        if (hold || !asks.length || !clips.length) return;
        await navigator.locks.request(FILM_LOCK, { ifAvailable: true }, async lock => {
          if (!lock) return;
          for (const a of asks) {
            const key = filmKey(clips, a.font, a.ratio), base = await baseOf(key, a.look);
            if (base !== a.base) continue; // 素材換過但還沒重新傳給大家，等主辦傳完再剪
            const label = `${CUTS.find(c => c.id === a.cut)?.label} ${FILM_FONTS.find(f => f.id === a.font)?.label}`;
            setDoing(`正在幫朋友換字體：${label}`);
            try {
              const film = await gradeFilm(await renderOne(clips, { cut: a.cut, font: a.font, ratio: a.ratio }), a.look, () => { }, BITRATE);
              await uploadFilm(film, { cut: a.cut, ratio: a.ratio, font: a.font, look: a.look, tag: await tagOf(key, a.look), base, ask: true });
            } catch (e) {
              console.error('font', e);
              await postFilms({ cut: a.cut, ratio: a.ratio, font: a.font, drop: true }).catch(() => { }); // 剪不出來就取消，手機上可以再選一次
            }
            return; // 一次一支，下一輪重新看清單和現場進度
          }
        });
      } catch { /* 斷線，下一輪再看 */ }
      finally { busy = false; if (!stop) setDoing(''); }
    }
    tick(); const t = setInterval(tick, 5000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  if (!doing) return null;
  return <div role="status" style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 40, padding: '9px 16px', borderRadius: 99, fontSize: 12, color: '#f3efe8', background: 'rgba(27,25,24,.94)', border: '1px solid rgba(233,228,220,.24)' }}>{doing}</div>;
}
