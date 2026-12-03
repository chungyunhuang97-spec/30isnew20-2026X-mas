'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { buildFigure, figureMaterial, loadFaceTexture, setAccessory, type FigureParts } from '@/lib/figure';

const GLASS_O = 1;

export type Avatar = { id: string; face: string; name: string; acc?: string };
type Props = { total: number; mask: boolean[]; star: boolean; avatars?: Avatar[]; dropId?: string | null; className?: string; finaleKey?: string; zoomRef?: { current: number } };

/** 玻璃聖誕樹：可 360 度拖曳旋轉；每段影片點亮一顆燈；全亮時播一次全亮動畫；星星只有 star=true 才亮 */
export default function Tree3D({ total, mask, star, avatars, dropId = null, className, finaleKey = 'xmas-finale-v3', zoomRef }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ setLit: (m: boolean[], star: boolean) => void; setAvatars: (a: Avatar[], drop: string | null) => void } | null>(null);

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
      color: '#ffffff', metalness: 0, roughness: .03, transmission: 1, thickness: .22, ior: 1.48,
      attenuationColor: new THREE.Color('#fff4ee'), attenuationDistance: 3, specularIntensity: 1, specularColor: new THREE.Color('#ffffff'),
      envMapIntensity: .55, clearcoat: 1, clearcoatRoughness: .02, side: THREE.DoubleSide, transparent: false, opacity: GLASS_O,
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
    TIERS.forEach(([r, h, y]) => {
      const m = new THREE.Mesh(tier(r, h), glass); m.position.y = y; m.rotation.y = y * 1.7; G.add(m);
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
    type Bulb = { m: THREE.MeshStandardMaterial; h: THREE.Sprite; lit: boolean; k: number; pop: number; at: number };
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
    scene.add(new THREE.AmbientLight('#ffe8dc', .12));
    const key = new THREE.DirectionalLight('#fff0e2', 1.1); key.position.set(-3, 5, 4); scene.add(key);
    const rimL = new THREE.DirectionalLight('#ff9c84', .7); rimL.position.set(3, 2, -4); scene.add(rimL);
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

    // 小人：大頭珍珠果凍小人，臉是本人畫的。會在樹前走來走去，按住可以抓起來
    const AV = new THREE.Group(); G.add(AV);
    const figMat = figureMaterial();
    const FS = 1.25, LIFT = .85;
    type Mode = 'drop' | 'walk' | 'idle' | 'held' | 'fall';
    type Fig = FigureParts & { id: string; name: string; acc: string; tex: THREE.Texture; x: number; z: number; y: number; vy: number; hd: number; tx: number; tz: number; mode: Mode; wait: number; ph: number; sq: number; sqv: number; tilt: THREE.Vector2; lastX: number; lastZ: number; seed: number };
    const figs = new Map<string, Fig>();
    let avInit = false;
    const RMIN = 2.0, RMAX = 3.05;
    const pickTarget = (f: Fig) => { const a = yaw + (Math.random() - .5) * 2.6, r = RMIN + .05 + Math.random() * (RMAX - RMIN - .1); f.tx = Math.sin(a) * r; f.tz = Math.cos(a) * r; };
    function setAvatars(list: Avatar[], drop: string | null) {
      const ids = new Set(list.map(a => a.id));
      for (const [id, f] of figs) if (!ids.has(id)) { AV.remove(f.g); f.tex.dispose(); (f.face.material as THREE.Material).dispose(); figs.delete(id); }
      list.forEach(a => {
        let f = figs.get(a.id);
        const tex = loadFaceTexture(a.face);
        if (f) {
          const old = f.tex; (f.face.material as THREE.MeshPhysicalMaterial).map = tex; (f.face.material as THREE.Material).needsUpdate = true; f.tex = tex; old.dispose();
          f.name = a.name; if ((a.acc || '') !== f.acc) { f.acc = a.acc || ''; setAccessory(f, f.acc); }
          if (a.id === drop) { f.mode = 'drop'; f.y = 4.6; f.vy = 0; }
          return;
        }
        const parts = buildFigure(figMat, tex);
        parts.g.scale.setScalar(FS);
        const ang = yaw + (Math.random() - .5) * 1.8, r = RMIN + .1 + Math.random() * .8;
        const falling = avInit || a.id === drop;
        f = { ...parts, id: a.id, name: a.name, acc: a.acc || '', tex, x: Math.sin(ang) * r, z: Math.cos(ang) * r, y: falling ? 4.4 + Math.random() * .8 : 0, vy: 0, hd: ang + (Math.random() - .5), tx: 0, tz: 0, mode: falling ? 'drop' : 'idle', wait: Math.random() * 3, ph: Math.random() * 6, sq: 0, sqv: 0, tilt: new THREE.Vector2(), lastX: 0, lastZ: 0, seed: Math.random() * 10 };
        f.g.userData.fig = a.id; if (f.acc) setAccessory(f, f.acc);
        AV.add(f.g); figs.set(a.id, f);
      });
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
      if (!hits.length) return false;
      let o: THREE.Object3D | null = hits[0].object; while (o && !o.userData.fig) o = o.parent;
      const f = o ? figs.get(o.userData.fig) : null; if (!f) return false;
      held = f; tag.textContent = f.name || ''; tag.style.opacity = f.name ? '1' : '0'; f.mode = 'held'; f.sqv += 3.5; holdAt.set(f.x, 0, f.z); moveHeld(e);
      if (navigator.vibrate) try { navigator.vibrate(12); } catch { }
      return true;
    }
    function moveHeld(e: PointerEvent) {
      toNdc(e);
      // 用抬高後的平面算手指位置，讓小人吊在手指下方
      ground.constant = -LIFT * .6;
      if (ray.ray.intersectPlane(ground, hit)) {
        const r = Math.hypot(hit.x, hit.z), cl = Math.max(RMIN, Math.min(4.2, r));
        holdAt.set(hit.x / (r || 1) * cl, 0, hit.z / (r || 1) * cl);
      }
    }
    function release() { tag.style.opacity = '0'; if (!held) return; held.mode = 'fall'; held.vy = 0; held = null; }

    const tmpV = new THREE.Vector3();
    function stepAvatars(dt: number, t: number) {
      const list = [...figs.values()];
      for (const f of list) {
        f.lastX = f.x; f.lastZ = f.z;
        let walking = false;
        if (f.mode === 'drop' || f.mode === 'fall') {
          f.vy -= 9.8 * dt * .6; f.y += f.vy * dt;
          if (f.y <= 0) {
            f.y = 0;
            if (Math.abs(f.vy) > .9) { f.sqv -= Math.min(6, Math.abs(f.vy) * 1.6); f.vy = -f.vy * .3; }
            else { f.vy = 0; f.mode = 'idle'; f.wait = 1 + Math.random() * 2; }
          }
        } else if (f.mode === 'held') {
          f.x += (holdAt.x - f.x) * Math.min(1, dt * 14); f.z += (holdAt.z - f.z) * Math.min(1, dt * 14);
          f.y += (LIFT - f.y) * Math.min(1, dt * 12);
          tmpV.copy(cam.position).sub(f.g.position); const want = Math.atan2(tmpV.x, tmpV.z);
          f.hd += Math.atan2(Math.sin(want - f.hd), Math.cos(want - f.hd)) * Math.min(1, dt * 6);
        } else if (f.mode === 'idle') {
          f.wait -= dt;
          if (f.wait <= 0) { pickTarget(f); f.mode = 'walk'; }
        } else if (f.mode === 'walk') {
          const dx = f.tx - f.x, dz = f.tz - f.z, d = Math.hypot(dx, dz);
          if (d < .08) { f.mode = 'idle'; f.wait = 1.5 + Math.random() * 4; }
          else {
            const want = Math.atan2(dx, dz);
            f.hd += Math.atan2(Math.sin(want - f.hd), Math.cos(want - f.hd)) * Math.min(1, dt * 3);
            const sp = .3 * Math.min(1, d * 3);
            f.x += Math.sin(f.hd) * sp * dt; f.z += Math.cos(f.hd) * sp * dt; walking = true;
            const st = Math.floor(f.ph / Math.PI); f.ph += dt * 11; if (Math.floor(f.ph / Math.PI) !== st) f.sqv -= 1.1;
          }
        }
        // 不走進底座、彼此不重疊
        if (f.mode !== 'held' && f.y < .3) {
          const r = Math.hypot(f.x, f.z); if (r < RMIN) { f.x *= RMIN / r; f.z *= RMIN / r; }
          for (const o of list) if (o !== f && o.mode !== 'held') {
            const dx = f.x - o.x, dz = f.z - o.z, d = Math.hypot(dx, dz);
            if (d > 0 && d < .5) { const k = (.5 - d) * .5; f.x += dx / d * k; f.z += dz / d * k; }
          }
        }
        // 果凍擠壓：彈簧
        f.sqv += (-f.sq * 120 - f.sqv * 4.5) * dt; f.sq += f.sqv * dt;
        const s = Math.max(-.35, Math.min(.35, f.sq * .12));
        f.root.scale.set(1 - s * .5, 1 + s, 1 - s * .5);
        // 被抓著時依移動方向擺盪
        const vx = (f.x - f.lastX) / Math.max(dt, 1e-3), vz = (f.z - f.lastZ) / Math.max(dt, 1e-3);
        const cs = Math.cos(f.hd), sn = Math.sin(f.hd);
        const lateral = vx * cs - vz * sn, forward = vx * sn + vz * cs;
        const tgtZ = f.mode === 'held' ? -lateral * .12 : 0, tgtX = f.mode === 'held' ? forward * .1 : 0;
        f.tilt.x += (tgtX - f.tilt.x) * Math.min(1, dt * 8); f.tilt.y += (tgtZ - f.tilt.y) * Math.min(1, dt * 8);
        f.root.rotation.set(f.tilt.x, 0, f.tilt.y + (walking ? Math.sin(f.ph) * .07 : 0));
        // 手腳
        const air = f.mode === 'held' || ((f.mode === 'drop' || f.mode === 'fall') && f.y > .05);
        const lk = walking ? Math.sin(f.ph) * .55 : air ? Math.sin(t * 9 + f.seed) * .45 : 0;
        f.legL.rotation.x += (lk - f.legL.rotation.x) * Math.min(1, dt * 14); f.legR.rotation.x += (-lk - f.legR.rotation.x) * Math.min(1, dt * 14);
        const armUp = air ? 2.1 + Math.sin(t * 7 + f.seed) * .25 : .95;
        f.armL.rotation.z += (-armUp - f.armL.rotation.z) * Math.min(1, dt * 10); f.armR.rotation.z += (armUp - f.armR.rotation.z) * Math.min(1, dt * 10);
        const sw = walking ? -Math.sin(f.ph) * .4 : 0;
        f.armL.rotation.x += (sw - f.armL.rotation.x) * Math.min(1, dt * 10); f.armR.rotation.x += (-sw - f.armR.rotation.x) * Math.min(1, dt * 10);
        f.head.rotation.z = (f.mode === 'idle' ? Math.sin(t * .7 + f.seed) * .08 : 0) - f.tilt.y * .8;
        f.head.scale.set(1 + s * .5, 1 - s * .6, 1 + s * .5);
        f.body.position.y = walking ? Math.abs(Math.sin(f.ph)) * .025 : f.mode === 'idle' ? Math.sin(t * 2 + f.seed) * .004 : 0;
        f.g.position.set(f.x, f.y, f.z); f.g.rotation.y = f.hd;
      }
      if (held) {
        held.head.getWorldPosition(tagP); tagP.y += .36; tagP.project(cam);
        tag.style.left = `${(tagP.x * .5 + .5) * el.clientWidth}px`; tag.style.top = `${(-tagP.y * .5 + .5) * el.clientHeight}px`;
      }
    }

    // 飄雪：粒子池 N，平常顯示 BASE 顆；晃動手機會暫時增加
    const N = 1800, BASE = 300, pos = new Float32Array(N * 3), spd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 9; pos[i * 3 + 1] = Math.random() * 6 - .5; pos[i * 3 + 2] = (Math.random() - .5) * 6; spd[i] = .14 + Math.random() * .22; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setDrawRange(0, BASE);
    const flake = document.createElement('canvas'); flake.width = flake.height = 32;
    { const x = flake.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,250,244,.55)'); g.addColorStop(1, 'rgba(255,250,244,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }
    const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#FBEFDF', size: .07, map: new THREE.CanvasTexture(flake), transparent: true, opacity: .75, depthWrite: false, sizeAttenuation: true })); scene.add(snow);
    let shake = 0, lastAcc = -1, motionAsked = false;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity; if (!a) return;
      const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      if (lastAcc >= 0) { const d = Math.abs(m - lastAcc); if (d > 1.2) shake = Math.min(1, shake + d / 14); }
      lastAcc = m;
    };
    window.addEventListener('devicemotion', onMotion);
    const anyTap = () => askMotion();
    document.addEventListener('touchend', anyTap, { once: true }); document.addEventListener('click', anyTap, { once: true });
    const askMotion = () => {
      if (motionAsked) return; motionAsked = true;
      const DME = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
      if (DME?.requestPermission) DME.requestPermission().catch(() => { });
    };

    const mkHalo = (sz: number, o: number) => { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: o })); h.scale.setScalar(sz); return h; };
    const spark: THREE.Sprite[] = []; for (let i = 0; i < 10; i++) { const h = mkHalo(.42 - i * .03, 0); G.add(h); spark.push(h); }
    const starHalo = mkHalo(.9, 0); starHalo.position.copy(starMesh.position); G.add(starHalo);
    const D = 90, dp = new Float32Array(D * 3), dv: number[] = [];
    for (let i = 0; i < D; i++) { const a = Math.random() * 6.28, r = .3 + Math.random() * .9; dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = .25 + Math.random() * .4; dp[i * 3 + 2] = Math.sin(a) * r; dv.push(.12 + Math.random() * .25); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#F2C98A', size: .028, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); G.add(dust);
    const glassCold = new THREE.Color('#fff4ee'), glassWarm = new THREE.Color('#ffc98a'), snowCold = new THREE.Color('#FBEFDF'), snowWarm = new THREE.Color('#F2C98A');

    let fin = -1, starOn = false, yaw = .4, pitch = .16, vy = 0, vp = 0, drag = false, lx = 0, ly = 0, idle = 0;
    const dist = 10.4, target = new THREE.Vector3(0, 1.9, 0);

    function startFinale() { bulbs.forEach(b => { b.lit = true; b.k = 0; }); fin = 0; idle = 0; vy = 0; if (navigator.vibrate) try { navigator.vibrate([30, 60, 30]); } catch { } }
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
    api.current = { setLit, setAvatars };

    const dom = R.domElement;
    dom.style.touchAction = 'pan-y'; // 直向滑動交給頁面捲動；抓到小人時才擋下
    const onTouch = (e: TouchEvent) => { if (held) e.preventDefault(); };
    dom.addEventListener('touchstart', onTouch, { passive: false });
    const onDown = (e: PointerEvent) => { if (tryGrab(e)) { dom.setPointerCapture(e.pointerId); return; } drag = true; lx = e.clientX; ly = e.clientY; idle = 0; dom.setPointerCapture(e.pointerId); };
    const onUp = () => { drag = false; release(); };
    const onMove = (e: PointerEvent) => { if (held) { moveHeld(e); return; } if (!drag) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; vy = -dx * .0065; vp = dy * .004; yaw += vy; pitch = Math.max(-.12, Math.min(1.05, pitch + vp)); };
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('touchend', askMotion); dom.addEventListener('pointerup', onUp); dom.addEventListener('pointercancel', onUp); dom.addEventListener('pointermove', onMove);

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
      fragmentShader: 'uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);if(!(c.r==c.r)||!(c.g==c.g)||!(c.b==c.b))c=vec4(0.,0.,0.,1.);gl_FragColor=vec4(min(c.rgb,vec3(6.)),c.a);}',
    }));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .6, .35, 1.6);
    composer.addPass(bloom); composer.addPass(new OutputPass());
    function resize() { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); composer.setPixelRatio(DPR); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); cam.aspect = w / h; cam.fov = w / h < .8 ? 40 : 28; target.y = w / h < .8 ? 1.85 : 1.9; cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    const clk = new THREE.Clock();
    const ease = (x: number) => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    function frame() {
      const dt = Math.min(clk.getDelta(), .05), t = clk.elapsedTime;
      if (!drag) { yaw += vy; pitch = Math.max(-.12, Math.min(1.05, pitch + vp)); vy *= .93; vp *= .85; idle += dt; if (idle > 2) { yaw += dt * .12; pitch += (.16 - pitch) * dt * .6; } }
      place();
      const on = fin >= 0; if (on) fin += dt;
      const climb = on ? Math.min(1, fin / 2.6) : 1;
      spark.forEach((h, i) => { if (on && fin < 2.9) { const u = Math.max(0, ease(climb) - i * .012); h.position.copy(curve.getPoint(Math.min(.999, .02 + u * .97))); h.material.opacity = (1 - i / 10) * .9 * (fin < 2.6 ? 1 : 1 - (fin - 2.6) / .3); } else h.material.opacity = 0; });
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
      { const lf = bulbs.reduce((a, b) => a + b.k, 0) / TOTAL; glass.envMapIntensity = .55 + lf * .9 + w * .4; }
      glass.attenuationColor.copy(glassCold).lerp(glassWarm, w * .8 + (all ? .2 : 0));
      snow.material.color.copy(snowCold).lerp(snowWarm, w * .7); snow.material.opacity = .75 + w * .2;
      if (on && fin > 2.5 && fin < 12) { const a = dg.attributes.position; for (let i = 0; i < D; i++) { a.setY(i, a.getY(i) + dv[i] * dt); a.setX(i, a.getX(i) + Math.sin(t + i) * .0015); } a.needsUpdate = true; dust.material.opacity = Math.min(.8, (fin - 2.5) * .8) * Math.max(0, 1 - (fin - 9) / 3); }
      else if (!on || fin >= 12) { dust.material.opacity = 0; if (on && fin >= 12) { const a = dg.attributes.position; for (let i = 0; i < D; i++) a.setY(i, .25 + Math.random() * .4); a.needsUpdate = true; fin = -1; } }
      if (on && !drag && fin < 9) { yaw += dt * .35 * Math.min(1, fin); pitch += (.26 - pitch) * dt * .8; }
      shake = Math.max(0, shake - dt * .18);
      const active = Math.round(BASE + (N - BASE) * shake); sg.setDrawRange(0, active);
      const p = sg.attributes.position, fall = 1 + shake * 2.4;
      for (let i = 0; i < active; i++) { let y = p.getY(i) - dt * spd[i] * fall; if (y < -.5) { y = 5.5; p.setX(i, (Math.random() - .5) * 9); } p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * .6 + i) * dt * .05); } p.needsUpdate = true;
      stepAvatars(dt, t);
      composer.render();
    }
    R.setAnimationLoop(frame);
    const vis = () => R.setAnimationLoop(document.hidden ? null : frame);
    document.addEventListener('visibilitychange', vis);

    return () => {
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('devicemotion', onMotion); document.removeEventListener('touchend', anyTap); document.removeEventListener('click', anyTap);
      ro.disconnect(); R.setAnimationLoop(null);
      dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); dom.removeEventListener('pointercancel', onUp); dom.removeEventListener('pointermove', onMove);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.(); });
      pmrem.dispose(); composer.dispose(); mirror.dispose(); R.dispose(); dom.remove(); tag.remove(); dom.removeEventListener('touchstart', onTouch); api.current = null;
    };
  }, [total, finaleKey]);

  const key = mask.map(Number).join('');
  const akey = avatars ? avatars.map(a => a.id + a.face.length + a.face.slice(-24) + (a.acc || '')).join('|') : '';
  useEffect(() => { if (avatars) api.current?.setAvatars(avatars, dropId); }, [akey, dropId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.current?.setLit(mask, star); }, [key, star, total]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={className} style={{ position: 'relative', WebkitMaskImage: 'linear-gradient(180deg,transparent 0,#000 10%,#000 86%,transparent 100%)', maskImage: 'linear-gradient(180deg,transparent 0,#000 10%,#000 86%,transparent 100%)' }} />;
}
