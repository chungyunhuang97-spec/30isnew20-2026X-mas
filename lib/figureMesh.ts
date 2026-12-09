import * as THREE from 'three';

/**
 * 小人的身體與頭用距離場（SDF）描述，再用 surface nets 轉成一整塊平滑的網格，
 * 手臂、腿和身體之間是圓滑接起來的，不是一顆顆膠囊拼起來。
 * 身體是 SkinnedMesh：手臂、腿各有一根骨頭，Tree3D 照舊轉 armL/legL 就能動。
 */

// ---------- 距離場小工具 ----------
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number) {
  const k0 = Math.hypot(x / rx, y / ry, z / rz), k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 === 0 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
}
/** 兩端半徑不同的圓錐膠囊（iq 的 sdRoundCone） */
export function roundCone(px: number, py: number, pz: number, a: number[], b: number[], r1: number, r2: number) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
  const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
export const capsule = (px: number, py: number, pz: number, a: number[], b: number[], r: number) => roundCone(px, py, pz, a, b, r, r);

// ---------- 身體（body 座標，腳底 y=0） ----------
export const SHOULDER = [.064, .366, 0], HIP = [.048, .222, 0];
export const WRIST = [.148, .222, .006];

export function torsoD(x: number, y: number, z: number) {
  const zs = z / .86;
  let d = roundCone(x, y, zs, [0, .258, 0], [0, .35, 0], .072, .046);   // 上窄下寬的身體
  d = smin(d, ellipsoid(x, y - .28, z - .008, .067, .066, .068), .03);   // 小肚子
  d = smin(d, ellipsoid(x, y - .236, z + .012, .07, .046, .058), .03);    // 小屁股
  d = smin(d, capsule(x, y, z, [0, .37, -.004], [0, .47, -.004], .034), .045); // 脖子，和肩膀圓滑地斜下去
  return d;
}
export function armD(s: number, x: number, y: number, z: number) {
  const X = x * s; // 鏡像成右手來算
  let d = roundCone(X, y, z, SHOULDER, WRIST, .033, .024);
  // 手掌：微扁、往下；大拇指朝前內側
  let h = ellipsoid(X - .157, y - .19, z - .008, .03, .041, .023);
  h = smin(h, capsule(X, y, z, [.146, .206, .017], [.137, .188, .027], .011), .01); // 大拇指朝內
  d = smin(d, h, .018);
  return d;
}
export function legD(s: number, x: number, y: number, z: number) {
  const X = x * s;
  let d = roundCone(X, y, z, [HIP[0], .228, 0], [.054, .062, .004], .046, .043);
  // 腳掌：圓圓的往前，底部平
  let f = ellipsoid(X - .065, y - .034, z - .026, .052, .039, .074);
  f = smax(f, -y, .006);
  d = smin(d, f, .025);
  return d;
}
/** 回傳整個身體的距離與各部位距離（算骨頭權重用） */
export function bodyParts(x: number, y: number, z: number) {
  const t = torsoD(x, y, z);
  const aL = armD(-1, x, y, z), aR = armD(1, x, y, z), lL = legD(-1, x, y, z), lR = legD(1, x, y, z);
  // 手臂只跟身體融合、腿只跟身體融合，手掌不會和大腿黏在一起
  const withArms = smin(smin(t, aL, .014), aR, .014);
  const withLegs = smin(smin(t, lL, .03), lR, .03);
  return { d: smin(withArms, withLegs, .004), t, aL, aR, lL, lR };
}
export const bodyD = (x: number, y: number, z: number) => bodyParts(x, y, z).d;

// ---------- 頭（頭中心為原點） ----------
export const EAR_BASE = [.114, -.03, -.008], EAR_TIP = [.05, .082, -.05];
const EAR_N = (() => { const n = [.62, 0, .78], l = Math.hypot(n[0], n[2]); return [n[0] / l, 0, n[2] / l]; })();
export const HEAD_RX = .125, HEAD_RY = .134, HEAD_RZ = .125;
export function headD(x: number, y: number, z: number) {
  let d = ellipsoid(x, y, z, HEAD_RX, HEAD_RY, HEAD_RZ);
  d = smin(d, ellipsoid(x, y + .042, z - .011, .108, .086, .108), .046); // 下半臉頰鼓一點
  // 精靈耳：從頭側往外、往上、稍微往後尖出去，扁扁的，正面有一道淺凹
  for (const s of [-1, 1]) {
    const qx = x * s - EAR_BASE[0], qy = y - EAR_BASE[1], qz = z - EAR_BASE[2];
    const qn = qx * EAR_N[0] + qz * EAR_N[2];
    const k = 1 / .55 - 1; // 厚度方向拉長距離 = 耳朵變扁
    const X = qx + EAR_N[0] * qn * k, Z = qz + EAR_N[2] * qn * k;
    let e = roundCone(X, qy, Z, [0, 0, 0], EAR_TIP, .034, .009);
    const off = .02; // 凹面往正面偏
    e = smax(e, -roundCone(X - EAR_N[0] * off, qy - .004, Z - EAR_N[2] * off, [.004, .006, 0], [EAR_TIP[0] * .75, EAR_TIP[1] * .75, EAR_TIP[2] * .75], .015, .004), .01);
    d = smin(d, e, .018);
  }
  return d;
}

// ---------- surface nets ----------
export function surfaceNet(f: (x: number, y: number, z: number) => number, min: number[], max: number[], step: number, iters = 1) {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1, ny = Math.ceil((max[1] - min[1]) / step) + 1, nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const val = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // 先用粗格子掃一遍，離表面遠的點直接用粗格子的值（只需要正負號對），只在表面附近細算，快很多
  const C = 4, cs = step * C, mx = Math.ceil((nx - 1) / C) + 1, my = Math.ceil((ny - 1) / C) + 1, mz = Math.ceil((nz - 1) / C) + 1;
  const coarse = new Float32Array(mx * my * mz);
  for (let k = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) coarse[i + mx * (j + my * k)] = f(min[0] + i * cs, min[1] + j * cs, min[2] + k * cs);
  const far = cs * 1.6;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const dc = coarse[Math.round(i / C) + mx * (Math.round(j / C) + my * Math.round(k / C))];
    val[id(i, j, k)] = Math.abs(dc) > far ? dc : f(min[0] + i * step, min[1] + j * step, min[2] + k * step);
  }
  const cx = nx - 1, cy = ny - 1, cz = nz - 1, cell = new Int32Array(cx * cy * cz).fill(-1), cid = (i: number, j: number, k: number) => i + cx * (j + cy * k);
  const pos: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { const o = corners[c]; cv[c] = val[id(i + o[0], j + o[1], k + o[2])]; if (cv[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]), oa = corners[a], ob = corners[b];
      sx += oa[0] + (ob[0] - oa[0]) * t; sy += oa[1] + (ob[1] - oa[1]) * t; sz += oa[2] + (ob[2] - oa[2]) * t; n++;
    }
    cell[cid(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * step, min[1] + (j + sy / n) * step, min[2] + (k + sz / n) * step);
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < cz; k++) for (let j = 1; j < cy; j++) for (let i = 0; i < cx; i++) { // x 向的邊
    const a = val[id(i, j, k)], b = val[id(i + 1, j, k)]; if ((a < 0) === (b < 0)) continue;
    quad(cell[cid(i, j - 1, k - 1)], cell[cid(i, j, k - 1)], cell[cid(i, j, k)], cell[cid(i, j - 1, k)], a < 0);
  }
  for (let k = 1; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 1; i < cx; i++) { // y 向
    const a = val[id(i, j, k)], b = val[id(i, j + 1, k)]; if ((a < 0) === (b < 0)) continue;
    quad(cell[cid(i - 1, j, k - 1)], cell[cid(i - 1, j, k)], cell[cid(i, j, k)], cell[cid(i, j, k - 1)], a < 0);
  }
  for (let k = 0; k < cz; k++) for (let j = 1; j < cy; j++) for (let i = 1; i < cx; i++) { // z 向
    const a = val[id(i, j, k)], b = val[id(i, j, k + 1)]; if ((a < 0) === (b < 0)) continue;
    quad(cell[cid(i - 1, j - 1, k)], cell[cid(i, j - 1, k)], cell[cid(i, j, k)], cell[cid(i - 1, j, k)], a < 0);
  }
  // 頂點吸到表面上，法線用距離場的梯度，表面才會很順
  const nrm = new Float32Array(pos.length), e = step * .5;
  for (let v = 0; v < pos.length; v += 3) {
    let x = pos[v], y = pos[v + 1], z = pos[v + 2];
    for (let it = 0; it < iters; it++) {
      const d = f(x, y, z);
      let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
      x -= gx * d; y -= gy * d; z -= gz * d;
      nrm[v] = gx; nrm[v + 1] = gy; nrm[v + 2] = gz;
    }
    pos[v] = x; pos[v + 1] = y; pos[v + 2] = z;
  }
  // 三角形方向跟法線對齊
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * (nrm[a] + nrm[b] + nrm[c]) + fy * (nrm[a + 1] + nrm[b + 1] + nrm[c + 1]) + fz * (nrm[a + 2] + nrm[b + 2] + nrm[c + 2]) < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

/** 身體網格＋骨頭權重：0 身體、1 左手、2 右手、3 左腿、4 右腿 */
export function bodyGeometry(step = .0048) {
  return skinWeights(surfaceNet(bodyD, [-.215, -.006, -.12], [.215, .49, .13], step));
}

/** 骨頭權重：0 身體、1 左手、2 右手、3 左腿、4 右腿。legs=false 時（像長大衣的下襬）全部跟身體走 */
export function skinWeights(g: THREE.BufferGeometry, legs = true) {
  const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const soft = (d0: number, d1: number, k: number) => 1 / (1 + Math.exp((d1 - d0) / k)); // d1 比 d0 小越多，越屬於 d1
  const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ax = WRIST[0] - SHOULDER[0], ay = WRIST[1] - SHOULDER[1], al = Math.hypot(ax, ay);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = bodyParts(x, y, z);
    const arm = Math.min(r.aL, r.aR), leg = Math.min(r.lL, r.lR);
    let bone: number, w: number;
    if (!legs && leg <= arm) { bone = 3; w = 0; } // 下襬：離腿比較近的地方全跟身體走
    else if (arm < leg) {
      bone = r.aL < r.aR ? 1 : 2;
      // 沿著手臂往下的距離：肩膀處慢慢過渡，往下整段跟著手臂走，手臂內側才不會被拉出膜
      const along = ((Math.abs(x) - SHOULDER[0]) * ax + (y - SHOULDER[1]) * ay) / al;
      w = soft(r.t, arm, .006) * ss(-.045, .06, along);
    } else {
      bone = r.lL < r.lR ? 3 : 4;
      w = soft(r.t, leg, .005) * ss(-.015, .03, HIP[1] - y);
    }
    si[i * 4] = 0; si[i * 4 + 1] = bone; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

export function headGeometry(step = .004) {
  return surfaceNet(headD, [-.22, -.17, -.17], [.22, .19, .16], step);
}
