import * as THREE from 'three';
import { bodyGeometry, headGeometry, SHOULDER, HIP } from './figureMesh';

/** 小人：像小孩比例的霧面果凍人（大頭、小耳朵、手自然垂下、圓腳掌），肚子裡有一顆暖金光芯。
 *  臉畫在頭的表面（球面 UV，2:1 貼圖，正面在 u=.25） */
export const HEAD_R = .125;
export const HEAD_Y = .555;
export const FACE_W = 1024, FACE_H = 512;
/** 頭是略高的橢球：x、y、z 各自的比例（乘 HEAD_R） */
const HEAD_S = new THREE.Vector3(1, .134 / .125, 1);

/** 光芯呼吸：0 到 1，Tree3D 每格呼叫 breatheFigure 更新 */
export const glowU = { value: 1 };
const GOLD = new THREE.Color('#F2C98A');
/** 光芯位置（body 座標，肚子中央） */
const CORE = new THREE.Vector3(0, .295, .01), NECK_Y = .45;

/** 把 NaN／無限大的像素換成黑色（iPhone GPU 偶爾算出 NaN，會讓泛光和透光整片發白閃爍）。可以疊在原本的 onBeforeCompile 後面 */
export function guardNaN<T extends THREE.Material>(m: T): T {
  if (m.userData.nanGuard) return m; m.userData.nanGuard = true;
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      { uvec4 nb = floatBitsToUint(gl_FragColor) & 0x7f800000u; if (any(equal(nb, uvec4(0x7f800000u)))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 8.0); }`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + '|nan';
  m.needsUpdate = true;
  return m;
}

/** hideArm > 0：穿了有袖子的衣服，把藏在衣服裡的手臂和腋下不畫（舉手時才不會從縫裡露出來），數字是袖子蓋到手臂的哪裡（0 肩、1 手腕） */
/** lining：衣服蓋住的軀幹改畫成布料內裡色，生成衣服側邊有縫時看起來像內裡而不是透出果凍身體。lo 是內裡從多低開始（0 不用） */
export function figureMaterial(hideArm = 0, hideLeg = 0, lining?: { color: string, lo: number }) {
  // 霧面果凍：像磨砂樹脂，表面柔霧沒有硬高光，光在體內散開；離光芯越近越暖越亮
  const m = new THREE.MeshPhysicalMaterial({
    color: '#ecbf9c', roughness: .6, metalness: 0, envMapIntensity: .45,
    transmission: .3, thickness: .8, ior: 1.4,
    attenuationColor: new THREE.Color('#efc596'), attenuationDistance: .6,
    clearcoat: .12, clearcoatRoughness: .5, specularIntensity: .35,
    sheen: .25, sheenRoughness: .8, sheenColor: new THREE.Color('#ffe6cc'),
  });
  m.onBeforeCompile = sh => {
    sh.uniforms.uGold = { value: GOLD }; sh.uniforms.uGlow = glowU; sh.uniforms.uHideArm = { value: hideArm }; sh.uniforms.uHideLeg = { value: hideLeg };
    sh.uniforms.uLining = { value: new THREE.Color(lining?.color || '#000') }; sh.uniforms.uLineLo = { value: lining?.lo || 0 };
    sh.vertexShader = 'attribute float aCore;\nattribute float aHot;\nvarying float vCore;\nvarying float vHot;\nvarying vec3 vBP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCore = aCore; vHot = aHot; vBP = position;');
    sh.fragmentShader = 'uniform float uHideArm;\nuniform float uHideLeg;\nvarying vec3 vBP;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uHideArm > 0.0 && abs(vBP.x) > .056 && vBP.y > .2) {
        float at = ((abs(vBP.x) - .064) * .084 + (vBP.y - .366) * -.144) / .027792;
        float pd = ((abs(vBP.x) - .064) * -.144 - (vBP.y - .366) * .084) / .16671;
        if (at < uHideArm && pd < .028) discard;
      }
      // 裙子、長大衣裡面的大腿不畫：踢腿時大腿才不會從裙子穿出來
      if (uHideLeg > 0.0 && vBP.y > uHideLeg && vBP.y < .27 && abs(vBP.x) < .115) discard;`);
    sh.fragmentShader = 'uniform vec3 uGold;\nuniform float uGlow;\nuniform vec3 uLining;\nuniform float uLineLo;\nvarying float vCore;\nvarying float vHot;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      float nvF = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
      float edge = pow(1.0 - nvF, 2.4);
      float br = .72 + .28 * uGlow;
      float g = vCore * br;
      float hot = vHot * br;
      // 體內散射：整體透出一層淺奶油桃色
      outgoingLight += vec3(1.0, .6, .36) * (pow(nvF, 1.3) * .14 + .2);
      // 光芯附近把表面打光的藍綠壓掉，金色才不會被 ACES 沖成奶油白
      outgoingLight *= mix(vec3(1.0), vec3(1.0, .8, .32), clamp(g * .9 + hot, 0.0, 1.0));
      // 暖金光芯：大範圍淡淡的金，加上肚子正中央一小團亮黃
      outgoingLight += vec3(1.0, .5, .14) * g * pow(nvF, 1.2) * .2;
      outgoingLight += vec3(1.0, .2, 0.0) * hot * 2.6;
      outgoingLight += vec3(1.0, .3, .02) * pow(g, 2.5) * pow(nvF, 1.5) * .7;
      // 透光的輪廓：邊緣比較薄，光透出來變亮；越靠近光芯越金
      float rim = pow(1.0 - nvF, 1.4);
      outgoingLight += mix(vec3(1.0, .74, .54), vec3(1.0, .5, .1), clamp(g * 1.4, 0.0, 1.0)) * rim * (.85 + g * .8);
      if (uLineLo > 0.0 && vBP.y > uLineLo && vBP.y < .405 && abs(vBP.x) < .125) outgoingLight = uLining * (.18 + .3 * nvF);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'frost-gold';
  return guardNaN(m);
}

/** 舊的芯（現在藏起來，光芯改由材質畫，保留給畫臉頁辨認用） */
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
  g: THREE.Group; root: THREE.Group; body: THREE.Group; head: THREE.Mesh; face: THREE.Mesh; skin: THREE.SkinnedMesh;
  armL: THREE.Object3D; armR: THREE.Object3D; legL: THREE.Object3D; legR: THREE.Object3D;
};

function faceGeo(r: number) { const g = new THREE.SphereGeometry(r, 56, 40); g.scale(HEAD_S.x, HEAD_S.y, HEAD_S.z); return g; }

type Geos = { body: THREE.BufferGeometry; head: THREE.BufferGeometry; face: THREE.BufferGeometry; core: THREE.BufferGeometry };
let shared: Geos | null = null;
function geos(): Geos {
  if (!shared) shared = { body: bodyGeometry(), head: headGeometry(), face: faceGeo(HEAD_R * 1.006), core: new THREE.SphereGeometry(1, 16, 12) };
  return shared;
}

/** 把每個頂點離光芯多近烤進 aCore（站姿下算一次，之後所有小人共用） */
function bakeCore(body: THREE.Object3D) {
  body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  body.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.noCore) return;
    const geo = mesh.geometry; if (geo.getAttribute('aCore')) return;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const p = geo.attributes.position, a = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      const d = Math.hypot(v.x - CORE.x, (v.y - CORE.y) * .9, (v.z - CORE.z) * 1.1);
      const dn = Math.hypot(v.x * .8, (v.y - NECK_Y) * 1.3, (v.z - .045) * .9); // 下巴一帶也透一點光
      a[i] = Math.min(1, Math.max(Math.exp(-(d - .06) / .045), .95 * Math.exp(-Math.max(0, dn - .05) / .045)));
    }
    geo.setAttribute('aCore', new THREE.BufferAttribute(a, 1));
    // 肚子正中央一小團最亮的光（前後都看得到）
    const hot = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); const r2 = v.x * v.x + ((v.y - CORE.y) * .9) ** 2; hot[i] = mesh.userData.isBody ? Math.exp(-r2 / (2 * .03 * .03)) : 0; }
    geo.setAttribute('aHot', new THREE.BufferAttribute(hot, 1));
  });
}

let coreMat: THREE.Material | null = null;
/** 手臂站姿的角度（Tree3D 待機時也轉到這個角度） */
export const ARM_REST = .2;
export function buildFigure(mat: THREE.Material, faceTex: THREE.Texture | null): FigureParts {
  const G = geos();
  if (!coreMat) coreMat = coreMatRef = coreMaterial() as THREE.MeshStandardMaterial;
  const g = new THREE.Group();          // 位置、朝向
  const root = new THREE.Group(); g.add(root); // 擠壓伸展、搖晃
  const body = new THREE.Group(); root.add(body);
  // 身體：一整塊網格，手腳靠骨頭轉
  const rootBone = new THREE.Bone(); body.add(rootBone);
  const bone = (x: number, y: number, z: number) => { const b = new THREE.Bone(); b.position.set(x, y, z); rootBone.add(b); return b; };
  const armL = bone(-SHOULDER[0], SHOULDER[1], SHOULDER[2]), armR = bone(SHOULDER[0], SHOULDER[1], SHOULDER[2]);
  const legL = bone(-HIP[0], HIP[1], HIP[2]), legR = bone(HIP[0], HIP[1], HIP[2]);
  armL.rotation.z = -ARM_REST; armR.rotation.z = ARM_REST;
  const skin = new THREE.SkinnedMesh(G.body, mat); skin.userData.isBody = true; body.add(skin);
  body.updateMatrixWorld(true);
  skin.bind(new THREE.Skeleton([rootBone, armL, armR, legL, legR]));
  const tc = new THREE.Mesh(G.core, coreMat); tc.position.copy(CORE); tc.scale.setScalar(.04); tc.name = 'core'; tc.visible = false; tc.userData.noCore = true; body.add(tc);
  const head = new THREE.Mesh(G.head, mat); head.position.y = HEAD_Y; body.add(head);
  const hc = new THREE.Mesh(G.core, coreMat); hc.scale.setScalar(HEAD_R * .3); hc.name = 'core'; hc.visible = false; hc.userData.noCore = true; head.add(hc);
  const face = new THREE.Mesh(G.face, faceMaterial(faceTex)); face.userData.noCore = true; head.add(face);
  bakeCore(body);
  return { g, root, body, head, face, skin, armL, armR, legL, legR };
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

/** 配件原本是照舊的大頭（半徑 .21）做的，掛上去時再縮放到現在的頭與脖子 */
const ACC_R = .21;

/** 回傳要掛在 head（頭中心為原點）或 body 上的配件。名字是 sway 的子群組會跟著動作晃 */
export function buildAccessory(kind: string): { head?: THREE.Group; body?: THREE.Group } {
  const M = mats(), R = ACC_R;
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
  if (a.head) { a.head.name = 'acc'; const k = HEAD_R / ACC_R; a.head.scale.multiplyScalar(k); a.head.position.y -= .035; parts.head.add(a.head); }
  if (a.body) { a.body.name = 'acc'; a.body.scale.multiplyScalar(.6); a.body.position.y += .236; parts.body.add(a.body); }
}
