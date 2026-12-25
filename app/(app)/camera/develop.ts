import { FilmGL } from '@/lib/filmgl';
import { cameraLut, type CameraLook } from '@/lib/cameraLook';
import { addGrain, autoWhite, clarity, halation } from './filmLook';
import { cachedMask, faceMask, type FaceMask } from '@/lib/faceMask';
import { Retoucher } from '@/lib/retouch';

/** 找臉（最多等 8 秒，模型還沒載好或太慢就用舊的膚色磨皮，不會卡住快門） */
export async function prepareFaces(raw: HTMLCanvasElement) {
  await Promise.race([faceMask(raw).catch(() => null), new Promise(r => setTimeout(r, 8000))]);
}

/** 底片尺寸：135 底片 2:3，直拍出直幅、橫拍出橫幅 */
const SHORT = 1200, LONG = 1800;

/**
 * 讀 JPEG 的 EXIF：方向（1 到 8）和是不是前鏡頭（鏡頭型號寫 front camera）。
 * 注意：iPhone Safari 用 capture 拍的照片，上傳前 EXIF 幾乎都被拿掉（只剩方向），
 * 所以 front 多半讀不到，自拍要靠使用者按的是哪一顆鍵（見 normalize 的 selfie）。
 */
export async function exifInfo(f: Blob): Promise<{ orient: number; front: boolean }> {
  const out = { orient: 1, front: false };
  try {
    const b = new DataView(await f.slice(0, 128 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xFFD8) return out;
    let o = 2;
    while (o + 4 < b.byteLength) {
      const marker = b.getUint16(o), len = b.getUint16(o + 2);
      if (marker === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = b.getUint16(t) === 0x4949;
        const str = (e: number) => {
          const n = b.getUint32(e + 4, le), at = n > 4 ? t + b.getUint32(e + 8, le) : e + 8;
          let r = ''; for (let i = 0; i < n && at + i < b.byteLength; i++) { const c = b.getUint8(at + i); if (!c) break; r += String.fromCharCode(c); }
          return r;
        };
        const ifd0 = t + b.getUint32(t + 4, le);
        let sub = 0;
        for (let i = 0, n = b.getUint16(ifd0, le); i < n; i++) {
          const e = ifd0 + 2 + i * 12, tag = b.getUint16(e, le);
          if (tag === 0x0112) out.orient = b.getUint16(e + 8, le);
          if (tag === 0x8769) sub = t + b.getUint32(e + 8, le);
        }
        if (sub) for (let i = 0, n = b.getUint16(sub, le); i < n; i++) {
          const e = sub + 2 + i * 12;
          if (b.getUint16(e, le) === 0xA434) out.front = /front/i.test(str(e)); // LensModel
        }
        return out;
      }
      if ((marker & 0xFF00) !== 0xFF00) break;
      o += 2 + len;
    }
  } catch { /* ignore */ }
  return out;
}

/**
 * 把 iPhone 照片轉正、裁成 2:3（照拍的方向，直的就直、橫的就橫）、縮到底片尺寸。
 * 自拍（按自拍鍵、或 EXIF 寫前鏡頭）左右翻過來，存成拍的當下在螢幕上看到的樣子。
 * iPhone 內建相機的自拍預覽是鏡像的，但交給網頁的照片沒有鏡像，所以翻一次剛好所見即所得。
 */
export async function normalize(f: Blob, selfie = false): Promise<HTMLCanvasElement> {
  const { orient, front } = await exifInfo(f);
  const mirror = selfie || front;
  const url = URL.createObjectURL(f);
  const img = new Image(); img.src = url; await img.decode();
  URL.revokeObjectURL(url);
  let w = img.naturalWidth, h = img.naturalHeight;
  // 瀏覽器有時沒有照 EXIF 轉正：直拍的照片卻是橫的，自己轉
  const rotate = orient >= 5 && w > h;
  const turn = rotate ? (orient === 6 || orient === 5 ? 90 : -90) : 0;
  if (rotate) [w, h] = [h, w];
  const land = w > h;
  const OUT_W = land ? LONG : SHORT, OUT_H = land ? SHORT : LONG;
  const c = document.createElement('canvas'); c.width = OUT_W; c.height = OUT_H;
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  const sc = Math.max(OUT_W / w, OUT_H / h);
  x.translate(OUT_W / 2, OUT_H / 2); if (mirror) x.scale(-1, 1); x.rotate(turn * Math.PI / 180); x.scale(sc, sc);
  x.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return c;
}

/**
 * 自動曝光（12/22 Joe：不要不管有沒有閃光都同一種亮度）。
 * iPhone 網頁拍照會拿掉 EXIF 的閃光紀錄，所以改量畫面：有臉量臉的膚色亮度，沒臉量整張中間亮度，
 * 跟 Joe 調參數時那兩張戶外閃光照的亮度（FACE_REF、SCENE_REF）比，算出曝光要乘多少。
 * 閃光照臉夠亮就幾乎不動；室內沒閃光臉暗就補，但有上下限，暗場不硬拉。amt 0 關、1 全補。
 */
// 12/25 改以 DOMANI 現場閃光照（臉 0.51）為基準
const FACE_REF = .51, SCENE_REF = .5, GAIN_MIN = .8, GAIN_MAX = 1.4;
export function measureLight(raw: HTMLCanvasElement, mask: FaceMask | null): { face: number | null; scene: number } {
  const w = mask ? mask.canvas.width : Math.round(raw.width * 480 / Math.max(raw.width, raw.height));
  const h = mask ? mask.canvas.height : Math.round(raw.height * 480 / Math.max(raw.width, raw.height));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(raw, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const m = mask?.faces ? mask.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data : null;
  let fs = 0, fw = 0;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const l = (.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) | 0;
    hist[l]++;
    if (m && m[i + 3] > 0) { const k = m[i] / 255; fs += l * k; fw += k; }
  }
  // 整張用 70 百分位，閃光照背景很黑也不會被拖太低
  let acc = 0, p70 = 0; const total = d.length / 4;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * .7) { p70 = v; break; } }
  return { face: fw > 30 ? fs / fw / 255 : null, scene: p70 / 255 };
}
export function exposureGain(raw: HTMLCanvasElement, mask: FaceMask | null, amt: number) {
  const { face, scene } = measureLight(raw, mask);
  const g = face != null ? Math.pow(FACE_REF / Math.max(face, .05), amt) : Math.pow(SCENE_REF / Math.max(scene, .05), amt * .6);
  return Math.max(GAIN_MIN, Math.min(GAIN_MAX, g));
}

/** 沖洗：把轉正好的畫面套上底片成像。相機與濾鏡設定器共用，確保看到的跟拍出來的一樣 */
export class Developer {
  private gl: FilmGL | null | undefined = undefined;
  private glCanvas: HTMLCanvasElement | null = null;
  private lutKey = '';
  private rt: Retoucher | null | undefined = undefined;

  render(raw: HTMLCanvasElement, look: CameraLook): HTMLCanvasElement {
    const src = raw, W = raw.width, H = raw.height;
    if (look.wb) {
      // 先在原始畫面做白平衡，再進底片調色
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const cx = c.getContext('2d')!; cx.drawImage(raw, 0, 0); autoWhite(cx, W, H, look.wb); raw = c;
    }
    // 有找過臉：磨皮與去痘只在臉上做（lib/retouch），底片那層就不再用顏色猜皮膚
    const mask = cachedMask(src);
    if (look.autoExpo) {
      const g = exposureGain(raw, mask ?? null, look.autoExpo);
      // 暗的照片補亮時對比一起收，避免暗部被高對比壓死；亮的照片減曝光時對比不動
      const c = look.grade.contrast ?? 0, k = g > 1 ? Math.max(.5, 1 - (g - 1) * 1.2) : 1;
      if (g !== 1) look = { ...look, grade: { ...look.grade, expo: (look.grade.expo ?? 1) * g, contrast: c * k } };
    }
    let faceDone = false;
    if (mask) {
      if (mask.faces && (look.smooth > 0 || look.spot > 0)) {
        if (this.rt === undefined) this.rt = Retoucher.create();
        if (this.rt) {
          const c = document.createElement('canvas'); c.width = W; c.height = H;
          c.getContext('2d')!.drawImage(this.rt.render(raw, mask.canvas, { smooth: look.smooth, spot: look.spot }), 0, 0);
          raw = c; faceDone = true;
        }
      } else faceDone = true;
    }
    if (this.gl === undefined) {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      this.glCanvas = c;
      this.gl = FilmGL.create(c);
    }
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const x = out.getContext('2d')!;
    const gl = this.gl;
    if (gl && this.glCanvas) {
      if (this.glCanvas.width !== W || this.glCanvas.height !== H) { this.glCanvas.width = W; this.glCanvas.height = H; } // 橫拍、直拍輪流時換方向
      const key = JSON.stringify([look.fuji, look.grade, look.temp ?? 0, look.tint ?? 0, look.strength ?? 1]);
      if (key !== this.lutKey) { gl.setLut(cameraLut(look)); this.lutKey = key; }
      gl.smooth = faceDone ? 0 : look.smooth; gl.spot = faceDone ? 0 : look.spot; gl.skinSharp = look.skinSharp ?? 1; gl.lutAmount = 1; gl.film = look.film; gl.sharp = look.sharp; gl.grain = look.glGrain;
      gl.render(raw, false);
      x.drawImage(this.glCanvas, 0, 0);
    } else x.drawImage(raw, 0, 0);
    clarity(x, W, H, look.clarity);
    halation(x, W, H, look.halation ?? 0);
    addGrain(x, W, H, look.grain);
    return out;
  }
}
