import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, canEncodeVideo, getFirstEncodableAudioCodec, type InputVideoTrack, type WrappedCanvas } from 'mediabunny';
import { LINES } from '@/lib/lyrics';
import { CLIP_SECONDS } from '@/lib/config';
import { analyseSinging, commonBeat, commonKey, melodyOf, retune, warpOf, type Sung } from '@/lib/tune';
import { FilmGL } from '@/lib/filmgl';
import { lookOf } from '@/lib/filmLooks';
import { CUTS, DEFAULT_FACE, FPS, SCALE, SING, TOTAL, analyse, drawFilm, fontOf, lineAt, loadFilmFonts, planCut, ratioOf, voiceLevel, type CutId, type Face, type Shot } from '@/lib/filmEdit';

/**
 * 合唱成片輸出：不用即時播放錄畫面，直接逐格解碼、畫、編碼，所以比影片長度快，也不會掉格。
 * 一次解碼同時剪出全部版型。下載過的素材和剪好的版本存在這台電腦的瀏覽器裡，
 * 當天補上最後一句時只需要下載那一支。
 */
export type FilmClip = { line_no: number; url: string; name: string; offset?: number };
export type Draft = { cut: CutId; url: string; blob: Blob; key: string; at: number };

const CACHE = 'xmas-film-v1';
/** 簽名網址每次都不同，路徑才是固定的 */
const pathOf = (url: string) => new URL(url).pathname;
/** 剪法有改就加一，之前剪好的版本會提示重剪 */
const EDIT = 'v2';
/** 素材、字體、比例、剪法有任何一個變了，剪好的版本就算舊的 */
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

const draftUrl = (cut: CutId) => `/film-draft/${cut}`;
export async function loadDrafts(): Promise<Draft[]> {
  const c = await openCache(); if (!c) return [];
  const all = await Promise.all(CUTS.map(async ({ id }) => {
    const r = await c.match(draftUrl(id)); if (!r) return null;
    const blob = await r.blob();
    return { cut: id, blob, url: URL.createObjectURL(blob), key: decodeURIComponent(r.headers.get('x-key') || ''), at: Number(r.headers.get('x-at')) };
  }));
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

/** 在開口後 0.4、1.4、2.4 秒各取一格找臉，取聯集，人在 3 秒內晃動也不會被切到 */
async function findFace(det: Detector | null, track: InputVideoTrack, start: number, everyone: boolean): Promise<Face> {
  if (!det) return DEFAULT_FACE;
  let l = 1, r = 0, t = 1, b = 0, hit = 0;
  for await (const f of new CanvasSink(track, { width: 480 }).canvasesAtTimestamps([.4, 1.4, 2.4].map(d => start + d))) {
    if (!f) continue;
    const { width: w, height: h } = f.canvas;
    const boxes = det.detect(f.canvas).detections.map(d => d.boundingBox).filter(x => !!x);
    if (!boxes.length) continue;
    boxes.sort((p, q) => q.width * q.height - p.width * p.height);
    // 平常只看最大的那張臉，現場大合照要框住所有人。偵測框只到額頭，往上補頭髮、往下補下巴
    for (const bb of everyone ? boxes : boxes.slice(0, 1)) {
      l = Math.min(l, bb.originX / w - .03); r = Math.max(r, (bb.originX + bb.width) / w + .03);
      t = Math.min(t, (bb.originY - bb.height * .6) / h); b = Math.max(b, (bb.originY + bb.height * 1.1) / h);
    }
    hit++;
  }
  if (!hit) return DEFAULT_FACE;
  l = Math.max(0, l); r = Math.min(1, r); t = Math.max(0, t); b = Math.min(1, b);
  return { cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
}

type Media = { track: InputVideoTrack; buf: AudioBuffer | null; start: number; shift: number; gain: number; voiced: boolean; face: Face; sung: Sung | null };
/** warp：這句的第幾秒 → 錄音檔的第幾秒，聲音拉拍子時畫面跟著走，嘴型才對得上。voice：修好音的聲音，0 秒就是這句開頭 */
type Src = Media & { name: string; warp: (t: number) => number; voice: AudioBuffer | null };

async function loadMedia(c: FilmClip, det: Promise<Detector | null>): Promise<Media> {
  const blob = await fetchClip(c.url);
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error(`${c.name} 第 ${c.line_no} 句的影片這個瀏覽器讀不了，請用電腦版 Chrome`);
  const at = await input.getPrimaryAudioTrack();
  const shift = at ? await at.getFirstTimestamp() : 0; // 聲音檔的 0 秒對到影片的幾秒
  const buf = at ? await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer()).catch(() => null) : null;
  const a = buf ? analyse(buf, c.offset || 0) : { start: (c.offset || 0) / 1000, rms: .05, voiced: false };
  // 最後一句是現場好幾個人一起唱，沒辦法拆開修，照原聲用
  const group = c.line_no === LINES.length;
  const sung = buf && a.voiced && !group ? analyseSinging(buf.getChannelData(0), buf.sampleRate, a.start, melodyOf(LINES[c.line_no - 1].notes)) : null;
  return { track, buf, shift, sung, start: a.start, voiced: a.voiced, gain: Math.min(6, Math.max(.4, .1 / Math.max(a.rms, 1e-4))), face: await findFace(await det, track, a.start + shift, group) };
}

/** 每一句用哪些素材。沒人交的句子借同一段歌詞別天的畫面與聲音 */
async function prepare(clips: FilmClip[]): Promise<Src[][]> {
  const det = getDetector();
  const media = new Map(await Promise.all(clips.map(async c => [c, await loadMedia(c, det)] as const)));
  const sung = Array.from(media.values(), m => m.sung).filter(s => s !== null), key = sung.length ? commonKey(sung) : 0;
  const byLine = LINES.map((_, i) => clips.filter(c => c.line_no === i + 1));
  return LINES.map((l, li) => {
    let list = byLine[li];
    const borrowed = !list.length;
    if (borrowed) {
      const same = LINES.map((_, j) => j).filter(j => LINES[j].text === l.text && byLine[j].length).sort((p, q) => Math.abs(p - li) - Math.abs(q - li));
      list = same.length ? byLine[same[0]] : [];
    }
    const together = list.map(c => media.get(c)!.sung).filter(s => s !== null), beat = together.length ? commonBeat(together) : [];
    const srcs = list.map<Src>(c => {
      const m = media.get(c)!; if (!m.sung) return { ...m, name: c.name, warp: t => m.start + t, voice: null };
      const warp = warpOf(m.sung, beat), pcm = retune(m.sung, key, warp, CLIP_SECONDS + .7);
      const voice = new AudioBuffer({ length: pcm.length, sampleRate: m.sung.sr }); voice.getChannelData(0).set(pcm);
      return { ...m, name: c.name, warp, voice };
    }), voiced = srcs.filter(s => s.voiced);
    const use = (voiced.length ? voiced : srcs).slice(0, 9);
    return borrowed ? use.reverse() : use; // 借來的換個順序，排列跟原句不一樣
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
  dry.connect(comp); dry.connect(conv); conv.connect(wet).connect(comp); comp.connect(out).connect(a.destination);
  lines.forEach((srcs, li) => {
    const at = lineAt(li), n = srcs.filter(s => s.buf).length;
    srcs.forEach((s, idx) => {
      if (!s.buf) return;
      const src = a.createBufferSource(), g = a.createGain(), base = s.gain / Math.sqrt(n);
      src.buffer = s.voice ?? s.buf; g.gain.value = 0;
      shots[li].forEach(sh => g.gain.setTargetAtTime(base * voiceLevel(cut, sh, idx, srcs.length), Math.max(0, at + sh.t0 - .02), .025));
      // 句尾留一點尾音再收，句與句之間不會斷得太硬
      const tail = li === LINES.length - 1 ? .5 : .14;
      g.gain.setTargetAtTime(0, at + CLIP_SECONDS - .06, tail / 3);
      src.connect(g).connect(dry); src.start(at, s.voice ? 0 : s.start, CLIP_SECONDS + tail + .1);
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

/** 一次剪出全部版型（不調色），存進瀏覽器並回傳。onProgress 給 0 到 1 */
export async function renderDrafts(clips: FilmClip[], fontId: string, ratioId: string, onProgress: (p: number) => void, cancelled: () => boolean): Promise<Draft[]> {
  const font = fontOf(fontId), ratio = ratioOf(ratioId), names = Array.from(new Set(clips.map(c => c.name)));
  await loadFilmFonts(font);
  const lines = await prepare(clips);
  const codec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 }); // iPhone 要 aac，opus 只是備援
  if (!codec) throw new Error('這個瀏覽器不能輸出聲音，請用電腦版 Chrome 開後台');
  const jobs = await Promise.all(CUTS.map(async ({ id }) => {
    const canvas = document.createElement('canvas'); canvas.width = ratio.w * SCALE; canvas.height = ratio.h * SCALE;
    const x = canvas.getContext('2d', { alpha: false })!, shots = planCut(id, lines);
    const o = await newOutput(canvas, 16_000_000), audio = new AudioBufferSource({ codec, bitrate: 192_000 });
    o.output.addAudioTrack(audio); await o.output.start();
    await audio.add(await mixAudio(lines, id, shots)); audio.close();
    return { ...o, id, x, shots };
  }));
  const frames = Math.round(TOTAL * FPS), perLine = CLIP_SECONDS * FPS;
  let iters: AsyncGenerator<WrappedCanvas | null>[] = [], srcs: Src[] = [], now: ({ img: HTMLCanvasElement | OffscreenCanvas; face: Face } | null)[] = [];
  try {
    for (let i = 0; i < frames; i++) {
      if (cancelled()) throw new Cancelled();
      const t = i / FPS;
      if (t < SING && i % perLine === 0) {
        await Promise.all(iters.map(g => g.return(undefined)));
        srcs = lines[i / perLine]; now = srcs.map(() => null);
        iters = await Promise.all(srcs.map(async s => new CanvasSink(s.track, { width: Math.min(1440, await s.track.getDisplayWidth()), poolSize: 2 })
          .canvasesAtTimestamps(Array.from({ length: perLine }, (_, k) => Math.max(0, s.warp(k / FPS) + s.shift)))));
      }
      if (t < SING) await Promise.all(iters.map(async (g, k) => { const f = (await g.next()).value; if (f) now[k] = { img: f.canvas, face: srcs[k].face }; }));
      await Promise.all(jobs.map(j => { drawFilm(j.x, t, now, { cut: j.id, ratio, font, names, shots: j.shots }); return j.video.add(t, 1 / FPS); }));
      if (i % 6 === 0) onProgress(i / frames);
    }
  } catch (e) { await Promise.all(jobs.map(j => j.output.cancel().catch(() => { }))); throw e; }
  finally { await Promise.all(iters.map(g => g.return(undefined))); }
  const key = filmKey(clips, fontId, ratioId), at = Date.now(), c = await openCache();
  return Promise.all(jobs.map(async j => {
    const blob = await j.done();
    await c?.put(draftUrl(j.id), new Response(blob, { headers: { 'Content-Type': 'video/mp4', 'x-key': encodeURIComponent(key), 'x-at': String(at) } })).catch(() => { });
    return { cut: j.id, blob, url: URL.createObjectURL(blob), key, at };
  }));
}

/** 把選定的版本套上濾鏡，輸出成大家看到的那支。聲音原封不動搬過去 */
export async function gradeFilm(raw: Blob, lookId: string, onProgress: (p: number) => void): Promise<Blob> {
  const input = new Input({ source: new BlobSource(raw), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack(), sound = await input.getPrimaryAudioTrack(); if (!track || !sound) throw new Error('剪好的版本讀不到，請重新剪');
  const canvas = document.createElement('canvas'); canvas.width = await track.getDisplayWidth(); canvas.height = await track.getDisplayHeight();
  const gl = FilmGL.create(canvas); if (!gl) throw new Error('這個瀏覽器不能套濾鏡，請用電腦版 Chrome');
  applyLook(gl, lookId);
  const o = await newOutput(canvas, 10_000_000), codec = await sound.getCodec(), audio = new EncodedAudioPacketSource(codec!);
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
