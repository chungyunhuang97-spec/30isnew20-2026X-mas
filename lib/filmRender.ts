import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, canEncodeVideo, getFirstEncodableAudioCodec, type InputVideoTrack, type WrappedCanvas } from 'mediabunny';
import { LINES } from '@/lib/lyrics';
import { analyseSinging, commonKey, evenOut, melodyOf, retune, warpOf, type Sung } from '@/lib/tune';
import { FilmGL } from '@/lib/filmgl';
import { lookOf } from '@/lib/filmLooks';
import type { Stage } from '@/lib/filmShapes';
import { SLIDE, type Around } from '@/lib/filmFull';
import { BEAT, CUTS, DEFAULT_FACE, FPS, LINE_SECONDS, LAST_NOTE, RATIOS, REST, SCALE, SING, TOTAL, analyse, drawFilm, fontOf, lineAt, lineLen, loadFilmFonts, planCut, ratioOf, voiceLevel, type CutId, type Face, type Frame, type Img, type Shot } from '@/lib/filmEdit';

/**
 * 合唱成片輸出：不用即時播放錄畫面，直接逐格解碼、畫、編碼，所以比影片長度快，也不會掉格。
 * 一次解碼同時剪出全部版型。下載過的素材和剪好的版本存在這台電腦的瀏覽器裡，
 * 當天補上最後一句時只需要下載那一支。
 */
export type FilmClip = { line_no: number; url: string; name: string; offset?: number };
export type Draft = { cut: CutId; ratio: string; url: string; blob: Blob; key: string; at: number };

const CACHE = 'xmas-film-v1';
/** 簽名網址每次都不同，路徑才是固定的 */
const pathOf = (url: string) => new URL(url).pathname;
/** 剪法有改就加一，之前剪好的版本會提示重剪 */
const EDIT = 'v8';
/** 素材、這個版型的字體、比例、剪法有任何一個變了，剪好的版本就算舊的 */
export const filmKey = (clips: FilmClip[], font: string, ratio: string) => [EDIT, font, ratio, ...clips.map(c => `${c.line_no}:${c.name}:${pathOf(c.url)}`).sort()].join('|');

/** 瀏覽器儲存空間滿了或被擋時照樣能剪，只是下次要重新下載 */
const openCache = () => caches.open(CACHE).catch(() => null);

async function fetchClip(url: string): Promise<Blob> {
  const c = await openCache(), k = `/film-clip${pathOf(url)}`;
  const hit = await c?.match(k); if (hit) return hit.blob();
  const r = await fetch(url); if (!r.ok) throw new Error('有一支影片下載失敗，請重新整理再試');
  const b = await r.blob();
  await c?.put(k, new Response(b)).catch(() => { });
  return b;
}

const draftUrl = (cut: CutId, ratio: string) => `/film-draft/${ratio}/${cut}`;
export async function loadDrafts(): Promise<Draft[]> {
  const c = await openCache(); if (!c) return [];
  CUTS.forEach(({ id }) => c.delete(`/film-draft/${id}`)); // 以前每個版型只留一種比例的舊檔
  const all = await Promise.all(CUTS.flatMap(({ id }) => RATIOS.map(async ({ id: ratio }) => {
    const r = await c.match(draftUrl(id, ratio)); if (!r) return null;
    const blob = await r.blob();
    return { cut: id, ratio, blob, url: URL.createObjectURL(blob), key: decodeURIComponent(r.headers.get('x-key') || ''), at: Number(r.headers.get('x-at')) };
  })));
  return all.filter(d => d !== null);
}

type Detector = { detect: (img: HTMLCanvasElement | OffscreenCanvas) => { detections: { boundingBox?: { originX: number; originY: number; width: number; height: number } }[] } };
let detectorP: Promise<Detector | null> | null = null;
/** 人臉偵測（MediaPipe，模型與 wasm 都放在自己網站上），載不到就回 null，改用預設位置 */
function getDetector() {
  if (!detectorP) detectorP = (async () => {
    try {
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const fs = await FilesetResolver.forVisionTasks('/mediapipe');
      return await FaceDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: '/models/face.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: .45 }) as unknown as Detector;
    } catch (e) { console.warn('face detector', e); return null; }
  })();
  return detectorP;
}

type Box = { l: number; r: number; t: number; b: number };
const join = (p: Box, q: Box): Box => ({ l: Math.min(p.l, q.l), r: Math.max(p.r, q.r), t: Math.min(p.t, q.t), b: Math.max(p.b, q.b) });
function toFace(q: Box): Face {
  const l = Math.max(0, q.l), r = Math.min(1, q.r), t = Math.max(0, q.t), b = Math.min(1, q.b);
  return { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
}
/**
 * 在開口後 0.4、1.4、2.4 秒各取一格找臉，取聯集，人在 3 秒內晃動也不會被切到。
 * 有人會兩個人一起錄，所以跟最大的臉差不多大、至少出現兩格的都算同框的人；背景的小臉不算
 */
async function findFace(det: Detector | null, track: InputVideoTrack, start: number, everyone: boolean): Promise<Face> {
  if (!det) return DEFAULT_FACE;
  const people: { box: Box; hits: number; size: number }[] = [];
  for await (const f of new CanvasSink(track, { width: 480 }).canvasesAtTimestamps([.4, 1.4, 2.4].map(d => start + d))) {
    if (!f) continue;
    const { width: w, height: h } = f.canvas, used = new Set<typeof people[number]>();
    for (const { boundingBox: bb } of det.detect(f.canvas).detections) {
      if (!bb) continue;
      // 偵測框只到額頭，往上補頭髮、往下補下巴
      const box: Box = { l: bb.originX / w - .03, r: (bb.originX + bb.width) / w + .03, t: (bb.originY - bb.height * .6) / h, b: (bb.originY + bb.height * 1.1) / h }, mid = (box.l + box.r) / 2;
      const same = people.filter(p => !used.has(p) && mid > p.box.l && mid < p.box.r).sort((p, q) => Math.abs(p.box.l + p.box.r - mid * 2) - Math.abs(q.box.l + q.box.r - mid * 2))[0];
      if (same) { same.box = join(same.box, box); same.hits++; same.size = Math.max(same.size, bb.height); used.add(same); }
      else { const p = { box, hits: 1, size: bb.height }; people.push(p); used.add(p); }
    }
  }
  if (!people.length) return DEFAULT_FACE;
  const big = Math.max(...people.map(p => p.size));
  const seen = people.filter(p => everyone || p.size === big || (p.hits > 1 && p.size > big * .55)).map(p => p.box).sort((p, q) => p.l + p.r - q.l - q.r);
  const face = toFace(seen.reduce(join));
  return seen.length > 1 && !everyone ? { ...face, each: seen.map(toFace) } : face;
}

type Mask = { a: Float32Array; w: number; h: number };
type Segmenter = { segment: (img: Img) => { confidenceMasks?: { width: number; height: number; getAsFloat32Array: () => Float32Array; close: () => void }[] }; close: () => void };
/** 人物去背（MediaPipe）。載不到就回 null，要用去背的版型會改用不需要去背的畫法 */
async function getSegmenter(): Promise<Segmenter | null> {
  try {
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
    return await ImageSegmenter.createFromOptions(await FilesetResolver.forVisionTasks('/mediapipe'), { baseOptions: { modelAssetPath: '/models/person.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true }) as unknown as Segmenter;
  } catch (e) { console.warn('segmenter', e); return null; }
}
/**
 * 去背：人的地方接近 1。模型會分背景、頭髮、皮膚、衣服，不是背景的都算人；再只留跟臉連在一起的那塊，旁邊的椅子、擺飾才不會跟著亮。
 * before 是上一格的結果，混一點進來邊緣才不會抖。太小或太大代表沒抓好，回 null
 */
function maskOf(seg: Segmenter, img: Img, f: Face, before?: Mask | null): Mask | null {
  const all = seg.segment(img).confidenceMasks, m = all?.[0]; if (!m) return null;
  const w = m.width, h = m.height, raw = m.getAsFloat32Array().slice(), a = new Float32Array(raw.length), body = new Uint8Array(raw.length); all.forEach(q => q.close());
  for (let i = 0; i < a.length; i++) a[i] = (1 - raw[i]) * (before ? .7 : 1) + (before ? before.a[i] * .3 : 0);
  const todo = (f.each ?? [f]).map(p => Math.floor(p.cy * h) * w + Math.floor(p.cx * w)); let on = 0;
  while (todo.length) { const i = todo.pop()!; if (body[i] || !(a[i] > .3)) continue; body[i] = 1; on++; if (i % w) todo.push(i - 1); if ((i + 1) % w) todo.push(i + 1); todo.push(i - w, i + w); }
  for (let i = 0; i < a.length; i++) if (!body[i]) a[i] = 0;
  return on > a.length * .06 && on < a.length * .92 ? { a, w, h } : null;
}
/** 遮罩畫成一張圖：lo 到 hi 是邊緣從透明到不透明的範圍 */
function paintMask({ a, w, h }: Mask, lo: number, hi: number): HTMLCanvasElement {
  const img = document.createElement('canvas'); img.width = w; img.height = h;
  const x = img.getContext('2d')!, d = x.createImageData(w, h);
  for (let i = 0; i < a.length; i++) { const j = i * 4; d.data[j] = 124; d.data[j + 1] = 22; d.data[j + 2] = 34; d.data[j + 3] = Math.min(1, Math.max(0, (a[i] - lo) / (hi - lo))) * 255; }
  x.putImageData(d, 0, 0); return img;
}
/** 眼睛高度附近，頭連頭髮的左右邊。好幾個人時從最左邊的人到最右邊的人 */
function headOf(m: Mask, f: Face): [number, number] {
  if (f.each) { const all = f.each.map(p => headOf(m, p)); return [Math.min(...all.map(q => q[0])), Math.max(...all.map(q => q[1]))]; }
  const { a, w, h } = m;
  const y0 = Math.floor((f.cy - f.h * .15) * h), y1 = Math.floor((f.cy + f.h * .2) * h), col = (x: number) => { let s = 0; for (let y = y0; y < y1; y++) s += a[y * w + x]; return s / (y1 - y0); };
  let l = Math.floor(f.cx * w), r = l; while (l > 0 && col(l - 1) > .45) l--; while (r < w - 1 && col(r + 1) > .45) r++;
  return [l / w, (r + 1) / w];
}
/** 「形狀舞台」換句時閃的酒紅剪影，線條抹平順 */
function silhouette(m: Mask): HTMLCanvasElement {
  let a = m.a; const w = m.w;
  for (let pass = 0; pass < 12; pass++) a = a.map((v, i) => (v * 2 + (a[i - 1] ?? v) + (a[i + 1] ?? v) + (a[i - w] ?? v) + (a[i + w] ?? v)) / 6);
  return paintMask({ ...m, a }, .42, .58);
}

type Media = { track: InputVideoTrack; buf: AudioBuffer | null; start: number; shift: number; gain: number; voiced: boolean; face: Face; sung: Sung | null };
/** warp：這句的第幾秒 → 錄音檔的第幾秒，聲音拉拍子時畫面跟著走，嘴型才對得上。voice：修好音的聲音，0 秒就是這句開頭 */
type Src = Media & { name: string; warp: (t: number) => number; voice: AudioBuffer | null };

/** 每支錄音唱歌時的平均音量都調到這裡 */
const LEVEL = .1;

async function loadMedia(c: FilmClip, det: Promise<Detector | null>): Promise<Media> {
  const blob = await fetchClip(c.url);
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error(`${c.name} 第 ${c.line_no} 句的影片這個瀏覽器讀不了，請用電腦版 Chrome`);
  const at = await input.getPrimaryAudioTrack();
  const shift = at ? await at.getFirstTimestamp() : 0; // 聲音檔的 0 秒對到影片的幾秒
  const buf = at ? await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer()).catch(() => null) : null;
  const group = c.line_no === LINES.length;
  const a = buf ? analyse(buf, c.offset || 0, group) : { start: (c.offset || 0) / 1000, rms: .05, voiced: false };
  // 最後一句是現場好幾個人一起唱，沒辦法拆開修音，只把忽大忽小的音量拉平
  if (buf && group && a.voiced) {
    buf.getChannelData(0).set(evenOut(buf.getChannelData(0), buf.sampleRate, a.start, a.start + lineLen(LINES.length - 1), LEVEL)); a.rms = LEVEL;
  }
  const sung = buf && a.voiced && !group ? analyseSinging(buf.getChannelData(0), buf.sampleRate, a.start, melodyOf(LINES[c.line_no - 1].notes), BEAT) : null;
  return { track, buf, shift, sung, start: a.start, voiced: a.voiced, gain: Math.min(6, Math.max(.4, LEVEL / Math.max(a.rms, 1e-4))), face: await findFace(await det, track, a.start + shift, group) };
}

/** 大合唱開唱得晚，錄影會比歌詞先結束。不夠的長度在最後一個字放慢補滿，畫面才不會停住；前面的字照原速，嘴型才對得上 */
function groupWarp(m: Media, len: number): (t: number) => number {
  const room = m.buf ? m.buf.duration - m.start : len;
  if (room >= len || room <= LAST_NOTE) return t => m.start + t;
  const slow = (room - LAST_NOTE) / (len - LAST_NOTE);
  return t => m.start + (t < LAST_NOTE ? t : LAST_NOTE + (t - LAST_NOTE) * slow);
}

/**
 * 每一句用哪些素材。前三句歌詞相同，沒交某一句的人借自己別天的那支，移到這句的旋律上，
 * 所以每個人每句都在、出現次數才會一樣。之後補交了就自動換成真的那支
 */
async function prepare(clips: FilmClip[]): Promise<Src[][]> {
  const det = getDetector();
  const media = new Map(await Promise.all(clips.map(async c => [c, await loadMedia(c, det)] as const)));
  const sung = Array.from(media.values(), m => m.sung).filter(s => s !== null), key = sung.length ? commonKey(sung) : 0;
  const names = Array.from(new Set(clips.map(c => c.name)));
  return LINES.map((l, li) => {
    const near = (c: FilmClip) => Math.abs(c.line_no - 1 - li), same = clips.filter(c => LINES[c.line_no - 1].text === l.text);
    const list = names.map(name => same.filter(c => c.name === name).sort((p, q) => near(p) - near(q))[0]).filter(c => !!c);
    const heard = list.some(c => media.get(c)!.voiced);
    return list.map<Src>(c => {
      const m = media.get(c)!, borrowed = c.line_no !== li + 1;
      // 沒唱出聲音的、借來卻聽不出旋律沒辦法移調的，只用畫面
      if (!m.sung) return { ...m, name: c.name, warp: li === LINES.length - 1 ? groupWarp(m, lineLen(li)) : t => m.start + t, voice: null, buf: borrowed || (heard && !m.voiced) ? null : m.buf };
      const warp = warpOf(m.sung, BEAT, REST), pcm = retune(m.sung, key, warp, lineLen(li) + .7, melodyOf(l.notes), BEAT);
      const voice = new AudioBuffer({ length: pcm.length, sampleRate: m.sung.sr }); voice.getChannelData(0).set(pcm);
      return { ...m, name: c.name, warp, voice };
    });
  });
}

/** 純人聲：用修好音的聲音，拉平音量、輕壓縮、一點點空間感 */
async function mixAudio(lines: Src[][], cut: CutId, shots: Shot[][]): Promise<AudioBuffer> {
  const a = new OfflineAudioContext(2, Math.round(TOTAL * 48000), 48000);
  const len = Math.floor(48000 * 1.6), ir = a.createBuffer(2, len, 48000), conv = a.createConvolver();
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
  conv.buffer = ir;
  const comp = a.createDynamicsCompressor(), dry = a.createGain(), wet = a.createGain(), out = a.createGain();
  comp.threshold.value = -22; comp.knee.value = 10; comp.ratio.value = 3.5; comp.attack.value = .006; comp.release.value = .22;
  wet.gain.value = .13; out.gain.value = .95;
  // 大合唱多一點空間感，字中間被手機壓掉的小洞用殘響接起來
  const hall = a.createGain(); hall.gain.value = 2; hall.connect(conv);
  dry.connect(comp); dry.connect(conv); conv.connect(wet).connect(comp); comp.connect(out).connect(a.destination);
  lines.forEach((srcs, li) => {
    const at = lineAt(li), len = lineLen(li), n = srcs.filter(s => s.buf).length;
    srcs.forEach((s, idx) => {
      if (!s.buf) return;
      const src = a.createBufferSource(), g = a.createGain(), base = s.gain / Math.sqrt(n);
      src.buffer = s.voice ?? s.buf; g.gain.value = 0;
      shots[li].forEach(sh => g.gain.setTargetAtTime(base * voiceLevel(cut, sh, idx, srcs.length), Math.max(0, at + sh.t0 - .02), .025));
      // 句尾留一點尾音再收，句與句之間不會斷得太硬
      const last = li === LINES.length - 1, tail = last ? .5 : REST;
      // 大合唱的錄音比這句短時，在錄音結束前先收，才不會「啪」一聲斷掉
      const short = last && s.buf.duration - s.start < len;
      g.gain.setTargetAtTime(0, short ? at + s.buf.duration - s.start - .22 : at + len - (last ? .06 : REST), short ? .06 : tail / 3);
      if (last) g.connect(hall);
      src.connect(g).connect(dry); src.start(at, s.voice ? 0 : s.start, len + tail + .1);
    });
  });
  return a.startRendering();
}

async function newOutput(canvas: HTMLCanvasElement, bitrate: number) {
  const cfg = { width: canvas.width, height: canvas.height, bitrate };
  if (typeof VideoEncoder === 'undefined' || !(await canEncodeVideo('avc', cfg))) throw new Error('這個瀏覽器不能輸出影片，請用電腦版 Chrome 開後台');
  const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: FPS });
  return { output, video, done: async () => { await output.finalize(); return new Blob([target.buffer!], { type: 'video/mp4' }); } };
}

export class Cancelled extends Error { }

export type Job = { cut: CutId; font: string; ratio: string };
/** 找臉、修音只跟素材有關，換字體重剪時直接沿用 */
let ready: { key: string; lines: Promise<Src[][]> } | null = null;
function prepared(clips: FilmClip[]) {
  const key = filmKey(clips, '', '');
  if (ready?.key !== key) { const lines = prepare(clips); ready = { key, lines }; lines.catch(() => { if (ready?.lines === lines) ready = null; }); }
  return ready.lines;
}
/** 同時輸出太多支會吃光記憶體，一批最多幾支。同一個版型的橫直排在一起，去背只要算一次。要去背的比較久，排最後，其他的先看得到 */
const BATCH = 8;

/** 剪出 list 裡的版型（不調色），剪好一批就存進瀏覽器並交給 onDone。onProgress 給 0 到 1 */
export async function renderDrafts(clips: FilmClip[], list: Job[], onProgress: (p: number) => void, cancelled: () => boolean, onDone: (made: Draft[]) => void) {
  await Promise.all(list.map(c => loadFilmFonts(fontOf(c.font))));
  const lines = await prepared(clips), cutOut = (c: Job) => c.cut === 'bars' || c.cut === 'shape' ? 1 : 0, rank = (c: Job) => cutOut(c) * 100 + CUTS.findIndex(q => q.id === c.cut), order = [...list].sort((p, q) => rank(p) - rank(q));
  for (let i = 0; i < order.length; i += BATCH) {
    const some = order.slice(i, i + BATCH);
    onDone(await renderBatch(clips, lines, some, p => onProgress((i + p * some.length) / order.length), cancelled));
  }
}

/** 只剪一支，不動後台暫存的版本（朋友在手機上選字體用） */
export async function renderOne(clips: FilmClip[], job: Job): Promise<Blob> {
  await loadFilmFonts(fontOf(job.font));
  const [d] = await renderBatch(clips, await prepared(clips), [job], () => { }, () => false, false);
  URL.revokeObjectURL(d.url);
  return d.blob;
}

async function renderBatch(clips: FilmClip[], lines: Src[][], cuts: Job[], onProgress: (p: number) => void, cancelled: () => boolean, keep = true): Promise<Draft[]> {
  const codec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }); // iPhone 要 aac，opus 只是備援
  if (!codec) throw new Error('這個瀏覽器不能輸出聲音，請用電腦版 Chrome 開後台');
  // 換句時會先露出下一句，所以每句第一格先解出來
  const shapes = cuts.some(c => c.cut === 'shape'), seg = shapes || cuts.some(c => c.cut === 'bars') ? await getSegmenter() : null, firstMask = new Map<Src, Mask | null>();
  const first = await Promise.all(lines.map((l, li) => li ? Promise.all(l.map(async (s): Promise<Frame> => {
    const f = await new CanvasSink(s.track, { width: Math.min(1440, await s.track.getDisplayWidth()) }).getCanvas(Math.max(0, s.warp(0) + s.shift));
    return f && { img: f.canvas, face: s.face };
  })) : []));
  const barShots = cuts.filter(c => c.cut === 'bars').map(c => planCut('bars', lines, ratioOf(c.ratio))), heads = new Map<Media['track'], [number, number]>();
  if (seg) for (const [li, srcs] of lines.entries()) if (li < LINES.length - 1) for (const [k, s] of srcs.entries()) {
    const f = li ? first[li][k] : null; if (!f) continue;
    const m = maskOf(seg, f.img, s.face); firstMask.set(s, m);
    if (m) { f.matte = paintMask(m, .45, .8); f.head = headOf(m, s.face); heads.set(s.track, f.head); }
  }
  const stage: Stage & Around = {
    faces: lines.map(l => l.map(s => s.face)), first, prev: [],
    sil: lines.map(l => l.map(s => { const m = shapes ? firstMask.get(s) : null; return m ? { img: silhouette(m), face: s.face } : null; })),
  };
  const jobs = await Promise.all(cuts.map(async ({ cut: id, font: fontId, ratio: ratioId }) => {
    const font = fontOf(fontId), ratio = ratioOf(ratioId), canvas = document.createElement('canvas'); canvas.width = ratio.w * SCALE; canvas.height = ratio.h * SCALE;
    const x = canvas.getContext('2d', { alpha: false })!, shots = planCut(id, lines, ratio);
    const o = await newOutput(canvas, 16_000_000), audio = new AudioBufferSource({ codec, bitrate: 192_000 });
    o.output.addAudioTrack(audio); await o.output.start();
    await audio.add(await mixAudio(lines, id, shots)); audio.close();
    return { ...o, id, fontId, font, ratio, x, shots };
  }));
  const frames = Math.round(TOTAL * FPS), starts = LINES.map((_, li) => Math.round(lineAt(li) * FPS));
  let iters: AsyncGenerator<WrappedCanvas | null>[] = [], srcs: Src[] = [], now: Frame[] = [], masks: (Mask | null)[] = [];
  try {
    for (let i = 0; i < frames; i++) {
      if (cancelled()) throw new Cancelled();
      const t = i / FPS;
      if (starts.includes(i)) {
        await Promise.all(iters.map(g => g.return(undefined)));
        const li = starts.indexOf(i);
        stage.prev = now.map(f => { // 解碼的畫布會重複使用，要留的先複製
          if (!f) return null;
          const img = document.createElement('canvas'); img.width = f.img.width; img.height = f.img.height; img.getContext('2d')!.drawImage(f.img, 0, 0);
          return { ...f, img };
        });
        masks = [];
        srcs = lines[li]; now = srcs.map(() => null);
        iters = await Promise.all(srcs.map(async s => new CanvasSink(s.track, { width: Math.min(1440, await s.track.getDisplayWidth()), poolSize: 2 })
          .canvasesAtTimestamps(Array.from({ length: Math.round(lineLen(li) * FPS) }, (_, k) => Math.max(0, s.warp(k / FPS) + s.shift)))));
      }
      if (t < SING) await Promise.all(iters.map(async (g, k) => { const f = (await g.next()).value; if (f) now[k] = { img: f.canvas, face: srcs[k].face }; }));
      const li = Math.floor(t / LINE_SECONDS);
      if (seg && barShots.length && t < SING && li < LINES.length - 1) { // 只幫「大字橫條」現在看得到的人去背
        const lt = t - lineAt(li), seen = new Set(barShots.flatMap(b => b[li]).filter(s => lt >= s.t0 - SLIDE && lt < s.t1).flatMap(s => s.who));
        // 去背最花時間：特寫每兩格算一次，全員時每個人很小，每四格輪流算
        const every = seen.size > 2 ? 4 : 2;
        now.forEach((f, k) => {
          const m = f && seen.has(k) ? (masks[k] && (i + k) % every ? masks[k] : maskOf(seg, f.img, f.face, masks[k])) : null; masks[k] = m;
          if (f && m) { if (!heads.has(srcs[k].track)) heads.set(srcs[k].track, headOf(m, f.face)); f.matte = paintMask(m, .45, .8); f.head = heads.get(srcs[k].track); }
        });
      }
      await Promise.all(jobs.map(j => { drawFilm(j.x, t, now, { cut: j.id, ratio: j.ratio, font: j.font, shots: j.shots, stage }); return j.video.add(t, 1 / FPS); }));
      if (i % 6 === 0) onProgress(i / frames);
    }
  } catch (e) { await Promise.all(jobs.map(j => j.output.cancel().catch(() => { }))); throw e; }
  finally { seg?.close(); await Promise.all(iters.map(g => g.return(undefined))); }
  const at = Date.now(), c = await openCache();
  return Promise.all(jobs.map(async j => {
    const blob = await j.done(), key = filmKey(clips, j.fontId, j.ratio.id);
    if (keep) await c?.put(draftUrl(j.id, j.ratio.id), new Response(blob, { headers: { 'Content-Type': 'video/mp4', 'x-key': encodeURIComponent(key), 'x-at': String(at) } })).catch(() => { });
    return { cut: j.id, ratio: j.ratio.id, blob, url: URL.createObjectURL(blob), key, at };
  }));
}

/** 把選定的版本套上濾鏡，輸出成大家看到的那支。聲音原封不動搬過去 */
export async function gradeFilm(raw: Blob, lookId: string, onProgress: (p: number) => void, bitrate = 10_000_000): Promise<Blob> {
  const input = new Input({ source: new BlobSource(raw), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack(), sound = await input.getPrimaryAudioTrack(); if (!track || !sound) throw new Error('剪好的版本讀不到，請重新剪');
  const canvas = document.createElement('canvas'); canvas.width = await track.getDisplayWidth(); canvas.height = await track.getDisplayHeight();
  const gl = FilmGL.create(canvas); if (!gl) throw new Error('這個瀏覽器不能套濾鏡，請用電腦版 Chrome');
  applyLook(gl, lookId);
  const o = await newOutput(canvas, bitrate), codec = await sound.getCodec(), audio = new EncodedAudioPacketSource(codec!);
  o.output.addAudioTrack(audio); await o.output.start();
  const decoderConfig = await sound.getDecoderConfig() ?? undefined;
  for await (const p of new EncodedPacketSink(sound).packets()) await audio.add(p, { decoderConfig });
  audio.close();
  for await (const f of new CanvasSink(track, { poolSize: 2 }).canvases()) {
    gl.render(f.canvas as HTMLCanvasElement, false);
    await o.video.add(f.timestamp, f.duration);
    onProgress(f.timestamp / TOTAL);
  }
  return o.done();
}

/** 濾鏡參數。預覽和輸出用同一組 */
export function applyLook(g: FilmGL, id: string) {
  const l = lookOf(id), lut = l.lut();
  if (lut) g.setLut(lut);
  g.smooth = 0; g.sharp = l.sharp; g.lutAmount = lut ? l.amount : 0; g.film = l.film; g.grain = l.film;
}
