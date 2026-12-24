import { LINES } from '@/lib/lyrics';
import { BEAT, LINE_SECONDS, SCALE, SING, TOTAL, drawFocus, drawGroup, drawPaper, focusRect, gridRects, lineAt, lineLen, notesAt, type Ctx, type DrawOpts, type FilmFont, type Frame, type Ratio, type Rect, type Shot } from '@/lib/filmEdit';
import { SHAPES } from '@/lib/filmShapes';

/**
 * 影片滿版的兩個版型，手法來自 Joe 給的參考短影片。
 * 形狀開窗：下一個人先從畫面中間的形狀裡出現，再撐開到滿版。
 * 大字橫條：超大的字夾在人和背景中間，換人時四條橫帶左右交錯滑進來
 */
const WINE = '#7C1622', CREAM = '#F3E9DA', ORANGE = '#E1783C';
const LAST = LINES.length - 1;
/** 多人同框時視窗之間、視窗和畫面邊緣都留一條酒紅，連在一起會很怪（Joe 12/23） */
const GUTTER = 24;
const inset = (R: Ratio): Rect => [GUTTER, GUTTER, R.w - GUTTER * 2, R.h - GUTTER * 2];
const windows = (n: number, R: Ratio) => gridRects(n, n > 1 ? inset(R) : [0, 0, R.w, R.h], GUTTER);

/** 換鏡頭時前一句、後一句的畫面也要用到：prev 是上一句最後一格，first 是每句第一格 */
export type Around = { prev: Frame[]; first: Frame[][] };

const io = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
const out = (v: number) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 3;
const back = (v: number) => { const q = Math.min(1, Math.max(0, v)) - 1; return 1 + 2.9 * q ** 3 + 1.9 * q ** 2; };
const track = (x: Ctx, px: number) => { if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; };
/** 這兩個版型的字都是算好寬度撐滿的，不用 ff 的大小修正。字距收 2% */
function setFont(x: Ctx, f: FilmFont, px: number) { x.font = `${f.style} ${f.weight} ${px}px ${f.family}`; track(x, -px * .02); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; }
const widthAt100 = (x: Ctx, f: FilmFont, s: string) => { setFont(x, f, 100); return x.measureText(s).width; };
/** 大寫字母的高度，佔字級的比例 */
const capOf = (x: Ctx, f: FilmFont) => { setFont(x, f, 100); return x.measureText('M').actualBoundingBoxAscent / 100; };
/** 寫一次字：先畫酒紅粗邊，再畫字。細字體用同色描邊補粗，壓在影片上才看得清楚 */
function write(x: Ctx, f: FilmFont, px: number, s: string, at: [number, number], paint: 'edge' | 'body', color: string, edge = .11) {
  const heft = px * f.heft;
  if (paint === 'edge') { x.strokeStyle = WINE; x.lineWidth = Math.max(11, px * edge) + heft; x.strokeText(s, ...at); return; }
  x.fillStyle = x.strokeStyle = color; x.fillText(s, ...at);
  if (heft) { x.lineWidth = heft; x.strokeText(s, ...at); }
}

/** 一次出現的一塊字，和它第幾秒開始唱。Christmas 拆成兩個音 */
type Unit = { s: string; at: number };
/** 一句分成幾段，一段一段換上去 */
const GROUPS = LINES.map(l => l.words.length === 6 ? [[0, 1], [2, 3, 4], [5]] : [[0, 1, 2], [3, 4]]);
function phrases(li: number): Unit[][] {
  const tl = notesAt(li), words = LINES[li].words;
  return GROUPS[li].map(g => g.flatMap((w, i): Unit[] => {
    const notes = tl.filter(n => n.word === w);
    if (words[w] === 'Christmas') return notes.map(n => ({ s: n.syl, at: n.start }));
    return [{ s: words[w] + (i < g.length - 1 ? ' ' : ''), at: notes[0].start }];
  }));
}
const current = (ps: Unit[][], lt: number) => ps.reduce((b, p, i) => lt >= p[0].at - .04 ? i : b, 0);

type Scene = { li: number; sh: Shot; lt: number; frames: Frame[] };
const isGrid = (s: Scene) => s.sh.who.length > 1 && s.sh.who.length >= s.frames.length;
const push = (s: Scene) => 1 + .05 * Math.min(1, Math.max(0, (s.lt - s.sh.t0) / (s.sh.t1 - s.sh.t0)));
/** 大家都在時，字放在上下排的交界，不擋臉；其他時候放下面 */
function wordY(R: Ratio, s: Scene, cap: number, bottom: number) {
  if (s.sh.who.length < 2) return bottom;
  const seams = Array.from(new Set(windows(s.sh.who.length, R).map(r => r[1] - GUTTER / 2))).filter(y => y > GUTTER);
  return seams.length ? seams.reduce((b, y) => Math.abs(y - R.h * .56) < Math.abs(b - R.h * .56) ? y : b) + cap * .46 : bottom;
}

/** 鏡頭清單攤平，換鏡頭時才找得到前後 */
function timelineOf(shots: Shot[][]) { return shots.flatMap((l, li) => l.map(sh => ({ li, sh, t0: lineAt(li) + sh.t0 }))); }
function sceneAt(list: ReturnType<typeof timelineOf>, i: number, t: number, now: number, frames: Frame[], st: Around): Scene {
  const { li, sh } = list[i], lt = Math.min(sh.t1 - .001, Math.max(sh.t0, t - lineAt(li)));
  return { li, sh, lt, frames: li === now ? frames : li > now ? st.first[li] : st.prev };
}

/** 第四句還沒錄時的底，跟結尾同一張酒紅紙 */
function videos(x: Ctx, R: Ratio, s: Scene, full: Rect = [0, 0, R.w, R.h], cells = windows(s.sh.who.length, R)) {
  if (!s.frames.length || (s.li === LAST && s.frames.length === 1)) { drawPaper(x, R, WINE, s.li); const f = s.frames[0]; if (f) drawGroup(x, f.img, f.face, ...full); return; }
  if (cells.length > 1) drawPaper(x, R, WINE, s.li);
  cells.forEach((r, k) => { const f = s.frames[s.sh.who[k]]; if (f) drawFocus(x, f.img, f.face, ...r, isGrid(s) ? 1 : push(s)); });
}

/** 奶油白字、酒紅粗邊。唱到才淡入上移，不變色 */
function softWords(x: Ctx, R: Ratio, s: Scene, font: FilmFont, max: number) {
  const tall = R.h > R.w, ps = phrases(s.li), units = ps[current(ps, Math.min(s.lt, s.sh.t1 - .05))], m = tall ? 40 : 60;
  // 直的畫面窄，三個字以上拆兩行，字才夠大。兩個人上下排時只有一行，才剛好在交界、不壓到臉
  const rows = tall && units.length > 2 && s.sh.who.length !== 2 ? [units.slice(0, 2), units.slice(2)] : [units];
  const texts = rows.map(r => r.map(u => u.s).join('')), widest = Math.max(...texts.map(q => widthAt100(x, font, q.trim())));
  const px = Math.min(max, 100 * (R.w - m * 2) / widest), y = wordY(R, s, px * capOf(x, font), R.h - (tall ? 64 : 48));
  setFont(x, font, px);
  rows.forEach((row, ri) => {
    let left = (R.w - x.measureText(texts[ri].trim()).width) / 2; const base = y - (y === R.h - (tall ? 64 : 48) ? rows.length - 1 - ri : (rows.length - 1) / 2 - ri) * px * .98;
    const at = row.map(u => { const p = left; left += x.measureText(u.s).width; return { ...u, x: p, a: io((s.lt - u.at + .03) / .16) }; }).filter(u => u.a > 0);
    // 先畫完所有的邊再畫字，後面的邊才不會蓋到前面的字
    for (const paint of ['edge', 'body'] as const) at.forEach(u => { x.save(); x.globalAlpha *= u.a; write(x, font, px, u.s, [u.x, base + (1 - u.a) * 26], paint, CREAM, .15); x.restore(); });
  });
}

/** 結尾卡：酒紅紙、奶油白大字 */
function ending(x: Ctx, R: Ratio, et: number, font: FilmFont, k: number) {
  const fade = Math.min(1, (TOTAL - SING - k - et) / .45), a = io(et / .4);
  drawPaper(x, R, WINE, 3);
  const tall = R.h > R.w, rows = tall ? ['Merry', 'X’mas'] : ['Merry X’mas'], px = Math.min(tall ? 300 : 230, 100 * (R.w - 120) / Math.max(...rows.map(r => widthAt100(x, font, r))));
  x.save(); x.globalAlpha = a; setFont(x, font, px); x.textAlign = 'center';
  rows.forEach((r, i) => write(x, font, px, r, [R.w / 2, R.h / 2 + px * .3 + (i - (rows.length - 1) / 2) * px * 1.02 - 20 + (1 - a) * 24], 'body', CREAM));
  const en = getComputedStyle(document.documentElement).getPropertyValue('--en').trim() || 'system-ui';
  x.font = `400 26px ${en}`; track(x, 3); x.fillText('30 is the NEW 20', R.w / 2, R.h / 2 + px * (rows.length * .51) + 60);
  x.restore();
  if (fade < 1) { x.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`; x.fillRect(0, 0, R.w, R.h); }
}

/* ---------- 形狀開窗 ---------- */

/** 形狀在換人前 0.34 秒淡入，拍點起用 0.36 秒撐到滿版。Joe 嫌快的閃動眼花，不要再縮短 */
const PRE = .34, OPEN = .36;
const KINDS = [4, 3, 5, 0, 4, 1, 5, 2, 3];

function windowScene(x: Ctx, R: Ratio, font: FilmFont, s: Scene, text = true) {
  videos(x, R, s);
  if (text) softWords(x, R, s, font, R.h > R.w ? 104 : 128);
}

/** a 是形狀出現後幾秒。scene 沒給就是純酒紅（接結尾） */
function openShape(x: Ctx, R: Ratio, font: FilmFont, kind: number, a: number, scene: Scene | null) {
  const tall = R.h > R.w, cx = R.w / 2, cy = tall ? 540 : 340, r0 = tall ? 230 : 250;
  const r = a < PRE ? r0 * (.72 + .28 * io(a / .2)) : r0 + 1100 * io((a - PRE) / OPEN) ** 1.6;
  const solid = scene ? 1 - io((a - .12) / .14) : 1, path = () => { x.beginPath(); SHAPES[kind].path(x, r * 2); };
  x.save(); x.translate(cx, cy); path(); x.save(); x.clip(); x.translate(-cx, -cy);
  if (scene && solid < 1) windowScene(x, R, font, scene, a >= PRE);
  x.globalAlpha = solid * io(a / .1);
  if (scene) { x.fillStyle = WINE; x.fillRect(0, 0, R.w, R.h); } else drawPaper(x, R, WINE, 3);
  x.restore();
  if (a > .1) { path(); x.strokeStyle = WINE; x.lineWidth = 14; x.stroke(); }
  x.restore();
}

export function drawWindow(x: Ctx, t: number, frames: Frame[], o: DrawOpts) {
  const R = o.ratio, font = o.font, st = o.stage!, list = timelineOf(o.shots), now = Math.min(LAST, Math.floor(t / LINE_SECONDS));
  let i = 0; list.forEach((s, k) => { if (t >= s.t0 - 1e-6) i = k; });
  const end = t - SING;
  if (end >= PRE + OPEN) return ending(x, R, end - PRE - OPEN, font, PRE + OPEN);
  const cur = sceneAt(list, i, t, now, frames, st), since = t - list[i].t0, next = list[i + 1];
  if (end >= 0) { windowScene(x, R, font, cur); openShape(x, R, font, 3, end, null); return; }
  if (i && since < OPEN) { windowScene(x, R, font, sceneAt(list, i - 1, t, now, frames, st)); openShape(x, R, font, KINDS[(i - 1) % KINDS.length], since + PRE, cur); }
  else {
    windowScene(x, R, font, cur);
    if (next && t >= next.t0 - PRE) openShape(x, R, font, KINDS[i % KINDS.length], t - next.t0 + PRE, sceneAt(list, i + 1, t, now, frames, st));
  }
  if (cur.li === 0) { x.strokeStyle = WINE; x.lineWidth = 36; x.strokeRect(0, 0, R.w, R.h); } // 細框只在第一句
}

/* ---------- 大字橫條 ---------- */

/** 換人前 0.17 秒橫帶開始滑 */
export const SLIDE = .17;
/** 前三句每拍一塊字，拆在頭的左右 */
const SPLIT: [string, string][] = [['W', 'e'], ['wi', 'sh'], ['you', 'a'], ['Me', 'rry']];
const layer = (R: Ratio) => { const c = document.createElement('canvas'); c.width = R.w * SCALE; c.height = R.h * SCALE; return c; };
/** 橫的直的同時剪，各留一組暫存畫布 */
const spare: Partial<Record<string, { person: HTMLCanvasElement; next: HTMLCanvasElement }>> = {};
const layers = (R: Ratio) => spare[R.id] ??= { person: layer(R), next: layer(R) };

/** 背景稍微染暖、壓暗，人維持原色 */
function warm(x: Ctx, [rx, ry, rw, rh]: Rect) {
  x.save(); x.globalCompositeOperation = 'saturation'; x.globalAlpha = .25; x.fillStyle = '#808080'; x.fillRect(rx, ry, rw, rh);
  x.globalCompositeOperation = 'multiply'; x.globalAlpha = 1; x.fillStyle = 'rgb(148,107,107)'; x.fillRect(rx, ry, rw, rh); x.restore();
}
/** 把去背後的人疊回最上面 */
function person(x: Ctx, R: Ratio, f: NonNullable<Frame>, r: Rect, zoom: number) {
  if (!f.matte) return;
  const c = layers(R).person, p = c.getContext('2d')!;
  p.setTransform(SCALE, 0, 0, SCALE, 0, 0); p.globalCompositeOperation = 'source-over'; p.clearRect(0, 0, R.w, R.h);
  p.save(); p.beginPath(); p.rect(...r); p.clip();
  drawFocus(p, f.img, f.face, ...r, zoom); p.globalCompositeOperation = 'destination-in'; drawFocus(p, f.matte, f.face, ...r, zoom); p.restore();
  x.drawImage(c, 0, 0, R.w, R.h);
}
/** 臉在畫面上的範圍；hl、hr 是連頭髮一起算的左右邊 */
function onScreen(f: NonNullable<Frame>, [rx, ry, rw, rh]: Rect, zoom: number) {
  const { width: vw, height: vh } = f.img, [sx, sy, cw, ch] = focusRect(vw, vh, f.face, rw, rh, zoom), X = (v: number) => rx + (v * vw - sx) / cw * rw, Y = (v: number) => ry + (v * vh - sy) / ch * rh;
  const { cx, cy, w, h } = f.face, [a, b] = f.head ?? [cx - w / 2, cx + w / 2];
  return { l: X(cx - w / 2), r: X(cx + w / 2), t: Y(cy - h / 2), b: Y(cy + h / 2), hl: X(a), hr: X(b) };
}

/** 逐字彈出，先橘再奶油白 */
function popWord(x: Ctx, font: FilmFont, s: string, left: number, base: number, px: number, since: number, step: number, edge: boolean) {
  setFont(x, font, px); const cs = Array.from(s), at = cs.map((_, i) => left + x.measureText(s.slice(0, i)).width);
  for (const paint of edge ? ['edge', 'body'] as const : ['body'] as const) cs.forEach((c, i) => {
    const a = since - i * step; if (a < 0) return;
    write(x, font, px, c, [at[i], base + (1 - back(a / .12)) * px * .18], paint, a < .1 ? ORANGE : CREAM);
  });
}
/** 直的畫面頭的左右塞不下字：上面留一條酒紅紙放大字，影片從這裡開始，頭壓在字前面 */
const SEAM = 390;
function topWord(x: Ctx, R: Ratio, font: FilmFont, s: string, since: number, tuck: number) {
  const base = SEAM + tuck, px = Math.min((base - 96) / capOf(x, font), 100 * (R.w - 56) / widthAt100(x, font, s));
  setFont(x, font, px); popWord(x, font, s, (R.w - x.measureText(s).width) / 2, base, px, since, .045, false);
}
/** 橫的字放在下面、壓在身上：兩個人同框、去背失敗、頭太寬左右放不下時用 */
function lowWord(x: Ctx, R: Ratio, font: FilmFont, s: string, since: number, edge: boolean, top: number) {
  const cap = capOf(x, font), base = R.h - 40, px = Math.min(224 / cap, 100 * (R.w - 70) / widthAt100(x, font, s), Math.max(110, base - top) / cap);
  setFont(x, font, px); popWord(x, font, s, (R.w - x.measureText(s).width) / 2, base, px, since, .045, edge);
}

/** 全員分成上下兩塊，中間空一條酒紅放 Christmas，字不壓臉 */
const GAP = 150;
function halves(n: number, [ax, ay, aw, ah]: Rect, tall: boolean): Rect[] {
  const share = tall ? 2 / 3 : 1 / 2, top = Math.max(1, Math.floor(n * share)), h = (ah - GAP) * (n > 1 ? share : 1), row = (k: number, y: number, bh: number): Rect[] => { const w = (aw - GUTTER * (k - 1)) / k; return Array.from({ length: k }, (_, i) => [ax + i * (w + GUTTER), y, w, bh]); };
  const block = (k: number, y: number, bh: number) => tall ? gridRects(k, [ax, y, aw, bh], GUTTER) : row(k, y, bh);
  return [...block(top, ay, h), ...(n > top ? block(n - top, ay + h + GAP, ah - GAP - h) : [])];
}
const seamOf = ([, ay, , ah]: Rect, tall: boolean, n: number) => ay + (ah - GAP) * (n > 1 ? (tall ? 2 / 3 : 1 / 2) : 1) + GAP / 2;

function barScene(x: Ctx, R: Ratio, font: FilmFont, s: Scene) {
  const tall = R.h > R.w, solo = s.li < LAST && !isGrid(s) && s.lt < SPLIT.length * BEAT, strip = solo && tall;
  // 橫的影片縮小、外面留酒紅框，臉才不會太擠（Joe 12/23）；直的只有單人時上面留一條放字
  const full: Rect = s.li === LAST ? (tall ? [0, 0, R.w, R.h] : [120, 40, 1040, 490]) : strip ? [0, SEAM, R.w, R.h - SEAM] : tall ? inset(R) : [120, 40, 1040, 640];
  const cells = solo ? gridRects(s.sh.who.length, full, GUTTER) : halves(s.sh.who.length, full, tall);
  drawPaper(x, R, WINE, s.li);
  videos(x, R, s, full, cells);
  const cap = capOf(x, font), ps = phrases(s.li), zoom = solo ? push(s) : 1, who = s.sh.who.map((p, k) => ({ f: s.frames[p], r: cells[k] }));
  if (s.li === LAST) { // 現場大合照不去背，字放下面
    const units = ps[current(ps, s.lt)], text = units.map(u => u.s).join(''), px = Math.min(tall ? 300 : 112 / cap, 100 * (R.w - 80) / widthAt100(x, font, text));
    setFont(x, font, px); let left = (R.w - x.measureText(text).width) / 2; const y = s.frames.length ? R.h - (tall ? 120 : 48) : R.h / 2 + px * cap / 2;
    units.forEach(u => { popWord(x, font, u.s, left, y, px, s.lt - u.at + .02, .03, s.frames.length > 0); left += x.measureText(u.s).width; });
    return;
  }
  // 有去背才染背景，不然臉會一起變暗
  who.forEach(({ f, r }) => { if (f?.matte) { x.save(); x.beginPath(); x.rect(...r); x.clip(); warm(x, r); x.restore(); } });
  const b = Math.min(SPLIT.length - 1, Math.floor(s.lt / BEAT + .02)), single = who.length === 1 ? who[0].f : null;
  if (!solo) {
    who.forEach(({ f, r }) => f && person(x, R, f, r, zoom));
    const units = ps[ps.length - 1], text = units.map(u => u.s).join(''), px = Math.min(114 / cap, 100 * (R.w - 60) / widthAt100(x, font, text)), y = seamOf(full, tall, who.length) + px * cap / 2;
    setFont(x, font, px); let left = (R.w - x.measureText(text).width) / 2;
    units.forEach(u => { popWord(x, font, u.s, left, y, px, s.lt - u.at + .02, .03, true); left += x.measureText(u.s).width; });
    return;
  }
  const [p, q] = SPLIT[b], since = s.lt - b * BEAT + .02, m = 20, tuck = 45, a100 = widthAt100(x, font, p), b100 = widthAt100(x, font, b === 2 ? 'aa' : q);
  const word = b === 2 ? 'you a' : p + q;
  if (strip) { topWord(x, R, font, word, since, who.every(({ f }) => f?.matte) ? 70 : -36); who.forEach(({ f, r }) => f && person(x, R, f, r, zoom)); return; }
  if (single?.matte) {
    const h = onScreen(single, full, zoom), px = Math.min(404 / cap, 100 * (h.hl + tuck - m) / a100, 100 * (R.w - m - h.hr + tuck) / b100);
    if (px * cap > 145) {
      setFont(x, font, px); const wa = x.measureText(p).width, wb = x.measureText(q).width, base = R.h * .486 + px * cap / 2;
      popWord(x, font, p, Math.max(m, (h.hl + tuck - wa) / 2), base, px, since, .06, false);
      popWord(x, font, q, Math.min(R.w - m - wb, Math.max(h.hr - tuck, (h.hr - tuck + R.w - wb) / 2)), base, px, since - (b === 2 ? BEAT / 2 : p.length * .06), .06, false);
      person(x, R, single, full, zoom); return;
    }
  }
  who.forEach(({ f, r }) => f && person(x, R, f, r, zoom));
  const chin = Math.max(...who.map(({ f, r }) => f ? onScreen(f, r, zoom).b : 0));
  lowWord(x, R, font, word, since, !single?.matte, Math.min(R.h - 200, chin - 50));
}

/** 四條橫帶左右交錯滑入，前緣帶一塊酒紅。draw 畫的是下一個畫面 */
function slideBars(x: Ctx, R: Ratio, a: number, draw: (n: Ctx) => void) {
  const c = layers(R).next, n = c.getContext('2d')!, h = R.h / 4, tip = 90;
  n.setTransform(SCALE, 0, 0, SCALE, 0, 0); n.globalAlpha = 1; draw(n);
  for (let j = 0; j < 4; j++) {
    const p = out((a - j * .02) / .13), o = (1 - p) * (R.w + tip), dir = j % 2 ? 1 : -1; if (p <= 0) continue;
    x.fillStyle = WINE; x.fillRect(dir * o - (dir > 0 ? tip : 0), j * h, R.w + tip, h);
    x.drawImage(c, 0, j * h * SCALE, c.width, h * SCALE, dir * o, j * h, R.w, h);
  }
}

export function drawBars(x: Ctx, t: number, frames: Frame[], o: DrawOpts) {
  const R = o.ratio, font = o.font, st = o.stage!, list = timelineOf(o.shots), now = Math.min(LAST, Math.floor(t / LINE_SECONDS));
  let i = 0; list.forEach((s, k) => { if (t >= s.t0 - 1e-6) i = k; });
  if (t >= SING + SLIDE) return ending(x, R, t - SING - SLIDE, font, SLIDE);
  barScene(x, R, font, sceneAt(list, i, t, now, frames, st));
  if (t >= SING) return slideBars(x, R, t - SING, n => drawPaper(n, R, WINE, 3));
  const next = list[i + 1];
  if (next && t >= next.t0 - SLIDE) slideBars(x, R, t - next.t0 + SLIDE, n => barScene(n, R, font, sceneAt(list, i + 1, t, now, frames, st)));
}
