import * as THREE from 'three';

/** 小人：大頭、圓身、短手短腳，果凍質感。臉畫在頭的表面（球面 UV，2:1 貼圖，正面在 u=.25） */
export const HEAD_R = .21;
export const HEAD_Y = .5;
export const FACE_W = 1024, FACE_H = 512;

export function figureMaterial() {
  // 果凍：高透射、帶粉色的吸收、很亮的表面反光
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: .1, metalness: 0,
    transmission: 1, thickness: .3, ior: 1.34, dispersion: .4,
    attenuationColor: new THREE.Color('#ffb3c0'), attenuationDistance: .55,
    clearcoat: 1, clearcoatRoughness: .04, specularIntensity: 1,
    emissive: new THREE.Color('#ffc2c8'), emissiveIntensity: .06,
  });
}

/** 果凍裡面霧霧的芯，讓它看起來有厚度、會透光 */
export function coreMaterial() {
  return new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#fff0ec'), emissiveIntensity: .3, roughness: .8, transparent: false });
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
export function buildFigure(mat: THREE.Material, faceTex: THREE.Texture | null): FigureParts {
  const G = geos();
  if (!coreMat) coreMat = coreMaterial();
  const g = new THREE.Group();          // 位置、朝向
  const root = new THREE.Group(); g.add(root); // 擠壓伸展、搖晃
  const body = new THREE.Group(); root.add(body);
  const torso = new THREE.Mesh(G.torso, mat); torso.scale.set(.118, .125, .102); torso.position.y = .215; body.add(torso);
  const tc = new THREE.Mesh(G.torso, coreMat); tc.scale.set(.05, .055, .044); tc.position.y = .215; tc.name = 'core'; body.add(tc);
  const mkLimb = (x: number, y: number, geo: THREE.BufferGeometry, off: number) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(geo, mat); m.position.y = -off; pivot.add(m); body.add(pivot); return pivot;
  };
  const legL = mkLimb(-.055, .12, G.leg, .05), legR = mkLimb(.055, .12, G.leg, .05);
  const armL = mkLimb(-.098, .275, G.limb, .055), armR = mkLimb(.098, .275, G.limb, .055);
  armL.rotation.z = -.95; armR.rotation.z = .95;
  const head = new THREE.Mesh(G.head, mat); head.position.y = HEAD_Y; body.add(head);
  const hc = new THREE.Mesh(G.torso, coreMat); hc.scale.setScalar(HEAD_R * .3); hc.name = 'core'; head.add(hc);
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
function mats() {
  if (!accMats) accMats = {
    velvet: new THREE.MeshPhysicalMaterial({ color: '#a8142a', roughness: .75, sheen: 1, sheenColor: new THREE.Color('#ff6a7a'), sheenRoughness: .5 }),
    fluff: new THREE.MeshStandardMaterial({ color: '#fbf4ee', roughness: 1, emissive: new THREE.Color('#3a3230'), emissiveIntensity: .4 }),
    antler: new THREE.MeshStandardMaterial({ color: '#9a6a3c', roughness: .55 }),
    knit: new THREE.MeshPhysicalMaterial({ color: '#6e1224', roughness: .95, sheen: .8, sheenColor: new THREE.Color('#d0566a') }),
    knit2: new THREE.MeshPhysicalMaterial({ color: '#f2e6d8', roughness: .95 }),
    gold: new THREE.MeshPhysicalMaterial({ color: '#d8ae64', metalness: 1, roughness: .22, clearcoat: .6 }),
    ribbon: new THREE.MeshStandardMaterial({ color: '#8c1022', roughness: .5 }),
    leaf: new THREE.MeshPhysicalMaterial({ color: '#1f5a36', roughness: .35, clearcoat: .8 }),
    berry: new THREE.MeshPhysicalMaterial({ color: '#c8122a', roughness: .2, clearcoat: 1 }),
  };
  return accMats;
}

/** 回傳要掛在 head（頭中心為原點）或 body 上的配件 */
export function buildAccessory(kind: string): { head?: THREE.Group; body?: THREE.Group } {
  const M = mats(), R = HEAD_R;
  const add = (g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  if (kind === 'hat') {
    const g = new THREE.Group(); g.rotation.set(-.12, 0, .22);
    const pts: THREE.Vector2[] = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(R * .86 * (1 - t) ** 1.15, t * .3)); }
    add(g, new THREE.LatheGeometry(pts, 32), M.velvet, 0, R * .62, 0);
    add(g, new THREE.TorusGeometry(R * .86, .042, 14, 40), M.fluff, 0, R * .64, 0, Math.PI / 2);
    add(g, new THREE.SphereGeometry(.048, 16, 12), M.fluff, 0, R * .62 + .3, 0);
    return { head: g };
  }
  if (kind === 'antler') {
    const g = new THREE.Group();
    const beam = new THREE.CapsuleGeometry(.018, .16, 4, 8), tine = new THREE.CapsuleGeometry(.014, .07, 4, 8);
    for (const s of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(s * R * .55, R * .78, -.02); a.rotation.z = -s * .45; g.add(a);
      add(a, beam, M.antler, 0, .09, 0);
      add(a, tine, M.antler, s * .04, .1, 0, 0, 0, -s * .9);
      add(a, tine, M.antler, -s * .03, .15, 0, 0, 0, s * .8);
    }
    return { head: g };
  }
  if (kind === 'scarf') {
    const g = new THREE.Group();
    add(g, new THREE.TorusGeometry(.116, .036, 14, 36), M.knit, 0, .315, 0, Math.PI / 2 + .08);
    const tail = new THREE.CapsuleGeometry(.03, .1, 4, 10);
    add(g, tail, M.knit, .05, .23, .125, .2, 0, .15).scale.set(1.1, 1, .5);
    add(g, new THREE.CylinderGeometry(.034, .034, .012, 12), M.knit2, .043, .17, .135, .2, 0, .15);
    return { body: g };
  }
  if (kind === 'bell') {
    const g = new THREE.Group();
    add(g, new THREE.TorusGeometry(.112, .012, 8, 36), M.ribbon, 0, .32, 0, Math.PI / 2);
    const pts = [[0, 0], [.03, .002], [.036, .012], [.03, .03], [.02, .045], [0, .05]].map(([x, y]) => new THREE.Vector2(x, y));
    add(g, new THREE.LatheGeometry(pts, 20), M.gold, 0, .255, .118);
    add(g, new THREE.SphereGeometry(.009, 8, 6), M.gold, 0, .256, .118);
    return { body: g };
  }
  if (kind === 'holly') {
    const g = new THREE.Group(); g.position.set(R * .55, R * .82, R * .28); g.rotation.set(.3, .4, -.5);
    const leaf = new THREE.SphereGeometry(1, 12, 8);
    add(g, leaf, M.leaf, -.035, 0, 0, 0, 0, .5).scale.set(.05, .02, .008);
    add(g, leaf, M.leaf, .035, 0, 0, 0, 0, -.5).scale.set(.05, .02, .008);
    const berry = new THREE.SphereGeometry(.016, 12, 8);
    add(g, berry, M.berry, 0, .012, .01); add(g, berry, M.berry, -.014, -.008, .012); add(g, berry, M.berry, .014, -.006, .012);
    return { head: g };
  }
  return {};
}

/** 換配件：先拿掉舊的再掛新的 */
export function setAccessory(parts: FigureParts, kind: string) {
  for (const o of [parts.head, parts.body]) { const old = o.getObjectByName('acc'); if (old) o.remove(old); }
  const a = buildAccessory(kind);
  if (a.head) { a.head.name = 'acc'; parts.head.add(a.head); }
  if (a.body) { a.body.name = 'acc'; parts.body.add(a.body); }
}
