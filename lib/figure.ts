import * as THREE from 'three';

/** 小人：大頭、圓身、短手短腳，果凍質感。臉畫在頭的表面（球面 UV，2:1 貼圖，正面在 u=.25） */
export const HEAD_R = .21;
export const HEAD_Y = .5;
export const FACE_W = 1024, FACE_H = 512;

/** 光芯呼吸：0 到 1，Tree3D 每格呼叫 breatheFigure 更新 */
const glowU = { value: 1 };
const GOLD = new THREE.Color('#F2C98A');

export function figureMaterial(gold = .1) {
  // 霧面果凍：半透、柔霧表面、體內散射成淺冰白，邊緣一圈亮邊，中央透出暖金光芯
  // gold：這個部位被金芯照到的程度（身體最強、頭與手腳較弱）
  const m = new THREE.MeshPhysicalMaterial({
    color: '#a9bfe6', roughness: .34, envMapIntensity: .55, metalness: 0,
    transmission: .72, thickness: .6, ior: 1.33, dispersion: .25,
    attenuationColor: new THREE.Color('#b9cdea'), attenuationDistance: .9,
    clearcoat: 1, clearcoatRoughness: .12, specularIntensity: .8,
    sheen: .3, sheenRoughness: .6, sheenColor: new THREE.Color('#cfe0ff'),
  });
  m.onBeforeCompile = sh => {
    sh.uniforms.uGold = { value: GOLD }; sh.uniforms.uGlow = glowU; sh.uniforms.uK = { value: gold };
    sh.fragmentShader = 'uniform vec3 uGold;\nuniform float uGlow;\nuniform float uK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      float nvF = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
      float frF = pow(1.0 - nvF, 3.0);
      float br = .7 + .3 * uGlow;
      // 體內散射：厚處泛出霧白冰藍，往邊緣漸透
      outgoingLight += vec3(.55, .70, 1.0) * (pow(nvF, 1.4) * .34 + .06);
      // 暖金光芯：從中央透出來，往外散開
      vec3 coreC = uGold * vec3(1.0, .8, .34);
      outgoingLight += coreC * (pow(nvF, 5.0) * 1.25 + pow(nvF, 2.0) * .45) * uK * br;
      // 下緣與肩頭被身體的金芯照到，隱約透金
      outgoingLight += uGold * max(0.0, -normal.y) * (1.0 - frF) * .45 * (1.0 - uK) * br;
      outgoingLight += uGold * smoothstep(.2, .75, 1.0 - nvF) * (1.0 - frF) * (.06 + uK * .16) * br;
      // 亮邊：外圈一圈柔亮
      outgoingLight += mix(vec3(.92, .96, 1.0), uGold, .2) * frF * .75;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'jelly-gold-' + gold;
  return m;
}

/** 果凍裡面的暖金光芯，透過霧面看起來會散開 */
export function coreMaterial() {
  return new THREE.MeshStandardMaterial({ color: '#000000', emissive: GOLD.clone(), emissiveIntensity: .9, roughness: 1 });
}

let coreMatRef: THREE.MeshStandardMaterial | null = null;
/** 光芯慢慢呼吸（約 4 秒一次） */
export function breatheFigure(t: number) {
  const k = .5 + .5 * Math.sin(t * 1.55);
  glowU.value = k;
  if (coreMatRef) coreMatRef.emissiveIntensity = .7 + k * .5;
}

/** 臉的筆畫層：比頭大一點點的球，透明底，筆畫有亮面 */
export function faceMaterial(map: THREE.Texture | null) {
  return new THREE.MeshPhysicalMaterial({ map, transparent: true, alphaTest: .02, depthWrite: false, roughness: .18, clearcoat: 1, clearcoatRoughness: .1, polygonOffset: true, polygonOffsetFactor: -2 });
}

export type FigureParts = {
  g: THREE.Group; root: THREE.Group; body: THREE.Group; head: THREE.Mesh; face: THREE.Mesh;
  armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group;
};

let shared: { head: THREE.SphereGeometry; face: THREE.SphereGeometry; torso: THREE.SphereGeometry; limb: THREE.CapsuleGeometry; leg: THREE.CapsuleGeometry } | null = null;
function geos() {
  if (!shared) shared = {
    head: new THREE.SphereGeometry(HEAD_R, 48, 32),
    face: new THREE.SphereGeometry(HEAD_R * 1.006, 48, 32),
    torso: new THREE.SphereGeometry(1, 32, 24),
    limb: new THREE.CapsuleGeometry(.04, .06, 6, 12),
    leg: new THREE.CapsuleGeometry(.047, .05, 6, 12),
  };
  return shared;
}

let coreMat: THREE.Material | null = null;
const torsoMats = new WeakMap<THREE.Material, THREE.Material>();
/** 身體用金芯比較強的版本 */
function torsoMat(mat: THREE.Material) { let t = torsoMats.get(mat); if (!t) { t = figureMaterial(1); torsoMats.set(mat, t); } return t; }
export function buildFigure(mat: THREE.Material, faceTex: THREE.Texture | null): FigureParts {
  const G = geos();
  if (!coreMat) coreMat = coreMatRef = coreMaterial();
  const g = new THREE.Group();          // 位置、朝向
  const root = new THREE.Group(); g.add(root); // 擠壓伸展、搖晃
  const body = new THREE.Group(); root.add(body);
  const torso = new THREE.Mesh(G.torso, torsoMat(mat)); torso.scale.set(.118, .125, .102); torso.position.y = .215; body.add(torso);
  const tc = new THREE.Mesh(G.torso, coreMat); tc.scale.set(.05, .055, .044); tc.position.y = .215; tc.name = 'core'; tc.visible = false; body.add(tc);
  const mkLimb = (x: number, y: number, geo: THREE.BufferGeometry, off: number) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(geo, mat); m.position.y = -off; pivot.add(m); body.add(pivot); return pivot;
  };
  const legL = mkLimb(-.055, .12, G.leg, .05), legR = mkLimb(.055, .12, G.leg, .05);
  const armL = mkLimb(-.098, .275, G.limb, .055), armR = mkLimb(.098, .275, G.limb, .055);
  armL.rotation.z = -.95; armR.rotation.z = .95;
  const head = new THREE.Mesh(G.head, mat); head.position.y = HEAD_Y; body.add(head);
  const hc = new THREE.Mesh(G.torso, coreMat); hc.scale.setScalar(HEAD_R * .3); hc.name = 'core'; hc.visible = false; head.add(hc);
  const face = new THREE.Mesh(G.face, faceMaterial(faceTex)); head.add(face);
  return { g, root, body, head, face, armL, armR, legL, legR };
}

/** 把存下來的臉（data URL）做成球面貼圖。舊版正方形的臉會被放到正面 */
export function loadFaceTexture(src: string, cb?: (t: THREE.CanvasTexture) => void) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const img = new Image();
  img.onload = () => {
    const x = c.getContext('2d')!;
    if (Math.abs(img.width - img.height) < 2) { const s = 182; x.drawImage(img, 128 - s / 2, 128 - s / 2, s, s); }
    else x.drawImage(img, 0, 0, 512, 256);
    tex.needsUpdate = true; cb?.(tex);
  };
  img.src = src;
  return tex;
}

/** 聖誕小配件：每人選一個 */
export const ACCESSORIES = [
  { id: '', name: '不戴' },
  { id: 'hat', name: '聖誕帽' },
  { id: 'antler', name: '麋鹿角' },
  { id: 'scarf', name: '圍巾' },
  { id: 'bell', name: '鈴鐺' },
  { id: 'holly', name: '冬青' },
] as const;

let accMats: Record<string, THREE.Material> | null = null;
let furTex: THREE.CanvasTexture | null = null;
/** 細絨毛的凹凸貼圖：很多細短的毛點 */
function fur() {
  if (furTex) return furTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = 90 + Math.random() * 120 | 0, a = Math.random() * Math.PI * 2, l = 1 + Math.random() * 3;
    const px = Math.random() * 256, py = Math.random() * 256;
    x.strokeStyle = `rgba(${v},${v},${v},.55)`; x.lineWidth = .8;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  furTex = new THREE.CanvasTexture(c); furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping; furTex.repeat.set(3, 3);
  return furTex;
}
/** 絨毛霧面：全霧、強 sheen、邊緣一圈柔光（像參考圖的毛絨雲） */
function fuzz(color: string, glow: string, rim = .55, bump = .012) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 1, metalness: 0, sheen: 1, sheenRoughness: .9, sheenColor: new THREE.Color(glow),
    bumpMap: fur(), bumpScale: bump, specularIntensity: .15,
  });
  const rc = new THREE.Color(glow);
  m.onBeforeCompile = sh => {
    sh.uniforms.rimColor = { value: rc }; sh.uniforms.rimK = { value: rim };
    sh.fragmentShader = 'uniform vec3 rimColor;\nuniform float rimK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      'float rimF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);\noutgoingLight += rimColor * rimF * rimK;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'fuzz';
  return m;
}
function mats() {
  if (!accMats) accMats = {
    velvet: fuzz('#b0182e', '#ff8a96', .45, .01),
    fluff: fuzz('#fbf4ee', '#ffffff', .7, .02),
    antler: fuzz('#a77447', '#e9c49a', .35, .008),
    knit: fuzz('#7a1428', '#e26a7e', .45, .016),
    knit2: fuzz('#f2e6d8', '#ffffff', .55, .016),
    gold: new THREE.MeshPhysicalMaterial({ color: '#d8ae64', metalness: 1, roughness: .3, clearcoat: .4 }),
    ribbon: fuzz('#9a1426', '#ff8a96', .4, .006),
    leaf: fuzz('#2b6a42', '#8fd0a4', .4, .008),
    berry: new THREE.MeshPhysicalMaterial({ color: '#c8122a', roughness: .35, clearcoat: .6, sheen: .5, sheenColor: new THREE.Color('#ff9aa6') }),
  };
  return accMats;
}

/** 由粗到細的管子：沿曲線，半徑從 r0 收到 r1，尾端加圓頭 */
function taper(pts: THREE.Vector3[], r0: number, r1: number, seg = 16, rad = 8) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, seg, 1, rad, false);
  const pos = g.attributes.position, nrm = g.attributes.normal, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const u = i / seg; curve.getPointAt(u, c); const r = r0 + (r1 - r0) * Math.pow(u, .8);
    for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c); pos.setXYZ(k, v.x, v.y, v.z); }
  }
  pos.needsUpdate = true; void nrm; g.computeVertexNormals();
  const cap = new THREE.SphereGeometry(r1, 8, 6); cap.translate(...curve.getPointAt(1).toArray() as [number, number, number]);
  return [g, cap] as const;
}

let knitTex: THREE.CanvasTexture | null = null;
/** 針織紋：一排排 V 形針目 */
function knit() {
  if (knitTex) return knitTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
  x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) {
    const cx = k * 16 + 8, cy = r * 16;
    for (const side of [-1, 1]) {
      const g = x.createLinearGradient(cx, cy, cx + side * 7, cy + 14); g.addColorStop(0, '#b8b8b8'); g.addColorStop(1, '#505050');
      x.fillStyle = g; x.beginPath(); x.ellipse(cx + side * 3.6, cy + 8, 3.4, 7.5, side * -.5, 0, Math.PI * 2); x.fill();
    }
  }
  knitTex = new THREE.CanvasTexture(c); knitTex.wrapS = knitTex.wrapT = THREE.RepeatWrapping;
  return knitTex;
}
function knitMat(color: string, glow: string, rx: number, ry: number) {
  const m = fuzz(color, glow, .4, .03) as THREE.MeshPhysicalMaterial;
  m.bumpMap = knit().clone(); m.bumpMap.repeat.set(rx, ry); m.bumpMap.needsUpdate = true; m.bumpScale = .035;
  return m;
}

/** 冬青葉：鋸齒邊、中間凹一條葉脈、葉面微彎 */
function hollyLeaf() {
  const sh = new THREE.Shape(), L = .06, W = .024, n = 4;
  sh.moveTo(-L, 0);
  for (let i = 1; i <= n * 2; i++) { const t = i / (n * 2), x = -L + 2 * L * t, w = Math.sin(t * Math.PI) * W; sh.lineTo(x, i % 2 ? w * 1.35 : w * .7); }
  for (let i = n * 2 - 1; i >= 1; i--) { const t = i / (n * 2), x = -L + 2 * L * t, w = Math.sin(t * Math.PI) * W; sh.lineTo(x, -(i % 2 ? w * 1.35 : w * .7)); }
  sh.lineTo(-L, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: .002, bevelEnabled: true, bevelThickness: .002, bevelSize: .0015, bevelSegments: 2, curveSegments: 4 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + Math.abs(y) * .35 - (x * x) * 2.2); }
  g.computeVertexNormals(); return g;
}

/** 回傳要掛在 head（頭中心為原點）或 body 上的配件。名字是 sway 的子群組會跟著動作晃 */
export function buildAccessory(kind: string): { head?: THREE.Group; body?: THREE.Group } {
  const M = mats(), R = HEAD_R;
  const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  const sway = (parent: THREE.Object3D, x: number, y: number, z: number, amp = 1) => { const p = new THREE.Group(); p.name = 'sway'; p.position.set(x, y, z); p.userData.amp = amp; p.userData.base = p.rotation.clone(); parent.add(p); return p; };
  if (kind === 'hat') {
    const g = new THREE.Group(); g.rotation.set(-.14, 0, .2);
    const base = R * .64, H1 = .13, H2 = .2;
    // 下半段：帶布料皺褶的錐
    const low: THREE.Vector2[] = []; for (let i = 0; i <= 10; i++) { const t = i / 10; low.push(new THREE.Vector2(R * .9 * (1 - t * .55), t * H1)); }
    const lg = new THREE.LatheGeometry(low, 40);
    const fold = (geo: THREE.BufferGeometry, k: number) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), f = 1 + Math.sin(a * 6 + p.getY(i) * 30) * k; p.setX(i, x * f); p.setZ(i, z * f); } geo.computeVertexNormals(); };
    fold(lg, .035); add(g, lg, M.velvet, 0, base, 0);
    // 上半段：往後垂、會晃
    const tip = sway(g, 0, base + H1 - .012, 0, 1.2);
    const r0 = R * .9 * .47, up: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; up.push(new THREE.Vector3(Math.sin(t * 1.2) * .02, t * H2 * (1 - t * .35), -t * t * .12)); }
    const [cone] = taper(up, r0, .012, 20, 24); add(tip, cone, M.velvet, 0, 0, 0);
    add(tip, new THREE.SphereGeometry(.05, 24, 18), M.fluff, up[6].x, up[6].y - .01, up[6].z - .015).scale.set(1, .95, 1);
    // 蓬鬆毛邊：一圈大小不一的毛球
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2; add(g, new THREE.SphereGeometry(.036 + (i % 3) * .006, 14, 10), M.fluff, Math.cos(a) * R * .9, base + .008 + Math.sin(i * 2.3) * .006, Math.sin(a) * R * .9); }
    return { head: g };
  }
  if (kind === 'antler') {
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(s * R * .5, R * .74, -.03); a.rotation.set(-.15, 0, -s * .32); g.add(a);
      const P = (x: number, y: number, z = 0) => new THREE.Vector3(s * x, y, z);
      const beam = [P(0, 0), P(.02, .07), P(.05, .13), P(.06, .2)];
      const [bg, bc] = taper(beam, .022, .011); add(a, bg, M.antler, 0, 0, 0); add(a, bc, M.antler, 0, 0, 0);
      for (const tn of [[P(.022, .07), P(-.02, .11), P(-.035, .15)], [P(.05, .13), P(.09, .155), P(.11, .19)], [P(.012, .035), P(.05, .05), P(.07, .07)]]) {
        const [tg, tc] = taper(tn, .012, .006, 10, 6); add(a, tg, M.antler, 0, 0, 0); add(a, tc, M.antler, 0, 0, 0);
      }
      add(a, new THREE.SphereGeometry(.026, 12, 10), M.antler, 0, 0, 0).scale.set(1, .6, 1);
    }
    return { head: g };
  }
  if (kind === 'scarf') {
    const g = new THREE.Group();
    const ring = new THREE.TorusGeometry(.118, .038, 18, 48);
    add(g, ring, knitMat('#7a1428', '#e26a7e', 10, 1.2), 0, .315, 0, Math.PI / 2 + .08);
    add(g, new THREE.TorusGeometry(.1, .026, 12, 40), knitMat('#7a1428', '#e26a7e', 8, 1), 0, .292, .006, Math.PI / 2 + .12);
    // 兩條尾巴：會晃，下端有流蘇
    const tm = knitMat('#7a1428', '#e26a7e', 1.5, 3), fm = M.knit2;
    for (const [x, rz, len, amp] of [[.05, .14, .11, 1], [.085, .32, .085, 1.3]] as const) {
      const pv = sway(g, x, .29, .12, amp); pv.rotation.set(.18, 0, rz); pv.userData.base = pv.rotation.clone();
      const tail = new THREE.BoxGeometry(.05, len, .014, 2, 6, 1); const p = tail.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) + Math.cos(p.getX(i) * 40) * .004 + (y + len / 2) * 0); }
      tail.computeVertexNormals();
      add(pv, tail, tm, 0, -len / 2, 0);
      for (let k = 0; k < 5; k++) add(pv, new THREE.CapsuleGeometry(.0035, .016, 2, 5), fm, -.02 + k * .01, -len - .012, 0);
      add(pv, new THREE.BoxGeometry(.052, .008, .016), fm, 0, -len + .006, 0);
    }
    return { body: g };
  }
  if (kind === 'bell') {
    const g = new THREE.Group();
    add(g, new THREE.TorusGeometry(.112, .012, 10, 40), M.ribbon, 0, .32, 0, Math.PI / 2);
    // 絨布蝴蝶結
    const bow = new THREE.Group(); bow.position.set(0, .3, .118); bow.scale.setScalar(1.25); g.add(bow);
    for (const sd of [-1, 1]) {
      add(bow, new THREE.TorusGeometry(.02, .009, 10, 20), M.ribbon, sd * .022, .004, 0, 0, sd * .5, 0).scale.set(1.2, .85, .6);
      add(bow, new THREE.BoxGeometry(.012, .035, .006), M.ribbon, sd * .012, -.022, .002, 0, 0, sd * .35);
    }
    add(bow, new THREE.SphereGeometry(.011, 12, 10), M.ribbon, 0, 0, .004);
    // 鈴鐺掛在蝴蝶結下，會晃
    const pv = sway(bow, 0, -.008, .006, 1.4);
    const pts = [[0, 0], [.028, .002], [.034, .012], [.03, .028], [.021, .042], [.008, .048], [0, .049]].map(([x, y]) => new THREE.Vector2(x, y));
    const bell = add(pv, new THREE.LatheGeometry(pts, 28), M.gold, 0, -.058, 0);
    add(bell, new THREE.TorusGeometry(.031, .003, 6, 28), M.gold, 0, .004, 0, Math.PI / 2);
    add(bell, new THREE.SphereGeometry(.008, 10, 8), M.gold, 0, -.002, 0);
    add(pv, new THREE.TorusGeometry(.006, .002, 6, 12), M.gold, 0, -.008, 0);
    return { body: g };
  }
  if (kind === 'holly') {
    const g = new THREE.Group(); g.position.set(R * .55, R * .82, R * .28); g.rotation.set(.3, .4, -.5); g.scale.setScalar(1.35);
    const leaf = hollyLeaf();
    add(g, leaf, M.leaf, -.045, -.004, 0, 0, 0, .45);
    add(g, leaf, M.leaf, .045, -.004, 0, 0, Math.PI, -.45);
    add(g, leaf, M.leaf, 0, .02, -.01, -.4, 0, Math.PI / 2).scale.setScalar(.8);
    const berry = new THREE.SphereGeometry(.017, 16, 12);
    add(g, berry, M.berry, 0, .012, .014); add(g, berry, M.berry, -.016, -.006, .016); add(g, berry, M.berry, .016, -.004, .016);
    return { head: g };
  }
  return {};
}

/** 配件跟著動作晃：走路小晃、被抓起來大晃（Tree3D 每格呼叫） */
export function swayAccessory(parts: FigureParts, t: number, energy: number, tiltX: number, tiltZ: number) {
  for (const o of [parts.head, parts.body]) {
    const acc = o.getObjectByName('acc'); if (!acc) continue;
    acc.traverse(n => {
      if (n.name !== 'sway') return;
      const b = n.userData.base as THREE.Euler, a = (n.userData.amp as number) || 1;
      n.rotation.x = b.x - tiltX * 1.6 * a + Math.sin(t * 5.3 + a) * .06 * energy * a;
      n.rotation.z = b.z - tiltZ * 1.8 * a + Math.sin(t * 4.1 + a * 2) * .1 * energy * a;
    });
  }
}

/** 換配件：先拿掉舊的再掛新的 */
export function setAccessory(parts: FigureParts, kind: string) {
  for (const o of [parts.head, parts.body]) { const old = o.getObjectByName('acc'); if (old) o.remove(old); }
  const a = buildAccessory(kind);
  if (a.head) { a.head.name = 'acc'; parts.head.add(a.head); }
  if (a.body) { a.body.name = 'acc'; parts.body.add(a.body); }
}
