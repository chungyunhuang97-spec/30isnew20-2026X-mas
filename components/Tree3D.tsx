'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { buildFigure, breatheFigure, figureMaterial, type FigureParts } from '@/lib/figure';
import { applyLook, loadModel, preloadLook, MODEL_BASE, type Look } from '@/lib/wardrobe';
import { guardNaN } from '@/lib/figure';

const GLASS_O = 1;

export type Avatar = { id: string; name: string; hair?: string | null; hairColor?: string | null; outfit?: string | null; outfitColor?: string | null; face?: string | null };
const lookOf = (a: Avatar): Look => ({ hair: a.hair || null, hairColor: a.hairColor || null, outfit: a.outfit || null, outfitColor: a.outfitColor || null, face: 'berry' }); // 五官固定莓果鼻
const lookKey = (a: Avatar) => [a.hair, a.hairColor, a.outfit, a.outfitColor, a.face].join(',');
type Props = { total: number; mask: boolean[]; star: boolean; avatars?: Avatar[]; gifts?: string[]; giftColors?: Record<string, string>; dropId?: string | null; giftDrop?: string | null; className?: string; finaleKey?: string; zoomRef?: { current: number }; onReady?: () => void };

/** 玻璃聖誕樹：可 360 度拖曳旋轉；每段影片點亮一顆燈；全亮時播一次全亮動畫；星星只有 star=true 才亮 */
export default function Tree3D({ total, mask, star, avatars, gifts, giftColors, dropId = null, giftDrop = null, className, finaleKey = 'xmas-finale-v3', zoomRef, onReady }: Props) {
  const readyRef = useRef(onReady); readyRef.current = onReady;
  const box = useRef<HTMLDivElement>(null);
  const giftDropRef = useRef<string | null>(giftDrop);
  giftDropRef.current = giftDrop;
  const latest = useRef<{ avatars?: Avatar[]; gifts?: string[] }>({});
  const colorsRef = useRef<Record<string, string>>({});
  colorsRef.current = giftColors || {};
  const api = useRef<{ setLit: (m: boolean[], star: boolean) => void; setAvatars: (a: Avatar[], drop: string | null) => void; setGifts: (ids: string[]) => void } | null>(null);

  useEffect(() => {
    const el = box.current!;
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    const DPR = Math.min(devicePixelRatio, 1.75);
    R.setPixelRatio(DPR);
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    el.appendChild(R.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(28, 1, .1, 100);

    // 背景：跟頁面一樣的深黑到酒紅，樹後面一團酒紅光（像參考影片的布景）
    {
      const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d')!;
      const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#0B0708'); g.addColorStop(.55, '#170709'); g.addColorStop(1, '#22080d');
      x.fillStyle = g; x.fillRect(0, 0, 256, 512);
      const r = x.createRadialGradient(128, 230, 0, 128, 230, 190);
      r.addColorStop(0, 'rgba(96,14,26,.55)'); r.addColorStop(.55, 'rgba(60,9,18,.22)'); r.addColorStop(1, 'rgba(40,6,12,0)');
      x.fillStyle = r; x.fillRect(0, 0, 256, 512);
      const bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg;
    }
    const env = new THREE.Scene(); env.background = new THREE.Color('#0c0405');
    const strip = (c: THREE.Color, w: number, h: number, p: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 1.5, 0); env.add(m);
    };
    // 幾條細長柔光箱，玻璃直紋上才會有一道道亮線
    strip(new THREE.Color(3.6, 3.1, 2.7), .28, 10, [-4.2, 2, 3.2]); strip(new THREE.Color(2.8, 2.4, 2), .2, 10, [4.6, 2, 2]);
    strip(new THREE.Color(2.2, 1.9, 1.6), .16, 10, [1.5, 2, 5]); strip(new THREE.Color(2.4, 2, 1.7), .16, 10, [-2.5, 2, -4.5]);
    strip(new THREE.Color(.5, .1, .12), 12, 6, [0, 2, -6]); strip(new THREE.Color(.32, .06, .08), 6, 12, [-6, 2, 0]); strip(new THREE.Color(.32, .06, .08), 6, 12, [6, 2, -1]);
    strip(new THREE.Color(2.6, 2.2, 1.9), 4, 4, [0, 8, 0]);
    const pmrem = new THREE.PMREMGenerator(R);
    scene.environment = pmrem.fromScene(env, .02).texture;

    const G = new THREE.Group(); scene.add(G);
    const gold = new THREE.MeshPhysicalMaterial({ color: '#d4ab6a', metalness: 1, roughness: .26, clearcoat: .4 });
    // 真的玻璃：透射＋折射，看得到後面的桿子和燈被扭曲
    const glass = new THREE.MeshPhysicalMaterial({
      // 霧面煙燻玻璃：沒點燈時不反光、偏暗；燈點越多越通透、越亮
      color: '#ffffff', metalness: 0, roughness: .3, transmission: 1, thickness: .22, ior: 1.45,
      attenuationColor: new THREE.Color('#e9d6d2'), attenuationDistance: 1.4, specularIntensity: .35, specularColor: new THREE.Color('#ffffff'),
      envMapIntensity: .16, clearcoat: .2, clearcoatRoughness: .4, side: THREE.DoubleSide, transparent: false, opacity: GLASS_O,
    });

    // 每層：上窄下寬的鐘形玻璃裙，直條紋路，下擺波浪外翻
    const FLUTES = 12;
    function tier(r: number, h: number) {
      const pts: THREE.Vector2[] = [], N = 48, neck = .05;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const f = .5 * Math.pow(t, .75) + .5 * Math.pow(t, 2.6);
        pts.push(new THREE.Vector2(neck + (r - neck) * f, h * (1 - t)));
      }
      // 下擺往外捲一點
      pts.push(new THREE.Vector2(r * 1.05, -.025), new THREE.Vector2(r * 1.07, -.04), new THREE.Vector2(r * 1.06, -.055));
      const g = new THREE.LatheGeometry(pts, 192), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const a = Math.atan2(v.z, v.x), t = Math.min(1, Math.max(0, 1 - v.y / h));
        const k = 1 + (.015 + .075 * Math.pow(t, 1.6)) * Math.cos(FLUTES * a);
        const wave = .05 * h * Math.pow(t, 5) * Math.cos(FLUTES * a);
        p.setXYZ(i, v.x * k, v.y + wave, v.z * k);
      }
      g.computeVertexNormals(); return g;
    }
    const TIERS: [number, number, number][] = [[.98, 1.0, .66], [.76, .84, 1.64], [.55, .68, 2.44], [.35, .52, 3.06]];
    const treeHit: THREE.Object3D[] = []; // 點樹用
    TIERS.forEach(([r, h, y]) => {
      const m = new THREE.Mesh(tier(r, h), glass); m.position.y = y; m.rotation.y = y * 1.7; G.add(m); treeHit.push(m);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(.052, .058, .07, 32), gold); col.position.y = y + h + .02; G.add(col);
    });
    const ROD_TOP = 3.72;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(.022, .026, ROD_TOP - .3, 16), gold); core.position.y = .3 + (ROD_TOP - .3) / 2; G.add(core);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(.075, .09, .08, 32), gold); foot.position.y = .37; G.add(foot);

    // 金色細線螺旋：貼著樹的外輪廓從底繞到頂
    const env2 = (y: number) => { for (const [r, h, by] of TIERS) if (y >= by - .06 && y <= by + h) { const t = 1 - (y - by) / h; return .05 + (r - .05) * (.5 * Math.pow(t, .75) + .5 * Math.pow(t, 2.6)); } return .1; };
    const hp: THREE.Vector3[] = [];
    for (let i = 0; i <= 420; i++) {
      const t = i / 420, a = t * Math.PI * 2 * 5.5, y = .62 + t * (ROD_TOP - .78);
      const r = Math.max(env2(y), .55 * (1 - t) + .1) * 1.06 + .03;
      hp.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(hp);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 900, .008, 6), gold));

    // 立體多面星星
    const starG = new THREE.BufferGeometry();
    {
      const R1 = .19, R2 = .08, D2 = .085, v: number[] = [];
      const pt = (i: number) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R2 : R1; return [Math.cos(a) * r, Math.sin(a) * r, 0]; };
      for (let i = 0; i < 10; i++) {
        const A = pt(i), B = pt((i + 1) % 10);
        v.push(...A, ...B, 0, 0, D2); v.push(...B, ...A, 0, 0, -D2);
      }
      starG.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); starG.computeVertexNormals();
    }
    const starM = new THREE.MeshPhysicalMaterial({ color: '#dcb575', metalness: 1, roughness: .22, emissive: '#F2C98A', emissiveIntensity: 0, flatShading: true });
    const starMesh = new THREE.Mesh(starG, starM);
    starMesh.position.set(0, ROD_TOP + .17, 0); G.add(starMesh);

    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    { const x = cv.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,236,205,.9)'); g.addColorStop(.3, 'rgba(242,201,138,.25)'); g.addColorStop(1, 'rgba(242,201,138,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    const halo = new THREE.CanvasTexture(cv);
    const TOTAL = Math.max(1, total);
    // 每一天＝螺旋上的一段燈串（由下往上），錄了那天整段亮起
    const PER = 16, bulbR = .014, haloS = .1;
    type Bulb = { m: THREE.MeshStandardMaterial; h: THREE.Sprite; lit: boolean; k: number; pop: number; at: number; tw?: boolean };
    const bulbs: Bulb[] = [];
    const bead = new THREE.SphereGeometry(bulbR, 10, 6);
    const seg = .92 / TOTAL;
    for (let i = 0; i < TOTAL; i++) {
      const at = .04 + (i + .5) * seg;
      const m = new THREE.MeshStandardMaterial({ color: '#2e2216', metalness: .2, roughness: .7, emissive: '#FFD9A0', emissiveIntensity: 0 });
      for (let j = 0; j < PER; j++) { const b = new THREE.Mesh(bead, m); b.position.copy(curve.getPoint(Math.min(.999, .04 + i * seg + (j + .5) * seg / PER))); G.add(b); }
      const p = curve.getPoint(at);
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      h.scale.setScalar(haloS); h.position.copy(p); h.visible = false; G.add(h);
      bulbs.push({ m, h, lit: false, k: 0, pop: 0, at });
    }

    // 底座：黑色鋼琴烤漆圓柱＋飽滿的酒紅絲絨墊
    const lac = new THREE.MeshPhysicalMaterial({ color: '#0a0607', roughness: .1, clearcoat: 1, clearcoatRoughness: .04, metalness: .15 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.22, .26, 160), lac); base.position.y = .13; G.add(base);
    const vel = new THREE.MeshPhysicalMaterial({ color: '#560a16', roughness: .92, sheen: 1, sheenColor: new THREE.Color('#b8404c'), sheenRoughness: .45 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.07, .1, 160), vel); top.position.y = .31; G.add(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.07, .05, 16, 160), vel); rim.rotation.x = Math.PI / 2; rim.position.y = .31; G.add(rim);
    // 反射地板：看得到樹和燈的倒影，往外淡出到背景色
    const mirror = new Reflector(new THREE.CircleGeometry(6, 64), { textureWidth: 512, textureHeight: 512, color: new THREE.Color('#4a3034'), clipBias: .003 });
    mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0; scene.add(mirror);
    {
      const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!, g = x.createRadialGradient(128, 128, 20, 128, 128, 128);
      g.addColorStop(0, 'rgba(26,8,11,.5)'); g.addColorStop(.35, 'rgba(26,8,11,.75)'); g.addColorStop(.75, 'rgba(24,8,11,.97)'); g.addColorStop(1, 'rgba(24,8,11,1)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const fade = new THREE.Mesh(new THREE.CircleGeometry(6.02, 64), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
      fade.rotation.x = -Math.PI / 2; fade.position.y = .002; scene.add(fade);
    }
    // 地面（12/16 Joe 選 C＋D）：酒紅絲絨圓地毯加雙金線，外圈放幾簇蠟燭、地毯上撒一點金色碎紙
    const STAGE_Y = .03;
    {
      const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d')!;
      x.fillStyle = '#24060b'; x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '255,200,200' : '0,0,0'},${Math.random() * .05})`; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
      x.strokeStyle = 'rgba(216,174,100,.55)'; x.lineWidth = 3; x.beginPath(); x.arc(256, 256, 236, 0, Math.PI * 2); x.stroke();
      x.lineWidth = 1.2; x.beginPath(); x.arc(256, 256, 226, 0, Math.PI * 2); x.stroke();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const side = new THREE.MeshPhysicalMaterial({ color: '#3a0710', roughness: .9, sheen: 1, sheenColor: new THREE.Color('#a8404c') });
      const face = new THREE.MeshPhysicalMaterial({ map: t, roughness: .95, sheen: .6, sheenColor: new THREE.Color('#7a2a34'), sheenRoughness: .6, envMapIntensity: .2 });
      const rug = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, STAGE_Y, 160), [side, face, side]); rug.position.y = STAGE_Y / 2; G.add(rug);
      // 金色碎紙：一個 InstancedMesh，一次畫完。霧面、不反光（太亮會被泛光放大，看起來像黃色的雪一閃一閃）
      const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(.035, .02), new THREE.MeshPhysicalMaterial({ color: '#b8914f', metalness: .35, roughness: .7, envMapIntensity: .4, side: THREE.DoubleSide }), 160);
      const o = new THREE.Object3D();
      for (let i = 0; i < 160; i++) { const a = Math.random() * Math.PI * 2, r = 1.4 + Math.random() * 2; o.position.set(Math.cos(a) * r, STAGE_Y + .004, Math.sin(a) * r); o.rotation.set(-Math.PI / 2 + (Math.random() - .5) * .4, 0, Math.random() * 6); o.updateMatrix(); conf.setMatrixAt(i, o.matrix); }
      G.add(conf);
    }
    // 蠟燭：5 簇各 3 根，放在小人散步範圍外；火焰會輕輕閃（不加點光源，iPhone 才不會變慢）
    const flames: { s: THREE.Sprite; f: THREE.Object3D; ph: number }[] = [];
    {
      const wax = new THREE.MeshPhysicalMaterial({ color: '#f1e6d4', roughness: .5, emissive: '#ffb46b', emissiveIntensity: .15 });
      const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 1.2) });
      const gc = document.createElement('canvas'); gc.width = gc.height = 64;
      { const x = gc.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,210,150,.9)'); g.addColorStop(1, 'rgba(255,180,100,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
      const glowT = new THREE.CanvasTexture(gc);
      const spots: [number, number][] = [[-3.05, 1.55], [3.25, .75], [-1.55, -3.05], [2.35, -2.45], [.95, 3.3]];
      spots.forEach(([cx, cz], k) => {
        for (let j = 0; j < 3; j++) {
          const h = .18 + ((k + j) % 3) * .12, r = .07 + (j % 2) * .02;
          const px = cx + (j - 1) * .17, pz = cz + ((j * 7) % 3 - 1) * .1;
          const cnd = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), wax); cnd.position.set(px, STAGE_Y + h / 2, pz); G.add(cnd);
          const fl = new THREE.Mesh(new THREE.SphereGeometry(.018, 8, 8), flameM); fl.scale.set(1, 1.8, 1); fl.position.set(px, STAGE_Y + h + .03, pz); G.add(fl);
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .55 })); sp.scale.setScalar(.5); sp.position.set(px, STAGE_Y + h + .04, pz); G.add(sp);
          flames.push({ s: sp, f: fl, ph: Math.random() * 10 });
        }
      });
    }
    // 打光（第六輪）：暖色天光＋主光＋背後輪廓光，讓頭髮邊緣亮起來、和深紅背景分開
    scene.add(new THREE.HemisphereLight(0xfff0e0, 0x3a1219, .5));
    const key = new THREE.DirectionalLight(0xfff2e0, 1.6); key.position.set(.6, 1.4, 1.4); scene.add(key);
    const rimL = new THREE.DirectionalLight(0xffc0a0, 1.2); rimL.position.set(-.8, 1, -1.2); scene.add(rimL);
    const inner = new THREE.PointLight('#F2C98A', 0, 3, 2); inner.position.set(0, 1.5, 0); scene.add(inner);

    // 遠處失焦的暖色光斑：像酒吧深處的燈，只在樹的後方看得到
    {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(.6, 'rgba(255,255,255,.36)'); g.addColorStop(.85, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(64, 64, 62, 0, Math.PI * 2); x.fill();
      const tex = new THREE.CanvasTexture(c);
      const tones = ['#ffb36b', '#ff9a5a', '#ffcf8f', '#e86a5a', '#ffd9a8'];
      for (let i = 0; i < 34; i++) {
        const a = Math.random() * Math.PI * 2, r = 15 + Math.random() * 6;
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: tones[i % tones.length], transparent: true, opacity: .03 + Math.random() * .07, depthWrite: false, blending: THREE.AdditiveBlending }));
        const sz = 1.2 + Math.random() * 2.6; sp.scale.set(sz, sz, 1);
        sp.position.set(Math.cos(a) * r, .2 + Math.random() * 6.5, Math.sin(a) * r); scene.add(sp);
      }
    }

    // 小人：大頭果凍小人，臉是本人畫的。會散步、跟彼此打招呼、看樹、拍禮物；按住可以抓起來（會掙扎）
    const AV = new THREE.Group(); G.add(AV); AV.position.y = STAGE_Y;
    const figMat = figureMaterial();
    const FS = 1.25, LIFT = .85;
    type Mode = 'drop' | 'walk' | 'idle' | 'held' | 'fall' | 'act';
    type Goal = 'wander' | 'tree' | 'gift';
    type Act = 'look' | 'pat' | 'wave' | 'sit' | 'dizzy' | 'stare';
    type Fig = FigureParts & { id: string; name: string; lk: string; dressed: boolean; x: number; z: number; y: number; vy: number; vx: number; vz: number; hd: number; tx: number; tz: number; mode: Mode; goal: Goal; act: Act; actT: number; actLen: number; gift: Gift | null; greetCD: number; wait: number; ph: number; sq: number; sqv: number; tilt: THREE.Vector2; lastX: number; lastZ: number; seed: number; grabT: number; fight: number; shown: boolean; shake: number; dizzy: boolean; bump: Fig | null; seat: Gift | null; stars: THREE.Group | null };
    const figs = new Map<string, Fig>();
    let avInit = false;
    const RMIN = 2.0, RMAX = 3.05;
    const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

    // 禮物：填完小卡的人，禮物從天上掉到樹旁
    type Gift = { id: string; g: THREE.Group; x: number; z: number; y: number; vy: number; wob: number; wobv: number; sq: number; sqv: number };
    const gifts = new Map<string, Gift>();
    const GIFT_COLORS = ['red', 'green', 'blue', 'pink', 'ivory', 'choco'];
    const WRAPS: [string, string][] = [['#5c0f1e', '#d8ae64'], ['#efe3d0', '#7a1426'], ['#1f4a34', '#d8ae64'], ['#17100f', '#d8ae64'], ['#d6a0a4', '#f6ece2'], ['#2a1a3a', '#e6c48a']];
    const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
    function buildGift(id: string) {
      const h = hash(id), [wc, rc] = WRAPS[h % WRAPS.length];
      const w = .26 + (h % 5) * .025, ht = .2 + ((h >> 3) % 4) * .03, dpt = .24 + ((h >> 5) % 4) * .02;
      const wrap = new THREE.MeshPhysicalMaterial({ color: wc, roughness: .55, sheen: .6, sheenColor: new THREE.Color('#ffffff'), clearcoat: .15 });
      const rib = new THREE.MeshPhysicalMaterial({ color: rc, roughness: .3, metalness: rc === '#d8ae64' || rc === '#e6c48a' ? .8 : 0, clearcoat: .5 });
      const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); g.userData.inner = inner;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, ht, dpt), wrap); box.position.y = ht / 2; inner.add(box);
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + .004, ht + .004, .035), rib); r1.position.y = ht / 2; inner.add(r1);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(.035, ht + .004, dpt + .004), rib); r2.position.y = ht / 2; inner.add(r2);
      const loop = new THREE.TorusGeometry(.045, .012, 8, 20);
      for (const sgn of [-1, 1]) { const l = new THREE.Mesh(loop, rib); l.position.set(sgn * .04, ht + .035, 0); l.rotation.set(0, Math.PI / 2, sgn * .6); l.scale.set(1, 1, .6); inner.add(l); }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(.018, 10, 8), rib); knot.position.y = ht + .012; inner.add(knot);
      g.rotation.y = (h % 628) / 100; g.scale.setScalar(1.5);
      // 絨毛禮物盒模型（6 色）：載好之前先放素面盒子
      const color = colorsRef.current[id] || GIFT_COLORS[h % GIFT_COLORS.length];
      loadModel(`${MODEL_BASE.url}/gift/gift_${color}.glb`).then(src => {
        const m = src.clone(true);
        m.traverse((o: any) => { if (o.isMesh) { guardNaN(o.material); o.castShadow = false; } });
        inner.clear(); inner.add(m);
      }).catch(() => { });
      return g;
    }
    function setGifts(ids: string[]) {
      // 第一次來：已經在樹下的禮物直接擺好；之後才完成的小卡，禮物從天上掉下來
      let seen: string[] = ids; try { const v = localStorage.getItem('xmas-gifts-seen'); if (v) seen = JSON.parse(v); } catch { }
      if (giftDropRef.current) seen = seen.filter(x => x !== giftDropRef.current);
      const keep = new Set(ids);
      for (const [id, gf] of gifts) if (!keep.has(id)) { AV.remove(gf.g); gifts.delete(id); }
      ids.forEach((id, i) => {
        if (gifts.has(id)) return;
        const a = .4 + i * 2.39996, r = 2.12 + (i % 2) * .14;
        const g = buildGift(id), drop = !seen.includes(id), mineNow = id === giftDropRef.current;
        const gf: Gift = { id, g, x: Math.sin(a) * r, z: Math.cos(a) * r, y: drop ? (mineNow ? 6.5 : 5 + Math.random() * 1.5) : 0, vy: 0, wob: 0, wobv: 0, sq: 0, sqv: 0 };
        g.position.set(gf.x, gf.y, gf.z); AV.add(g); gifts.set(id, gf);
      });
      try { localStorage.setItem('xmas-gifts-seen', JSON.stringify(ids)); } catch { }
    }
    function stepGifts(dt: number) {
      for (const gf of gifts.values()) {
        if (gf.y > 0 || gf.vy !== 0) {
          gf.vy -= 9.8 * dt * .55; gf.y += gf.vy * dt;
          if (gf.y <= 0) { gf.y = 0; if (Math.abs(gf.vy) > .8) { gf.sqv -= Math.min(5, Math.abs(gf.vy) * 1.4); gf.wobv += (Math.random() - .5) * 6; gf.vy = -gf.vy * .25; } else gf.vy = 0; }
        }
        gf.wobv += (-gf.wob * 90 - gf.wobv * 5) * dt; gf.wob += gf.wobv * dt;
        gf.sqv += (-gf.sq * 140 - gf.sqv * 6) * dt; gf.sq += gf.sqv * dt;
        const inner = gf.g.userData.inner as THREE.Group, k = Math.max(-.3, Math.min(.3, gf.sq * .1));
        inner.scale.set(1 - k * .5, 1 + k, 1 - k * .5); inner.rotation.z = gf.wob * .15;
        gf.g.position.set(gf.x, gf.y, gf.z);
      }
    }

    // 每個小人在地毯上有自己的一塊地盤（平均分在一圈），只在附近散步，不會全擠到鏡頭前面
    const homeAng = (f: Fig) => { const ids = [...figs.keys()]; const i = Math.max(0, ids.indexOf(f.id)); return i / Math.max(1, ids.length) * Math.PI * 2 + f.seed * .3; };
    function goWander(f: Fig) {
      let best: [number, number] = [f.x, f.z], bestD = -1;
      for (let k = 0; k < 5; k++) { // 挑離別人最遠的一個點
        const a = homeAng(f) + (Math.random() - .5) * 1.4, r = RMIN + .15 + Math.random() * (RMAX - RMIN - .2);
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        let d = 9; for (const o of figs.values()) if (o !== f) d = Math.min(d, Math.hypot(o.x - x, o.z - z), Math.hypot(o.tx - x, o.tz - z));
        for (const gf of gifts.values()) if (Math.hypot(gf.x - x, gf.z - z) < .6) d = -1; // 不要把目的地選在禮物上
        if (d > bestD) { bestD = d; best = [x, z]; }
      }
      f.tx = best[0]; f.tz = best[1]; f.goal = 'wander'; f.mode = 'walk';
    }
    function goTree(f: Fig) {
      for (let k = 0; k < 6; k++) {
        const a = Math.atan2(f.x, f.z) + (Math.random() - .5) * (.6 + k * .5), x = Math.sin(a) * (RMIN + .02), z = Math.cos(a) * (RMIN + .02);
        if ([...gifts.values()].every(gf => Math.hypot(gf.x - x, gf.z - z) > .6)) { f.tx = x; f.tz = z; f.goal = 'tree'; f.mode = 'walk'; return; }
      }
      goWander(f);
    }
    function goGift(f: Fig) {
      const arr = [...gifts.values()].filter(g => g.y === 0); if (!arr.length) return goWander(f);
      arr.sort((p, q) => Math.hypot(p.x - f.x, p.z - f.z) - Math.hypot(q.x - f.x, q.z - f.z));
      const gf = arr[Math.random() < .7 ? 0 : Math.floor(Math.random() * arr.length)];
      const a = Math.atan2(f.x - gf.x, f.z - gf.z); f.tx = gf.x + Math.sin(a) * .5; f.tz = gf.z + Math.cos(a) * .5; f.gift = gf; f.goal = 'gift'; f.mode = 'walk';
    }
    function decide(f: Fig) {
      const r = Math.random();
      if (r < .22) goTree(f); else if (r < .5 && gifts.size) goGift(f); else goWander(f);
    }
    function startAct(f: Fig, act: Act, len: number) { f.mode = 'act'; f.act = act; f.actT = 0; f.actLen = len; }

    // 模型全部同時下載；換上去（編譯材質、加進場景）則一個一個來，中間讓畫面喘口氣，不會一次全擠在同一格
    let dressQ: Promise<unknown> = Promise.resolve();
    const prep = (o: THREE.Object3D) => Promise.race([R.compileAsync(o, cam, scene), new Promise(r => setTimeout(r, 1200))]);
    const breathe = () => new Promise(r => setTimeout(r, 60));
    function dress(f: Fig, look: Look, first = false) {
      preloadLook(look);
      if (first) return applyLook(f, look, prep).catch(() => {});
      const p = dressQ.then(() => applyLook(f, look, prep)).catch(() => {});
      dressQ = p.then(breathe, breathe);
      return p;
    }
    // 穿好衣服、頭髮才現身，不會先看到裸體再換上衣服。
    // 第一次進頁面：全部人到齊一起現身（最多等 3 秒，還沒好的之後各自現身）；之後新來的穿好再從天上掉下來
    function reveal(f: Fig, delay = 0, high = true) {
      if (f.shown) return; f.shown = true;
      setTimeout(() => {
        if (!figs.has(f.id)) return;
        f.g.visible = true; f.mode = 'drop'; f.vy = 0;
        f.y = high ? 4.4 + Math.random() * .6 : 1.1 + Math.random() * .3; // 第一次一起現身時輕輕落地；後來的從天上掉下來
      }, delay);
    }
    let batch: Fig[] | null = null, batchTimer = 0; const ready = new Set<Fig>();
    const flushBatch = () => { if (!batch) return; const b = batch.filter(f => ready.has(f)); batch = null; clearTimeout(batchTimer); b.forEach((f, i) => reveal(f, i * 90, false)); }; // 還沒穿好的之後各自現身
    function setAvatars(list: Avatar[], drop: string | null) {
      const ids = new Set(list.map(a => a.id));
      for (const [id, f] of figs) if (!ids.has(id)) { AV.remove(f.g); figs.delete(id); }
      list.forEach((a, idx) => {
        let f = figs.get(a.id);
        if (f) {
          f.name = a.name;
          const k = lookKey(a); if (k !== f.lk) { f.lk = k; const ff = f; f.dressed = !!a.outfit; dress(ff, lookOf(a), a.id === drop).then(() => { if (!ff.shown && !batch?.includes(ff)) reveal(ff); }); }
          if (a.id === drop) { f.mode = 'drop'; f.y = 4.6; f.vy = 0; }
          return;
        }
        const parts = buildFigure(figMat, null); parts.face.visible = false;
        parts.g.scale.setScalar(FS);
        const ang = idx / Math.max(1, list.length) * Math.PI * 2 + (Math.random() - .5) * .6, r = RMIN + .15 + Math.random() * .8; // 一開始就平均站一圈
        const falling = avInit || a.id === drop;
        f = { ...parts, id: a.id, name: a.name, lk: lookKey(a), dressed: !!a.outfit, x: Math.sin(ang) * r, z: Math.cos(ang) * r, y: falling ? 4.4 + Math.random() * .8 : 0, vy: 0, vx: 0, vz: 0, hd: ang + (Math.random() - .5), tx: 0, tz: 0, mode: falling ? 'drop' : 'idle', goal: 'wander', act: 'look', actT: 0, actLen: 0, gift: null, greetCD: 4 + Math.random() * 6, wait: Math.random() * 3, ph: Math.random() * 6, sq: 0, sqv: 0, tilt: new THREE.Vector2(), lastX: 0, lastZ: 0, seed: Math.random() * 10, grabT: 0, fight: 0, shown: false, shake: 0, dizzy: false, bump: null, seat: null, stars: null };
        f.g.userData.fig = a.id;
        const ff = f, needs = !!(a.outfit || a.hair);
        if (needs) {
          f.g.visible = false;
          if (!avInit) { (batch ||= []).push(ff); ff.mode = 'idle'; ff.y = 0; }
          // 下載失敗時 applyLook 也會結束（衣服就不穿），所以一定會現身；不設逾時，免得網路慢時先露出裸體
          // 第一次進頁面的一批一起平行換裝（還沒現身，不怕頓），不用排隊一個一個等
          dress(f, lookOf(a), !avInit || a.id === drop).then(() => {
            if (batch?.includes(ff)) { ready.add(ff); if (batch.every(x => ready.has(x))) flushBatch(); }
            else reveal(ff);
          });
        } else f.shown = true;
        AV.add(f.g); figs.set(a.id, f);
      });
      if (!avInit && batch) batchTimer = window.setTimeout(flushBatch, 3000);
      avInit = true;
    }
    // 抓小人；抓起來時頭上顯示名字
    let held: Fig | null = null;
    const tag = document.createElement('div');
    tag.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;transform:translate(-50%,-100%);padding:3px 11px;border-radius:999px;background:rgba(11,7,8,.55);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid rgba(251,239,223,.18);color:rgba(251,239,223,.92);font-size:12px;letter-spacing:.1em;font-weight:300;white-space:nowrap;opacity:0;transition:opacity .18s;z-index:3';
    el.appendChild(tag);
    const tagP = new THREE.Vector3();
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
    const holdAt = new THREE.Vector3();
    const toNdc = (e: PointerEvent) => { const r = dom.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); };
    function tryGrab(e: PointerEvent) {
      if (!figs.size) return false;
      toNdc(e);
      const hits = ray.intersectObject(AV, true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object; while (o && !o.userData.fig) o = o.parent;
        const f = o ? figs.get(o.userData.fig) : null; if (!f || !f.g.visible) continue;
        held = f; tag.textContent = f.name || ''; tag.style.opacity = f.name ? '1' : '0';
        f.mode = 'held'; f.grabT = 0; f.vx = 0; f.vz = 0; f.vy = 0; f.sqv -= 4; f.fight = 1; f.gift = null; f.shake = 0; f.seat = null; f.dizzy = false; f.bump = null; if (f.stars) f.stars.visible = false;
        holdAt.set(f.x, 0, f.z); moveHeld(e);
        if (navigator.vibrate) try { navigator.vibrate([10, 40, 14]); } catch { }
        return true;
      }
      return false;
    }
    function moveHeld(e: PointerEvent) {
      toNdc(e);
      ground.constant = -LIFT * .6;
      if (ray.ray.intersectPlane(ground, hit)) {
        const r = Math.hypot(hit.x, hit.z), cl = Math.max(RMIN, Math.min(4.2, r));
        holdAt.set(hit.x / (r || 1) * cl, 0, hit.z / (r || 1) * cl);
      }
    }
    // 名字標籤：抓著時一直顯示；點一下小人時顯示 2 秒
    let tagFig: Fig | null = null, tagUntil = 0;
    function release(tap = false) {
      if (!held) { tag.style.opacity = '0'; return; }
      const f = held; held = null; f.mode = 'fall';
      if (tap) {
        // 點一下：跳一下、轉頭看你，名字停留 2 秒
        f.vy = 2.3; f.vx = f.vz = 0; f.sqv -= 3; f.shake = 0;
        tmpV.copy(cam.position).sub(f.g.getWorldPosition(new THREE.Vector3())); f.hd = Math.atan2(tmpV.x, tmpV.z) - G.rotation.y;
        tagFig = f; tagUntil = performance.now() + 2000; tag.textContent = f.name || ''; tag.style.opacity = f.name ? '1' : '0';
        return;
      }
      tag.style.opacity = '0';
      // 放手：保留甩出去的速度（可以丟到禮物上、丟向別人）；甩太久會頭暈
      f.vy = .6; f.vx *= .9; f.vz *= .9;
      f.dizzy = f.shake > 3.2;
    }
    const giftTop = (gf: Gift) => { const b = new THREE.Box3().setFromObject(gf.g); return b.max.y - AV.position.y; };
    const starTex = halo;
    function starsFor(f: Fig) {
      if (!f.stars) {
        const g = new THREE.Group(); g.position.y = .46;
        for (let i = 0; i < 3; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, color: '#ffd98f', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); sp.scale.setScalar(.13); g.add(sp); }
        f.head.add(g); f.stars = g;
      }
      f.stars.visible = true; return f.stars;
    }

    const tmpV = new THREE.Vector3();
    function stepAvatars(dt: number, t: number) {
      stepGifts(dt);
      const list = [...figs.values()];
      // 碰面打招呼
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const p = list[i], q = list[j];
        const free = (f: Fig) => (f.mode === 'idle' || (f.mode === 'walk' && f.goal === 'wander')) && f.greetCD <= 0;
        if (!free(p) || !free(q)) continue;
        if (Math.hypot(p.x - q.x, p.z - q.z) < .8) {
          for (const [f, o] of [[p, q], [q, p]] as [Fig, Fig][]) { startAct(f, 'wave', 2 + Math.random() * .4); f.tx = o.x; f.tz = o.z; f.greetCD = 22 + Math.random() * 12; f.sqv -= 2; }
        }
      }
      for (const f of list) {
        f.lastX = f.x; f.lastZ = f.z; f.greetCD -= dt;
        let walking = false;
        if (f.mode === 'drop' || f.mode === 'fall') {
          f.vy -= 9.8 * dt * .6; f.y += f.vy * dt;
          if (f.mode === 'fall' && (f.vx || f.vz)) {
            // 被丟出去：水平慣性，慢慢停下；不飛出地毯
            f.x += f.vx * dt; f.z += f.vz * dt; const dmp = Math.max(0, 1 - dt * 1.2); f.vx *= dmp; f.vz *= dmp;
            const r = Math.hypot(f.x, f.z); if (r > 3.6) { f.x *= 3.6 / r; f.z *= 3.6 / r; f.vx *= -.3; f.vz *= -.3; }
            if (r < RMIN - .1 && f.y < 1.1) { f.x *= (RMIN - .1) / r; f.z *= (RMIN - .1) / r; f.vx *= -.4; f.vz *= -.4; }
            // 撞到別人：兩個一起彈開，落地後互看一眼
            const sp = Math.hypot(f.vx, f.vz);
            if (sp > 1 && f.y < .8 && !f.bump) for (const o of list) {
              if (o === f || o.mode === 'held' || (o.mode === 'act' && o.act === 'sit') || !o.g.visible) continue;
              const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz);
              if (d < .42 && d > 0) {
                const nx = dx / d, nz = dz / d;
                o.mode = 'fall'; o.vy = 1.5; o.vx = nx * sp * .7; o.vz = nz * sp * .7; o.sqv -= 4; o.bump = f; o.gift = null;
                f.vx = -nx * sp * .35; f.vz = -nz * sp * .35; f.vy = Math.max(f.vy, 1); f.sqv -= 4; f.bump = o;
                if (navigator.vibrate) try { navigator.vibrate(18); } catch { }
                break;
              }
            }
          }
          // 落在禮物上：坐著晃腳
          let floor = 0, seat: Gift | null = null;
          if (f.mode === 'fall' && f.vy < 0) for (const gf of gifts.values()) {
            if (gf.y !== 0 || Math.hypot(gf.x - f.x, gf.z - f.z) > .26) continue;
            const top = giftTop(gf) - .25; if (top > 0 && f.y <= top && f.y > top - .25) { floor = top; seat = gf; break; }
          }
          if (f.y <= floor) {
            f.y = floor;
            if (seat) { f.vy = 0; f.vx = f.vz = 0; f.seat = seat; startAct(f, 'sit', 4.5 + Math.random() * 2); f.sqv -= 3; seat.sqv -= 2; seat.wobv += 2; }
            else if (Math.abs(f.vy) > .9) { f.sqv -= Math.min(6, Math.abs(f.vy) * 1.6); f.vy = -f.vy * .3; }
            else {
              f.vy = 0; f.vx = f.vz = 0; f.mode = 'idle'; f.wait = 1 + Math.random() * 2;
              if (f.dizzy) { f.dizzy = false; startAct(f, 'dizzy', 3.2); starsFor(f); }
              else if (f.bump) { const o = f.bump; f.tx = o.x; f.tz = o.z; startAct(f, 'stare', 1.5); }
              f.bump = null;
            }
          }
        } else if (f.mode === 'held') {
          // 彈簧拉著走：剛抓起來的前半秒比較用力抵抗，之後偶爾掙扎一下
          f.grabT += dt;
          const resist = f.grabT < .45 ? .35 : 1;
          const K = 55 * resist, D = 7;
          f.vx += ((holdAt.x - f.x) * K - f.vx * D) * dt; f.vz += ((holdAt.z - f.z) * K - f.vz * D) * dt;
          f.x += f.vx * dt; f.z += f.vz * dt;
          f.shake = f.shake * Math.exp(-dt * .8) + Math.hypot(f.vx, f.vz) * dt;
          f.y += (LIFT - f.y) * Math.min(1, dt * (f.grabT < .45 ? 3 : 9));
          if (Math.sin(t * 1.3 + f.seed) > .82) f.fight = Math.min(1, f.fight + dt * 4); else f.fight = Math.max(0, f.fight - dt * 2.5);
          if (f.grabT < .45) f.fight = 1;
          tmpV.copy(cam.position).sub(f.g.position); const want = Math.atan2(tmpV.x, tmpV.z);
          f.hd += angDiff(want, f.hd) * Math.min(1, dt * 6) + Math.sin(t * 17) * f.fight * dt * 3;
        } else if (f.mode === 'idle') {
          f.wait -= dt;
          if (f.wait <= 0) decide(f);
        } else if (f.mode === 'walk') {
          const dx = f.tx - f.x, dz = f.tz - f.z, d = Math.hypot(dx, dz);
          if (d < .08) {
            if (f.goal === 'tree') startAct(f, 'look', 2.6 + Math.random());
            else if (f.goal === 'gift' && f.gift) startAct(f, 'pat', 2 + Math.random());
            else { f.mode = 'idle'; f.wait = 1.5 + Math.random() * 4; }
          } else {
            // 繞過禮物：前方有禮物就往旁邊偏，越近偏越多（12/19 Joe：遇到禮物會直接撞上去）
            const u0x = dx / d, u0z = dz / d; let ux = u0x, uz = u0z;
            for (const gf of gifts.values()) {
              if (gf.y !== 0 || (f.goal === 'gift' && gf === f.gift)) continue;
              const gx = gf.x - f.x, gz = gf.z - f.z, gd = Math.hypot(gx, gz);
              if (gd > 1.5 || gd > d + .3 || gx * u0x + gz * u0z <= 0) continue;
              const side = gx * u0z - gz * u0x; // >0：禮物在路線的 (u0z,-u0x) 那一側
              const lat = Math.abs(side); if (lat > .7) continue;
              const k = (1.5 - gd) / 1.5 * (1 - lat / .7) * 3.5 * (side >= 0 ? -1 : 1);
              ux += u0z * k; uz += -u0x * k;
            }
            f.hd += angDiff(Math.atan2(ux, uz), f.hd) * Math.min(1, dt * 3);
            const sp = .3 * Math.min(1, d * 3);
            f.x += Math.sin(f.hd) * sp * dt; f.z += Math.cos(f.hd) * sp * dt; walking = true;
            const st = Math.floor(f.ph / Math.PI); f.ph += dt * 11; if (Math.floor(f.ph / Math.PI) !== st) f.sqv -= 1.1;
          }
        } else if (f.mode === 'act') {
          f.actT += dt;
          let want = f.hd;
          if (f.act === 'look') want = Math.atan2(-f.x, -f.z);
          else if (f.act === 'pat' && f.gift) want = Math.atan2(f.gift.x - f.x, f.gift.z - f.z);
          else if (f.act === 'wave' || f.act === 'stare') want = Math.atan2(f.tx - f.x, f.tz - f.z);
          else if (f.act === 'sit') { tmpV.copy(cam.position); want = Math.atan2(tmpV.x * Math.cos(-G.rotation.y) + tmpV.z * Math.sin(-G.rotation.y) - f.x, -tmpV.x * Math.sin(-G.rotation.y) + tmpV.z * Math.cos(-G.rotation.y) - f.z); }
          else if (f.act === 'dizzy') want = f.hd + Math.sin(f.actT * 5) * dt * 2;
          f.hd += angDiff(want, f.hd) * Math.min(1, dt * 5);
          if (f.act === 'pat' && f.gift && Math.floor(f.actT * 4) !== Math.floor((f.actT - dt) * 4)) { f.gift.wobv += (Math.random() - .5) * 2.2; f.gift.sqv -= .8; }
          if ((f.act === 'wave' || f.act === 'stare') && f.actT < .5) f.y = Math.max(0, Math.sin(f.actT / .5 * Math.PI)) * .07; else if (f.act !== 'sit' && f.y > 0 && f.vy === 0) f.y = 0;
          if (f.act === 'sit' && f.seat) { f.x = f.seat.x; f.z = f.seat.z; }
          if (f.actT >= f.actLen) {
            if (f.act === 'sit') { const a = Math.atan2(f.x, f.z); f.mode = 'fall'; f.vy = 1.8; f.vx = Math.sin(a) * .9; f.vz = Math.cos(a) * .9; f.seat = null; f.sqv -= 2; } // 自己跳下來
            else { f.mode = 'idle'; f.wait = 1 + Math.random() * 3; }
            if (f.act === 'dizzy' && f.stars) f.stars.visible = false;
            f.gift = null;
          }
        }
        // 不走進底座、彼此不重疊、繞過禮物
        if (f.mode !== 'held' && !(f.mode === 'act' && f.act === 'sit') && f.y < .3) {
          const r = Math.hypot(f.x, f.z); if (r < RMIN) { f.x *= RMIN / r; f.z *= RMIN / r; }
          for (const o of list) if (o !== f && o.mode !== 'held') {
            const dx = f.x - o.x, dz = f.z - o.z, d = Math.hypot(dx, dz);
            if (d > 0 && d < .5) {
              const k = (.5 - d) * Math.min(1, dt * 6); f.x += dx / d * k; f.z += dz / d * k; // 慢慢讓開，不要每格硬推（看起來像在打架）
              if (f.mode === 'walk' && d < .42 && (f.tx - f.x) * -dx + (f.tz - f.z) * -dz > 0) { f.mode = 'idle'; f.wait = .6 + Math.random(); } // 前面有人就停下來，等一下再走別條路
            }
          }
          for (const gf of gifts.values()) {
            const dx = f.x - gf.x, dz = f.z - gf.z, d = Math.hypot(dx, dz);
            if (d > 0 && d < .46) { const k = (.46 - d); f.x += dx / d * k; f.z += dz / d * k; }
          }
        }
        // 果凍擠壓：彈簧
        f.sqv += (-f.sq * 120 - f.sqv * 4.5) * dt; f.sq += f.sqv * dt;
        let s = Math.max(-.35, Math.min(.35, f.sq * .12));
        if (f.mode === 'held') s += Math.min(.22, Math.hypot(holdAt.x - f.x, holdAt.z - f.z) * .5) + f.fight * Math.sin(t * 24) * .04; // 被拉長
        f.root.scale.set(1 - s * .5, 1 + s, 1 - s * .5);
        // 被抓著時依移動方向擺盪
        const vx = (f.x - f.lastX) / Math.max(dt, 1e-3), vz = (f.z - f.lastZ) / Math.max(dt, 1e-3);
        const cs = Math.cos(f.hd), sn = Math.sin(f.hd);
        const lateral = vx * cs - vz * sn, forward = vx * sn + vz * cs;
        const tgtZ = f.mode === 'held' ? -lateral * .14 + Math.sin(t * 19 + f.seed) * f.fight * .22 : 0, tgtX = f.mode === 'held' ? forward * .12 : 0;
        f.tilt.x += (tgtX - f.tilt.x) * Math.min(1, dt * 8); f.tilt.y += (tgtZ - f.tilt.y) * Math.min(1, dt * 10);
        f.root.rotation.set(f.tilt.x, 0, f.tilt.y + (walking ? Math.sin(f.ph) * .07 : 0));
        // 手腳
        const air = f.mode === 'held' || ((f.mode === 'drop' || f.mode === 'fall') && f.y > .05);
        const kick = f.mode === 'held' ? 9 + f.fight * 12 : 9;
        let lk = walking ? Math.sin(f.ph) * .55 : air ? Math.sin(t * kick + f.seed) * (.45 + f.fight * .35) : 0;
        if (f.mode === 'act' && f.act === 'pat') lk = .15;
        const sitting = f.mode === 'act' && f.act === 'sit';
        const lkL = sitting ? -1.25 + Math.sin(t * 5 + f.seed) * .35 : lk, lkR = sitting ? -1.25 + Math.sin(t * 5 + f.seed + 2) * .35 : -lk; // 坐著：腿往前晃
        f.legL.rotation.x += (lkL - f.legL.rotation.x) * Math.min(1, dt * 14); f.legR.rotation.x += (lkR - f.legR.rotation.x) * Math.min(1, dt * 14);
        let aL = air ? (f.dressed ? .5 + Math.sin(t * (7 + f.fight * 10) + f.seed) * (.12 + f.fight * .15) : 2.1 + Math.sin(t * (7 + f.fight * 10) + f.seed) * (.25 + f.fight * .4)) : .2, aR = aL, xL = walking ? -Math.sin(f.ph) * .4 : 0, xR = -xL;
        let headX = 0;
        if (f.mode === 'act') {
          if (f.act === 'wave') { aR = f.dressed ? .6 + Math.sin(f.actT * 14) * .12 : 2.5 + Math.sin(f.actT * 14) * .4; aL = .2; }
          else if (f.act === 'look') { headX = -.42; aL = aR = .7; xL = xR = -.5; }
          else if (f.act === 'stare') { aL = aR = .55; headX = -.1; }
          else if (f.act === 'sit') { aL = aR = .35; xL = xR = -.35; }
          else if (f.act === 'dizzy') { aL = aR = .5 + Math.sin(f.actT * 7) * .2; }
          else if (f.act === 'pat') { aL = aR = .3; xL = -1.25 + Math.max(0, Math.sin(f.actT * 25)) * .35; xR = -1.25 + Math.max(0, Math.sin(f.actT * 25 + Math.PI)) * .35; headX = .25; }
        }
        f.armL.rotation.z += (-aL - f.armL.rotation.z) * Math.min(1, dt * 10); f.armR.rotation.z += (aR - f.armR.rotation.z) * Math.min(1, dt * 10);
        f.armL.rotation.x += (xL - f.armL.rotation.x) * Math.min(1, dt * 10); f.armR.rotation.x += (xR - f.armR.rotation.x) * Math.min(1, dt * 10);
        f.head.rotation.x += (headX - f.head.rotation.x) * Math.min(1, dt * 5);
        const dz = f.mode === 'act' && f.act === 'dizzy' ? Math.max(0, 1 - f.actT / f.actLen) : 0;
        f.head.rotation.z = (f.mode === 'idle' ? Math.sin(t * .7 + f.seed) * .08 : f.mode === 'act' && f.act === 'wave' ? Math.sin(f.actT * 3) * .15 : 0) + Math.sin(f.actT * 6) * .32 * dz - f.tilt.y * .8;
        if (dz) { f.head.rotation.x += Math.cos(f.actT * 6) * .2 * dz; f.root.rotation.z += Math.sin(f.actT * 6 + .8) * .14 * dz; } // 頭暈：頭和身體畫圈
        if (f.stars?.visible) f.stars.children.forEach((sp, i) => { const a = t * 3.2 + i * Math.PI * 2 / 3; sp.position.set(Math.cos(a) * .14, Math.sin(t * 6 + i) * .015, Math.sin(a) * .14); });
        f.head.scale.set(1 + s * .5, 1 - s * .6, 1 + s * .5);
        f.body.position.y = walking ? Math.abs(Math.sin(f.ph)) * .025 : f.mode === 'idle' ? Math.sin(t * 2 + f.seed) * .004 : 0;
        f.g.position.set(f.x, f.y, f.z); f.g.rotation.y = f.hd;
      }
      const tf = held || (tagFig && performance.now() < tagUntil ? tagFig : null);
      if (!held && tagFig && !tf) { tag.style.opacity = '0'; tagFig = null; }
      if (tf) {
        tf.head.getWorldPosition(tagP); tagP.y += .36; tagP.project(cam);
        tag.style.left = `${(tagP.x * .5 + .5) * el.clientWidth}px`; tag.style.top = `${(-tagP.y * .5 + .5) * el.clientHeight}px`;
      }
    }

    // 飄雪：固定下小雪
    // 落地的雪會靜靜停在地上幾秒再慢慢淡掉（12/19 Joe：雪掉到地上就平靜地待著）
    const N = 300, pos = new Float32Array(N * 3), spd = new Float32Array(N), rest = new Float32Array(N), alpha = new Float32Array(N).fill(1);
    const groundAt = (x: number, z: number) => { const r = Math.hypot(x, z); return r < 1.1 ? .37 : r < 1.22 ? .26 : r < 3.5 ? STAGE_Y : 0; };
    const REST = 7;
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 9; pos[i * 3 + 1] = Math.random() * 6 - .5; pos[i * 3 + 2] = (Math.random() - .5) * 6; spd[i] = .14 + Math.random() * .22; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('aA', new THREE.BufferAttribute(alpha, 1));
    const flake = document.createElement('canvas'); flake.width = flake.height = 32;
    { const x = flake.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,250,244,.55)'); g.addColorStop(1, 'rgba(255,250,244,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }
    const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#FBEFDF', size: .07, map: new THREE.CanvasTexture(flake), transparent: true, opacity: .75, depthWrite: false, sizeAttenuation: true })); scene.add(snow);
    snow.material.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float aA;\nvarying float vA;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA;');
      sh.fragmentShader = 'varying float vA;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a *= vA;\n#include <alphatest_fragment>');
    };
    const mkHalo = (sz: number, o: number) => { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: o })); h.scale.setScalar(sz); return h; };
    const spark: THREE.Sprite[] = []; for (let i = 0; i < 10; i++) { const h = mkHalo(.42 - i * .03, 0); G.add(h); spark.push(h); }
    const starHalo = mkHalo(.9, 0); starHalo.position.copy(starMesh.position); G.add(starHalo);
    const D = 90, dp = new Float32Array(D * 3), dv: number[] = [];
    for (let i = 0; i < D; i++) { const a = Math.random() * 6.28, r = .3 + Math.random() * .9; dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = .25 + Math.random() * .4; dp[i * 3 + 2] = Math.sin(a) * r; dv.push(.12 + Math.random() * .25); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#F2C98A', size: .028, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); G.add(dust);
    const glassCold = new THREE.Color('#e9d6d2'), glassWarm = new THREE.Color('#ffc98a'), snowCold = new THREE.Color('#FBEFDF'), snowWarm = new THREE.Color('#F2C98A');

    let fin = -1, starOn = false, yaw = .4, pitch = .16, vy = 0, vp = 0, drag = false, lx = 0, ly = 0, idle = 0;
    const dist = 10.4, target = new THREE.Vector3(0, 1.9, 0);

    function startFinale() { bulbs.forEach(b => { b.lit = true; b.k = 0; }); fin = 0; idle = 0; vy = 0; if (navigator.vibrate) try { navigator.vibrate([30, 60, 30]); } catch { } }
    // 點樹：一道光順著燈串爬上去，經過的燈閃一下；附近的小人抬頭看
    let tw = -1;
    function twinkleTree() {
      if (fin >= 0 && fin < 3) return;
      tw = 0; bulbs.forEach(b => { b.tw = false; });
      if (navigator.vibrate) try { navigator.vibrate(10); } catch { }
      for (const f of figs.values()) if (f.g.visible && (f.mode === 'idle' || (f.mode === 'walk' && f.goal !== 'gift') || (f.mode === 'act' && (f.act === 'look' || f.act === 'wave')))) startAct(f, 'look', 1.8 + Math.random() * .8);
    }
    let inited = false;
    function setLit(mask: boolean[], st: boolean) {
      starOn = st;
      bulbs.forEach((b, i) => { const on = !!mask[i]; if (on && !b.lit && inited) b.pop = 1; b.lit = on; });
      const n = mask.filter(Boolean).length;
      inited = true;
      if (n >= TOTAL && TOTAL > 1) {
        let seen = false; try { seen = localStorage.getItem(finaleKey) === '1'; } catch { }
        if (!seen) { try { localStorage.setItem(finaleKey, '1'); } catch { } setTimeout(startFinale, 600); }
      }
    }
    api.current = { setLit, setAvatars, setGifts };
    // 重新建立場景時，把目前的小人和禮物放回去
    if (latest.current.gifts) setGifts(latest.current.gifts);
    if (latest.current.avatars) setAvatars(latest.current.avatars, null);

    const dom = R.domElement;
    dom.style.touchAction = 'pan-y'; // 直向滑動交給頁面捲動；抓到小人時才擋下
    const onTouch = (e: TouchEvent) => { if (held) e.preventDefault(); };
    dom.addEventListener('touchstart', onTouch, { passive: false });
    // 點一下（短按、沒怎麼移動）：點小人會跳一下並顯示名字；點樹會讓燈串閃一圈
    let downAt = 0, downX = 0, downY = 0;
    const onDown = (e: PointerEvent) => {
      downAt = performance.now(); downX = e.clientX; downY = e.clientY;
      if (tryGrab(e)) { dom.setPointerCapture(e.pointerId); return; }
      drag = true; lx = e.clientX; ly = e.clientY; idle = 0; dom.setPointerCapture(e.pointerId);
    };
    const onUp = (e: PointerEvent) => {
      const tap = e.type === 'pointerup' && performance.now() - downAt < 280 && Math.hypot(e.clientX - downX, e.clientY - downY) < 10;
      if (held) { release(tap); drag = false; return; }
      drag = false; release();
      if (tap) { toNdc(e); if (ray.intersectObjects(treeHit, false).length) twinkleTree(); }
    };
    const onMove = (e: PointerEvent) => { if (held) { moveHeld(e); return; } if (!drag) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; vy = -dx * .0065; vp = dy * .004; yaw += vy; pitch = Math.max(-.12, Math.min(1.05, pitch + vp)); };
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointerup', onUp); dom.addEventListener('pointercancel', onUp); dom.addEventListener('pointermove', onMove);

    // zoom 0→1：鏡頭往後拉、樹往畫面上方移（首頁往上滑時用），畫布本身不縮放所以不會有切邊
    let zp = 0; const look = new THREE.Vector3();
    function place() {
      zp += ((zoomRef?.current ?? 0) - zp) * .18;
      const d = dist * (1 + zp), off = zp * .56 * d * Math.tan(cam.fov * Math.PI / 360);
      look.set(target.x, target.y - off, target.z);
      cam.position.set(look.x + d * Math.cos(pitch) * Math.sin(yaw), look.y + d * Math.sin(pitch), look.z + d * Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(look);
    }
    const composer = new EffectComposer(R);
    composer.addPass(new RenderPass(scene, cam));
    // 夾住過亮或壞掉的像素，避免泛光出現方塊
    composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      // iPhone 的 GPU 會把 c.r==c.r 這種檢查優化掉，改用位元判斷 NaN／無限大，壞掉的像素換成黑色，泛光才不會整片發白閃爍
      fragmentShader: 'uniform sampler2D tDiffuse;varying vec2 vUv;bool bad(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}void main(){vec4 c=texture2D(tDiffuse,vUv);if(bad(c.r)||bad(c.g)||bad(c.b)||bad(c.a))c=vec4(0.,0.,0.,1.);gl_FragColor=vec4(clamp(c.rgb,vec3(0.),vec3(6.)),c.a);}',
    }));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .6, .35, 2.4);
    composer.addPass(bloom); composer.addPass(new OutputPass());
    function resize() { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); composer.setPixelRatio(DPR); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); cam.aspect = w / h; cam.fov = w / h < .8 ? 40 : 28; target.y = w / h < .8 ? 1.85 : 1.9; cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    const clk = new THREE.Clock();
    const ease = (x: number) => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    function frame() {
      const dt = Math.min(clk.getDelta(), .05), t = clk.elapsedTime;
      breatheFigure(t);
      for (const c of flames) { const k = .85 + Math.sin(t * 9 + c.ph) * .06 + Math.sin(t * 23 + c.ph * 2) * .04; c.s.material.opacity = .5 * k; c.s.scale.setScalar(.5 * k); c.f.scale.set(k, 1.8 * (2 - k), k); }
      if (!drag) { yaw += vy; pitch = Math.max(-.12, Math.min(1.05, pitch + vp)); vy *= .93; vp *= .85; idle += dt; if (idle > 2) { yaw += dt * .12; pitch += (.16 - pitch) * dt * .6; } }
      place();
      const on = fin >= 0; if (on) fin += dt;
      const climb = on ? Math.min(1, fin / 2.6) : 1;
      if (tw >= 0) { tw += dt; if (tw > 1.9) tw = -1; }
      const twU = tw >= 0 ? ease(Math.min(1, tw / 1.6)) : -1;
      if (twU >= 0) bulbs.forEach(b => { if (!b.tw && twU * .97 + .02 >= b.at) { b.tw = true; b.pop = 1; } });
      spark.forEach((h, i) => { if (!(on && fin < 2.9) && twU >= 0) { const u = Math.max(0, twU - i * .012); h.position.copy(curve.getPoint(Math.min(.999, .02 + u * .97))); h.material.opacity = (1 - i / 10) * .7 * (tw < 1.6 ? 1 : Math.max(0, 1 - (tw - 1.6) / .3)); return; } if (on && fin < 2.9) { const u = Math.max(0, ease(climb) - i * .012); h.position.copy(curve.getPoint(Math.min(.999, .02 + u * .97))); h.material.opacity = (1 - i / 10) * .9 * (fin < 2.6 ? 1 : 1 - (fin - 2.6) / .3); } else h.material.opacity = 0; });
      bulbs.forEach((b, i) => {
        let tg = b.lit ? 1 : 0;
        if (on && ease(climb) * .97 + .02 < b.at) tg = 0;
        if (on && !b.pop && tg === 1 && fin < 3) b.pop = 1;
        b.k += (tg - b.k) * (on ? .2 : .08);
        if (b.pop) b.pop = Math.max(0, b.pop - dt * 1.6);
        const pop = b.pop ? Math.sin(b.pop * Math.PI) * .9 : 0;
        const f = 1 + .08 * Math.sin(t * 1.7 + i * 1.3);
        b.m.emissiveIntensity = b.k * 10 * f + pop * 8; b.h.material.opacity = Math.min(1, b.k * .35 * f + pop * .4); b.h.scale.setScalar(haloS + pop * .35);
      });
      const after = on ? Math.max(0, fin - 2.5) : 0, glowIn = Math.min(1, after / 1.2), glowOut = on && fin > 9 ? Math.max(0, 1 - (fin - 9) / 3) : 1, w = glowIn * glowOut;
      const all = bulbs.every(b => b.lit) && (!on || fin > 2.5);
      starM.emissiveIntensity = (starOn ? 1.8 + Math.sin(t * 1.2) * .3 : 0);
      starHalo.material.opacity = starOn ? .35 : 0; starHalo.scale.setScalar(.9 + Math.sin(t * 1.2) * .05);
      inner.intensity = bulbs.reduce((a, b) => a + b.k, 0) * (1.44 / TOTAL) + w * 1.6;
      { const lf = bulbs.reduce((a, b) => a + b.k, 0) / TOTAL; glass.envMapIntensity = .16 + lf * .7 + w * .4; glass.roughness = .3 - lf * .16; glass.specularIntensity = .35 + lf * .5; }
      glass.attenuationColor.copy(glassCold).lerp(glassWarm, w * .8 + (all ? .2 : 0));
      snow.material.color.copy(snowCold).lerp(snowWarm, w * .7); snow.material.opacity = .75 + w * .2;
      if (on && fin > 2.5 && fin < 12) { const a = dg.attributes.position; for (let i = 0; i < D; i++) { a.setY(i, a.getY(i) + dv[i] * dt); a.setX(i, a.getX(i) + Math.sin(t + i) * .0015); } a.needsUpdate = true; dust.material.opacity = Math.min(.8, (fin - 2.5) * .8) * Math.max(0, 1 - (fin - 9) / 3); }
      else if (!on || fin >= 12) { dust.material.opacity = 0; if (on && fin >= 12) { const a = dg.attributes.position; for (let i = 0; i < D; i++) a.setY(i, .25 + Math.random() * .4); a.needsUpdate = true; fin = -1; } }
      if (on && !drag && fin < 9) { yaw += dt * .35 * Math.min(1, fin); pitch += (.26 - pitch) * dt * .8; }
      const active = N, p = sg.attributes.position, fall = 1;
      const pa = sg.attributes.aA as THREE.BufferAttribute;
      for (let i = 0; i < active; i++) {
        if (rest[i] > 0) { // 停在地上：不動，最後 2 秒淡出，然後回到天上
          rest[i] += dt; pa.setX(i, Math.min(1, (REST - rest[i]) / 2));
          if (rest[i] >= REST) { rest[i] = 0; pa.setX(i, 1); p.setY(i, 5.5); p.setX(i, (Math.random() - .5) * 9); p.setZ(i, (Math.random() - .5) * 6); }
          continue;
        }
        let y = p.getY(i) - dt * spd[i] * fall; const x = p.getX(i) + Math.sin(t * .6 + i) * dt * .05, z = p.getZ(i), gy = groundAt(x, z) + .012;
        if (y <= gy) { y = gy; rest[i] = 1e-4; }
        p.setY(i, y); p.setX(i, x);
      }
      p.needsUpdate = true; pa.needsUpdate = true;
      stepAvatars(dt, t);
      composer.render();
      if (warm && ++frames === 2) { scene.remove(warm); warm = null; dom.style.opacity = '1'; readyRef.current?.(); }
    }
    // 先把之後才會出現的小人、配件、禮物的材質一起編譯好，第一次出現時才不會卡；編譯完再淡入
    let warm: THREE.Group | null = new THREE.Group(), frames = 0, alive = true;
    {
      const wc = document.createElement('canvas'); wc.width = wc.height = 2;
      const wf = buildFigure(figMat, new THREE.CanvasTexture(wc)); warm.add(wf.g);
      ['a', 'b', 'c', 'd'].forEach(id => warm!.add(buildGift(id)));
      warm.position.set(0, .2, 1.5); warm.scale.setScalar(.01); scene.add(warm);
    }
    dom.style.opacity = '0'; dom.style.transition = 'opacity .7s ease';
    let looping = false;
    const start = () => { if (!alive || looping) return; looping = true; R.setAnimationLoop(document.hidden ? null : frame); };
    R.compileAsync(scene, cam).then(start, start);
    setTimeout(start, 2500);
    const vis = () => { if (looping) R.setAnimationLoop(document.hidden ? null : frame); };
    document.addEventListener('visibilitychange', vis);

    return () => {
      document.removeEventListener('visibilitychange', vis);
      alive = false; ro.disconnect(); R.setAnimationLoop(null);
      dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); dom.removeEventListener('pointercancel', onUp); dom.removeEventListener('pointermove', onMove);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.(); });
      pmrem.dispose(); composer.dispose(); mirror.dispose(); R.dispose(); dom.remove(); tag.remove(); dom.removeEventListener('touchstart', onTouch); api.current = null;
    };
  }, [total, finaleKey]);

  latest.current = { avatars, gifts };
  const gkey = gifts ? gifts.join('|') : '';
  useEffect(() => { if (gifts) api.current?.setGifts(gifts); }, [gkey]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = mask.map(Number).join('');
  const akey = avatars ? avatars.map(a => a.id + lookKey(a) + a.name).join('|') : '';
  useEffect(() => { if (avatars) api.current?.setAvatars(avatars, dropId); }, [akey, dropId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.current?.setLit(mask, star); }, [key, star, total]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={className} style={{ position: 'relative', WebkitMaskImage: 'linear-gradient(180deg,transparent 0,#000 10%,#000 86%,transparent 100%)', maskImage: 'linear-gradient(180deg,transparent 0,#000 10%,#000 86%,transparent 100%)' }} />;
}
