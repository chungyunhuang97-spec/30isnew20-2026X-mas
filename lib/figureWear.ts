import * as THREE from 'three';
import {
  smin, smax, ellipsoid, roundCone, capsule, surfaceNet, skinWeights, bodyD,
  torsoD, armD, legD, headD, SHOULDER, WRIST, HIP, EAR_BASE, EAR_TIP, HEAD_RX, HEAD_RY, HEAD_RZ,
} from './figureMesh';
import { glowU, HEAD_Y, figureMaterial, type FigureParts } from './figure';

/**
 * 紙娃娃換裝：8 款髮型、8 套衣服。
 * 跟身體一樣用距離場建模再轉網格；扣子、拉鍊、縫線也直接長在距離場上，顏色烤在頂點上。
 * 髮型掛在頭上（頭中心為原點）；衣服是一塊塊共用身體骨架的 SkinnedMesh：
 *   body   衣身，貼著身體走（跟底下身體的權重一樣，舉手時腋下會一起拉，不會露出身體）
 *   skirt  下襬，跟著腿擺一點，走路時腿不會穿出來
 *   sleeve 袖子，整條跟手臂骨頭走
 *   leg    褲管，整條跟腿骨頭走
 */

type F = (x: number, y: number, z: number) => number;
type Paint = (x: number, y: number, z: number) => [number, number] | null; // [顏色, 紋理強度]
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 圓角方塊 */
function box(x: number, y: number, z: number, bx: number, by: number, bz: number, r = 0) {
  const qx = Math.abs(x) - bx + r, qy = Math.abs(y) - by + r, qz = Math.abs(z) - bz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
/** 2D 多邊形距離（iq） */
function poly(px: number, py: number, v: number[][]) {
  let d = (px - v[0][0]) ** 2 + (py - v[0][1]) ** 2, s = 1;
  for (let i = 0, j = v.length - 1; i < v.length; j = i, i++) {
    const ex = v[j][0] - v[i][0], ey = v[j][1] - v[i][1], wx = px - v[i][0], wy = py - v[i][1];
    const t = clamp01((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = py >= v[i][1], c2 = py < v[j][1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}
/** 薄片：在 base 距離場外面 a 到 b 之間的一層 */
const layer = (base: number, a: number, b: number, k = .002) => smax(base - b, -(base - a), k);
/** 凹一道縫線（寬 w，深 dep） */
const seam = (dist: number, w = .0016, dep = .0012) => dep * Math.exp(-((dist / w) ** 2));
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** 手臂軸上的位置（0 肩膀、1 手腕） */
function armT(x: number, y: number) {
  const ax = WRIST[0] - SHOULDER[0], ay = WRIST[1] - SHOULDER[1], l2 = ax * ax + ay * ay;
  return ((Math.abs(x) - SHOULDER[0]) * ax + (y - SHOULDER[1]) * ay) / l2;
}
const armS = (x: number, y: number, z: number) => armD(x < 0 ? -1 : 1, x, y, z);
/** 圍著手臂的角度（0 朝前、π/2 朝外），做袖子的零件用 */
function armAng(x: number, y: number, z: number) {
  const X = Math.abs(x), ax = WRIST[0] - SHOULDER[0], ay = WRIST[1] - SHOULDER[1], l = Math.hypot(ax, ay);
  const ox = -ay / l, oy = ax / l; // 垂直手臂、朝外
  const t = armT(x, y), cx = SHOULDER[0] + ax * t, cy = SHOULDER[1] + ay * t;
  return Math.atan2((X - cx) * ox + (y - cy) * oy, z);
}

// ================= 衣服的零件 =================

/** 袖子：沿手臂外擴 off，從 t0 到 t1；cuff 給袖口一圈收緊的羅紋 */
function sleeve(x: number, y: number, z: number, o: { off: number; t0?: number; t1: number; flare?: number; cuff?: number; cuffOff?: number; puff?: number }) {
  const a = armS(x, y, z), t = armT(x, y);
  let off = o.off + (o.flare ?? 0) * clamp01(t) + (o.puff ?? 0) * Math.sin(clamp01(t) * Math.PI);
  if (o.cuff) off = mix(off, o.cuffOff ?? o.off * .7, ss(o.t1 - o.cuff - .02, o.t1 - o.cuff + .02, t));
  let d = a - off;
  d = smax(d, (t - o.t1) * .16, .006);
  d = smax(d, ((o.t0 ?? -.22) - t) * .16, .012);
  return d;
}
/** 褲管：繞著腿的圓錐，r0 在臀、r1 在褲腳 */
function pantLeg(x: number, y: number, z: number, r0: number, r1: number, hem: number, top = .25) {
  const X = Math.abs(x);
  let d = roundCone(X, y, z, [HIP[0] + .004, top, -.002], [HIP[0] + .01, hem, .006], r0, r1);
  d = smax(d, hem - y, .004);
  d = smax(d, -(legD(1, X, y, z) - .002), .003);
  return d;
}
/** 下襬：從腰往下張開的空心裙 */
function skirtD(x: number, y: number, z: number, y0: number, y1: number, r0: number, r1: number, th = .009, zs = .84) {
  const Z = z / zs;
  let d = roundCone(x, y, Z, [0, y0, -.004], [0, y1, -.004], r0, r1);
  d = smax(d, -roundCone(x, y, Z, [0, y0, -.004], [0, y1 - .04, -.004], r0 - th, r1 - th), .004);
  return smax(d, y1 - y, .005);
}
/** 衣身：沿身體外擴，從 yb 到領口，脖子留圓領 */
function topD(x: number, y: number, z: number, off: number, yb: number, neckR = .05, neckY = .385) {
  let d = torsoD(x, y, z) - off;
  d = smax(d, yb - y, .006);
  d = smax(d, y - (neckY + .03), .01);
  d = smax(d, -(Math.hypot(x, (z + .004) * 1.05) - neckR + Math.max(0, neckY - y) * 2), .008);
  return d;
}
const neck = (x: number, y: number, z: number) => capsule(x, y, z, [0, .36, -.004], [0, .47, -.004], .034);
const hipPants = (x: number, y: number, z: number, off: number, top: number) => {
  let d = torsoD(x, y, z) - off;
  d = smin(d, smax(Math.min(legD(-1, x, y, z), legD(1, x, y, z)) - .02, y - .24, .01), .02);
  d = smax(d, y - top, .004);
  return smax(d, .155 - y, .01);
};
/** 前面布料表面大概的 z（扣子位置用） */
function surfZ(y: number, x: number, off = .016) {
  let z = .14;
  for (let i = 0; i < 40; i++) {
    const d = Math.max(torsoD(x, y, z) - off, y < .28 ? Math.hypot(x, z / .84) - (.084 + (.28 - y) * .2) : -1);
    if (Math.abs(d) < .0004) break; z -= d * .9;
  }
  return z + .002;
}

// ================= 衣服 =================

type MatOpts = { color: string; pat: number; glow: number; hair: number };
type Part = { f: F; box: number[][]; skin: 'body' | 'skirt' | 'sleeve' | 'leg'; color: string; pat: number; paint?: Paint; step?: number; skirtK?: number; hemY?: number; glow?: number };
const SLEEVE_BOX = [[-.215, .13, -.075], [.215, .42, .075]], LEG_BOX = [[-.13, .055, -.1], [.13, .27, .11]];
const C = (hex: string) => new THREE.Color(hex).getHex();

// ---- 1. 酒紅高領毛衣＋寬鬆牛仔褲 ----
const sweater: Part = {
  color: '#8a1f2a', pat: 3, skin: 'body', box: [[-.17, .17, -.14], [.17, .45, .15]],
  f: (x, y, z) => {
    const t = torsoD(x, y, z);
    let off = .021 + .003 * Math.sin(y * 90 + x * 30) * ss(.3, .24, y);
    off = mix(off, .016, ss(.235, .222, y)); // 羅紋下擺收一點
    let d = t - off;
    d = smax(d, .2 - y, .006);
    // 高領：反折兩層，頂到下巴
    const nk = neck(x, y, z);
    let collar = smax(nk - .02, Math.abs(y - .4) - .026, .01);
    collar = smin(collar, smax(nk - .025, Math.abs(y - .392) - .014, .006), .008);
    d = smin(d, collar, .02);
    d = smax(d, -(nk - .004), .004);
    d = smax(d, y - .428, .006);
    return d;
  },
  paint: (x, y) => [C('#8a1f2a'), y < .222 || y > .37 ? .6 : 1],
};
const sweaterSleeve: Part = {
  color: '#8a1f2a', pat: 3, skin: 'sleeve', box: [[-.225, .13, -.08], [.225, .42, .08]],
  f: (x, y, z) => sleeve(x, y, z, { off: .022, t1: 1.04, puff: .008, cuff: .14, cuffOff: .013 }) + .002 * Math.sin(armT(x, y) * 40) * ss(.5, .8, armT(x, y)),
};
const jeansHip: Part = {
  color: '#3d4f6a', pat: 6, skin: 'body', box: [[-.13, .17, -.12], [.13, .265, .13]],
  f: (x, y, z) => {
    let d = hipPants(x, y, z, .016, .262);
    d += seam(y - .25) + seam(Math.abs(Math.hypot(Math.abs(x) - .085, y - .262) - .045), .0014, .0015) * (z > 0 ? 1 : 0);
    return d;
  },
  paint: (x, y) => (y > .25 ? [C('#3a4b66'), .7] : [C('#41546f'), 1]),
};
const jeansLeg: Part = {
  color: '#41546f', pat: 6, skin: 'leg', box: LEG_BOX,
  f: (x, y, z) => {
    let d = pantLeg(x, y, z, .058, .062, .072);
    d -= .004 * Math.sin(y * 260) * ss(.13, .08, y); // 褲腳堆在腳背
    d += .0025 * Math.sin(y * 120 + z * 80) * ss(.2, .14, y) * ss(.1, .13, y);
    d += seam(Math.abs(x) - HIP[0] - .068 + (.25 - y) * .02, .0015, .001);
    return d;
  },
  paint: (x, y, z) => {
    const fade = (z > 0 ? 1 : .3) * (ss(.24, .17, y) * ss(.12, .17, y) * .8 + ss(.14, .12, y) * ss(.09, .11, y) * .4);
    return [new THREE.Color('#3b4d68').lerp(new THREE.Color('#7f93ad'), fade * .7).getHex(), 1];
  },
};

// ---- 2. 駝色雙排扣風衣 ----
const TR = '#cfa56d';
const TR_BTN: number[][] = []; for (const by of [.338, .3, .245, .2]) for (const bx of [-.052, .012]) TR_BTN.push([bx, by, surfZ(by, bx)]);
const trench: Part = {
  color: TR, pat: 1, skin: 'skirt', hemY: .092, skirtK: .88, box: [[-.16, .085, -.135], [.16, .43, .15]], step: .003,
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let d = smin(t - .015, ellipsoid(x, y - .352, z + .002, .082, .026, .052), .03);
    d = smax(d, y - .392, .012);
    d = smin(d, skirtD(x, y, z, .28, .092, .084, .122, .01), .03);
    d = smax(d, -Math.max(X - (.004 + (y - .31) * .52), .31 - y, -z), .004); // V 領
    // 大翻領：從肩頸寬寬地斜到胸口，上面有缺角
    if (z > -.01) {
      const lp = poly(X, y, [[.006, .31], [.036, .3], [.08, .352], [.07, .37], [.058, .362], [.05, .384], [.032, .386]]);
      d = smin(d, smax(layer(t, .012, .024), lp, .002), .003);
      d += seam(lp + .004, .0012, .0008);
    }
    const nk = neck(x, y, z);
    d = smin(d, smax(smax(nk - .017, Math.abs(y - .392) - .02, .006), z - .028 + (y - .37) * .4, .01), .006); // 後領
    d = smin(d, smax(layer(t, .014, .02), poly(x, y, [[.02, .36], [.085, .345], [.085, .3], [.04, .305]]), .002), .002); // 擋風片
    if (z < 0) d = smin(d, smax(layer(t, .014, .021), Math.max(.31 - y, y - .37), .003), .003); // 背後披肩
    d = smin(d, smax(t - .024, Math.abs(y - .272) - .0105, .003), .002); // 腰帶
    d = smin(d, box(x - .055, y - .225, z - .088, .0095, .05, .0045, .004), .002); // 帶尾
    d = smin(d, smax(box(x - .02, y - .272, z - .085, .016, .014, .006, .003), -box(x - .02, y - .272, z - .085, .01, .008, .02), .001), .001); // 扣環
    for (const b of TR_BTN) d = smin(d, ellipsoid(x - b[0], y - b[1], z - b[2] - .001, .0068, .0068, .0055), .002);
    if (z > 0) d += seam(x + .032, .0013, .001) * ss(.3, .28, y);
    d += seam(y - .104, .0013, .0009);
    return d;
  },
  paint: (x, y, z) => {
    if (Math.abs(y - .272) < .015 && Math.abs(x - .02) < .017 && z > .07) return [C('#5c4433'), 0];
    for (const b of TR_BTN) if (Math.hypot(x - b[0], y - b[1]) < .0075 && z > .03) return [C('#8a6446'), .1];
    return null;
  },
};
const trenchSleeve: Part = {
  color: TR, pat: 1, skin: 'sleeve', box: SLEEVE_BOX, step: .003,
  f: (x, y, z) => {
    let d = sleeve(x, y, z, { off: .016, t1: 1.05 });
    const a = armS(x, y, z), t = armT(x, y);
    d = smin(d, smax(a - .021, Math.abs(t - .9) * .16 - .0075, .002), .002); // 袖口綁帶
    d = smin(d, smax(layer(a, .014, .021), Math.max(Math.abs(armAng(x, y, z) - 1.4) * .03 - .006, t - .28, -.15 - t), .002), .002); // 肩章
    return d;
  },
};

// ---- 3. 軍綠飛行外套＋灰帽 T＋黑寬褲 ----
const OL = '#67704b';
const zipX = (y: number) => .026 + (y - .26) * .1;
const bomber: Part = {
  color: OL, pat: 9, skin: 'body', box: [[-.17, .2, -.14], [.17, .44, .15]],
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let off = .021 + .003 * Math.sin(y * 70 + X * 40);
    off = mix(off, .015, ss(.262, .25, y));
    let d = t - off;
    d = smax(d, .236 - y, .005);
    d = smax(d, y - .39, .012);
    d = smax(d, -Math.max(X - zipX(y) + .005, -z, .24 - y), .003); // 敞開
    const nk = neck(x, y, z);
    d = smin(d, smax(smax(nk - .02, Math.abs(y - .385) - .012, .004), -Math.max(X - .03, -z), .003), .006); // 羅紋領
    if (z > 0) d = smin(d, smax(t - off - .003, Math.max(Math.abs(X - zipX(y)) - .0028, .25 - y, y - .37), .001), .001); // 拉鍊
    d += seam(y - .262, .0012, .001);
    return d;
  },
  paint: (x, y, z) => {
    if (z > 0 && Math.abs(Math.abs(x) - zipX(y)) < .0032 && y > .25 && y < .37) return [C('#a3a39e'), 0];
    if (y < .262) return [C('#4f553a'), .5];
    return null;
  },
};
const bomberSleeve: Part = {
  color: OL, pat: 9, skin: 'sleeve', box: [[-.225, .13, -.08], [.225, .42, .08]], step: .003,
  f: (x, y, z) => {
    const t = armT(x, y);
    let d = sleeve(x, y, z, { off: .017, t1: 1.04, puff: .005, cuff: .13, cuffOff: .012 });
    d += .0012 * Math.sin(t * 22 + armAng(x, y, z) * 2) * ss(.1, .3, t) * ss(.92, .8, t);
    if (x < 0) d = smin(d, smax(layer(armS(x, y, z), .018, .025), Math.max(Math.abs(armAng(x, y, z) - 1.3) * .03 - .011, Math.abs(t - .38) * .16 - .022), .002), .002);
    return d;
  },
  paint: (x, y, z) => {
    const t = armT(x, y);
    if (x < 0 && Math.abs(armAng(x, y, z) - 1.3) * .03 < .0025 && Math.abs(t - .38) * .16 < .02) return [C('#a3a39e'), 0];
    if (t > .9) return [C('#4f553a'), .5];
    return null;
  },
};
const hoodieIn: Part = {
  color: '#8d8f93', pat: 4, skin: 'body', box: [[-.12, .24, -.13], [.12, .46, .14]],
  f: (x, y, z) => {
    const t = torsoD(x, y, z);
    let d = smax(t - .012, .245 - y, .006);
    d = smax(d, y - .39, .01);
    const nk = capsule(x, y, z, [0, .36, -.006], [0, .47, -.006], .034);
    let hood = smax(nk - .036, Math.abs(y - .4) - .03, .02);
    hood = smax(hood, -(nk - .012), .006);
    hood = smax(hood, z - .015 - Math.abs(x) * .6, .02);
    d = smin(d, hood, .02);
    for (const s of [-1, 1]) d = smin(d, capsule(x, y, z, [s * .014, .372, .045], [s * .016, .3, .066], .0028), .002);
    d = smin(d, ellipsoid(Math.abs(x) - .016, y - .297, z - .067, .0035, .007, .0035), .001);
    return d;
  },
  paint: (x, y, z) => (z > .04 && y < .375 && Math.abs(Math.abs(x) - .015) < .005 ? (y < .304 ? [C('#c8c8c4'), 0] : [C('#9fa1a5'), .3]) : null),
};
const blackHip: Part = { color: '#2a2a2d', pat: 1, skin: 'body', box: [[-.13, .17, -.12], [.13, .265, .13]], f: (x, y, z) => hipPants(x, y, z, .016, .26) + seam(y - .248) };
const blackLeg: Part = {
  color: '#2a2a2d', pat: 1, skin: 'leg', box: LEG_BOX,
  f: (x, y, z) => {
    let d = pantLeg(x, y, z, .057, .058, .076);
    if (z > 0) d -= .0012 * Math.exp(-(((Math.abs(x) - HIP[0] - .007) / .003) ** 2)) * ss(.24, .2, y); // 燙線
    return d;
  },
};

// ---- 4. 炭灰長大衣＋白襯衫＋灰寬褲 ----
const CH = '#5a5a5e';
const CO_BTN = [.31, .265, .22].map(by => [-.028, by, surfZ(by, -.028)]);
const coat: Part = {
  color: CH, pat: 7, skin: 'skirt', hemY: .085, skirtK: .88, box: [[-.16, .078, -.14], [.16, .43, .15]], step: .003,
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let d = smin(t - .016, ellipsoid(x, y - .352, z + .002, .082, .026, .052), .03);
    d = smax(d, y - .392, .012);
    d = smin(d, skirtD(x, y, z, .29, .085, .084, .128, .009), .03);
    const open = X - (.018 + Math.max(0, .3 - y) * .12 + Math.max(0, y - .3) * .5);
    d = smax(d, -Math.max(open, -z), .003);
    if (z > -.01) {
      const lp = poly(X, y, [[.018, .3], [.04, .298], [.085, .355], [.074, .372], [.06, .364], [.052, .386], [.03, .388]]);
      d = smin(d, smax(layer(t, .013, .023), lp, .002), .003);
    }
    const nk = neck(x, y, z);
    d = smin(d, smax(smax(nk - .018, Math.abs(y - .392) - .02, .006), z - .028 + (y - .37) * .4, .01), .006);
    if (z > 0) d = smin(d, smax(layer(Math.hypot(x, z / .84) - (.084 + (.29 - y) * .25), 0, .006), Math.max(Math.abs(X - .066) - .024, Math.abs(y - .222) - .011), .002), .002); // 口袋蓋
    for (const b of CO_BTN) d = smin(d, ellipsoid(x - b[0], y - b[1], z - b[2] - .002, .0058, .0058, .0035), .002);
    return d;
  },
  paint: (x, y, z) => { for (const b of CO_BTN) if (Math.hypot(x - b[0], y - b[1]) < .0065 && z > .03) return [C('#2a2a2c'), .1]; return null; },
};
const coatSleeve: Part = { color: CH, pat: 7, skin: 'sleeve', box: SLEEVE_BOX, step: .003, f: (x, y, z) => sleeve(x, y, z, { off: .017, t1: .99 }) };
const shirt: Part = {
  color: '#f1ede5', pat: 8, skin: 'body', box: [[-.12, .24, -.13], [.12, .45, .14]],
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let d = smax(t - .009, .25 - y, .006);
    d = smax(d, y - .4, .01);
    const nk = neck(x, y, z);
    d = smax(d, -(nk - .006), .004);
    let col = smax(smax(nk - .014, Math.abs(y - .392) - .016, .004), -(nk - .008), .003);
    col = smin(col, smax(layer(t, .009, .014), poly(X, y, [[.004, .37], [.022, .35], [.036, .372], [.03, .392]]), .002), .003);
    d = smin(d, col, .004);
    if (z > 0) d += seam(x, .0016, .0012) * ss(.38, .36, y);
    for (const by of [.345, .315, .285]) d = smin(d, ellipsoid(x, y - by, z - surfZ(by, 0, .009) + .0005, .003, .003, .002), .001);
    return d;
  },
};
const shirtCuff: Part = { color: '#f1ede5', pat: 8, skin: 'sleeve', box: SLEEVE_BOX, f: (x, y, z) => sleeve(x, y, z, { off: .011, t0: .9, t1: 1.03 }) };
const greyHip: Part = { color: '#4e4e52', pat: 7, skin: 'body', box: [[-.13, .17, -.12], [.13, .28, .13]], f: (x, y, z) => hipPants(x, y, z, .013, .272) + seam(y - .258) };
const greyLeg: Part = {
  color: '#4e4e52', pat: 7, skin: 'leg', box: LEG_BOX,
  f: (x, y, z) => pantLeg(x, y, z, .06, .07, .072, .262) - .0022 * Math.sin(Math.atan2(Math.abs(x) - HIP[0] - .005, z) * 7) * ss(.25, .15, y),
};

// ---- 5. 奶油色刷毛帽 T ----
const CR = '#eee3cf';
const fleece: Part = {
  color: CR, pat: 4, skin: 'skirt', hemY: .16, skirtK: .75, box: [[-.17, .15, -.15], [.17, .46, .16]], step: .0032, glow: .55,
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let d = smin(t - .026, skirtD(x, y, z, .27, .17, .098, .112, .012, .86) - .002, .03);
    d = smin(d, smax(skirtD(x, y, z, .2, .16, .101, .102, .014, .86) + .002, .157 - y, .003), .006); // 羅紋下擺
    d = smax(d, .158 - y, .004);
    d = smax(d, y - .392, .012);
    const nk = capsule(x, y, z, [0, .36, -.006], [0, .47, -.006], .034);
    let hood = smax(capsule(x, y, z, [0, .36, -.02], [0, .47, -.02], .034) - .055, Math.abs(y - .41) - .04, .025);
    hood = smax(hood, -(nk - .012), .006);
    hood = smax(hood, z - .012 - X * .7, .02);
    d = smin(d, hood, .025);
    if (z > 0) d = smin(d, smax(layer(t, .025, .033), poly(X, y, [[-.01, .195], [.062, .195], [.05, .262], [-.01, .262]]), .003), .003); // 口袋
    for (const s of [-1, 1]) d = smin(d, capsule(x, y, z, [s * .016, .37, .055], [s * .019, .298, .084], .0042), .002);
    d = smin(d, ellipsoid(X - .019, y - .292, z - .085, .0048, .009, .0048), .001);
    return d;
  },
  paint: (x, y, z) => (z > .05 && y < .372 && y > .28 && Math.abs(Math.abs(x) - .017) < .0065 ? [C('#f6efe2'), .15] : null),
};
const fleeceSleeve: Part = { color: CR, pat: 4, skin: 'sleeve', box: [[-.23, .13, -.085], [.23, .42, .085]], step: .0032, glow: .2, f: (x, y, z) => sleeve(x, y, z, { off: .026, t1: 1.04, puff: .006, cuff: .13, cuffOff: .015 }) };

// ---- 6. 咖啡麻花開襟衫＋白亨利衫＋米色束口褲 ----
const BR = '#7a4f38';
function cable(x: number, y: number, c: number) {
  const u = x - c, w = .007, ph = y * 230;
  if (Math.abs(u) > w) return 0;
  const a = Math.abs(u - w * .5 * Math.sin(ph)), b = Math.abs(u + w * .5 * Math.sin(ph));
  return Math.max(0, 1 - Math.min(a, b) / .0035);
}
const cardOpen = (y: number) => .012 + Math.max(0, y - .27) * .28;
const CA_BTN = [.33, .29, .25, .21, .17].map(by => [-(cardOpen(by) + .006), by, by > .27 ? surfZ(by, -(cardOpen(by) + .006), .019) + .004 : Math.sqrt(Math.max(0, (.1 + (.27 - by) * .183) ** 2 - (cardOpen(by) + .006) ** 2)) * .86 + .004]);
const cardigan: Part = {
  color: BR, pat: 3, skin: 'skirt', hemY: .15, skirtK: 1, box: [[-.17, .14, -.14], [.17, .44, .15]], step: .003,
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let d = smin(t - .019, skirtD(x, y, z, .27, .15, .1, .122, .01, .86), .03);
    d = smax(d, y - .39, .012);
    const open = X - cardOpen(y);
    d = smax(d, -Math.max(open, -z), .003);
    if (z > 0) d = smin(d, smax(layer(t, .017, .023), Math.abs(open - .006) - .006, .002), .002); // 門襟
    const nk = neck(x, y, z);
    d = smin(d, smax(smax(nk - .018, Math.abs(y - .384) - .01, .004), z - .02, .006), .006);
    d -= .0024 * (z > 0 ? cable(X, y, .045) + cable(X, y, .072) : cable(X, y, .025) + cable(X, y, .06)); // 麻花
    if (z > 0) d = smin(d, smax(layer(Math.hypot(x, z / .86) - (.1 + (.27 - y) * .183), 0, .006), Math.max(Math.abs(X - .062) - .024, Math.abs(y - .2) - .026), .002), .002); // 貼袋
    for (const b of CA_BTN) d = smin(d, ellipsoid(x - b[0], y - b[1], z - b[2], .0062, .0062, .0035), .0015);
    return d;
  },
  paint: (x, y, z) => { for (const b of CA_BTN) if (Math.hypot(x - b[0], y - b[1]) < .007 && z > .03) return [C('#9a7356'), .1]; return null; },
};
const cardiSleeve: Part = {
  color: BR, pat: 3, skin: 'sleeve', box: [[-.225, .13, -.08], [.225, .42, .08]], step: .003,
  f: (x, y, z) => sleeve(x, y, z, { off: .019, t1: 1.03, cuff: .16, cuffOff: .022 }) - .002 * Math.sin(armT(x, y) * 60) * ss(.84, .9, armT(x, y)),
};
const henley: Part = {
  color: '#f3eee4', pat: 2, skin: 'body', box: [[-.12, .22, -.13], [.12, .45, .14]],
  f: (x, y, z) => {
    let d = topD(x, y, z, .01, .232, .047, .385);
    if (z > 0) d = smin(d, smax(layer(torsoD(x, y, z), .009, .0125), Math.max(Math.abs(x) - .008, .33 - y, y - .39), .001), .001);
    for (const by of [.345, .36, .375]) d = smin(d, ellipsoid(x, y - by, z - surfZ(by, 0, .01) - .001, .0032, .0032, .0022), .001);
    return d;
  },
};
const jogHip: Part = {
  color: '#cdb699', pat: 4, skin: 'body', box: [[-.13, .17, -.12], [.13, .28, .13]],
  f: (x, y, z) => {
    let d = hipPants(x, y, z, .013, .276);
    d = smax(d, (.2 + .03 * ss(.03, -.06, z)) - y, .006); // 開襟衫蓋住的地方（尤其後面）不做，踢腿才不會穿出來
    d = smax(d, Math.max(Math.abs(x) - .07, -z - .02), .006); // 只留前面開口看得到的那片
    d -= .0018 * Math.sin(Math.atan2(x, z) * 30) * ss(.255, .265, y);
    for (const s of [-1, 1]) d = smin(d, capsule(x, y, z, [s * .008, .268, .078], [s * .013, .228, .087], .0026), .001);
    return d;
  },
  paint: (x, y, z) => (z > .07 && y < .27 && Math.abs(x) < .018 && y > .225 ? [C('#efe6d6'), .1] : null),
};
const jogLeg: Part = {
  color: '#cdb699', pat: 4, skin: 'leg', box: LEG_BOX,
  f: (x, y, z) => {
    const X = Math.abs(x);
    let d = pantLeg(x, y, z, .056, .057, .072);
    d = smax(d, .098 - y, .012);
    d = smax(d, y - .168, .006); // 開襟衫下襬以上不做褲管，踢腿時才不會從衣服後面穿出來
    const cuff = smax(roundCone(X, y, z, [HIP[0] + .01, .1, .006], [HIP[0] + .01, .072, .006], .05, .05), .072 - y, .003);
    d = smin(d, smax(cuff, -(legD(1, X, y, z) - .002), .003), .008);
    d -= .003 * Math.sin(y * 300) * ss(.07, .1, y) * ss(.115, .1, y);
    return d;
  },
};

// ---- 7. 咖啡羅紋長洋裝 ----
const dress: Part = {
  color: '#6c3d2b', pat: 2, skin: 'skirt', hemY: .084, skirtK: 1, box: [[-.14, .078, -.12], [.14, .43, .13]], step: .003, glow: .25,
  f: (x, y, z) => {
    let d = torsoD(x, y, z) - .008;
    d = smax(d, y - .4, .01);
    d = smin(d, skirtD(x, y, z, .25, .084, .1, .102, .008, .88), .04);
    const nk = neck(x, y, z);
    d = smax(d, -(nk - .008), .004);
    d = smin(d, smax(smax(nk - .012, Math.abs(y - .384) - .006, .002), -(nk - .006), .002), .003);
    return d;
  },
};
const dressSleeve: Part = { color: '#6c3d2b', pat: 2, skin: 'sleeve', box: SLEEVE_BOX, glow: .25, f: (x, y, z) => sleeve(x, y, z, { off: .0085, t1: 1.0 }) };

// ---- 8. 酒紅絲絨泡泡袖洋裝 ----
const VV = '#7e1426';
const velvet: Part = {
  color: VV, pat: 5, skin: 'skirt', hemY: .155, skirtK: .75, box: [[-.17, .14, -.15], [.17, .42, .16]], step: .003, glow: .2,
  f: (x, y, z) => {
    const t = torsoD(x, y, z), X = Math.abs(x);
    let d = t - .011;
    d = smax(d, y - .4, .01);
    d = smax(d, -Math.max(X - .045, .335 - y, -z), .004); // 方領
    d = smax(d, -Math.max(Math.hypot(x, z + .004) - .05, .37 - y), .006);
    if (z > 0) d += seam(X - .036 - (.33 - y) * .1, .0014, .0012) * ss(.36, .34, y) * ss(.255, .27, y); // 公主線
    const ang = Math.atan2(x, z), k = ss(.27, .16, y);
    const r = .084 + k * .07 + .006 * Math.sin(ang * 13) * (.3 + k);
    const sk = smax(smax(Math.hypot(x, z / .9 + .004) - r, y - .272, .004), .158 - y, .005);
    d = smin(d, smax(sk, -(Math.hypot(x, z / .9 + .004) - r + .01), .003), .01);
    d = smin(d, smax(t - .016, Math.abs(y - .27) - .005, .002), .002); // 腰線
    return d;
  },
};
const puff: Part = {
  color: VV, pat: 5, skin: 'sleeve', box: [[-.23, .13, -.1], [.23, .42, .1]], step: .003,
  f: (x, y, z) => {
    const t = armT(x, y), a = armS(x, y, z);
    const p = Math.sin(clamp01((t + .1) / .62) * Math.PI);
    let d = a - (.012 + .03 * p) - .003 * Math.sin(armAng(x, y, z) * 9) * p;
    d = smax(d, (t - .52) * .16, .004);
    d = smax(d, (-.15 - t) * .16, .012);
    d = smin(d, smax(a - .013, Math.abs(t - .5) * .16 - .005, .002), .003);
    return d;
  },
};

/** cover：袖子蓋到手臂的哪裡，藏在裡面的手臂就不畫 */
export const OUTFITS: { id: string; name: string; parts?: Part[]; cover?: number; legHide?: number }[] = [
  { id: '', name: '不選' },
  { id: 'turtleneck', name: '高領毛衣與牛仔褲', parts: [sweater, sweaterSleeve, jeansHip, jeansLeg], cover: .98 },
  { id: 'trench', name: '駝色風衣', parts: [trench, trenchSleeve], cover: .98 },
  { id: 'bomber', name: '飛行外套與寬褲', parts: [bomber, bomberSleeve, hoodieIn, blackHip, blackLeg], cover: .98 },
  { id: 'longcoat', name: '長大衣與襯衫', parts: [coat, coatSleeve, shirt, shirtCuff, greyHip, greyLeg], cover: .98 },
  { id: 'hoodie', name: '刷毛帽 T', parts: [fleece, fleeceSleeve], cover: .98 },
  { id: 'cardigan', name: '麻花開襟衫', parts: [cardigan, cardiSleeve, henley, jogHip, jogLeg], cover: .98, legHide: .165 },
  { id: 'knitdress', name: '羅紋長洋裝', parts: [dress, dressSleeve], cover: .96 },
  { id: 'velvet', name: '絲絨泡泡袖洋裝', parts: [velvet, puff], cover: .46 },
];

// ================= 髮型（頭中心為原點） =================

/** 頭的座標裡看身體（站姿），長髮披下來不要穿進身體 */
const bodyH = (x: number, y: number, z: number) => torsoD(x, y + HEAD_Y, z);
function earHole(x: number, y: number, z: number, r = .022) {
  return capsule(Math.abs(x), y, z, [EAR_BASE[0] - .02, EAR_BASE[1], EAR_BASE[2]], [EAR_BASE[0] + EAR_TIP[0], EAR_BASE[1] + EAR_TIP[1], EAR_BASE[2] + EAR_TIP[2]], r);
}
/** 收尾：挖掉頭、耳朵，只留一層頭髮 */
function finishHair(d: number, x: number, y: number, z: number, ear = .022) {
  void ear; // 耳朵直接從頭髮裡穿出來，不挖洞
  return smax(d, -(headD(x, y, z) - .0012), .004);
}
/** 2D 橢圓（往 z 方向無限延伸），切臉用 */
const ell2 = (x: number, y: number, a: number, b: number) => (Math.hypot(x / a, y / b) - 1) * Math.min(a, b);
/** 髮絲溝：沿著角度 phi 一條條，粗細不一 */
const strands = (phi: number, a = .001, n = 40) => {
  const w = Math.sin(phi * 7 + 1.3) * .8 + Math.sin(phi * 3.1) * .6;
  return a * (Math.sin(phi * n + w) * .6 + Math.sin(phi * n * 2.3 + w * 2) * .4);
};

function slickD(x: number, y: number, z: number) {
  let d = ellipsoid(x, y - .016, z + .01, HEAD_RX + .021, HEAD_RY + .032, HEAD_RZ + .026);
  d = smin(d, ellipsoid(x, y - .11, z - .028, .1, .072, .092), .05);
  d += .01 * ss(.07, .125, Math.abs(x)) * ss(.05, -.04, y); // 鬢角推短
  const front = ss(-.05, .115, z);
  let line = -.11 + front * .165 - front * ss(.03, .1, Math.abs(x)) * .03;
  { const w = ss(.05, .1, Math.abs(x)) * Math.exp(-(((z + .012) / .065) ** 2)); line += (Math.max(line, .03) - line) * w; }
  d = smax(d, line - y, .01);
  d += strands(Math.atan2(x, y + .07) + z * .4, .0013, 30) * ss(-.1, .04, y) * ss(0, .012, y - line);
  return finishHair(d, x, y, z);
}

type BobO = { top: number; bang: number; end: number; fw: number; tiers: number };
function bobF(o: BobO): F {
  return (x, y, z) => {
    const top = ellipsoid(x, y - .012, z + .006, HEAD_RX + o.top, HEAD_RY + o.top, HEAD_RZ + o.top);
    const ry = clamp01((.02 - y) / .15);
    const rx = HEAD_RX + o.top - ry * ry * .008, rz = HEAD_RZ + o.top - .002 - ry * ry * .008;
    let curtain = (Math.hypot(x / rx, (z + .008) / rz) - 1) * Math.min(rx, rz);
    curtain = smax(curtain, Math.abs(y - (o.end + .02) / 2) - (.02 - o.end) / 2, .01);
    let d = smin(top, curtain, .03);
    const phi = Math.atan2(x, z + .008);
    d = smax(d, o.end + (o.tiers ? .004 * Math.sin(phi * 16) + .003 * Math.sin(phi * 37) : 0) - y, .006);
    const inner = (Math.hypot(x / (rx - .02), (z + .008) / (rz - .02)) - 1) * Math.min(rx, rz);
    d = smax(d, -smax(inner, y - .01, .02), .007);
    const bang = o.bang + (.0012 * Math.sin(x * 210 + 1) + .0008 * Math.sin(x * 470)) * o.tiers;
    const fc = smax(box(x, y - bang + .2, 0, o.fw, .2, 1, .026), -z + .02, .01);
    d = smax(d, -fc, .005);
    d += strands(phi, .0011, 44) * (.35 + .65 * ss(.09, -.02, y)) * ss(0, .01, fc) * ss(0, .008, y - o.end);
    return finishHair(d, x, y, z, .021);
  };
}

type LongO = { end: number; part: number; wave: number; waveF: number; spread: number; locks: number; faceTop: number; curtainBang?: boolean; lockX?: number };
function longF(o: LongO): F {
  return (x, y, z) => {
    const X = Math.abs(x), phi = Math.atan2(x, z + .006);
    const wv = o.wave * Math.sin(y * o.waveF + phi * 2.2) * ss(-.02, -.08, y);
    const cap = ellipsoid(x, y - .012, z + .008, HEAD_RX + .02, HEAD_RY + .028, HEAD_RZ + .022);
    const sp = o.spread * ss(-.06, -.2, y);
    const rx = HEAD_RX + .022 + sp, rz = HEAD_RZ + .02 + sp * .5;
    let cur = (Math.hypot(x / rx, (z + .01) / rz) - 1) * Math.min(rx, rz) - wv;
    cur = smax(cur, Math.max(y - .02, -.16 - y), .02);
    cur = smax(cur, z - .02 + Math.max(0, -.08 - y) * .6, .02);
    let d = smin(cap, cur, .03);
    const bk = bodyH(x, y, z);
    let back = smax(layer(bk, .028, .052 + sp * .5) - wv, Math.max(z + .005, X - .1 - sp, o.end - y), .02);
    back = smax(back, y + .1, .03);
    d = smin(d, back, .03);
    if (o.locks) {
      // 前面兩片：從耳後垂到胸前，寬寬扁扁的一片
      const lx = o.lockX ?? .09, u = clamp01((-.04 - y) / (-.04 - o.end));
      const cx = mix(.108, lx, Math.min(1, u * 1.6)), cz = mix(.02, .078, Math.min(1, u * 1.8));
      const w = o.locks * (1.4 + u * .6), th = .013;
      let lk = smax(layer(bk, .03, .03 + th * 1.5) - wv * .6, Math.abs(X - cx) - w, .008);
      lk = smax(lk, Math.max(o.end - y, y + .13, -z - .01), .01);
      lk = smax(lk, -(bk - .028), .006);
      d = smin(d, lk, .022);
    }
    const ftop = o.curtainBang ? o.faceTop - X * X * 9 : o.faceTop;
    const fc = smax(ell2(x, y - (ftop - .12), .094, .13), -z + .01, .01);
    d = smax(d, -fc, .006);
    if (z > -.04) d += .0028 * Math.exp(-(((x - o.part) / .0035) ** 2)) * ss(.06, .11, y);
    d += strands(Math.atan2(x - o.part * .5, z + .006), .0012, 46) * ss(0, .012, fc) * ss(0, .012, y - o.end) * mix(1, ss(0, .01, .02 - z - Math.max(0, -.08 - y) * .6), ss(-.04, -.08, y));
    d = smax(d, -(bk - .028), .006);
    // 頭髮落在肩上不要往外翹成翅膀：寬度收在肩膀內
    d = smax(d, Math.abs(x) - (.165 + o.spread * .3), .02);
    return finishHair(d, x, y, z, .022);
  };
}

/** 金色凌亂短髮：蓬鬆的底，加上一撮撮往前往上翹的粗髮束 */
const TUFTS: number[][] = [];
// 蓬鬆層次碎髮：一束束沿著頭殼往下、往外掃，尾端圓鈍，不是往上刺
for (let i = 0; i < 34; i++) {
  const th = hash(i * 3.1) * Math.PI * 2, ph = Math.acos(1 - hash(i * 7.7 + 1) * 1.05);
  const n = [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)];
  const b = [n[0] * (HEAD_RX + .012), n[1] * (HEAD_RY + .02) + .024, n[2] * (HEAD_RZ + .012)];
  // 切線方向：重力往下，加一點往外、往前翹
  let dir = [n[0] * .35 + (hash(i * 1.3) - .5) * .5, -1 + n[1] * .3, n[2] * .35 + (hash(i * 2.1) - .5) * .3];
  const dn = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2];
  dir = [dir[0] - n[0] * dn * .8, dir[1] - n[1] * dn * .8, dir[2] - n[2] * dn * .8];
  if (n[2] > .5 && n[1] > .2) dir = [(hash(i) - .5) * 1.2 + n[0] * 1.5, -.35, .5]; // 瀏海往兩側撥
  const l = Math.hypot(dir[0], dir[1], dir[2]), len = .045 + hash(i * 5.3) * .03;
  TUFTS.push([...b, b[0] + dir[0] / l * len, b[1] + dir[1] / l * len, b[2] + dir[2] / l * len, .026 + hash(i * 9.1) * .008]);
}
function messyD(x: number, y: number, z: number) {
  let d = ellipsoid(x, y - .028, z + .004, HEAD_RX + .026, HEAD_RY + .034, HEAD_RZ + .026);
  for (const t of TUFTS) {
    if (Math.abs(x - t[0]) > .09 || Math.abs(y - t[1]) > .09 || Math.abs(z - t[2]) > .09) continue;
    d = smin(d, roundCone(x, y, z, [t[0], t[1], t[2]], [t[3], t[4], t[5]], t[6], .014), .02);
  }
  const front = ss(-.05, .1, z);
  let line = -.1 + front * .15;
  { const w = ss(.05, .1, Math.abs(x)) * Math.exp(-(((z + .01) / .07) ** 2)); line += (Math.max(line, .025) - line) * w; }
  d = smax(d, line - y, .012);
  const fc = smax(ell2(x, y + .03, .092, .1), -z + .04, .01);
  d = smax(d, -fc, .006);
  // 粗髮束：往前上方掃的溝，加上細髮絲
  const ph = Math.atan2(x, z + .03) + Math.sin(y * 18) * .25;
  d += (.003 * Math.sin(ph * 9) + strands(ph, .0012, 34)) * ss(0, .012, fc) * ss(0, .012, y - line);
  return finishHair(d, x, y, z, .022);
}

/** 低馬尾：側分往後梳，綁在右後方，從右肩前面垂下 */
const PONY: number[][] = [[.075, -.115, -.08], [.11, -.17, -.04], [.112, -.22, .03], [.098, -.3, .07], [.09, -.36, .074]];
const TIE_A = [.085, -.13, -.068], TIE_B = [.09, -.138, -.062];
const onTie = (x: number, y: number, z: number) => capsule(x, y, z, TIE_A, TIE_B, .031) < .002;
function ponyD(x: number, y: number, z: number) {
  let d = ellipsoid(x, y - .006, z + .022, HEAD_RX + .016, HEAD_RY + .03, HEAD_RZ + .03);
  const front = ss(-.05, .115, z);
  let line = -.135 + front * .185; // 後腦包到後頸，不露頭皮
  { const w = ss(.05, .1, Math.abs(x)) * Math.exp(-(((z + .012) / .06) ** 2)); line += (Math.max(line, .02) - line) * w; } // 耳朵上方剪高一點
  d = smax(d, line - y, .01);
  d = smax(d, -smax(ell2(x + .01, y + .03, .09, .1), -z + .03, .01), .006);
  const tie = PONY[0];
  d = smin(d, ellipsoid(x - tie[0], y - tie[1], z - tie[2], .032, .03, .03), .03);
  const R = [.026, .028, .026, .022, .012];
  let pt = 1e9;
  for (let i = 0; i < 4; i++) pt = Math.min(pt, roundCone(x, y, z, PONY[i], PONY[i + 1], R[i], R[i + 1]));
  pt += strands(Math.atan2(x - .1, z) + y * 8, .0015, 18);
  d = smin(d, pt, .012);
  d += strands(Math.atan2(x + .03, y + .06), .0011, 34) * ss(-.12, .0, y);
  if (z > -.04) d += .0024 * Math.exp(-(((x + .035) / .0035) ** 2)) * ss(.06, .11, y);
  d = smax(d, -(bodyH(x, y, z) - .004), .006);
  // 髮圈：馬尾根部一小段稍粗的環
  d = smin(d, capsule(x, y, z, TIE_A, TIE_B, .031), .002);
  return finishHair(d, x, y, z, .022);
}

type HairDef = { id: string; name: string; color?: string; f?: F; box?: number[][]; mode?: number; paint?: Paint; step?: number };
const HB = [[-.2, -.19, -.2], [.2, .22, .21]];
export const HAIRS: HairDef[] = [
  { id: '', name: '不選' },
  { id: 'longstraight', name: '黑長直', color: '#141214', mode: 0, box: [[-.22, -.48, -.22], [.22, .2, .2]], f: longF({ end: -.36, part: -.03, wave: 0, waveF: 0, spread: .045, locks: 0, faceTop: .07 }) },
  { id: 'bob', name: '齊瀏海鮑伯', color: '#4a2e20', mode: 0, box: HB, f: bobF({ top: .03, bang: .032, end: -.128, fw: .092, tiers: 0 }) },
  { id: 'messy', name: '金色亂髮', color: '#d9b36a', mode: 2, box: [[-.23, -.17, -.2], [.23, .27, .25]], f: messyD },
  { id: 'wavy', name: '棕色中長捲', color: '#7d4a2f', mode: 0, box: [[-.22, -.3, -.22], [.22, .2, .2]], f: longF({ end: -.2, part: 0, wave: .009, waveF: 70, spread: .02, locks: 0, faceTop: .085, curtainBang: true }) },
  { id: 'slick', name: '油頭', color: '#151213', mode: 1, box: HB, f: slickD },
  { id: 'creambob', name: '奶油鮑伯', color: '#e6d2b0', mode: 0, box: HB, f: bobF({ top: .034, bang: .04, end: -.148, fw: .088, tiers: 1 }) },
  {
    id: 'longwavy', name: '黑長捲挑染', color: '#1b1719', mode: 0, box: [[-.25, -.48, -.23], [.25, .2, .2]],
    f: longF({ end: -.35, part: 0, wave: .012, waveF: 52, spread: .04, locks: 0, faceTop: .08 }),
    paint: (x, y, z) => {
      // 臉旁兩片挑染成粉色，從髮根的黑慢慢漸層到髮尾
      // 參考圖：幾束粉色挑染散在整頭，從中段往髮尾越來越亮；臉旁兩束最明顯
      const a = Math.atan2(x, z);
      const band = ss(.8, .95, Math.sin(a * 5 + 1.3)) * (z < -.04 ? .45 : .9) + ss(.06, .085, Math.abs(x)) * ss(-.05, .01, z);
      const k = Math.min(1, band) * ss(-.03, -.2, y);
      return [new THREE.Color('#1b1719').lerp(new THREE.Color('#e9a69c'), Math.min(1, k * 1.2)).getHex(), 1];
    },
  },
  { id: 'pony', name: '低馬尾', color: '#7a4a31', mode: 0, box: [[-.2, -.4, -.2], [.2, .2, .2]], f: ponyD, paint: (x, y, z) => (onTie(x, y, z) ? [C('#d8b8a0'), 0] : null) },
];

// ================= 材質 =================

const CORE_V = new THREE.Vector3(0, .295, .01), GOLD = new THREE.Color('#F2C98A');
const PAT: Record<number, { rough: number; sheen: number; bump: number; spec: number }> = {
  0: { rough: .42, sheen: .6, bump: 1, spec: .7 },   // 頭髮
  1: { rough: .82, sheen: .6, bump: .8, spec: .3 },  // 斜紋布
  2: { rough: .88, sheen: .8, bump: 1, spec: .25 },  // 羅紋
  3: { rough: .95, sheen: 1, bump: 1.4, spec: .2 },  // 粗針織
  4: { rough: 1, sheen: 1, bump: 1, spec: .15 },     // 刷毛
  5: { rough: .9, sheen: 1, bump: 0, spec: .3 },     // 絲絨
  6: { rough: .85, sheen: .4, bump: 1, spec: .25 },  // 丹寧
  7: { rough: .92, sheen: .9, bump: .7, spec: .2 },  // 羊毛
  8: { rough: .7, sheen: .5, bump: .4, spec: .3 },   // 棉
  9: { rough: .55, sheen: .4, bump: .3, spec: .45 }, // 尼龍
};
const GLSL = `
uniform float uPat; uniform float uBumpK; uniform float uGlowK; uniform float uGlow; uniform float uHair; uniform vec3 uCore; uniform vec3 uGold;
varying vec3 vW; varying vec3 vNo; varying float vBump;
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float knit(vec2 c){ vec2 q = fract(c) - .5; float s = q.x < 0. ? -1. : 1.; vec2 r = vec2(q.x - s * .25, q.y);
  float a = s * .6; r = mat2(cos(a), -sin(a), sin(a), cos(a)) * r; return 1. - smoothstep(.3, 1., length(r * vec2(4.2, 1.9))); }
float pat2(vec2 c){
  if (uPat < 1.5) return sin((c.x + c.y) * 2513.) * .5 + .5;
  if (uPat < 2.5) return sin(c.x * 1795.) * .5 + .5;
  if (uPat < 3.5) return knit(vec2(c.x / .0072, c.y / .0054));
  return sin((c.x + c.y) * 3140.) * .5 + .5;
}
float patH(vec3 p, vec3 n){
  vec3 w = pow(abs(n), vec3(4.)); w /= (w.x + w.y + w.z);
  float h = 0.;
  if (uPat > .5 && (uPat < 3.5 || (uPat > 5.5 && uPat < 6.5))) h = pat2(p.zy) * w.x + pat2(p.xz) * w.y + pat2(p.xy) * w.z;
  if (uPat > 3.5 && uPat < 4.5) h = vn(p * 420.) * .7 + vn(p * 900.) * .3;
  if (uPat > 5.5 && uPat < 6.5) h = h * .6 + vn(p * 600.) * .4;
  if (uPat > 6.5 && uPat < 7.5) h = vn(p * 500.) * .6 + (sin((p.x + p.y + p.z) * 2200.) * .5 + .5) * .4;
  if (uPat > 7.5 && uPat < 8.5) h = vn(p * 900.);
  if (uPat > 8.5) h = vn(p * 60.) * .6 + vn(p * 400.) * .4;
  if (uPat < .5) {
    float ph = uHair < .5 ? atan(p.x, p.z + .006) : uHair < 1.5 ? atan(p.x, p.y + .07) : atan(p.x, p.y + .02) + p.z * 2.;
    h = (sin(ph * 520. + vn(p * 60.) * 9.) * .5 + .5) * .6 + vn(vec3(ph * 300., p.y * 40., 0.)) * .4;
  }
  return h;
}
vec3 bumpN(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = normalize(dFdx(surf_pos)), vSigmaY = normalize(dFdy(surf_pos));
  vec3 R1 = cross(vSigmaY, surf_norm), R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`;
export function wearMaterial(o: MatOpts) {
  const P = PAT[o.pat];
  const m = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, side: THREE.DoubleSide, roughness: P.rough, metalness: 0, specularIntensity: P.spec,
    sheen: P.sheen, sheenRoughness: o.pat === 5 ? .35 : .6, sheenColor: new THREE.Color(o.color).lerp(new THREE.Color(o.pat === 5 ? '#ff6f86' : '#fff1e2'), o.pat === 5 ? .6 : .4),
    clearcoat: o.pat === 0 ? .3 : 0, clearcoatRoughness: .35,
  });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uPat: { value: o.pat }, uBumpK: { value: P.bump }, uGlowK: { value: o.glow }, uGlow: glowU, uHair: { value: o.hair }, uCore: { value: CORE_V }, uGold: { value: GOLD } });
    sh.vertexShader = 'attribute float aBump;\nvarying vec3 vW; varying vec3 vNo; varying float vBump;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vNo = normal; vBump = aBump;');
    sh.fragmentShader = GLSL + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hP = patH(vW, normalize(vNo));
        if (!gl_FrontFacing) diffuseColor.rgb *= .4; // 布料內側暗一點
        if (uPat > 4.5 && uPat < 5.5) diffuseColor.rgb *= .82 + vn(vW * 90.) * .3;
        else diffuseColor.rgb *= 1. - (1. - hP) * .12 * vBump * uBumpK;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float aa = 1. - smoothstep(.0007, .0022, length(fwidth(vW)));
        normal = bumpN(-vViewPosition, normal, vec2(dFdx(hP), dFdy(hP)) * .0006 * uBumpK * vBump * aa, faceDirection);`)
      .replace('#include <opaque_fragment>', `
        float nvW = clamp(dot(normalize(vViewPosition), normal), 0., 1.);
        outgoingLight += diffuseColor.rgb * pow(1. - nvW, 2.4) * (uPat > 4.5 && uPat < 5.5 ? .9 : .3);
        float gd = length((vW - uCore) * vec3(1., .9, 1.1));
        outgoingLight += uGold * vec3(1., .62, .3) * uGlowK * exp(-max(0., gd - .055) / .045) * (.72 + .28 * uGlow) * pow(nvW, 1.2);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'wear';
  return m;
}

// ================= 建網格、掛上去 =================

function paintGeo(g: THREE.BufferGeometry, base: string, paint?: Paint) {
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), bump = new Float32Array(n), c = new THREE.Color(), b = new THREE.Color(base);
  for (let i = 0; i < n; i++) {
    const r = paint?.(p.getX(i), p.getY(i), p.getZ(i));
    if (r) { c.setHex(r[0]); bump[i] = r[1]; } else { c.copy(b); bump[i] = 1; }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aBump', new THREE.BufferAttribute(bump, 1));
  return g;
}

/** 衣身：每個點先找到底下最近的身體表面，用那裡的權重（跟身體一起變形，就不會露出來） */
function skinBody(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = p.count, q = new Float32Array(n * 3), e = .0015;
  for (let i = 0; i < n; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    for (let it = 0; it < 3; it++) {
      const d = bodyD(x, y, z);
      let gx = bodyD(x + e, y, z) - bodyD(x - e, y, z), gy = bodyD(x, y + e, z) - bodyD(x, y - e, z), gz = bodyD(x, y, z + e) - bodyD(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      x -= gx * d; y -= gy * d; z -= gz * d;
    }
    q[i * 3] = x; q[i * 3 + 1] = y; q[i * 3 + 2] = z;
  }
  const tmp = new THREE.BufferGeometry(); tmp.setAttribute('position', new THREE.BufferAttribute(q, 3));
  skinWeights(tmp);
  // 衣身側面離手臂很近，但只有肩頭那一小塊跟著手臂走，不然舉手時整片衣服會被拉上去
  const si = tmp.attributes.skinIndex, sw = tmp.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    const bone = si.getComponent(i, 1);
    if (bone !== 1 && bone !== 2) continue;
    const w = sw.getComponent(i, 1) * ss(.33, .37, p.getY(i)) * ss(.06, .09, Math.abs(p.getX(i)));
    sw.setComponent(i, 0, 1 - w); sw.setComponent(i, 1, w);
  }
  g.setAttribute('skinIndex', si); g.setAttribute('skinWeight', sw);
  return g;
}
function skinGeo(g: THREE.BufferGeometry, part: Part) {
  if (part.skin === 'body') return skinBody(g);
  if (part.skin === 'skirt') skinBody(g);
  const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const bi = g.attributes.skinIndex, bw = g.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i);
    if (part.skin === 'sleeve') { si[i * 4 + 1] = x < 0 ? 1 : 2; const w = ss(-.27, .36, armT(x, y)); sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
    else if (part.skin === 'leg') { si[i * 4 + 1] = x < 0 ? 3 : 4; const w = ss(-.015, .03, HIP[1] - y); sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
    else {
      // 腰以上照衣身，腰以下慢慢改成跟著兩條腿擺
      const k = (part.skirtK ?? .5) * ss(.24, part.hemY ?? .1, y);
      if (k <= .001) { for (let j = 0; j < 4; j++) { si[i * 4 + j] = bi.getComponent(i, j); sw[i * 4 + j] = bw.getComponent(i, j); } continue; }
      const sR = ss(-.03, .03, x);
      si[i * 4 + 1] = 3; si[i * 4 + 2] = 4;
      sw[i * 4] = 1 - k; sw[i * 4 + 1] = k * (1 - sR); sw[i * 4 + 2] = k * sR;
    }
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

const geoCache: Record<string, THREE.BufferGeometry> = {};
export function partGeometry(key: string, part: Part) {
  if (!geoCache[key]) geoCache[key] = skinGeo(paintGeo(surfaceNet(part.f, part.box[0], part.box[1], part.step ?? .0034, 2), part.color, part.paint), part);
  return geoCache[key];
}
export function hairGeometry(def: HairDef) {
  const key = 'hair-' + def.id;
  if (!geoCache[key]) geoCache[key] = paintGeo(surfaceNet(def.f!, def.box![0], def.box![1], def.step ?? .003, 2), def.color!, def.paint);
  return geoCache[key];
}

export function buildHair(id: string): THREE.Mesh | null {
  const def = HAIRS.find(h => h.id === id);
  if (!def?.f) return null;
  const m = new THREE.Mesh(hairGeometry(def), wearMaterial({ color: def.color!, pat: 0, glow: 0, hair: def.mode ?? 0 }));
  m.userData.noCore = true; m.name = 'hair';
  return m;
}

/** 衣服掛到小人身上：每塊都跟身體共用骨架 */
export function buildOutfit(id: string, skin: THREE.SkinnedMesh): THREE.Group | null {
  const def = OUTFITS.find(o => o.id === id);
  if (!def?.parts) return null;
  const g = new THREE.Group(); g.name = 'outfit';
  def.parts.forEach((part, i) => {
    const m = new THREE.SkinnedMesh(partGeometry(id + i, part), wearMaterial({ color: part.color, pat: part.pat, glow: part.glow ?? .08, hair: 0 }));
    m.userData.noCore = true; m.frustumCulled = false;
    m.bind(skin.skeleton, skin.bindMatrix); g.add(m);
  });
  return g;
}

const bodyMats: Record<string, THREE.Material> = {};
/** 幫小人換上髮型和衣服（舊的先拿掉）。穿了有袖子的衣服，身體換成會把袖子裡手臂藏起來的材質 */
export function dressFigure(f: FigureParts, hairId: string, outfitId: string) {
  f.head.children.filter(o => o.name === 'hair').forEach(o => f.head.remove(o));
  f.body.children.filter(o => o.name === 'outfit').forEach(o => f.body.remove(o));
  const h = buildHair(hairId); if (h) f.head.add(h);
  const o = buildOutfit(outfitId, f.skin); if (o) f.body.add(o);
  const cover = OUTFITS.find(x => x.id === outfitId)?.cover ?? 0;
  const od = OUTFITS.find(x => x.id === outfitId);
  const hems = od?.legHide ? [od.legHide] : (OUTFITS.find(x => x.id === outfitId)?.parts ?? []).filter(p => p.skin === 'skirt' && p.skirtK && p.hemY! < .13).map(p => p.hemY! + .012);
  const hem = hems.length ? Math.min(...hems) : 0;
  if (cover) { const k = cover + '|' + hem; f.skin.material = bodyMats[k] ??= figureMaterial(cover, hem); }
  else if (f.skin.userData.baseMat) f.skin.material = f.skin.userData.baseMat;
  if (!f.skin.userData.baseMat && !cover) f.skin.userData.baseMat = f.skin.material;
}
