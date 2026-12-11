import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { figureMaterial, guardNaN, HEAD_Y, type FigureParts } from './figure';
import { buildFace, type FaceId } from './figureFace';

/** 換裝：Blender 做好的衣服、頭髮（public/models），和程式做的五官 */
export const OUTFITS = [
  { id: '307', name: '酒紅高領毛衣' },
  { id: '309', name: '駝色風衣' },
  { id: '310', name: '飛行外套' },
  { id: '311', name: '聖誕毛衣' },
  { id: '312', name: '奶油帽T' },
  { id: '313', name: '短版開襟衫' },
  { id: '314', name: '毛衣配皮裙' },
  { id: '315', name: '絲絨洋裝' },
] as const;
export const HAIRS = [
  { id: '300', name: '油頭', color: '#141111' },
  { id: '301', name: '層次中長髮', color: '#392921' },
  { id: '302', name: '狼尾短髮', color: '#1a1618' },
  { id: '303', name: '韓系瀏海短髮', color: '#291f19' },
  { id: '304', name: '空氣瀏海長直髮', color: '#4a3022' },
  { id: '305', name: '波浪高馬尾', color: '#181317' },
  { id: '306', name: '奶油鮑伯', color: '#d8c29b' },
  { id: '308', name: '金色平頭', color: '#bca066' },
] as const;
/** 髮色色票（2026 秋冬：深咖啡、栗子、焦糖、蜂蜜金、灰米、酒紅、銅橘、墨黑） */
export const HAIR_COLORS = ['#1a1414', '#3b2a22', '#6a4430', '#9a6a44', '#d9b26e', '#c9b9a0', '#6e2a32', '#a8552e'];
export type Look = { hair?: string | null; hairColor?: string | null; outfit?: string | null; face?: FaceId | null };

/** 穿上衣服後要藏起來的手臂（袖子蓋到哪：0 肩、1 手腕）、大腿（從多高開始藏） */
const HIDE: Record<string, [number, number]> = {
  '307': [.96, .04], '309': [.96, .06], '310': [.96, .04], '311': [.96, .04],
  '312': [.96, .1], '313': [.96, .04], '314': [.96, .07], '315': [.4, .16],
};

/** 模型位置（測試時可改） */
export const MODEL_BASE = { url: '/models' };
let loader: GLTFLoader | null = null;
const gltfCache = new Map<string, Promise<THREE.Group>>();
const skinCache = new Map<string, Promise<ArrayBuffer>>();
export function loadModel(url: string) { return load(url); }
function load(url: string) {
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  let p = gltfCache.get(url);
  if (!p) { p = loader.loadAsync(url).then(g => { g.scene.updateMatrixWorld(true); return g.scene; }); gltfCache.set(url, p); }
  return p;
}
function loadSkin(id: string) {
  let p = skinCache.get(id);
  if (!p) { p = fetch(`${MODEL_BASE.url}/outfit_${id}.skin.bin`).then(r => r.arrayBuffer()); skinCache.set(id, p); }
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
async function buildOutfit(id: string, f: FigureParts) {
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
  return g;
}

const baseMat = new WeakMap<FigureParts, THREE.Material>();
const token = new WeakMap<FigureParts, number>();
/** 換上整套造型。模型下載完才換上去；連續快速切換時只套最後一次 */
export async function applyLook(f: FigureParts, look: Look) {
  const t = (token.get(f) || 0) + 1; token.set(f, t);
  const [hair, outfit] = await Promise.all([
    look.hair ? buildHair(look.hair, look.hairColor).catch(() => null) : null,
    look.outfit ? buildOutfit(look.outfit, f).catch(() => null) : null,
  ]);
  if (token.get(f) !== t) return;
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
