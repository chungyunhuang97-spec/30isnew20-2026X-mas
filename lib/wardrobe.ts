import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { figureMaterial, guardNaN, HEAD_Y, type FigureParts } from './figure';
import { buildFace, type FaceId } from './figureFace';

/** 換裝：Blender 做好的衣服、頭髮（public/models），和程式做的五官 */
/**
 * 衣服：main 是可以換色的那一件（褲子、皮帶、滾邊維持原色）。
 * skip：跟原色太接近的色票不列出。名稱不帶顏色，因為顏色可以換。
 */
export const OUTFITS = [
  { id: '307', name: '高領毛衣', main: '307_top', skip: ['wine'], orig: '#8e2a35' },
  { id: '309', name: '風衣', main: '309_coat', skip: ['camel'], orig: '#c9a06a' },
  { id: '310', name: '飛行外套', main: '310_jacket', skip: [], orig: '#5e6b3a' },
  { id: '311', name: '聖誕毛衣', main: '311_top', skip: ['forest'], orig: '#1f5a37' },
  { id: '312', name: '帽T', main: '312_top', skip: ['cream'], orig: '#ece7dc' },
  { id: '313', name: '短版開襟衫', main: '313_cardigan', skip: [], orig: '#6d4127' },
  { id: '314', name: '毛衣配皮裙', main: '314_top', skip: ['forest'], orig: '#24493a' },
  { id: '315', name: '絲絨洋裝', main: '315_dress', skip: ['wine'], orig: '#7c1622' },
] as const;
/** 衣服色票（照邀請函 dress code：黑白灰、大地色、酒紅、森林綠） */
export const OUTFIT_COLORS = [
  { id: 'black', name: '墨黑', hex: '#1d1b1b' },
  { id: 'gray', name: '霧灰', hex: '#8c8781' },
  { id: 'camel', name: '駝色', hex: '#b08a62' },
  { id: 'wine', name: '酒紅', hex: '#6e1f2a' },
  { id: 'forest', name: '森林綠', hex: '#2f4a3a' },
  { id: 'cream', name: '米白', hex: '#e9e1d3' },
] as const;
export const outfitColorsFor = (id?: string | null) => { const o = OUTFITS.find(x => x.id === id); return o ? OUTFIT_COLORS.filter(c => !(o.skip as readonly string[]).includes(c.id)) : []; };
export const HAIRS = [
  { id: '300', name: '油頭', color: '#141111' },
  { id: '301', name: '層次中長髮', color: '#392921' },
  { id: '302', name: '狼尾短髮', color: '#1a1618' },
  { id: '303', name: '韓系瀏海短髮', color: '#291f19' },
  { id: '304', name: '空氣瀏海長直髮', color: '#4a3022' },
  { id: '305', name: '波浪高馬尾', color: '#181317' },
  { id: '306', name: '奶油鮑伯', color: '#d8c29b' },
  { id: '308', name: '平頭', color: '#bca066' },
] as const;
/** 髮色色票（2026 秋冬：深咖啡、栗子、焦糖、蜂蜜金、灰米、酒紅、銅橘、墨黑） */
export const HAIR_COLORS = ['#1a1414', '#3b2a22', '#6a4430', '#9a6a44', '#d9b26e', '#c9b9a0', '#6e2a32', '#a8552e'];
export type Look = { hair?: string | null; hairColor?: string | null; outfit?: string | null; outfitColor?: string | null; face?: FaceId | null };

/** 穿上衣服後要藏起來的手臂（袖子蓋到哪：0 肩、1 手腕）、大腿（從多高開始藏） */
const HIDE: Record<string, [number, number]> = {
  '307': [.96, .04], '309': [.96, .06], '310': [.96, .04], '311': [.96, .04],
  '312': [.96, .1], '313': [.96, .04], '314': [.96, .07], '315': [.4, .16],
};

/** 模型位置（測試時可改） */
export const MODEL_BASE = { url: '/models' };
/** 每次部署換一個版本號，模型可以放心讓手機長期快取 */
const MV = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ? `?v=${process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA.slice(0, 8)}` : '';
const vurl = (u: string) => u.startsWith(MODEL_BASE.url) ? u + MV : u;
let loader: GLTFLoader | null = null;
const gltfCache = new Map<string, Promise<THREE.Group>>();
const skinCache = new Map<string, Promise<ArrayBuffer>>();
export function loadModel(url: string) { return load(url); }
function load(url: string) {
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  let p = gltfCache.get(url);
  if (!p) { p = loader.loadAsync(vurl(url)).then(g => { g.scene.updateMatrixWorld(true); return g.scene; }); gltfCache.set(url, p); }
  return p;
}
function loadSkin(id: string) {
  let p = skinCache.get(id);
  if (!p) { p = fetch(vurl(`${MODEL_BASE.url}/outfit_${id}.skin.bin`)).then(r => r.arrayBuffer()); skinCache.set(id, p); }
  return p;
}
/** 量化過的頂點先轉回浮點，再把節點的縮放位移烘進幾何，之後物件就在身體座標原點 */
function bakeGeometry(o: THREE.Mesh) {
  const g = o.geometry.clone();
  for (const k of ['position', 'normal', 'tangent'] as const) {
    const a = g.attributes[k] as THREE.BufferAttribute | undefined;
    if (a && !(a.array instanceof Float32Array)) {
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
  }
  g.applyMatrix4(o.matrixWorld);
  return g;
}

/** 頭髮換色：保留貼圖明暗，只換顏色（alpha 255 主色、128 第二色） */
function enableHairRecolor(m: THREE.MeshPhysicalMaterial, color?: string | null) {
  const rc = m.userData.recolor; if (!rc) return;
  m.userData.uMain = { value: new THREE.Color(color || rc.mainDefault) };
  // 沒有第二色的髮型（例如 300、304），第二色跟著主色走：貼圖邊緣被濾成半透明的地方才不會留下原本的深色細紋
  m.userData.uAccent = { value: new THREE.Color(rc.accentDefault || color || rc.mainDefault) };
  m.userData.accentFollows = !rc.accentDefault;
  m.onBeforeCompile = sh => {
    sh.uniforms.uMain = m.userData.uMain; sh.uniforms.uAccent = m.userData.uAccent;
    sh.uniforms.uRefMain = { value: Math.pow(rc.mainRefLuma, 2.2) };
    sh.uniforms.uRefAcc = { value: Math.pow(rc.accentRefLuma ?? rc.mainRefLuma, 2.2) };
    sh.fragmentShader = 'uniform vec3 uMain; uniform vec3 uAccent; uniform float uRefMain; uniform float uRefAcc;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        #ifdef USE_MAP
          float mask = texture2D(map, vMapUv).a;
          {
            // alpha 255 主色、128 第二色；UV 邊緣被濾到 0 的也當主色，才不會留下原本的深色細紋
            bool isMain = mask > 0.75 || mask < 0.25;
            float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            float k = clamp(l / max(isMain ? uRefMain : uRefAcc, 1e-3), 0.0, 3.0);
            k = pow(k, 1.35);
            diffuseColor.rgb = (isMain ? uMain : uAccent) * k;
          }
          diffuseColor.a = 1.0;
        #endif`);
  };
  m.customProgramCacheKey = () => 'hair-recolor';
  m.needsUpdate = true;
}
/** 換髮色；hex 是 null 時每個材質回到自己的原色（300 有髮和髮殼兩個材質） */
export function setHairColor(f: FigureParts, hex: string | null) {
  f.head.traverse((o: any) => {
    const u = o.isMesh && o.material.userData; if (!u || !u.uMain) return;
    u.uMain.value.set(hex || u.recolor?.mainDefault || '#3b2a22');
    if (u.accentFollows) u.uAccent.value.copy(u.uMain.value);
  });
}

/** 烘好的幾何每個模型只算一次，所有小人共用（換裝和樹上很多小人時才不會卡） */
const bakedCache = new WeakMap<THREE.Mesh, THREE.BufferGeometry>();
const skinned = new WeakMap<THREE.Mesh, THREE.BufferGeometry>();
function baked(o: THREE.Mesh) { let g = bakedCache.get(o); if (!g) { g = bakeGeometry(o); bakedCache.set(o, g); } return g; }
const wearMats = new Map<string, THREE.Material>();
function wearMaterial(arm: number, leg: number) { const k = arm + ',' + leg; let m = wearMats.get(k); if (!m) { m = figureMaterial(arm, leg); wearMats.set(k, m); } return m; }

async function buildHair(id: string, color?: string | null) {
  const src = await load(`${MODEL_BASE.url}/hair_${id}.glb`);
  const g = new THREE.Group(); g.name = 'hair'; g.position.y = -HEAD_Y; // 模型是身體座標，掛在頭底下要扣掉頭的高度
  src.traverse((o: any) => {
    if (!o.isMesh) return;
    const m = (o.material as THREE.MeshPhysicalMaterial).clone(); m.userData = { ...o.material.userData };
    enableHairRecolor(m, color); guardNaN(m);
    const mesh = new THREE.Mesh(baked(o), m); mesh.userData.noCore = true; g.add(mesh);
  });
  return g;
}
/**
 * 衣服換色：在貼圖上做，保留布料明暗與紋理，只換顏色。
 * 只換跟這件衣服主色同色系的像素（聖誕老人、紅白條紋、logo 這類撞色細節維持原色）。
 * 絲絨的反光色（sheen）一起換，不然深色時會透出原本的紅光。
 */
const texCache = new Map<string, Promise<THREE.Texture>>();
const matCache = new Map<string, Promise<THREE.Material>>();
const rgbToHsl = (r: number, g: number, b: number) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
function imageData(img: CanvasImageSource & { width: number; height: number }) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0);
  return { c, x, d: x.getImageData(0, 0, c.width, c.height) };
}
function loadMask(url: string) {
  return new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = url; });
}
/** mode tint：同色系換成 hex；mode mask：遮罩內的像素換成 hex（蝴蝶結） */
function recolorTexture(key: string, src: THREE.Texture, hex: string, mask?: HTMLImageElement) {
  let p = texCache.get(key);
  if (!p) {
    p = (async () => {
      const img = src.image as CanvasImageSource & { width: number; height: number };
      const { c, x, d } = imageData(img); const a = d.data;
      const m = mask ? imageData(Object.assign(mask, {})).d.data : null;
      const mScale = mask ? mask.width / c.width : 1;
      const t = new THREE.Color(hex); const tr = t.r * 255, tg = t.g * 255, tb = t.b * 255;
      // 分段處理，每段最多 12ms 就讓出畫面，換色時小人照常走動不卡
      const slice = async (step: number, fn: (i: number) => void) => {
        let t0 = performance.now();
        for (let i = 0; i < a.length; i += step) {
          fn(i);
          if ((i & 0xffff) === 0 && performance.now() - t0 > 12) { await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); }
        }
      };
      // 主色：飽和像素的色相中位數；整件偏灰（米白、駝色）就整件換
      const hues: number[] = []; let satSum = 0, n = 0;
      await slice(16, i => { if (a[i + 3] < 8) return; const [h, sa, l] = rgbToHsl(a[i] / 255, a[i + 1] / 255, a[i + 2] / 255); if (l < .03) return; satSum += sa; n++; if (sa > .2) hues.push(h); });
      hues.sort((p, q) => p - q); const domH = hues.length ? hues[hues.length >> 1] : 0; const lowSat = n ? satSum / n < .22 : true;
      const hueW = (r: number, g: number, b: number) => {
        if (lowSat) return 1;
        const [h, sa, l] = rgbToHsl(r / 255, g / 255, b / 255);
        if (l < .03) return 1; // UV 外的黑邊跟著換，避免邊緣留線
        if (sa < .12) return 0; // 白點、白色圖案保留
        const dh = Math.min(Math.abs(h - domH), 360 - Math.abs(h - domH));
        return dh < 28 ? 1 : dh > 45 ? 0 : 1 - (dh - 28) / 17;
      };
      const W = new Float32Array(a.length >> 2);
      let ref = 0, rn = 0;
      await slice(4, i => {
        const p = i >> 2;
        const w = mask ? m![((Math.floor(p / c.width) * mScale | 0) * mask.width + ((p % c.width) * mScale | 0)) * 4] / 255 : hueW(a[i], a[i + 1], a[i + 2]);
        W[p] = w;
        if (a[i + 3] >= 8 && w > .99) { ref += .2126 * a[i] + .7152 * a[i + 1] + .0722 * a[i + 2]; rn++; }
      });
      ref = rn ? ref / rn : 128;
      await slice(4, i => {
        const w = W[i >> 2]; if (w <= 0) return;
        const k = Math.min(2.2, (.2126 * a[i] + .7152 * a[i + 1] + .0722 * a[i + 2]) / ref);
        a[i] = a[i] * (1 - w) + Math.min(255, tr * k) * w; a[i + 1] = a[i + 1] * (1 - w) + Math.min(255, tg * k) * w; a[i + 2] = a[i + 2] * (1 - w) + Math.min(255, tb * k) * w;
      });
      x.putImageData(d, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = src.flipY; tex.channel = src.channel;
      tex.wrapS = src.wrapS; tex.wrapT = src.wrapT; tex.anisotropy = src.anisotropy;
      return tex;
    })();
    texCache.set(key, p);
  }
  return p;
}
const BOW_RED = '#9a1c2a';
/** 這件衣服這個顏色要用的材質；不用換色就回原本的材質 */
async function outfitMaterial(outfitId: string, color: string | null | undefined, src: THREE.MeshPhysicalMaterial): Promise<THREE.Material> {
  const o = OUTFITS.find(x => x.id === outfitId); const c = OUTFIT_COLORS.find(x => x.id === color);
  const isMain = !!o && src.name === o.main;
  const isBow = outfitId === '315' && color === 'cream' && src.name === '315_trim'; // 洋裝換米白時，蝴蝶結改紅色
  if (!c || !src.map || (!isMain && !isBow)) return src;
  const key = `${outfitId}:${color}:${src.name}`;
  let p = matCache.get(key);
  if (!p) {
    p = (async () => {
      const m = src.clone() as THREE.MeshPhysicalMaterial;
      if (isBow) m.map = await recolorTexture(key, src.map!, BOW_RED, await loadMask(vurl(`${MODEL_BASE.url}/outfit_315.bow.png`)));
      else {
        m.map = await recolorTexture(key, src.map!, c.hex);
        if (m.sheen && m.sheenColor) { // 反光跟著換色，亮度維持原本的
          const l0 = m.sheenColor.r * .2126 + m.sheenColor.g * .7152 + m.sheenColor.b * .0722;
          const tc = new THREE.Color(c.hex); const l1 = tc.r * .2126 + tc.g * .7152 + tc.b * .0722;
          m.sheenColor.copy(tc).multiplyScalar(l1 > 0 ? Math.min(3, l0 / l1) : 1);
        }
      }
      m.needsUpdate = true;
      return guardNaN(m);
    })();
    matCache.set(key, p);
  }
  return p;
}

async function buildOutfit(id: string, f: FigureParts, color?: string | null) {
  const [src, buf] = await Promise.all([load(`${MODEL_BASE.url}/outfit_${id}.glb`), loadSkin(id)]);
  const len = new Uint32Array(buf, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as { meshes: { name: string; n: number }[] };
  let off = 4 + len + ((4 - (4 + len) % 4) % 4);
  const skins = new Map<string, Uint8Array>();
  for (const m of head.meshes) { skins.set(m.name, new Uint8Array(buf, off, m.n * 8)); off += m.n * 8; }
  const g = new THREE.Group(); g.name = 'outfit';
  src.traverse((o: any) => {
    if (!o.isMesh) return;
    let geo = skinned.get(o);
    if (!geo) {
      geo = baked(o).clone(); const n = geo.attributes.position.count, s = skins.get(o.name);
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      if (s && s.length === n * 8) for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = s[i * 8 + k]; sw[i * 4 + k] = s[i * 8 + 4 + k] / 255; }
      else for (let i = 0; i < n; i++) sw[i * 4] = 1; // 對不上就整件跟身體走
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      skinned.set(o, geo);
    }
    const mesh = new THREE.SkinnedMesh(geo, guardNaN(o.material as THREE.Material)); mesh.frustumCulled = false; mesh.userData.noCore = true;
    mesh.bind(f.skin.skeleton, f.skin.bindMatrix);
    g.add(mesh);
  });
  if (color) await Promise.all(g.children.map(async ch => { const me = ch as THREE.Mesh; me.material = await outfitMaterial(id, color, me.material as THREE.MeshPhysicalMaterial).catch(() => me.material as THREE.Material); }));
  return g;
}

const baseMat = new WeakMap<FigureParts, THREE.Material>();
const token = new WeakMap<FigureParts, number>();
/** 換上整套造型。模型下載完才換上去；連續快速切換時只套最後一次 */
export async function applyLook(f: FigureParts, look: Look, prepare?: (o: THREE.Object3D) => Promise<unknown>) {
  const t = (token.get(f) || 0) + 1; token.set(f, t);
  const [hair, outfit] = await Promise.all([
    look.hair ? buildHair(look.hair, look.hairColor).catch(() => null) : null,
    look.outfit ? buildOutfit(look.outfit, f, look.outfitColor).catch(() => null) : null,
  ]);
  if (token.get(f) !== t) return;
  // 先在背景把新衣服、新頭髮的材質編譯好再換上，換上那一格不會頓
  if (prepare) { const tmp = new THREE.Group(); if (hair) tmp.add(hair); if (outfit) tmp.add(outfit); await prepare(tmp).catch(() => {}); if (hair) tmp.remove(hair); if (outfit) tmp.remove(outfit); if (token.get(f) !== t) return; }
  for (const o of [...f.head.children]) if (o.name === 'hair' || o.name === 'face') f.head.remove(o);
  for (const o of [...f.body.children]) if (o.name === 'outfit') f.body.remove(o);
  if (hair) f.head.add(hair);
  const face = buildFace(look.face); if (face) f.head.add(face);
  if (!baseMat.has(f)) baseMat.set(f, f.skin.material as THREE.Material);
  if (outfit) {
    f.body.add(outfit);
    const [arm, leg] = HIDE[look.outfit!] || [.96, 0];
    f.skin.material = wearMaterial(arm, leg);
  } else f.skin.material = baseMat.get(f)!;
}
/** 先在背景下載，之後換裝不用等 */
export function preloadLook(look: Look) {
  if (look.hair) load(`${MODEL_BASE.url}/hair_${look.hair}.glb`).then(src => src.traverse((o: any) => { if (o.isMesh) baked(o); })).catch(() => {});
  if (look.outfit) { load(`${MODEL_BASE.url}/outfit_${look.outfit}.glb`).then(src => src.traverse((o: any) => { if (o.isMesh) baked(o); })).catch(() => {}); loadSkin(look.outfit).catch(() => {}); }
}
/** 一件一件在背景下載全部模型，每件之間讓出時間給畫面，不會一次卡住 */
export function preloadAll(first: Look, cancelled: () => boolean) {
  const q: Look[] = ([...HAIRS.map(h => ({ hair: h.id })), ...OUTFITS.map(o => ({ outfit: o.id }))] as Look[])
    .sort((a, b) => Number(b.hair === first.hair || b.outfit === first.outfit) - Number(a.hair === first.hair || a.outfit === first.outfit));
  const idle = (cb: () => void) => ((window as any).requestIdleCallback ? (window as any).requestIdleCallback(cb, { timeout: 1500 }) : setTimeout(cb, 300));
  const next = async () => {
    const l = q.shift(); if (!l || cancelled()) return;
    try { await Promise.all([l.hair ? load(`${MODEL_BASE.url}/hair_${l.hair}.glb`).then(src => src.traverse((o: any) => { if (o.isMesh) baked(o); })) : null, l.outfit ? load(`${MODEL_BASE.url}/outfit_${l.outfit}.glb`).then(src => src.traverse((o: any) => { if (o.isMesh) baked(o); })) : null, l.outfit ? loadSkin(l.outfit) : null]); } catch { }
    idle(next);
  };
  idle(next);
}
