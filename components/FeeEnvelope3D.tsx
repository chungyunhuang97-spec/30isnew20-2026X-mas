'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import LoadNote from './LoadNote';

/**
 * 抽片酬：金馬獎式拆信封（3D，跟首頁玻璃聖誕樹同一套材質與光）
 * sealed 煙燻玻璃信封＋金色封蠟 → open 封蠟裂開、封蓋掀起 → peek 卡片露出一截
 * → out 往上拉出卡片、信封沉下去 → flip 卡片翻面 → done 金額揭曉
 */
type Stage = 'sealed' | 'open' | 'peek' | 'out' | 'flip' | 'done';
type PropS = 'none' | 'hint' | 'open' | 'stack';

const W = 3.2, H = 2.1, CW = 2.86, CH = 1.82;

function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    [523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .07;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + 2.2);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 2.3);
    });
  } catch { /* ignore */ }
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const out = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

type Prop = 'peek' | 'swap';
const PROP_TXT: Record<Prop, { en: string; zh: string; lines: string[] }> = {
  peek: { en: 'Peek', zh: '偷看卡', lines: ['競標時按「使用道具卡」，可以看到這份禮物沒公開的第四個關鍵字。', '整場只能用一次，倒數最後 5 秒不能用。', '這件結標後就看不到了。'] },
  swap: { en: 'Swap', zh: '換物卡', lines: ['禮物全部分完後有 60 秒終局，畫面會跳出來問你要不要用。', '選一個人，你們的禮物立刻交換，對方不能拒絕。', '不能換到你自己準備的禮物。'] },
};
type Ctx2 = CanvasRenderingContext2D & { letterSpacing: string };
/** 三團光：左上主色、右下副色、上方亮點（跟禮物小卡 GiftCard 同一套毛玻璃） */
type Glow = [string, string, string];
const PAL: Record<'fee' | 'back' | Prop, Glow> = {
  fee: ['150,104,40,.9', '242,201,138,.55', '255,246,230,.26'],
  back: ['70,40,46,.9', '160,120,110,.4', '255,240,230,.18'],
  peek: ['120,40,64,.9', '214,128,150,.5', '255,240,244,.22'],
  swap: ['18,70,52,.95', '90,160,120,.45', '236,255,244,.18'],
};
const CREAM = (a: number) => `rgba(251,239,223,${a})`;
const CHAMP = '#F2C98A';
const icons: Partial<Record<Prop, HTMLImageElement>> = {};
function loadIcon(p: Prop) {
  if (icons[p]) return Promise.resolve(icons[p]!);
  return new Promise<HTMLImageElement>((ok, no) => { const im = new Image(); im.onload = () => { icons[p] = im; ok(im); }; im.onerror = no; im.src = `/props/${p}.png`; });
}

/** 一張毛玻璃卡面：圓角外透明（alphaTest 切掉）、深色底透出三團柔光、細白邊、斜向反光、細顆粒 */
function glassCard(glow: Glow) {
  const S = 1024, Hh = Math.round(S * CH / CW), r = 48;
  const c = document.createElement('canvas'); c.width = S; c.height = Hh; const x = c.getContext('2d')! as Ctx2;
  const rr = (i: number) => { x.beginPath(); x.roundRect(i, i, S - i * 2, Hh - i * 2, r - i); };
  x.save(); rr(0); x.clip();
  x.fillStyle = '#1a0a0d'; x.fillRect(0, 0, S, Hh);
  const blob = (cx: number, cy: number, rad: number, rgba: string) => {
    const [cr, cg, cb, ca] = rgba.split(',').map(Number);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(${cr},${cg},${cb},${ca})`); g.addColorStop(.45, `rgba(${cr},${cg},${cb},${ca * .45})`); g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, S, Hh);
  };
  blob(S * .28, Hh * .3, S * .52, glow[0]); blob(S * .8, Hh * 1.02, S * .46, glow[1]); blob(S * .56, Hh * .02, S * .34, glow[2]);
  const f = x.createLinearGradient(0, 0, S, Hh); f.addColorStop(0, CREAM(.09)); f.addColorStop(.55, CREAM(.03)); f.addColorStop(1, CREAM(.06)); x.fillStyle = f; x.fillRect(0, 0, S, Hh);
  const sh = x.createLinearGradient(0, 0, S, Hh * .6); sh.addColorStop(.3, 'rgba(255,255,255,0)'); sh.addColorStop(.45, 'rgba(255,255,255,.07)'); sh.addColorStop(.6, 'rgba(255,255,255,0)'); x.fillStyle = sh; x.fillRect(0, 0, S, Hh);
  const d = x.getImageData(0, 0, S, Hh); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - .5) * 7; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } x.putImageData(d, 0, 0);
  x.restore();
  // 細白邊＋上緣一道亮線
  x.strokeStyle = CREAM(.32); x.lineWidth = 3; rr(1.5); x.stroke();
  x.save(); rr(4); x.clip(); x.strokeStyle = 'rgba(255,255,255,.2)'; x.lineWidth = 2; x.beginPath(); x.moveTo(r, 5); x.lineTo(S - r, 5); x.stroke(); x.restore();
  return { c, x, S, Hh };
}
const L = 72;
function capT(x: Ctx2, t: string, px: number, y: number, color: string, size = 28, align: CanvasTextAlign = 'left') {
  x.fillStyle = color; x.font = `500 ${size}px "Raleway", sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.letterSpacing = `${size * .3}px`;
  x.fillText(t.toUpperCase(), px + (align === 'right' ? size * .3 : 0), y); x.letterSpacing = '0px';
}
function zhT(x: Ctx2, t: string, px: number, y: number, color: string, size: number, spacing: number, align: CanvasTextAlign = 'left', weight = 300) {
  x.fillStyle = color; x.font = `${weight} ${size}px "Noto Sans TC", sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.letterSpacing = `${spacing}px`;
  x.fillText(t, px + (align === 'right' ? spacing : 0), y); x.letterSpacing = '0px';
}
/** 底部一條細線＋日期（同禮物小卡） */
function footer(x: Ctx2, S: number, Hh: number, right: string) {
  const y = Hh - 64;
  x.fillStyle = CREAM(.16); x.fillRect(L, y - 34, S - L * 2, 2);
  capT(x, '2026.12.25 · DOMANI', L, y, CREAM(.45), 24);
  zhT(x, right, S - L, y, CREAM(.5), 26, 4, 'right');
}
/** 粗體 Syne ＋ Raleway 組合字 */
function duo(x: Ctx2, a: string, b: string, px: number, y: number, size: number, ink: string, accent: string, align: 'left' | 'center' = 'left') {
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  x.font = `700 ${size}px "Syne", sans-serif`; const wa = x.measureText(a).width;
  x.font = `400 ${size * 1.04}px "Raleway", sans-serif`; const wb = x.measureText(b).width;
  let sx = align === 'center' ? px - (wa + wb) / 2 : px;
  x.font = `700 ${size}px "Syne", sans-serif`; x.fillStyle = ink; x.fillText(a, sx, y); sx += wa;
  x.font = `400 ${size * 1.04}px "Raleway", sans-serif`; x.fillStyle = accent; x.fillText(b, sx, y);
}
const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/** 片酬卡：正面是封面，背面是金額 */
function cardFaces(name: string, fee: number) {
  const F = glassCard(PAL.fee);
  capT(F.x, 'Premiere night · 2026', L, 82, CREAM(.6));
  duo(F.x, '30 is the', ' NEW 20', F.S / 2, F.Hh * .56, 104, '#fbefdf', CHAMP, 'center');
  zhT(F.x, '片酬', F.S / 2, F.Hh * .56 + 74, CREAM(.55), 30, 14, 'center');
  footer(F.x, F.S, F.Hh, 'The casting fee');
  const B = glassCard(PAL.fee);
  capT(B.x, 'The casting fee goes to', L, 82, CREAM(.6));
  zhT(B.x, name, L, 146, CREAM(.82), 40, 8, 'left', 400);
  const t = fee.toLocaleString('en-US');
  B.x.textBaseline = 'alphabetic'; B.x.textAlign = 'left'; B.x.font = '200 230px "Raleway", sans-serif'; B.x.fillStyle = CHAMP; B.x.fillText(t, L - 8, B.Hh * .74);
  const wn = B.x.measureText(t).width; zhT(B.x, '萬', L - 8 + wn + 18, B.Hh * .74 - 22, CREAM(.7), 44, 0);
  footer(B.x, B.S, B.Hh, '只有你看得到');
  return { front: tex(F.c), back: tex(B.c) };
}

/** 道具卡：背面兩種卡長一樣（不洩漏誰拿到換物卡），正面是圖＋規則 */
function propFaces(prop: Prop) {
  const T = PROP_TXT[prop];
  const B = glassCard(PAL.back);
  capT(B.x, 'Prop card', L, 82, CREAM(.6));
  duo(B.x, 'One', ' more', L - 4, B.Hh * .6, 150, '#fbefdf', CHAMP);
  zhT(B.x, '你還有一張道具卡', L, B.Hh * .6 + 62, CREAM(.75), 36, 10);
  footer(B.x, B.S, B.Hh, '點開');
  const F = glassCard(PAL[prop]);
  capT(F.x, 'Prop card', L, 82, CREAM(.6));
  zhT(F.x, T.zh, F.S - L, 82, CREAM(.65), 28, 8, 'right', 400);
  const ic = icons[prop], IS = 190;
  if (ic) F.x.drawImage(ic, F.S - L - IS + 14, 112, IS, IS);
  duo(F.x, T.en, ' card', L - 4, 200, 86, '#fbefdf', CHAMP);
  const x = F.x; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.font = '300 31px "Noto Sans TC", sans-serif'; x.fillStyle = CREAM(.78); x.letterSpacing = '1.5px';
  let y = 274; const maxW = (yy: number) => yy < 310 ? F.S - L * 2 - IS - 10 : F.S - L * 2;
  for (const para of T.lines) {
    let line = '';
    for (const ch of para) { if (x.measureText(line + ch).width > maxW(y)) { x.fillText(line, L, y); y += 48; line = ch; } else line += ch; }
    if (line) { x.fillText(line, L, y); y += 48; }
    y += 8;
  }
  x.letterSpacing = '0px';
  footer(F.x, F.S, F.Hh, '只有你看得到');
  return { back: tex(B.c), front: tex(F.c) };
}

function textPlane(text: string, w: number, h: number) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '600 34px "Raleway", sans-serif'; (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '12px';
  const lw = x.measureText('FOR ').width;
  x.font = 'italic 92px "Instrument Serif", "Noto Sans TC", serif'; (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  const nw = x.measureText(text).width;
  let px = c.width / 2 - (lw + nw) / 2;
  x.textAlign = 'left'; x.font = '600 34px "Raleway", sans-serif'; (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '12px'; x.fillText('FOR', px, c.height / 2 + 6); px += lw;
  x.font = 'italic 92px "Instrument Serif", "Noto Sans TC", serif'; (x as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'; x.fillText(text, px, c.height / 2);
  const t = new THREE.CanvasTexture(c); return t;
}

export default function FeeEnvelope3D({ fee, name, seen, onReveal, prop = null, propSeen = false, onPropSeen }: { fee: number; name: string; seen: boolean; onReveal: () => void; prop?: Prop | null; propSeen?: boolean; onPropSeen?: () => void }) {
  const [propS, setPropS] = useState<PropS>('none');
  const propRef = useRef<{ s: PropS; t0: number }>({ s: 'none', t0: 0 });
  const propSeenRef = useRef(propSeen); propSeenRef.current = propSeen;
  const pcb = useRef(onPropSeen); pcb.current = onPropSeen;
  const box = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>(seen ? 'done' : 'sealed');
  const [ready, setReady] = useState(false);
  const stageRef = useRef<{ s: Stage; t0: number; drag: number }>({ s: seen ? 'done' : 'sealed', t0: 0, drag: 0 });
  const cb = useRef(onReveal); cb.current = onReveal;
  const seenRef = useRef(seen);

  useEffect(() => {
    if (seen && stageRef.current.s === 'sealed') { seenRef.current = true; stageRef.current = { s: 'done', t0: -99, drag: 0 }; setStage('done'); }
  }, [seen]);

  useEffect(() => {
    const el = box.current!;
    let dead = false;
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    const DPR = Math.min(devicePixelRatio, 2);
    R.setPixelRatio(DPR); R.setClearColor(0x000000, 0);
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.08;
    R.domElement.style.opacity = '0'; R.domElement.style.transition = 'opacity .8s ease'; R.domElement.style.width = '100%'; R.domElement.style.height = '100%'; R.domElement.style.display = 'block';
    el.appendChild(R.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, .1, 100);

    // 跟聖誕樹同一套反射環境：細長柔光箱＋酒紅布景
    const env = new THREE.Scene(); env.background = new THREE.Color('#0c0405');
    const strip = (c: THREE.Color, w: number, h: number, p: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 0, 0); env.add(m);
    };
    strip(new THREE.Color(3.6, 3.1, 2.7), .3, 10, [-4.2, 1, 3.6]); strip(new THREE.Color(2.8, 2.4, 2), .22, 10, [4.6, 1, 2.4]);
    strip(new THREE.Color(2.2, 1.9, 1.6), .18, 10, [1.5, 1, 5]); strip(new THREE.Color(2.6, 2.2, 1.9), 6, .3, [0, 4.5, 3]);
    strip(new THREE.Color(.5, .1, .12), 12, 6, [0, 0, -6]); strip(new THREE.Color(.32, .06, .08), 6, 12, [-6, 0, 0]); strip(new THREE.Color(.32, .06, .08), 6, 12, [6, 0, -1]);
    const pmrem = new THREE.PMREMGenerator(R);
    const envTex = pmrem.fromScene(env, .02).texture; scene.environment = envTex;

    scene.add(new THREE.AmbientLight('#ffe8dc', .25));
    const key = new THREE.DirectionalLight('#fff0e2', 1.4); key.position.set(-3, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight('#ff9c84', .8); rim.position.set(3, 2, -4); scene.add(rim);
    const sweep = new THREE.PointLight('#ffe2b0', 0, 6, 1.6); scene.add(sweep);

    const root = new THREE.Group(); scene.add(root);
    // 信封後面的光團，玻璃才有東西可以透（跟首頁樹後的酒紅光一樣）
    const bgC = document.createElement('canvas'); bgC.width = bgC.height = 256; { const x = bgC.getContext('2d')!;
      const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(185,60,74,.72)'); g.addColorStop(.4, 'rgba(110,18,34,.3)'); g.addColorStop(1, 'rgba(60,8,18,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const h = x.createRadialGradient(150, 100, 0, 150, 100, 70); h.addColorStop(0, 'rgba(255,236,210,.32)'); h.addColorStop(1, 'rgba(255,236,210,0)'); x.fillStyle = h; x.fillRect(0, 0, 256, 256); }
    const bgTex = new THREE.CanvasTexture(bgC); bgTex.colorSpace = THREE.SRGBColorSpace;
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: bgTex, transparent: true, depthWrite: false }));
    backdrop.position.set(0, -.3, -1.6); scene.add(backdrop);
    const envG = new THREE.Group(); root.add(envG);

    // 材質：煙燻酒紅玻璃（同聖誕樹的透射玻璃）、燙金、香檳金屬
    // 12/18 Joe：不要正紅，改成跟卡面一樣的透明毛玻璃感，帶一點酒紅；內袋也不要黑
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#d6b0b4', metalness: 0, roughness: .3, transmission: 1, thickness: .35, ior: 1.4,
      attenuationColor: new THREE.Color('#7a2836'), attenuationDistance: 1.05, specularIntensity: .8,
      envMapIntensity: .95, clearcoat: .8, clearcoatRoughness: .2, side: THREE.DoubleSide,
    });
    const glassBack = glass.clone(); glassBack.attenuationColor = new THREE.Color('#5a1e2a'); glassBack.attenuationDistance = .6; glassBack.roughness = .5; glassBack.color = new THREE.Color('#c49aa0');
    const gold = new THREE.MeshPhysicalMaterial({ color: '#d9b06e', metalness: 1, roughness: .24, clearcoat: .5, clearcoatRoughness: .2 });

    // 背板
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, .04, 1, 1, 1), glassBack); back.position.z = -.07; envG.add(back);
    // 前袋（上緣 V 字）
    const fs = new THREE.Shape();
    fs.moveTo(-W / 2, -H / 2); fs.lineTo(W / 2, -H / 2); fs.lineTo(W / 2, H / 2); fs.lineTo(0, H / 2 - H * .52); fs.lineTo(-W / 2, H / 2); fs.closePath();
    const frontGeo = new THREE.ExtrudeGeometry(fs, { depth: .05, bevelEnabled: true, bevelSize: .018, bevelThickness: .018, bevelSegments: 3, curveSegments: 4 });
    const front = new THREE.Mesh(frontGeo, glass); front.position.z = .03; envG.add(front);
    // 燙金細線：V 字邊與內框
    const bar = (x1: number, y1: number, x2: number, y2: number, z: number, parent: THREE.Object3D, th = .011) => {
      const len = Math.hypot(x2 - x1, y2 - y1);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, th, .02), gold);
      m.position.set((x1 + x2) / 2, (y1 + y2) / 2, z); m.rotation.z = Math.atan2(y2 - y1, x2 - x1); parent.add(m); return m;
    };
    const zf = .11, vy = H / 2 - H * .52;
    bar(-W / 2 + .03, H / 2 - .02, 0, vy, zf, envG); bar(W / 2 - .03, H / 2 - .02, 0, vy, zf, envG);
    const ins = .12;
    bar(-W / 2 + ins, -H / 2 + ins, W / 2 - ins, -H / 2 + ins, zf, envG, .007);
    bar(-W / 2 + ins, -H / 2 + ins, -W / 2 + ins, H / 2 - ins - .28, zf, envG, .007);
    bar(W / 2 - ins, -H / 2 + ins, W / 2 - ins, H / 2 - ins - .28, zf, envG, .007);
    // For 名字（燙金字）
    const forTex = textPlane(name || 'you', 2.2, .34);
    const forM = new THREE.MeshPhysicalMaterial({ color: '#e6c17f', emissive: '#7a5a2a', metalness: 1, roughness: .22, alphaMap: forTex, transparent: true });
    const forP = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .34), forM); forP.position.set(0, -H / 2 + .36, zf); envG.add(forP);

    // 封蓋：以上緣為軸往後翻
    const flapPivot = new THREE.Group(); flapPivot.position.set(0, H / 2, .09); envG.add(flapPivot);
    const ts = new THREE.Shape(); ts.moveTo(-W / 2, 0); ts.lineTo(W / 2, 0); ts.lineTo(0, -H * .56); ts.closePath();
    const flap = new THREE.Mesh(new THREE.ExtrudeGeometry(ts, { depth: .03, bevelEnabled: true, bevelSize: .014, bevelThickness: .014, bevelSegments: 3 }), glass);
    flap.position.z = -.015; flapPivot.add(flap);
    const fl1 = bar(-W / 2 + .1, -.03, 0, -H * .56 + .08, .03, flapPivot, .009), fl2 = bar(W / 2 - .1, -.03, 0, -H * .56 + .08, .03, flapPivot, .009);
    void fl1; void fl2;

    // 封蠟：金色硬幣，從中間裂成兩半
    const sealC = document.createElement('canvas'); sealC.width = sealC.height = 256; const sx = sealC.getContext('2d')!;
    sx.fillStyle = '#000'; sx.fillRect(0, 0, 256, 256);
    const rg = sx.createRadialGradient(128, 128, 90, 128, 128, 128); rg.addColorStop(0, '#000'); rg.addColorStop(.7, '#000'); rg.addColorStop(.85, '#fff'); rg.addColorStop(1, '#666');
    sx.fillStyle = rg; sx.beginPath(); sx.arc(128, 128, 128, 0, 7); sx.fill();
    sx.strokeStyle = '#fff'; sx.lineWidth = 3; sx.beginPath(); sx.arc(128, 128, 100, 0, 7); sx.stroke();
    sx.fillStyle = '#fff'; sx.font = '400 120px "Raleway", sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText('30', 124, 136);
    const sealBump = new THREE.CanvasTexture(sealC);
    const sealM = new THREE.MeshPhysicalMaterial({ color: '#d4a862', metalness: 1, roughness: .3, bumpMap: sealBump, bumpScale: 3, clearcoat: .3 });
    const SR = .3;
    const seal = new THREE.Group(); seal.position.set(0, vy + .02, .2); envG.add(seal);
    const halves: THREE.Group[] = [];
    for (const k of [0, 1]) {
      const g = new THREE.Group();
      const side = new THREE.Mesh(new THREE.CylinderGeometry(SR, SR * 1.02, .08, 48, 1, false, k * Math.PI, Math.PI), gold);
      side.rotation.x = Math.PI / 2; g.add(side);
      const face = new THREE.Mesh(new THREE.CircleGeometry(SR, 48, k * Math.PI - Math.PI / 2, Math.PI), sealM);
      face.position.z = .041; face.rotation.z = Math.PI; g.add(face);
      seal.add(g); halves.push(g);
    }
    // 讓兩半都轉到左右切開
    seal.rotation.z = Math.PI / 2;
    const sealGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#F2C98A', transparent: true, opacity: .0, depthWrite: false, blending: THREE.AdditiveBlending }));
    sealGlow.scale.setScalar(1.4); sealGlow.position.set(0, vy + .02, .15); envG.add(sealGlow);

    // 卡片
    const faces = cardFaces(name, fee);
    // 毛玻璃卡：側邊不畫（圓角靠貼圖透明切掉），表面是亮面玻璃
    const edge = new THREE.MeshBasicMaterial({ visible: false });
    const glassFace = (m: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map: m, transparent: true, alphaTest: .5, metalness: 0, roughness: .2, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: .45, side: THREE.FrontSide });
    const fM = glassFace(faces.front), bM = glassFace(faces.back);
    const card = new THREE.Mesh(new THREE.BoxGeometry(CW, CH, .016), [edge, edge, edge, edge, fM, bM]);
    const cardG = new THREE.Group(); cardG.add(card); root.add(cardG);
    // 道具卡（第二張）
    let pF: THREE.MeshPhysicalMaterial | null = null, pB: THREE.MeshPhysicalMaterial | null = null;
    const propG = new THREE.Group(); root.add(propG); propG.visible = false;
    const mkPropMats = () => {
      if (!prop) return;
      const f = propFaces(prop);
      pB?.dispose(); pF?.dispose(); pB = glassFace(f.back); pF = glassFace(f.front);
      // +z 是背面花色（先蓋著），轉 180 度看到規則
      propMesh.material = [edge, edge, edge, edge, pB, pF];
    };
    const propMesh = new THREE.Mesh<THREE.BoxGeometry, THREE.Material | THREE.Material[]>(new THREE.BoxGeometry(CW, CH, .018), edge); propG.add(propMesh);
    mkPropMats();
    const goProp = (p: PropS) => { propRef.current = { s: p, t0: clk.getElapsedTime() }; setPropS(p); if (p === 'stack' && !propSeenRef.current) pcb.current?.(); };
    const P = { x: 0, y: -2.6, z: .75, s: 1, ry: 0, rz: -.05 };
    let feeY = .25;

    // 金粉
    const NP = 90;
    const pg = new THREE.BufferGeometry(); const pos = new Float32Array(NP * 3); const vel: THREE.Vector3[] = [];
    for (let i = 0; i < NP; i++) vel.push(new THREE.Vector3((Math.random() - .5) * 2.6, Math.random() * 1.6 + .2, (Math.random() - .3) * 1.4));
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.PointsMaterial({ map: glowTex(), color: '#f6d79a', size: .09, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const dust = new THREE.Points(pg, pm); root.add(dust);

    // 版面
    let dist = 8;
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      R.setSize(w, h, false); cam.aspect = w / h;
      const needW = 3.75, needH = 4.3, tan = Math.tan(cam.fov * Math.PI / 360);
      dist = Math.max(needH / 2 / tan, needW / cam.aspect / 2 / tan);
      cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    // 互動：點一下拆封；往上拉抽卡；其他時候手指可以微微轉動
    let px = 0, py = 0, tx = 0, ty = 0, down: { x: number; y: number } | null = null;
    const ray = new THREE.Raycaster();
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; el.setPointerCapture?.(e.pointerId); };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - .5) * 2; ty = ((e.clientY - r.top) / r.height - .5) * 2;
      if (down && stageRef.current.s === 'peek') stageRef.current.drag = Math.min(0, e.clientY - down.y);
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const dy = e.clientY - down.y, dx = e.clientX - down.x; down = null;
      const st = stageRef.current;
      const tap = Math.hypot(dx, dy) < 8;
      if (st.s === 'sealed' && tap) {
        const r = el.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
        if (ray.intersectObjects([envG], true).length) go('open');
      } else if (st.s === 'peek' && (tap || dy < -30)) go('out');
      else if (st.s === 'done' && tap && prop) {
        const ps = propRef.current.s;
        if (ps === 'hint') goProp('open'); else if (ps === 'open') goProp('stack'); else if (ps === 'stack') goProp('open');
      }
      else if (st.s === 'peek') st.drag = 0;
      if (!tap) { tx = 0; ty = 0; }
    };
    const onLeave = () => { tx = 0; ty = 0; };
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp); el.addEventListener('pointerleave', onLeave);

    const clk = new THREE.Clock();
    function go(s: Stage) {
      stageRef.current = { s, t0: clk.elapsedTime, drag: 0 }; setStage(s);
      if (s === 'open') { try { navigator.vibrate?.(18); } catch { /* ignore */ } }
    }

    let peekY = .23;
    function frame() {
      if (dead) return;
      const t = clk.getElapsedTime(), st = stageRef.current, lt = t - st.t0;
      // 自動推進
      if (st.s === 'open' && lt > 1.5) go('peek');
      if (st.s === 'out' && lt > 1.2) go('flip');
      if (st.s === 'flip' && lt > 1.1) { go('done'); chime(); try { navigator.vibrate?.([30, 60, 30]); } catch { /* ignore */ } cb.current(); }

      const s = st.s, instant = seenRef.current && s === 'done' && st.t0 < 0;
      if (prop && s === 'done' && propRef.current.s === 'none' && (instant || lt > 1.8)) goProp(instant && propSeenRef.current ? 'stack' : 'hint');
      px += (tx - px) * .06; py += (ty - py) * .06;
      // 待機時輕輕漂浮
      const bob = Math.sin(t * 1.1) * .04;
      root.rotation.y = px * .28 + Math.sin(t * .5) * .05; root.rotation.x = py * .16 + .05;

      // 封蠟
      const crack = s === 'sealed' ? 0 : s === 'open' ? out(lt / .7) : 1;
      halves[0].position.set(0, -crack * .5, crack * .3); halves[0].rotation.set(crack * .6, 0, -crack * .9);
      halves[1].position.set(0, crack * .5, crack * .3); halves[1].rotation.set(-crack * .4, 0, crack * .9);
      seal.position.y = vy + .02 - crack * crack * 1.6;
      seal.visible = crack < .98;
      (sealGlow.material as THREE.SpriteMaterial).opacity = s === 'sealed' ? .22 + Math.sin(t * 2.4) * .12 : Math.max(0, .5 - crack);
      // 封蓋
      const fo = s === 'sealed' ? 0 : s === 'open' ? ease(span(lt, .3, 1.3)) : 1;
      flapPivot.rotation.x = -Math.PI * .985 * fo; flapPivot.position.z = .09 - fo * .18;

      // 信封位置：抽出卡片後往下沉
      const sink = s === 'out' ? ease(span(lt, .35, 1.2)) : (s === 'flip' || s === 'done') ? 1 : 0;
      envG.position.set(0, -.55 + bob - sink * 4.2, 0); envG.rotation.x = -sink * .5;
      envG.visible = !instant && sink < .999;

      // 卡片
      let cy: number, cz = 0, scale = 1, flip = 0;
      const base = -.55 + bob + .08;
      if (s === 'sealed' || s === 'open') cy = base - .02 + (s === 'open' ? span(lt, 1, 1.5) * .25 : 0);
      else if (s === 'peek') { peekY += ((.72 + Math.min(.55, -st.drag / 140)) - peekY) * .12; cy = base + peekY + Math.sin(t * 3) * .015; }
      else if (s === 'out') { const k = ease(span(lt, 0, 1)); const from = base + peekY + (1.25 - peekY) * out(lt / .35); cy = from * (1 - k) + .25 * k; cz = k * .6; scale = 1 - k * .04; }
      else {
        const ps = propRef.current.s;
        feeY += ((ps === 'stack' ? .02 : ps === 'hint' ? .55 : .25) - feeY) * (instant && ps === 'stack' ? 1 : .07);
        cy = feeY + bob * .5; cz = .6; scale = .96; flip = s === 'flip' ? ease(span(lt, .05, 1.05)) : 1;
      }
      cardG.position.set(0, cy, cz); cardG.scale.setScalar(scale);
      card.rotation.y = Math.PI * flip + (s === 'flip' ? Math.sin(flip * Math.PI) * .25 : 0);
      card.rotation.x = s === 'flip' ? -Math.sin(flip * Math.PI) * .12 : 0;

      // 揭曉：一道光掃過、金粉
      const rv = s === 'done' && !instant ? lt : 99;
      sweep.intensity = rv < 1.8 ? Math.sin(Math.PI * rv / 1.8) * 9 : 0;
      sweep.position.set(-2.4 + rv / 1.8 * 4.8, .9, 2.4);
      if (rv < 3) {
        const p = rv;
        for (let i = 0; i < NP; i++) { const v = vel[i]; pos[i * 3] = v.x * p * .9; pos[i * 3 + 1] = .25 + v.y * p - .6 * p * p; pos[i * 3 + 2] = .6 + v.z * p * .6; }
        pg.attributes.position.needsUpdate = true; pm.opacity = Math.max(0, 1 - p / 2.6) * .9;
      } else pm.opacity = 0;

      // 道具卡
      const ps = propRef.current.s, plt = t - propRef.current.t0;
      if (prop && ps !== 'none') {
        propG.visible = true;
        const k = instant && ps === 'stack' && plt < .1 ? 1 : .085;
        let tgt = { x: 0, y: -.75, z: .95, s: .9, ry: 0, rz: -.035 };
        if (ps === 'open') tgt = { x: 0, y: .12, z: .95, s: 1, ry: Math.PI, rz: 0 }; // 12/18：原本 z 1.3、1.14 倍在手機上左右被切掉
        if (ps === 'stack') tgt = { x: .16, y: .02 + .34, z: .3, s: .94, ry: Math.PI, rz: .045 };
        P.x += (tgt.x - P.x) * k; P.y += (tgt.y - P.y) * k; P.z += (tgt.z - P.z) * k; P.s += (tgt.s - P.s) * k; P.ry += (tgt.ry - P.ry) * k * 1.1; P.rz += (tgt.rz - P.rz) * k;
        // 收到片酬卡後面時往右繞一圈，不要穿過去
        const arc = ps === 'stack' && !(instant && plt < .1) ? Math.sin(Math.PI * clamp(plt / 1.1)) * 1.9 : 0;
        propG.position.set(P.x + arc, P.y + (ps === 'hint' ? Math.sin(t * 2.2) * .02 : 0), P.z); propG.scale.setScalar(P.s);
        propMesh.rotation.set(0, P.ry, P.rz);
        if (pB) pB.emissive.set(ps === 'hint' ? '#3a2208' : '#000'), pB.emissiveIntensity = ps === 'hint' ? .6 + Math.sin(t * 2.4) * .4 : 0;
      }
      cam.position.set(0, .1, dist); cam.lookAt(0, -.05, 0);
      R.render(scene, cam);
      requestAnimationFrame(frame);
    }

    // 等字體載好再畫卡片文字
    const fontsReady = Promise.all([
      document.fonts.load('italic 120px "Instrument Serif"'), document.fonts.load('700 92px "Syne"'),
      document.fonts.load('400 92px "Raleway"'), document.fonts.load('200 92px "Raleway"'), document.fonts.load('500 24px "Raleway"'),
      document.fonts.load('300 40px "Noto Sans TC"', name + '片酬萬只有你看得到點開你還有一張道具卡偷看換物' + (prop ? PROP_TXT[prop].lines.join('') : '')),
      prop ? loadIcon(prop).catch(() => null) : null,
    ]).catch(() => null);
    fontsReady.then(() => {
      if (dead) return;
      const f2 = cardFaces(name, fee);
      fM.map = f2.front; bM.map = f2.back;
      fM.needsUpdate = bM.needsUpdate = true;
      forM.alphaMap = textPlane(name || 'you', 2.2, .34); forM.needsUpdate = true;
      mkPropMats();
      sx.fillStyle = '#000'; sx.fillRect(60, 60, 136, 136); sx.fillStyle = '#fff'; sx.fillText('30', 124, 136); sealBump.needsUpdate = true;
      return R.compileAsync(scene, cam);
    }).finally(() => { if (dead) return; R.domElement.style.opacity = '1'; setReady(true); });
    requestAnimationFrame(frame);

    return () => {
      dead = true; ro.disconnect();
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp); el.removeEventListener('pointerleave', onLeave);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach(x => x.dispose()); });
      envTex.dispose(); pmrem.dispose(); R.dispose(); R.domElement.remove();
    };
  }, [fee, name, prop]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: 'relative', margin: '8px -16px 0' }}>
      <div ref={box} aria-label={stage === 'sealed' ? '點封蠟拆開信封' : stage === 'peek' ? '往上拉出卡片' : `你的片酬 ${fee} 萬`} role="img"
        style={{ height: 'min(118vw, 470px)', touchAction: stage === 'peek' ? 'none' : 'pan-y', cursor: stage === 'sealed' || stage === 'peek' || (stage === 'done' && !!prop) ? 'pointer' : 'grab', userSelect: 'none', WebkitUserSelect: 'none' }} />
      {!ready && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><LoadNote zh="信封準備中" /></div>}
      <div className="cap" aria-live="polite" style={{ textAlign: 'center', minHeight: 16, marginTop: -6, color: 'var(--candle)', opacity: .9 }}>
        {stage === 'sealed' && 'Tap the seal'}
        {stage === 'peek' && 'Pull the card'}
        {stage === 'flip' && 'And the fee is'}
        {stage === 'done' && propS === 'hint' && 'One more card · Tap to open'}
        {stage === 'done' && propS === 'open' && 'Tap to put it away'}
        {stage === 'done' && propS === 'stack' && 'Tap the cards to read again'}
      </div>
    </div>
  );
}

let _glow: THREE.Texture | null = null;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); _glow = new THREE.CanvasTexture(c); return _glow;
}
