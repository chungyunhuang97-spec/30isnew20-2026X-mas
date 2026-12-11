import * as THREE from 'three';
import { headD } from './figureMesh';
import { guardNaN } from './figure';

/** 五官：貼在頭的正面（頭座標，頭中心為原點）。null 是沒有五官的原始小人 */
export const FACES = [
  { id: 'bean', name: '豆豆' },
  { id: 'sparkle', name: '大眼亮瞳' },
  { id: 'wry', name: '瞇眼苦笑' },
  { id: 'sleepy', name: '慵懶半眼' },
  { id: 'berry', name: '莓果鼻' },
  { id: 'curious', name: '好奇' },
] as const;
export type FaceId = typeof FACES[number]['id'];

const grad = (x: number, y: number, z: number) => {
  const e = .001, gx = headD(x + e, y, z) - headD(x - e, y, z), gy = headD(x, y + e, z) - headD(x, y - e, z), gz = headD(x, y, z + e) - headD(x, y, z - e);
  return new THREE.Vector3(gx, gy, gz).normalize();
};
/** 從正前方往頭打一條線，找到臉皮上的點和法線 */
const S = 1.3; // 整組放大：網站上小人只有約 220px 高，五官太細會看不到
const DROP = .016; // 整組五官往下放一點，比例比較可愛
function onHead(x: number, y: number, lift = 0) {
  x *= S; y = y * S - DROP; lift *= S;
  let z = .2;
  for (let i = 0; i < 40; i++) { const d = headD(x, y, z); z -= d; if (Math.abs(d) < 1e-5) break; }
  const n = grad(x, y, z);
  return { p: new THREE.Vector3(x, y, z).addScaledVector(n, lift), n };
}

let M: Record<string, THREE.Material> | null = null;
function mats() {
  if (M) return M;
  const blush = document.createElement('canvas'); blush.width = blush.height = 64;
  const g = blush.getContext('2d')!, rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(.55, 'rgba(255,255,255,.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  const bt = new THREE.CanvasTexture(blush); bt.colorSpace = THREE.SRGBColorSpace;
  M = {
    ink: new THREE.MeshPhysicalMaterial({ color: '#0d0a0b', roughness: .08, metalness: 0, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.6 }),
    white: new THREE.MeshPhysicalMaterial({ color: '#f7f2ea', roughness: .32, clearcoat: .8, clearcoatRoughness: .15, emissive: new THREE.Color('#f7f2ea'), emissiveIntensity: .35 }),
    iris: new THREE.MeshPhysicalMaterial({ color: '#2d6a86', roughness: .1, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.4 }),
    berry: new THREE.MeshPhysicalMaterial({ color: '#c8122a', roughness: .3, clearcoat: .9, sheen: .4, sheenColor: new THREE.Color('#ff9aa6') }),
    shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    blush: new THREE.MeshBasicMaterial({ color: '#ff7f73', map: bt, transparent: true, opacity: .55, depthWrite: false }),
    mouth: new THREE.MeshPhysicalMaterial({ color: '#4a1414', roughness: .35, clearcoat: .6 }),
    lip: new THREE.MeshPhysicalMaterial({ color: '#b3122a', roughness: .18, clearcoat: 1, clearcoatRoughness: .05, sheen: .5, sheenColor: new THREE.Color('#ff8a9a'), envMapIntensity: 1.3 }),
    tongue: new THREE.MeshPhysicalMaterial({ color: '#e0707a', roughness: .35, clearcoat: .6 }),
    brown: new THREE.MeshPhysicalMaterial({ color: '#6b3a22', roughness: .12, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.3 }),
    lid: new THREE.MeshPhysicalMaterial({ color: '#2a1612', roughness: .4, clearcoat: .5 }),
    cheek: new THREE.MeshPhysicalMaterial({ color: '#ffa898', roughness: .6, sheen: .8, sheenColor: new THREE.Color('#ffd6cc'), emissive: new THREE.Color('#ff8f80'), emissiveIntensity: .25 }),
  };
  for (const k in M) guardNaN(M[k]);
  return M;
}

/** 貼在臉上的扁橢球（眼睛、鼻子）。w、h 是寬高半徑，d 是凸出的厚度 */
function blob(g: THREE.Group, x: number, y: number, w: number, h: number, d: number, m: THREE.Material, lift = 0, tilt = 0) {
  const { p, n } = onHead(x, y, lift);
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), m);
  s.scale.set(w * S, h * S, d * S);
  s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  if (tilt) s.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt));
  s.position.copy(p);
  g.add(s); return s;
}
/** 上緣被眼皮切平的橢球（半眼）：lidY 以上的部分不畫 */
function lidBlob(g: THREE.Group, x: number, y: number, w: number, h: number, d: number, m: THREE.Material, lift: number, lidY: number) {
  const { p, n } = onHead(x, y, lift);
  const ts = Math.acos(Math.max(-.95, Math.min(.95, (lidY - y) / h)));
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, ts, Math.PI - ts), m);
  s.scale.set(w * S, h * S, d * S);
  s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  s.position.copy(p);
  g.add(s); return s;
}
/** 沿著臉皮畫一條線（嘴巴、瞇眼、睫毛、眉毛） */
function stroke(g: THREE.Group, pts: [number, number][], r: number, m: THREE.Material, lift = .0012) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => onHead(x, y, lift).p));
  const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r * S, 8, false), m);
  for (const e of [0, 1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(r * S, 10, 8), m); c.position.copy(curve.getPoint(e)); g.add(c); }
  g.add(t);
}
/** 尾端漸細的管子（立體睫毛、月牙眼）。both=true 兩端都細 */
function taper(g: THREE.Group, pts: THREE.Vector3[], r0: number, m: THREE.Material, both = false) {
  const c = new THREE.CatmullRomCurve3(pts), N = 20, R = 10, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    // 截面用「頭的法線」和「切線×法線」當座標軸，不會扭成緞帶
    const t = i / N, p = c.getPoint(t), tg = c.getTangent(t), hn = p.clone().normalize();
    const bn = new THREE.Vector3().crossVectors(tg, hn).normalize(), nn = new THREE.Vector3().crossVectors(bn, tg).normalize();
    const r = r0 * S * (both ? Math.max(.12, Math.sin(Math.PI * t)) : 1 - t * .82);
    for (let j = 0; j < R; j++) { const a = j / R * Math.PI * 2; const v = p.clone().addScaledVector(nn, Math.cos(a) * r * (both ? .75 : 1)).addScaledVector(bn, Math.sin(a) * r); pos.push(v.x, v.y, v.z); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R, cc = a + R, d = b + R; idx.push(a, b, cc, b, d, cc); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m); g.add(mesh);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r0 * S * (both ? .12 : 1), 10, 8), m); cap.position.copy(c.getPoint(0)); g.add(cap);
}
function blushes(g: THREE.Group, x: number, y: number, r: number) {
  for (const s of [-1, 1]) {
    const { p, n } = onHead(x * s, y, .0016);
    const c = new THREE.Mesh(new THREE.CircleGeometry(r * S, 32), mats().blush);
    c.scale.y = .7; c.position.copy(p); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); c.renderOrder = 2;
    g.add(c);
  }
}
const arc = (cx: number, cy: number, w: number, h: number, n = 9): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * 2 - 1; return [cx + t * w, cy + h * (1 - t * t)] as [number, number]; });

export function buildFace(id: FaceId | string | null | undefined): THREE.Group | null {
  if (!id) return null;
  const g = new THREE.Group(); g.name = 'face';
  const m = mats();
  if (!FACES.some(f => f.id === id)) id = 'bean'; // 已經停用的五官改成豆豆
  switch (id) {
    case 'bean': { // 直立的小膠囊眼（鼓起的黑樹脂），嘴巴是壓進臉皮的一小道凹痕
      for (const s of [-1, 1]) { blob(g, .036 * s, -.006, .0085, .0135, .0075, m.ink); }
      stroke(g, [[-.007, -.047], [.007, -.047]], .0016, m.mouth, -.0004);
      break;
    }
    case 'berry': { // 兩顆靠近的小黑豆眼，下面一顆鼓鼓的紅莓果鼻
      for (const s of [-1, 1]) { blob(g, .016 * s, -.004, .0055, .0055, .0055, m.ink); }
      blob(g, 0, -.026, .0105, .0095, .0115, m.berry);
      break;
    }
    case 'sparkle': { // 大眼亮瞳：大白眼、深棕大瞳孔、兩顆反光、粗上眼線，小小張開的笑嘴
      for (const sg of [-1, 1]) {
        blob(g, .038 * sg, -.004, .0175, .02, .0075, m.white);
        blob(g, .037 * sg, -.006, .0125, .0158, .0055, m.brown, .0042);
        blob(g, .037 * sg, -.007, .0062, .0078, .0032, m.ink, .0074);
        blob(g, (.037 + .0045 * sg * -1) * sg + 0, .0015, .0034, .0038, .002, m.shine, .0098);
        blob(g, (.037 - .004) * sg + .0062 * sg, -.0125, .0016, .0016, .0012, m.shine, .0094);
        const pts = arc(.038 * sg, .0115, .0185, .0045, 9).map(([x, y]) => onHead(x, y, .0052).p);
        taper(g, pts, .0026, m.lid, true);
      }
      blushes(g, .064, -.034, .014);
      blob(g, 0, -.046, .0078, .0052, .0026, m.mouth, 0);
      blob(g, 0, -.0488, .0046, .0024, .0022, m.tongue, .0018);
      break;
    }
    case 'wry': { // 瞇眼苦笑：彎成 ∩ 的閉眼、往中間抬高的八字眉、張開笑嘴
      for (const sg of [-1, 1]) {
        const pts = arc(.038 * sg, -.009, .0135, .0085, 9).map(([x, y]) => onHead(x, y, .0018).p);
        taper(g, pts, .0028, m.ink, true);
        const br = [[.026 * sg, .03], [.038 * sg, .025], [.05 * sg, .0215]].map(([x, y]) => onHead(x, y, .0014).p);
        taper(g, br, .0018, m.lid, true);
      }
      blushes(g, .062, -.03, .015);
      blob(g, 0, -.043, .011, .0068, .003, m.mouth, 0);
      blob(g, 0, -.0466, .0064, .0032, .0024, m.tongue, .0022);
      break;
    }
    case 'sleepy': { // 慵懶半眼：上半被平平的眼皮蓋住的大棕眼，一點反光，很短的小嘴
      for (const sg of [-1, 1]) {
        const lidY = .004;
        lidBlob(g, .038 * sg, -.006, .0175, .0165, .0072, m.white, 0, lidY);
        lidBlob(g, .036 * sg, -.009, .012, .0125, .0052, m.brown, .004, lidY);
        lidBlob(g, .036 * sg, -.009, .0058, .0062, .003, m.ink, .007, lidY);
        blob(g, .032 * sg, .0005, .0026, .0022, .0016, m.shine, .0094);
        const pts = [[.019, .0055], [.03, .0058], [.042, .0055], [.056, .0035]].map(([x, y]) => onHead(x * sg, y, .0058).p);
        taper(g, pts, .0026, m.lid, true);
      }
      stroke(g, [[-.0045, -.047], [.0045, -.047]], .0013, m.mouth, -.0004);
      break;
    }
    case 'curious': { // 大顆鼓起的黑眼、雀斑
      for (const s of [-1, 1]) {
        blob(g, .039 * s, -.006, .016, .019, .012, m.ink);
        for (const [fx, fy] of [[.06, -.026], [.067, -.032], [.058, -.036]]) blob(g, fx * s, fy, .0017, .0017, .0007, mats().berry);
      }
      break;
    }
  }
  return g;
}
