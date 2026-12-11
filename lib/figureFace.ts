import * as THREE from 'three';
import { headD } from './figureMesh';
import { guardNaN } from './figure';

/** 五官：貼在頭的正面（頭座標，頭中心為原點）。null 是沒有五官的原始小人 */
export const FACES = [
  { id: 'bean', name: '豆豆' },
  { id: 'round', name: '圓圓' },
  { id: 'lash', name: '睫毛紅唇' },
  { id: 'berry', name: '莓果鼻' },
  { id: 'smile', name: '開心笑' },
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
    ao: new THREE.MeshBasicMaterial({ color: '#6a2e22', map: bt, transparent: true, opacity: .32, depthWrite: false }),
    mouth: new THREE.MeshPhysicalMaterial({ color: '#4a1414', roughness: .35, clearcoat: .6 }),
    lip: new THREE.MeshPhysicalMaterial({ color: '#b3122a', roughness: .18, clearcoat: 1, clearcoatRoughness: .05, sheen: .5, sheenColor: new THREE.Color('#ff8a9a'), envMapIntensity: 1.3 }),
    tongue: new THREE.MeshPhysicalMaterial({ color: '#e0707a', roughness: .35, clearcoat: .6 }),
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
/** 眼窩陰影：貼在臉皮上的淡暗圈，讓鼓起來的眼睛有落地感 */
function ao(g: THREE.Group, x: number, y: number, r: number, k = 1) {
  const { p, n } = onHead(x, y, .0006);
  const c = new THREE.Mesh(new THREE.CircleGeometry(r * S, 32), mats().ao);
  c.position.copy(p); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); c.renderOrder = 1; (c.material as any).opacity; c.scale.setScalar(k);
  g.add(c);
}
const arc = (cx: number, cy: number, w: number, h: number, n = 9): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * 2 - 1; return [cx + t * w, cy + h * (1 - t * t)] as [number, number]; });

export function buildFace(id: FaceId | null | undefined): THREE.Group | null {
  if (!id) return null;
  const g = new THREE.Group(); g.name = 'face';
  const m = mats();
  switch (id) {
    case 'bean': { // 直立的小膠囊眼（鼓起的黑樹脂），嘴巴是壓進臉皮的一小道凹痕
      for (const s of [-1, 1]) { ao(g, .036 * s, -.008, .02); blob(g, .036 * s, -.006, .0085, .0135, .0075, m.ink); }
      stroke(g, [[-.007, -.047], [.007, -.047]], .0016, m.mouth, -.0004);
      break;
    }
    case 'round': { // 鼓出來的白色眼球，黑瞳置中稍微往下
      for (const s of [-1, 1]) {
        ao(g, .038 * s, -.008, .034);
        blob(g, .038 * s, -.004, .021, .021, .014, m.white);
        blob(g, .0375 * s, -.007, .0128, .0135, .0068, m.ink, .0108);
      }
      break;
    }
    case 'lash': { // 杏仁白眼、藍綠瞳、立體上翹睫毛、腮紅、立體紅唇
      for (const s of [-1, 1]) {
        ao(g, .037 * s, -.006, .03);
        blob(g, .037 * s, -.002, .019, .016, .011, m.white, 0, -.12 * s);
        blob(g, .036 * s, -.004, .0108, .0118, .005, m.iris, .0092);
        blob(g, .036 * s, -.004, .0052, .006, .003, m.ink, .0128);
        // 三根睫毛從上眼瞼往外上方彎出去，根部粗、尖端細
        for (const k of [0, 1, 2]) {
          const bx = (.03 + k * .009) * s, by = .012 - k * .0035;
          const { p, n } = onHead(bx, by, .0075);
          const up = new THREE.Vector3(0, 1, 0), out = new THREE.Vector3(s, 0, 0);
          const l = (.009 + k * .002) * S;
          taper(g, [p, p.clone().addScaledVector(up, l * .55).addScaledVector(n, l * .45).addScaledVector(out, l * .25 * (k + 1) / 2),
            p.clone().addScaledVector(up, l * .95).addScaledVector(n, l * .35).addScaledVector(out, l * .6 * (k + 1) / 2)], .0014, m.ink);
        }
      }
      blushes(g, .066, -.032, .016);
      // 紅唇：上唇兩瓣、下唇一瓣，置中
      for (const s of [-1, 1]) blob(g, .0033 * s, -.0462, .0066, .0036, .0042, m.lip, .0002, .12 * s);
      blob(g, 0, -.0506, .0092, .0047, .0048, m.lip, .0002);
      break;
    }
    case 'berry': { // 兩顆靠近的小黑豆眼，下面一顆鼓鼓的紅莓果鼻
      for (const s of [-1, 1]) { ao(g, .016 * s, -.006, .013); blob(g, .016 * s, -.004, .0055, .0055, .0055, m.ink); }
      ao(g, 0, -.03, .02);
      blob(g, 0, -.026, .0105, .0095, .0115, m.berry);
      break;
    }
    case 'smile': { // 開心：隆起的月牙眼、鼓鼓的蘋果肌、張開的笑嘴和小舌頭
      for (const s of [-1, 1]) {
        const pts = arc(.038 * s, -.006, .0125, .0075, 9).map(([x, y]) => onHead(x, y, .0022).p);
        taper(g, pts, .0034, m.ink, true);
        blob(g, .06 * s, -.031, .011, .0078, .003, m.cheek);
      }
      blushes(g, .06, -.031, .022);
      blob(g, 0, -.042, .0115, .0075, .0035, m.mouth, 0);
      blob(g, 0, -.0465, .0068, .0036, .0028, m.tongue, .0026);
      break;
    }
    case 'curious': { // 大顆鼓起的黑眼、雀斑
      for (const s of [-1, 1]) {
        ao(g, .039 * s, -.009, .03);
        blob(g, .039 * s, -.006, .016, .019, .012, m.ink);
        for (const [fx, fy] of [[.06, -.026], [.067, -.032], [.058, -.036]]) blob(g, fx * s, fy, .0017, .0017, .0007, mats().berry);
      }
      break;
    }
  }
  return g;
}
