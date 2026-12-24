import { LINES } from '@/lib/lyrics';
import type { Around } from '@/lib/filmFull';
import { BEAT, LINE_SECONDS, REST, SCALE, SING, TOTAL, drawAnchors, drawPaper, ff, lineAt, notesAt, type Ctx, type DrawOpts, type Face, type FilmFont, type Frame, type Img, type Ratio, type Rect, type Shot } from '@/lib/filmEdit';

/**
 * 形狀舞台：奶油白底，每個人住在一個形狀裡，唱到的人從自己的位置長大成主角。
 * 換人是「色塊先到、畫面後到」，換句時下一位主唱先閃剪影。主色酒紅，橙橘、肉桂、蔓越莓只當點綴（熱紅酒）
 */
const CREAM = '#FBF3E4', WINE = '#7C1622', ORANGE = '#E07B39', CINNAMON = '#A9683C', CRANBERRY = '#B4233A';
const ACCENTS = [ORANGE, CRANBERRY, CINNAMON];
const LAST = LINES.length - 1;
/** 色塊、剪影先閃的秒數，長大花的秒數 */
const FLASH = .1, GROW = .2;
/** 唱完後六個形狀一起停一拍，再接 Merry X'mas */
const CURTAIN = .9;

/** 整支片子開剪前就要知道的東西 */
export type Stage = {
  /** 每句每個人的臉在哪，用來分配形狀 */
  faces: Face[][];
  /** 每句每個人的剪影，去背失敗是 null，改閃純色形狀 */
  sil: ({ img: Img; face: Face } | null)[][];
};

type Pt = { x: number; y: number; s: number };
/** w、h 是形狀在 1x1 方框裡的大小，fw、fh 是臉可以佔的大小。順序是從最裝得下臉的排到最裝不下的 */
type Shape = { w: number; h: number; fw: number; fh: number; spin: boolean; path: (x: Ctx, s: number) => void };
const box = (w: number, h: number, r: number | number[]) => (x: Ctx, s: number) => { x.roundRect(-w * s / 2, -h * s / 2, w * s, h * s, typeof r === 'number' ? r * s : r.map(v => v * s)); };
const radial = (r: (a: number) => number) => (x: Ctx, s: number) => {
  for (let i = 0; i < 240; i++) { const a = i / 240 * Math.PI * 2 - Math.PI / 2, q = r(a + Math.PI / 2) * s; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  x.closePath();
};
export const SHAPES: Shape[] = [
  { w: .92, h: .92, fw: .84, fh: .9, spin: false, path: box(.92, .92, .2) }, // 圓角方
  { w: .84, h: 1, fw: .74, fh: .9, spin: false, path: box(.84, 1, [.42, .42, .08, .08]) }, // 拱門
  { w: .76, h: 1, fw: .68, fh: .92, spin: false, path: box(.76, 1, .38) }, // 膠囊，肉桂棒
  { w: 1, h: 1, fw: .78, fh: .9, spin: true, path: box(1, 1, .5) }, // 圓，橙片
  { w: 1, h: 1, fw: .74, fh: .84, spin: true, path: radial(a => .41 + .09 * Math.abs(Math.cos(a * 3))) }, // 六瓣花
  { w: 1, h: 1, fw: .74, fh: .84, spin: true, path: radial(a => .5 - .085 * Math.abs(Math.sin(a * 4)) ** .8) }, // 八角
];

/** 超過一點再回來，形狀的彈性都用這個 */
const back = (p: number) => { const q = Math.min(1, Math.max(0, p)) - 1; return 1 + 2.4 * q ** 3 + 1.4 * q ** 2; };
/** 每拍彈一下，回到 0 */
const bump = (lt: number) => Math.exp(-(lt % BEAT) * 12);

/** 兩個人同框、臉佔畫面比較大的人給裝得下的形狀。人比形狀多時平均重複 */
function shapesFor(faces: Face[]): Shape[] {
  const rank = faces.map((f, i) => ({ i, a: f.each ? 2 : Math.max(f.w, f.h) })).sort((p, q) => q.a - p.a), out: Shape[] = [];
  rank.forEach(({ i }, k) => { out[i] = SHAPES[faces.length > SHAPES.length ? Math.floor(k * SHAPES.length / faces.length) : k]; });
  return out;
}

/** 蜂巢式排列：上下排錯開，像 3-3、2-3-2，挑能放最大的排法 */
export function pack(n: number, [ax, ay, aw, ah]: Rect): Pt[] {
  if (!n) return [];
  let best = { s: 0, rows: [n], dx: 0, dy: 0 };
  for (let r = 1; r <= n; r++) for (const first of [0, 1]) {
    const alt = Array.from({ length: r }, (_, i) => (i + first) % 2), k = (n - alt.reduce((a, b) => a + b, 0)) / r;
    const even = n % r === 0, rows = even ? alt.map(() => n / r) : alt.map(v => v + k);
    if (!even && (k < 1 || k % 1)) continue;
    const units = Math.max(...rows) - 1 + (even && r > 1 ? .5 : 0);
    for (let s = 20; s <= Math.min(aw, ah); s += 2) {
      const dx = units ? (aw - s) / units : s, dy = r > 1 ? (ah - s) / (r - 1) : s;
      if (s > dx || s > 2 * dy || (r > 1 && s > Math.hypot(dx / 2, dy))) break;
      if (s > best.s) best = { s, rows, dx: Math.min(dx, Math.max(s * 1.45, 2 * Math.sqrt(Math.max(0, s * s - dy * dy)))), dy };
    }
  }
  const { s, rows, dx, dy } = best, even = rows.length > 1 && rows[0] === rows[1], top = ay + (ah - s - dy * (rows.length - 1)) / 2;
  return rows.flatMap((k, row) => Array.from({ length: k }, (_, c): Pt => ({ x: ax + aw / 2 + (c - (k - 1) / 2) * dx + (even ? (row % 2 ? dx / 4 : -dx / 4) : 0), y: top + s / 2 + row * dy, s })));
}

type Layout = { hero: Rect; homes: Rect[]; all: Rect; text: Rect };
/** 每句換一組排列：主角在右、中、左。歌詞整句都在同一個位置，不跟著跳 */
function layoutOf(R: Ratio, li: number): Layout {
  if (R.h > R.w) {
    if (li === 1) return { text: [40, 110, 640, 210], hero: [90, 610, 540, 560], homes: [[36, 340, 648, 250]], all: [36, 350, 648, 860] };
    if (li === 2) return { text: [40, 1010, 640, 210], hero: [90, 100, 540, 560], homes: [[36, 690, 648, 290]], all: [36, 110, 648, 870] };
    return { text: [40, 1010, 640, 210], hero: [90, 420, 540, 560], homes: [[36, 110, 648, 290]], all: [36, 110, 648, 870] };
  }
  if (li === 1) return { text: [60, 66, 1160, 96], hero: [390, 180, 500, 510], homes: [[36, 190, 350, 490], [894, 190, 350, 490]], all: [40, 190, 1200, 496] };
  const top = 62, h = 512, text: Rect = [60, 590, 1160, 96];
  return li === 2 ? { text, hero: [40, top, 540, h], homes: [[610, top, 630, h]], all: [40, top, 1200, h] }
    : { text, hero: [700, top, 540, h], homes: [[40, top, 630, h]], all: [40, top, 1200, h] };
}

/** 每個人的家。兩塊區域時依大小分人，兩邊用一樣大的形狀 */
function homesOf(n: number, areas: Rect[]): Pt[] {
  if (areas.length === 1) return pack(n, areas[0]);
  const [a, b] = areas, first = Math.min(n, Math.max(1, Math.round(n * a[2] * a[3] / (a[2] * a[3] + b[2] * b[3])))), p = [...pack(first, a), ...pack(n - first, b)];
  const s = Math.min(...p.map(q => q.s)); return p.map(q => ({ ...q, s }));
}

/** 這個鏡頭每個人該在哪：主角進大位置，其他人在家，全員時排成一片 */
function spots(n: number, L: Layout, sh: Shot): Pt[] {
  if (sh.who.length >= n && n > 1) return pack(n, L.all);
  const homes = homesOf(n, L.homes), big = pack(sh.who.length, L.hero);
  sh.who.forEach((p, k) => { homes[p] = big[k]; });
  return homes;
}

/** 影片填滿形狀，臉放進形狀裝得下的範圍。每個人的臉放到差不多大 */
function fillFace(x: Ctx, img: Img, f: Face, shape: Shape, s: number) {
  const vw = img.width, vh = img.height; if (!vw || !vh) return;
  const dw = shape.w * s * 1.07, dh = shape.h * s * 1.07, a = dw / dh, full = Math.min(vw, vh * a);
  const cw = Math.min(full, Math.max(full / 1.7, f.w * vw * dw / (shape.fw * s), f.h * vh * a * dh / (shape.fh * s))), ch = cw / a;
  const sx = Math.min(vw - cw, Math.max(0, f.cx * vw - cw / 2)), sy = Math.min(vh - ch, Math.max(0, f.cy * vh - ch / 2));
  x.drawImage(img, sx, sy, cw, ch, -dw / 2, -dh / 2, dw, dh);
}

type Paint = { frame?: Frame; fill?: string; ring?: string; angle?: number };
/** 一個形狀：外面一圈細框，中間是影片或純色 */
function drawShape(x: Ctx, shape: Shape, p: Pt, o: Paint) {
  const s = p.s * .9; if (s < 2) return;
  x.save(); x.translate(p.x, p.y); x.rotate(o.angle || 0);
  if (o.ring) { x.beginPath(); shape.path(x, s * 1.02 + 12); x.strokeStyle = o.ring; x.lineWidth = 2.5; x.lineJoin = 'round'; x.stroke(); }
  x.beginPath(); shape.path(x, s);
  if (o.fill) { x.fillStyle = o.fill; x.fill(); }
  if (o.frame) { x.clip(); x.rotate(-(o.angle || 0)); fillFace(x, o.frame.img, o.frame.face, shape, s); }
  x.restore();
}

/** 圓的、花的慢慢轉，方的跟著拍子左右歪一點。影片永遠是正的 */
const tilt = (shape: Shape, i: number, t: number) => shape.spin ? t * .35 + i : (Math.floor(t / BEAT + i) % 2 ? 1 : -1) * .035 * back((t % BEAT) / .2);

function star(x: Ctx, cx: number, cy: number, r: number, color: string, rot: number) {
  x.save(); x.translate(cx, cy); x.rotate(rot); x.beginPath();
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); x.quadraticCurveTo(0, 0, Math.cos(a + Math.PI / 2) * r, Math.sin(a + Math.PI / 2) * r); }
  x.fillStyle = color; x.fill(); x.restore();
}
/** 主角旁邊的手繪線條和小星星，每換一個人換一邊，跟著彈出來 */
function doodles(x: Ctx, p: Pt, seed: number, grow: number) {
  const side = seed % 2 ? 1 : -1, r = p.s / 2, a0 = -Math.PI / 2 + side * .8;
  x.save(); x.strokeStyle = WINE; x.lineWidth = 5; x.lineCap = 'round';
  [-.2, 0, .2].forEach((d, i) => { // 三撇手畫的放射線，長短不一、微微彎
    const a = a0 + d, from = r + 14, to = from + (i === 1 ? 40 : 27) * grow, c = Math.cos(a), s = Math.sin(a), bend = (i - 1) * 3 + 2;
    x.beginPath(); x.moveTo(p.x + c * from, p.y + s * from); x.quadraticCurveTo(p.x + c * (from + to) / 2 - s * bend, p.y + s * (from + to) / 2 + c * bend, p.x + c * to, p.y + s * to); x.stroke();
  });
  const at = (a: number, d: number) => [p.x + Math.cos(a) * (r + d), p.y + Math.sin(a) * (r + d)] as const;
  star(x, ...at(Math.PI / 2 + side * .85, 22), 24 * grow, ACCENTS[seed % 3], seed * .3);
  star(x, ...at(Math.PI / 2 + side * .62, 34), 12 * grow, ACCENTS[(seed + 1) % 3], seed * .5);
  star(x, ...at(-Math.PI / 2 - side * .8, 20), 17 * grow, ACCENTS[(seed + 2) % 3], -seed * .3);
  x.restore();
}

/** 歌詞唱到才出現，字母一個接一個彈進來、閃橙色再變酒紅；唱過的字退成肉桂色 */
function lyric(x: Ctx, R: Ratio, font: FilmFont, li: number, lt: number, [bx, by, bw, bh]: Rect) {
  const words = LINES[li].words, tl = notesAt(li), cut = R.h > R.w ? (words.length === 6 ? 4 : 3) : words.length;
  const rows = [words.slice(0, cut), words.slice(cut)].filter(r => r.length);
  const cur = tl.reduce((b, n) => lt >= n.start - .02 ? n.word : b, 0);
  x.save(); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
  x.font = ff(font, 100); const widest = Math.max(...rows.map(r => x.measureText(r.join(' ')).width));
  const px = Math.min(100 * bw / widest, bh / rows.length / 1.02); x.font = ff(font, px); x.lineWidth = px * .028;
  let w = 0;
  rows.forEach((row, ri) => {
    const text = row.join(' '), left = bx + (bw - x.measureText(text).width) / 2, y = by + bh * (ri + .5) / rows.length + px * .33;
    let from = 0;
    row.forEach(word => {
      const i = w++, since = lt - tl.find(n => n.word === i)!.start + .02;
      if (since >= 0) Array.from(word).forEach((ch, c) => {
        const d = since - c * .022; if (d < 0) return;
        const pop = back(d / .16), px0 = left + x.measureText(text.slice(0, from + c)).width;
        x.fillStyle = x.strokeStyle = i < cur ? CINNAMON : d < .09 ? ORANGE : WINE;
        x.save(); x.translate(px0, y + (1 - pop) * px * .3); x.fillText(ch, 0, 0); x.strokeText(ch, 0, 0); x.restore();
      });
      from += word.length + 1;
    });
  });
  x.restore();
}

/** 沒有影片時（第四句還沒錄），六個形狀當配角，歌詞放中間 */
function card(x: Ctx, R: Ratio, font: FilmFont, li: number, lt: number, t: number) {
  const tall = R.h > R.w, W = R.w;
  const rows: Rect[] = tall ? [[60, 130, W - 120, 300], [60, 850, W - 120, 300]] : [[120, 76, W - 240, 170], [120, 480, W - 240, 170]];
  rows.flatMap((r, k) => pack(3, r).map((p, i) => ({ p, i: k * 3 + i }))).forEach(({ p, i }) => {
    const b = back((lt - i * .05) / .25), on = Math.floor(lt / BEAT) % 6 === i ? 1 + .16 * bump(lt) : 1;
    drawShape(x, SHAPES[i], { ...p, s: p.s * .92 * b * on }, { fill: [WINE, ...ACCENTS][i % 4], ring: WINE, angle: tilt(SHAPES[i], i, t) });
  });
  lyric(x, R, font, li, lt, tall ? [50, 500, W - 100, 280] : [110, 280, W - 220, 160]);
}

/** 現場大合照：不裁切，放進圓角框，四周用小形狀點綴 */
function group(x: Ctx, R: Ratio, L: Layout, f: NonNullable<Frame>, lt: number, t: number) {
  const [ax, ay, aw, ah] = L.all, grow = back(lt / .25), s = Math.min(aw / f.img.width, ah / f.img.height) * .94 * (.9 + .1 * grow), w = f.img.width * s, h = f.img.height * s;
  const cx = ax + aw / 2, cy = ay + ah / 2;
  const deco = Array.from({ length: 6 }, (_, i): Pt => { // 橫的放左右兩側，直的放上下
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2) - 1, free = R.h > R.w ? (ah - h) / 2 : (aw - w) / 2, size = Math.min(150, Math.max(64, free * .62));
    return R.h > R.w ? { x: cx + k * aw * .32, y: cy + side * (h / 2 + Math.max(size * .3, free / 2)), s: size } : { x: cx + side * (w / 2 + Math.max(size * .3, free / 2)), y: cy + k * ah * .33, s: size };
  });
  deco.forEach((p, i) => drawShape(x, SHAPES[i], { ...p, s: p.s * back((lt - i * .04) / .25) * (1 + .1 * bump(lt)) }, { fill: [WINE, ...ACCENTS][i % 4], angle: tilt(SHAPES[i], i, t) }));
  x.save(); x.beginPath(); x.roundRect(cx - w / 2 - 9, cy - h / 2 - 9, w + 18, h + 18, 45); x.fillStyle = CREAM; x.fill(); x.strokeStyle = WINE; x.lineWidth = 2.5; x.stroke();
  x.beginPath(); x.roundRect(cx - w / 2, cy - h / 2, w, h, 36); x.clip(); x.drawImage(f.img, cx - w / 2, cy - h / 2, w, h); x.restore();
}

/** 換句前 0.1 秒：下一組排列先全部是純色，主角的位置閃剪影 */
function preview(x: Ctx, R: Ratio, li: number, sh: Shot, st: Stage, t: number) {
  const n = st.faces[li].length, L = layoutOf(R, li);
  if (li === LAST || !n) return;
  const shapes = shapesFor(st.faces[li]), at = spots(n, L, sh), sil = st.sil[li];
  at.forEach((p, i) => {
    const lead = sh.who.includes(i), own = sil[i], angle = tilt(shapes[i], i, t);
    if (lead && own) drawShape(x, shapes[i], p, { fill: '#F0DDBF', frame: own, ring: WINE, angle });
    else drawShape(x, shapes[i], p, { fill: lead ? WINE : ACCENTS[i % 3], angle });
  });
}

function drawLine(x: Ctx, R: Ratio, font: FilmFont, li: number, lt: number, t: number, frames: Frame[], shots: Shot[], st: Stage) {
  const n = frames.length, L = layoutOf(R, li), k = Math.max(0, shots.findIndex(s => lt < s.t1)), sh = shots[k], d = lt - sh.t0;
  if (!n) return card(x, R, font, li, lt, t);
  if (li === LAST && n === 1) { if (frames[0]) group(x, R, L, frames[0], lt, t); return lyric(x, R, font, li, lt, L.text); }
  const shapes = shapesFor(st.faces[li]), to = spots(n, L, sh), from = k ? spots(n, L, shots[k - 1]) : to, p = back(d / GROW), all = sh.who.length >= n && n > 1;
  const next = shots[k + 1], coming = next && next.who.length < n && lt > sh.t1 - FLASH ? next.who.filter(i => !sh.who.includes(i)) : [];
  const at = to.map((q, i): Pt => ({ x: from[i].x + (q.x - from[i].x) * p, y: from[i].y + (q.y - from[i].y) * p, s: from[i].s + (q.s - from[i].s) * p }));
  const pulse = 1 + .035 * bump(lt), homes = all ? [] : homesOf(n, L.homes);
  // 主角離開後，家裡留一個小色塊
  sh.who.forEach(i => { if (homes[i] && n > 1) drawShape(x, shapes[i], { ...homes[i], s: homes[i].s * .5 * Math.max(0, p) }, { fill: ACCENTS[i % 3], angle: tilt(shapes[i], i, t) }); });
  if (!all) sh.who.forEach((i, s) => doodles(x, at[i], li * 5 + k + s, Math.max(0, p)));
  // 主角最後畫，長大時壓在別人上面
  at.map((_, i) => i).sort((a, b) => Number(sh.who.includes(a)) - Number(sh.who.includes(b))).forEach(i => {
    const angle = tilt(shapes[i], i, t), hero = !all && sh.who.includes(i), q = { ...at[i], s: at[i].s * (hero ? 1 : pulse) };
    if (coming.includes(i)) return drawShape(x, shapes[i], { ...q, s: q.s * (1 + .12 * back((lt - sh.t1 + FLASH) / FLASH)) }, { fill: WINE, angle });
    if (hero) drawShape(x, shapes[i], { x: q.x + 12, y: q.y + 14, s: q.s }, { fill: ACCENTS[(i + li) % 3], angle });
    drawShape(x, shapes[i], q, { fill: '#F0DDBF', frame: frames[i], ring: hero ? undefined : WINE, angle });
  });
  lyric(x, R, font, li, lt, L.text);
}

/** 謝幕：第三句最後一格的大家回到形狀裡，拼成一整版停一拍 */
function curtain(x: Ctx, R: Ratio, et: number, t: number, st: Stage & Around) {
  const li = LAST - 1, m = 40, at = pack(st.prev.length, [m, R.h > R.w ? 110 : 64, R.w - m * 2, R.h > R.w ? R.h - 180 : R.h - 100]), shapes = shapesFor(st.faces[li]);
  at.forEach((p, i) => {
    const d = et + .04 - i * .025, q = { ...p, s: p.s * back(d / .18) }; if (d <= 0) return;
    drawShape(x, shapes[i], q, d < FLASH ? { fill: [WINE, ...ACCENTS][i % 4], angle: tilt(shapes[i], i, t) } : { fill: '#F0DDBF', frame: st.prev[i], ring: WINE, angle: tilt(shapes[i], i, t) });
  });
}

function ending(x: Ctx, R: Ratio, font: FilmFont, et: number, len: number, t: number) {
  const W = R.w, H = R.h, tall = H > W, grow = back(et / .3), out = Math.min(1, (len - et) / .4);
  const pts: [number, number, number][] = tall ? [[130, 250, 190], [560, 200, 230], [370, 400, 130], [160, 1010, 220], [580, 950, 170], [420, 1130, 150]] : [[150, 150, 200], [390, 90, 110], [1130, 160, 220], [120, 560, 150], [900, 640, 110], [1120, 560, 190]];
  x.save(); x.globalAlpha = Math.max(0, out);
  pts.forEach(([px, py, s], i) => drawShape(x, SHAPES[i], { x: px, y: py, s: s * back((et - i * .04) / .3) }, { fill: [WINE, ...ACCENTS][i % 4], angle: tilt(SHAPES[i], i, t) }));
  x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.fillStyle = x.strokeStyle = WINE;
  x.font = ff(font, 132); const px = 132 * Math.min(1, (W - 90) / x.measureText('Merry X’mas').width); x.font = ff(font, px); x.lineWidth = px * .028;
  const y = H / 2 + 14 + (1 - grow) * 30; x.fillText('Merry X’mas', W / 2, y); x.strokeText('Merry X’mas', W / 2, y);
  const en = getComputedStyle(document.documentElement).getPropertyValue('--en').trim() || 'system-ui';
  x.font = `400 26px ${en}`; if ('letterSpacing' in x) (x as unknown as { letterSpacing: string }).letterSpacing = '3px';
  x.fillText('30 is the NEW 20', W / 2, H / 2 + 80);
  x.restore();
}

export function drawStage(x: Ctx, t: number, frames: Frame[], o: DrawOpts) {
  const { ratio: R, font } = o, st = o.stage!, people = st.prev.length, li = Math.min(LAST, Math.floor(t / LINE_SECONDS)), lt = t - lineAt(li);
  drawPaper(x, R, CREAM, Math.floor(t / BEAT));
  if (t >= SING) {
    const et = t - SING, hold = people > 1 ? CURTAIN : 0;
    if (et < hold) curtain(x, R, et, t, st); else ending(x, R, font, et - hold, TOTAL - SING - hold, t);
    return;
  }
  if (li < LAST && lt >= LINE_SECONDS - FLASH && st.faces[li + 1].length && li + 1 < LAST) preview(x, R, li + 1, o.shots[li + 1][0], st, t);
  else drawLine(x, R, font, li, lt, t, frames, o.shots[li], st);
  drawAnchors(x, R, li, WINE, true);
}
