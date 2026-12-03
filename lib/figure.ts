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
