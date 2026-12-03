import * as THREE from 'three';

/** 小人：大頭、圓身、短手短腳，珍珠果凍質感。臉畫在頭的表面（球面 UV，2:1 貼圖，正面在 u=.25） */
export const HEAD_R = .21;
export const HEAD_Y = .5;
export const FACE_W = 1024, FACE_H = 512;

export function figureMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: .28, metalness: 0,
    transmission: .18, thickness: .6, ior: 1.35, attenuationColor: new THREE.Color('#ffd2d4'), attenuationDistance: 1.4,
    sheen: 1, sheenColor: new THREE.Color('#ffd7df'), sheenRoughness: .45,
    clearcoat: .9, clearcoatRoughness: .22,
    iridescence: .3, iridescenceIOR: 1.3,
    emissive: new THREE.Color('#5a4446'), emissiveIntensity: .6,
  });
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

export function buildFigure(mat: THREE.Material, faceTex: THREE.Texture | null): FigureParts {
  const G = geos();
  const g = new THREE.Group();          // 位置、朝向
  const root = new THREE.Group(); g.add(root); // 擠壓伸展、搖晃
  const body = new THREE.Group(); root.add(body);
  const torso = new THREE.Mesh(G.torso, mat); torso.scale.set(.118, .125, .102); torso.position.y = .215; body.add(torso);
  const mkLimb = (x: number, y: number, geo: THREE.BufferGeometry, off: number) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(geo, mat); m.position.y = -off; pivot.add(m); body.add(pivot); return pivot;
  };
  const legL = mkLimb(-.055, .12, G.leg, .05), legR = mkLimb(.055, .12, G.leg, .05);
  const armL = mkLimb(-.098, .275, G.limb, .055), armR = mkLimb(.098, .275, G.limb, .055);
  armL.rotation.z = -.95; armR.rotation.z = .95;
  const head = new THREE.Mesh(G.head, mat); head.position.y = HEAD_Y; body.add(head);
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
