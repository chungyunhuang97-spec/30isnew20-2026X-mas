import * as THREE from 'three';
import {
  smin, smax, ellipsoid, roundCone, capsule, surfaceNet,
  torsoD, armD, headD, SHOULDER, WRIST, EAR_BASE, EAR_TIP, HEAD_RX, HEAD_RY, HEAD_RZ,
} from './figureMesh';

/**
 * 紙娃娃換裝：髮型掛在頭上（頭中心為原點），衣服是跟身體共用骨頭的 SkinnedMesh。
 * 跟身體一樣用距離場建模再轉網格，所以布料、頭髮和身體一樣圓潤平滑。
 */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 圓角方塊 */
function box(x: number, y: number, z: number, bx: number, by: number, bz: number, r = 0) {
  const qx = Math.abs(x) - bx + r, qy = Math.abs(y) - by + r, qz = Math.abs(z) - bz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
/** 精靈耳附近挖空，耳朵才能從頭髮裡穿出來 */
function earHole(x: number, y: number, z: number, r = .028) {
  const X = Math.abs(x);
  return capsule(X, y, z, [EAR_BASE[0] - .02, EAR_BASE[1], EAR_BASE[2]], [EAR_BASE[0] + EAR_TIP[0], EAR_BASE[1] + EAR_TIP[1], EAR_BASE[2] + EAR_TIP[2]], r);
}

// ---------------- 髮型 ----------------

/** 黑色油頭：頭頂往後梳、前面微微隆起，梳痕一條條往後 */
function slickD(x: number, y: number, z: number) {
  const h = headD(x, y, z);
  // 外輪廓：頭殼外擴，頭頂前方加一團往上往後的蓬起
  let d = ellipsoid(x, y - .014, z + .008, HEAD_RX + .02, HEAD_RY + .03, HEAD_RZ + .024);
  d = smin(d, ellipsoid(x, y - .105, z - .035, .098, .068, .088), .05);
  // 兩側低處貼頭薄一點，像推短的鬢角
  d += .009 * ss(.07, .125, Math.abs(x)) * ss(.05, -.04, y);
  // 髮際線：前額 .055、往後一路降到後頸 -.09
  const front = ss(-.05, .115, z);
  let line = -.11 + front * .165 - front * ss(.03, .1, Math.abs(x)) * .03;
  // 耳朵上方修高，耳朵整個露出來
  line = Math.max(line, .028 * ss(.05, .1, Math.abs(x)) * Math.exp(-(((z + .012) / .065) ** 2)));
  d = smax(d, line - y, .012);
  // 梳痕：從前往後放射的細溝，粗細不一
  const phi = Math.atan2(x, y + .07);
  d += (.0012 * Math.sin(phi * 30 + z * 14) + .0006 * Math.sin(phi * 71 + 1.3)) * ss(-.1, .04, y);
  // 挖掉頭本身與耳朵，只留一層髮殼
  d = smax(d, -(h - .001), .004);
  d = smax(d, -earHole(x, y, z), .006);
  return d;
}

/** 棕色齊瀏海鮑伯：頭頂圓潤，兩側直直垂到下巴，前面一排齊瀏海 */
function bobD(x: number, y: number, z: number) {
  const h = headD(x, y, z);
  // 頭頂：圓圓的蓬度
  let top = ellipsoid(x, y - .012, z + .006, HEAD_RX + .03, HEAD_RY + .03, HEAD_RZ + .03);
  // 下半：像一圈垂直的簾子，底部微微往內收
  const ry = clamp01((.02 - y) / .15);
  const rx = HEAD_RX + .03 - ry * ry * .006, rz = HEAD_RZ + .028 - ry * ry * .006;
  const k0 = Math.hypot(x / rx, (z + .008) / rz);
  let curtain = (k0 - 1) * Math.min(rx, rz);
  curtain = smax(curtain, Math.abs(y + .055) - .075, .012); // y 從 .02 到 -.13
  let d = smin(top, curtain, .03);
  // 底邊剪齊，留一點圓角
  d = smax(d, -.128 - y, .008);
  // 簾子內側掏空，厚度約 .02
  const inner = (Math.hypot(x / (rx - .02), (z + .008) / (rz - .02)) - 1) * Math.min(rx, rz);
  d = smax(d, -smax(inner, y - .01, .02), .008);
  // 臉露出來：齊瀏海在 y=.03，臉兩側的頭髮邊緣直直往下
  const face = smax(box(x, y + .2, 0, .092, .232, 1, .028), -z + .02, .01);
  d = smax(d, -face, .006);
  // 髮絲：繞著頭頂放射往下的細溝，瀏海處分得更明顯
  const phi = Math.atan2(x, z + .008);
  const wob = Math.sin(phi * 9 + 1.7) * .9 + Math.sin(phi * 5) * .6;
  d += (.0006 * Math.sin(phi * 52 + wob) + .0007 * Math.sin(phi * 21 + wob * 2)) * (.25 + .75 * ss(.09, .0, y));
  // 挖掉頭與耳朵
  d = smax(d, -(h - .001), .004);
  d = smax(d, -earHole(x, y, z, .021), .005);
  return d;
}

export const HAIRS = [
  { id: '', name: '不選' },
  { id: 'slick', name: '油頭', color: '#141112', f: slickD },
  { id: 'bob', name: '齊瀏海鮑伯', color: '#4a2f22', f: bobD },
] as const;

/** 髮絲材質：霧面帶一點柔亮，邊緣有柔光；顏色可以換 */
export function hairMaterial(color: string) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: .42, metalness: 0, specularIntensity: .7, clearcoat: .25, clearcoatRoughness: .35,
    sheen: .6, sheenRoughness: .45, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .35),
  });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
      'float rimH = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);\noutgoingLight += vec3(1.0, .82, .66) * rimH * .12;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'hair';
  return m;
}

const hairGeo: Record<string, THREE.BufferGeometry> = {};
export function buildHair(id: string, color?: string): THREE.Mesh | null {
  const def = HAIRS.find(h => h.id === id);
  if (!def || !('f' in def)) return null;
  if (!hairGeo[id]) hairGeo[id] = surfaceNet(def.f, [-.2, -.18, -.2], [.2, .21, .2], .0032);
  const m = new THREE.Mesh(hairGeo[id], hairMaterial(color ?? def.color));
  m.userData.noCore = true; m.name = 'hair';
  return m;
}

// ---------------- 衣服 ----------------

/** 手臂軸上的位置（0 肩膀、1 手腕） */
function armT(x: number, y: number) {
  const ax = WRIST[0] - SHOULDER[0], ay = WRIST[1] - SHOULDER[1], l2 = ax * ax + ay * ay;
  return ((Math.abs(x) - SHOULDER[0]) * ax + (y - SHOULDER[1]) * ay) / l2;
}

/** 袖子（左右各算，單獨一塊網格，舉手時整條跟著手臂走，不會把衣身拉出膜） */
function trenchSleeve(x: number, y: number, z: number) {
  const a = armD(x < 0 ? -1 : 1, x, y, z), at = armT(x, y);
  let d = a - .015;
  d = smax(d, (at - 1.05) * .09, .006);
  d = smax(d, -(a - .002), .004); // 掏空，不跟手臂重疊
  d = smax(d, (-.2 - at) * .09, .012); // 肩頭包進去一點，蓋住肩膀
  const cuff = smax(a - .019, Math.abs(at - .93) * .09 - .0045, .003);
  return smin(d, cuff, .002);
}

/** 駝色雙排扣風衣：寬肩、翻領、腰帶，下襬微微張開到小腿 */
function trenchParts(x: number, y: number, z: number) {
  const t = torsoD(x, y, z);
  // 身體：外擴，上到脖子底
  let body = smin(t - .014, ellipsoid(x, y - .352, z + .002, .082, .026, .052), .03); // 肩線順一點
  body = smax(body, y - .395, .012);
  // 下襬：從腰往下張開，中空
  const zs = z / .84;
  let skirt = roundCone(x, y, zs, [0, .27, -.004], [0, .1, -.004], .084, .118);
  skirt = smax(skirt, -(roundCone(x, y, zs, [0, .27, -.004], [0, .07, -.004], .07, .106)), .004);
  skirt = smax(skirt, .098 - y, .006);
  let d = smin(body, skirt, .03);
  // 領口：前面開一個 V
  const vcut = Math.max(Math.abs(x) - (.006 + (y - .3) * .45), .3 - y, -z);
  d = smax(d, -vcut, .004);
  // 翻領：胸前一層比較厚的布，兩片斜下來交疊
  const lapel = smax(smax(t - .024, -(t - .012), .002), (() => {
    const X = Math.abs(x), yy = y;
    // 翻領外緣從肩頸往下斜到胸口中間
    const outer = X - (.016 + (yy - .3) * 1.05), inner = (.006 + (yy - .3) * .45) - X, lower = .3 - yy, upper = yy - .392;
    return Math.max(outer, inner, lower, upper, .01 - z);
  })(), .004);
  // 後領：立在脖子後面
  const collar = smax(smax(capsule(x, y, z, [0, .37, -.004], [0, .47, -.004], .034) - .016, Math.abs(y - .392) - .016, .006), z - .02, .01);
  d = smin(d, lapel, .004);
  d = smin(d, collar, .008);
  // 腰帶：一圈稍微凸起的帶子，右側垂下一截
  const belt = smax(t - .022, Math.abs(y - .272) - .0095, .003);
  const tail = box(x - .05, y - .225, z - .085, .009, .045, .004, .003);
  d = smin(d, smin(belt, tail, .002), .002);
  // 雙排扣門襟：一道淺淺的縫
  if (z > 0 && y < .38) d += .0012 * Math.exp(-(((x + .035) / .0025) ** 2)) * ss(.39, .37, y);
  return d;
}

export const OUTFITS = [
  { id: '', name: '不選' },
  { id: 'trench', name: '駝色風衣', color: '#d2ab76', f: trenchParts, sleeve: trenchSleeve, box: [[-.16, .085, -.135], [.16, .43, .14]], sbox: [[-.215, .13, -.07], [.215, .41, .07]] },
] as const;

/** 布料材質：全霧面、細細的斜紋，邊緣一圈柔光 */
export function clothMaterial(color: string) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: .9, metalness: 0, specularIntensity: .25,
    sheen: 1, sheenRoughness: .6, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff4e6'), .45),
  });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vCloth;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = position;');
    sh.fragmentShader = 'varying vec3 vCloth;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float tw = sin((vCloth.x + vCloth.y * 1.3 + vCloth.z) * 2600.0) * .5 + .5;
        diffuseColor.rgb *= .94 + tw * .08;`)
      .replace('#include <opaque_fragment>',
        'float rimC = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);\noutgoingLight += diffuseColor.rgb * rimC * .35;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'cloth';
  return m;
}

const outfitGeo: Record<string, { body: THREE.BufferGeometry; sleeve?: THREE.BufferGeometry }> = {};
/** 衣身全部跟身體走；袖子照手臂骨頭，肩頭慢慢過渡 */
function sleeveWeights(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), at = armT(x, p.getY(i));
    si[i * 4 + 1] = x < 0 ? 1 : 2; const w = ss(-.3, .36, at);
    sw[i * 4] = 1 - w; sw[i * 4 + 1] = w;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}
function rigid(g: THREE.BufferGeometry) {
  const n = g.attributes.position.count, sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) sw[i * 4] = 1;
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}
/** 衣服掛到小人身上：跟身體共用骨架。回傳一個群組（衣身、袖子、扣子等小零件） */
export function buildOutfit(id: string, skin: THREE.SkinnedMesh, color?: string): THREE.Group | null {
  const def = OUTFITS.find(o => o.id === id) as any;
  if (!def || !def.f) return null;
  if (!outfitGeo[id]) outfitGeo[id] = {
    body: rigid(surfaceNet(def.f, def.box[0], def.box[1], .0042)),
    sleeve: def.sleeve ? sleeveWeights(surfaceNet(def.sleeve, def.sbox[0], def.sbox[1], .0036)) : undefined,
  };
  const G = outfitGeo[id], mat = clothMaterial(color ?? def.color);
  const g = new THREE.Group(); g.name = 'outfit';
  for (const geo of [G.body, G.sleeve]) {
    if (!geo) continue;
    const m = new THREE.SkinnedMesh(geo, mat); m.userData.noCore = true;
    m.bind(skin.skeleton, skin.bindMatrix); g.add(m);
  }
  if (id === 'trench') trenchDetails(g, def.f);
  return g;
}

/** 從正前方往後找表面，讓扣子剛好貼在布上 */
function surfZ(f: (x: number, y: number, z: number) => number, x: number, y: number) {
  let z = .2; for (let i = 0; i < 60; i++) { const d = f(x, y, z); if (d < .0005) break; z -= Math.max(d, .0008); }
  return z;
}
function trenchDetails(g: THREE.Group, f: (x: number, y: number, z: number) => number) {
  const btn = new THREE.MeshPhysicalMaterial({ color: '#6b4a32', roughness: .35, clearcoat: .6, clearcoatRoughness: .3 });
  const metal = new THREE.MeshPhysicalMaterial({ color: '#6a4c36', roughness: .35, metalness: .5 });
  const bg = new THREE.SphereGeometry(.0072, 20, 12); bg.scale(1, 1, .45);
  for (const y of [.345, .315, .24, .205]) for (const x of [-.055, -.012]) {
    const m = new THREE.Mesh(bg, btn); m.position.set(x, y, surfZ(f, x, y) + .0015); g.add(m);
  }
  // 腰帶扣
  const bk = new THREE.Mesh(new THREE.TorusGeometry(.012, .0038, 8, 4), metal);
  bk.rotation.z = Math.PI / 4; bk.scale.set(1, .85, .6); bk.position.set(.03, .272, surfZ(f, .03, .272) + .002); g.add(bk);
  g.traverse(o => { o.userData.noCore = true; });
}
