/**
 * 臉部遮罩：用 MediaPipe Face Landmarker 找出每張臉的 478 個點，
 * 畫出「只有皮膚」的範圍（臉的輪廓，挖掉眼睛、眉毛、嘴唇、鼻孔），給磨皮與去痘用。
 *
 * 輸出一張跟照片同比例、縮小的遮罩：
 *   R = 皮膚（0 到 255，邊緣羽化）
 *   G = 這張臉的寬度（像素，照片寬度為準）/ 4，讓磨皮與去痘的範圍跟著臉的大小走
 * 模型與 wasm 都放在自己網站（/models、/mediapipe），載不到就回 null，沖洗改用舊的膚色判斷。
 */

type Pt = { x: number; y: number };
type Landmarker = { detect(img: HTMLCanvasElement): { faceLandmarks: Pt[][] } };

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const BROW_L = [336, 296, 334, 293, 300, 276, 283, 282, 295, 285];
const BROW_R = [107, 66, 105, 63, 70, 46, 53, 52, 65, 55];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
/** 鼻翼下緣到鼻孔：鼻孔是暗的小洞，不能被當成痘痘抹掉 */
const NOSTRILS = [64, 240, 75, 79, 166, 60, 20, 242, 141, 94, 370, 462, 250, 290, 392, 309, 305, 460, 294, 327, 326, 2, 97, 98];

/** 遮罩的長邊像素（夠用就好，沖洗時線性放大，邊緣本來就要羽化） */
const MASK_LONG = 480;

let loading: Promise<Landmarker | null> | null = null;
function landmarker() {
  if (!loading) loading = (async () => {
    try {
      const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
      const fs = await FilesetResolver.forVisionTasks('/mediapipe');
      return await FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'IMAGE', numFaces: 12, minFaceDetectionConfidence: .4, minFacePresenceConfidence: .4,
      }) as unknown as Landmarker;
    } catch (e) {
      console.warn('face landmarker', e);
      return null;
    }
  })();
  return loading;
}

/** 先在背景載模型（打開相機頁就叫，拍第一張時就不用等） */
export function warmFaceMask() { void landmarker(); }

export type FaceMask = { canvas: HTMLCanvasElement; faces: number };

const cache = new WeakMap<HTMLCanvasElement, FaceMask | null>();
/** 已經算過的遮罩（同一張照片在調整器裡重沖時直接用） */
export const cachedMask = (raw: HTMLCanvasElement) => cache.get(raw);

/**
 * 偵測模型是「近距離」版，整張縮成 192 格再找臉：半身照、坐著的照片臉太小會漏掉。
 * 所以除了整張，再切成幾塊重疊的正方形各找一次，座標換回整張，重複的臉只留一張。
 */
function detectAll(lm: Landmarker, raw: HTMLCanvasElement): Pt[][] {
  const W = raw.width, H = raw.height, out: Pt[][] = [];
  const add = (f: Pt[]) => {
    const xs = f.map(p => p.x), ys = f.map(p => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2 * W, cy = (Math.min(...ys) + Math.max(...ys)) / 2 * H, w = (Math.max(...xs) - Math.min(...xs)) * W;
    for (const g of out) {
      const gx = g.map(p => p.x), gy = g.map(p => p.y);
      const ox = (Math.min(...gx) + Math.max(...gx)) / 2 * W, oy = (Math.min(...gy) + Math.max(...gy)) / 2 * H, ow = (Math.max(...gx) - Math.min(...gx)) * W;
      if (Math.hypot(cx - ox, cy - oy) < Math.max(w, ow) * .5) return; // 同一張臉
    }
    out.push(f);
  };
  try { (lm.detect(raw).faceLandmarks || []).forEach(add); } catch (e) { console.warn('face detect', e); }
  const S = Math.round(Math.min(W, H) * .55), step = Math.round(S * .6);
  const tile = document.createElement('canvas'); tile.width = tile.height = S;
  const tx = tile.getContext('2d')!;
  const xs: number[] = [], ys: number[] = [];
  for (let x = 0; ; x += step) { xs.push(Math.min(x, W - S)); if (x + S >= W) break; }
  for (let y = 0; ; y += step) { ys.push(Math.min(y, H - S)); if (y + S >= H) break; }
  for (const y0 of ys) for (const x0 of xs) {
    tx.clearRect(0, 0, S, S); tx.drawImage(raw, x0, y0, S, S, 0, 0, S, S);
    try {
      for (const f of lm.detect(tile).faceLandmarks || []) add(f.map(p => ({ x: (x0 + p.x * S) / W, y: (y0 + p.y * S) / H })));
    } catch (e) { console.warn('face detect tile', e); }
  }
  return out;
}

export async function faceMask(raw: HTMLCanvasElement): Promise<FaceMask | null> {
  if (cache.has(raw)) return cache.get(raw)!;
  const lm = await landmarker();
  if (!lm) return null; // 模型載不到：不快取，下次再試
  const faces = detectAll(lm, raw);
  const W = raw.width, H = raw.height, k = MASK_LONG / Math.max(W, H);
  const mw = Math.round(W * k), mh = Math.round(H * k);
  const out = document.createElement('canvas'); out.width = mw; out.height = mh;
  const res: FaceMask = { canvas: out, faces: faces.length };
  if (!faces.length) { cache.set(raw, res); return res; }

  const skin = document.createElement('canvas'); skin.width = mw; skin.height = mh;
  const size = document.createElement('canvas'); size.width = mw; size.height = mh;
  const sx = skin.getContext('2d')!, zx = size.getContext('2d')!;
  // 小臉先畫，大臉後畫：重疊時以前面那張（通常比較大）為準
  const list = faces.map(f => {
    const xs = f.map(p => p.x), ys = f.map(p => p.y);
    const fw = (Math.max(...xs) - Math.min(...xs)) * W;
    return { f, fw };
  }).sort((a, b) => a.fw - b.fw);

  for (const { f, fw } of list) {
    const P = (i: number) => [f[i].x * mw, f[i].y * mh] as const;
    const poly = (x: CanvasRenderingContext2D, ids: number[]) => { x.beginPath(); ids.forEach((i, j) => { const [a, b] = P(i); if (j) x.lineTo(a, b); else x.moveTo(a, b); }); x.closePath(); };
    const fwm = fw * k; // 遮罩上的臉寬
    // 皮膚：臉的輪廓往內縮一點（避開髮際線、下巴外的脖子陰影），再挖掉五官
    sx.save();
    sx.fillStyle = '#fff'; poly(sx, OVAL); sx.fill();
    sx.strokeStyle = '#000'; sx.lineJoin = 'round'; sx.lineWidth = fwm * .05; poly(sx, OVAL); sx.stroke();
    sx.fillStyle = '#000'; sx.strokeStyle = '#000';
    for (const [ids, pad] of [[EYE_L, .07], [EYE_R, .07], [BROW_L, .05], [BROW_R, .05], [LIPS, .035], [NOSTRILS, .03]] as const) {
      poly(sx, ids as unknown as number[]); sx.fill(); sx.lineWidth = fwm * pad; sx.stroke();
    }
    sx.restore();
    // 臉寬（像素 / 4，最大 255 = 1020px）
    const g = Math.max(1, Math.min(255, Math.round(fw / 4)));
    zx.fillStyle = `rgb(0,${g},0)`; poly(zx, OVAL); zx.fill();
    zx.lineWidth = fwm * .12; zx.strokeStyle = `rgb(0,${g},0)`; zx.stroke();
  }

  // 羽化：皮膚邊緣漸變，不會在臉上看到一條界線
  const feather = (src: HTMLCanvasElement, px: number) => {
    const t = document.createElement('canvas'); t.width = mw; t.height = mh;
    const x = t.getContext('2d')!;
    x.filter = `blur(${px}px)`; x.drawImage(src, 0, 0); x.filter = 'none';
    return t;
  };
  const med = list[list.length >> 1].fw * k;
  const sk = feather(skin, Math.max(1.5, med * .035)), sz = feather(size, Math.max(2, med * .06));
  const a = sk.getContext('2d')!.getImageData(0, 0, mw, mh), b = sz.getContext('2d')!.getImageData(0, 0, mw, mh);
  const o = new ImageData(mw, mh);
  for (let i = 0; i < o.data.length; i += 4) {
    o.data[i] = a.data[i];
    // getImageData 給的是沒預乘的顏色：羽化只降 alpha，臉寬數字本身不變
    o.data[i + 1] = b.data[i + 3] ? b.data[i + 1] : 0;
    o.data[i + 3] = 255;
  }
  out.getContext('2d')!.putImageData(o, 0, 0);
  cache.set(raw, res);
  return res;
}
