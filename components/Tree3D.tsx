'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';

type Props = { total: number; lit: number; star: boolean; className?: string; finaleKey?: string };

/** 玻璃聖誕樹：可 360 度拖曳旋轉；每段影片點亮一顆燈；全亮時播一次全亮動畫；星星只有 star=true 才亮 */
export default function Tree3D({ total, lit, star, className, finaleKey = 'xmas-finale-v1' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ setLit: (n: number, star: boolean) => void } | null>(null);

  useEffect(() => {
    const el = box.current!;
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    R.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(R.domElement);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(28, 1, .1, 100);

    const env = new THREE.Scene(); env.background = new THREE.Color('#0a0506');
    const strip = (c: THREE.Color, w: number, h: number, p: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 1.5, 0); env.add(m);
    };
    strip(new THREE.Color(3.2, 2.7, 2.3), .35, 9, [-4.5, 2, 3]); strip(new THREE.Color(2.4, 1.9, 1.6), .25, 9, [4.8, 2, 1.5]);
    strip(new THREE.Color(1.2, .45, .4), 7, .4, [0, 7, -2]); strip(new THREE.Color(.9, .35, .3), 8, 3, [0, -3, -5]);
    const pmrem = new THREE.PMREMGenerator(R);
    scene.environment = pmrem.fromScene(env, .02).texture;

    const G = new THREE.Group(); scene.add(G);
    const gold = new THREE.MeshPhysicalMaterial({ color: '#caa36a', metalness: 1, roughness: .32, clearcoat: .3 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#f6e6e2', roughness: .06, metalness: 0, transparent: true, opacity: .22, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: .05, side: THREE.DoubleSide, depthWrite: false });

    function tier(r: number, h: number) {
      const pts: THREE.Vector2[] = [], N = 36;
      for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector2(.012 + r * Math.pow(t, 1.05) * (1 - .06 * Math.sin(t * Math.PI)), h * (1 - t))); }
      pts.push(new THREE.Vector2(r * 1.02, -.03), new THREE.Vector2(r * 1.0, -.06));
      const g = new THREE.LatheGeometry(pts, 160), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), edge = Math.max(0, 1 - (v.y + .07) / (h * .45)), k = 1 + .035 * Math.cos(14 * a) * edge; p.setXYZ(i, v.x * k, v.y, v.z * k); }
      g.computeVertexNormals(); return g;
    }
    ([[1.0, 1.25, .42], [.8, 1.05, 1.22], [.6, .9, 1.9], [.4, .72, 2.48]] as const).forEach(([r, h, y]) => { const m = new THREE.Mesh(tier(r, h), glass); m.position.y = y; G.add(m); });

    const core = new THREE.Mesh(new THREE.CylinderGeometry(.012, .02, 2.85, 12), gold); core.position.y = 1.78; G.add(core);
    const hp: THREE.Vector3[] = [];
    for (let i = 0; i <= 300; i++) { const t = i / 300, a = t * Math.PI * 2 * 4.2, y = .42 + t * 2.72, r = (.86 * (1 - t) + .06); hp.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    const curve = new THREE.CatmullRomCurve3(hp);
    G.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 600, .006, 6), gold));

    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .055 : .15; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const starM = new THREE.MeshPhysicalMaterial({ color: '#d8b273', metalness: 1, roughness: .28, emissive: '#F2C98A', emissiveIntensity: 0 });
    const starMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: true, bevelSize: .01, bevelThickness: .012, bevelSegments: 2 }), starM);
    starMesh.position.set(0, 3.36, -.01); G.add(starMesh);

    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    { const x = cv.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,236,205,.9)'); g.addColorStop(.3, 'rgba(242,201,138,.25)'); g.addColorStop(1, 'rgba(242,201,138,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    const halo = new THREE.CanvasTexture(cv);
    const TOTAL = Math.max(1, total);
    const bulbR = TOTAL > 24 ? .021 : .026, haloS = TOTAL > 24 ? .22 : .28;
    type Bulb = { m: THREE.MeshStandardMaterial; h: THREE.Sprite; lit: boolean; k: number; pop: number; at: number };
    const bulbs: Bulb[] = [];
    for (let i = 0; i < TOTAL; i++) {
      const at = TOTAL === 1 ? .5 : .06 + i * (.86 / (TOTAL - 1));
      const p = curve.getPoint(at);
      const m = new THREE.MeshStandardMaterial({ color: '#6b5232', metalness: .7, roughness: .35, emissive: '#F2C98A', emissiveIntensity: 0 });
      const b = new THREE.Mesh(new THREE.SphereGeometry(bulbR, 16, 10), m); b.position.copy(p); G.add(b);
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
      h.scale.setScalar(haloS); h.position.copy(p); G.add(h);
      bulbs.push({ m, h, lit: false, k: 0, pop: 0, at });
    }

    const lac = new THREE.MeshPhysicalMaterial({ color: '#0d0708', roughness: .18, clearcoat: 1, clearcoatRoughness: .08, metalness: .1 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.2, .2, 128), lac); base.position.y = .1; G.add(base);
    const vel = new THREE.MeshPhysicalMaterial({ color: '#2c0a10', roughness: .95, sheen: 1, sheenColor: new THREE.Color('#7a3a36'), sheenRoughness: .5 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, .02, 128), vel); top.position.y = .205; G.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, .006, 8, 200), gold); ring.rotation.x = Math.PI / 2; ring.position.y = .212; G.add(ring);
    {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 10, 64, 64, 64);
      g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = .001; scene.add(sh);
    }
    scene.add(new THREE.AmbientLight('#ffe8dc', .12));
    const key = new THREE.DirectionalLight('#fff0e2', 1.1); key.position.set(-3, 5, 4); scene.add(key);
    const rimL = new THREE.DirectionalLight('#ff9c84', .7); rimL.position.set(3, 2, -4); scene.add(rimL);
    const inner = new THREE.PointLight('#F2C98A', 0, 3, 2); inner.position.set(0, 1.5, 0); scene.add(inner);

    // 飄雪：粒子池 N，平常顯示 BASE 顆；晃動手機會暫時增加
    const N = 900, BASE = 300, pos = new Float32Array(N * 3), spd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 9; pos[i * 3 + 1] = Math.random() * 6 - .5; pos[i * 3 + 2] = (Math.random() - .5) * 6; spd[i] = .14 + Math.random() * .22; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setDrawRange(0, BASE);
    const flake = document.createElement('canvas'); flake.width = flake.height = 32;
    { const x = flake.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,250,244,.55)'); g.addColorStop(1, 'rgba(255,250,244,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); }
    const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#FBEFDF', size: .07, map: new THREE.CanvasTexture(flake), transparent: true, opacity: .75, depthWrite: false, sizeAttenuation: true })); scene.add(snow);
    let shake = 0, lastAcc = -1, motionAsked = false;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity; if (!a) return;
      const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      if (lastAcc >= 0) { const d = Math.abs(m - lastAcc); if (d > 2.2) shake = Math.min(1, shake + d / 28); }
      lastAcc = m;
    };
    window.addEventListener('devicemotion', onMotion);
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
    const glassCold = new THREE.Color('#f6e6e2'), glassWarm = new THREE.Color('#ffd7b0'), snowCold = new THREE.Color('#FBEFDF'), snowWarm = new THREE.Color('#F2C98A');

    let fin = -1, starOn = false, yaw = .4, pitch = .16, vy = 0, vp = 0, drag = false, lx = 0, ly = 0, idle = 0;
    const dist = 9.2, target = new THREE.Vector3(0, 1.62, 0);

    function startFinale() { bulbs.forEach(b => { b.lit = true; b.k = 0; }); fin = 0; idle = 0; vy = 0; if (navigator.vibrate) try { navigator.vibrate([30, 60, 30]); } catch { } }
    function setLit(n: number, st: boolean) {
      starOn = st;
      const was = bulbs.filter(b => b.lit).length;
      bulbs.forEach((b, i) => { const on = i < n; if (on && !b.lit && was > 0) b.pop = 1; b.lit = on; });
      if (n >= TOTAL && TOTAL > 1) {
        let seen = false; try { seen = localStorage.getItem(finaleKey) === '1'; } catch { }
        if (!seen) { try { localStorage.setItem(finaleKey, '1'); } catch { } setTimeout(startFinale, 600); }
      }
    }
    api.current = { setLit };

    const dom = R.domElement;
    dom.style.touchAction = 'none';
    const onDown = (e: PointerEvent) => { askMotion(); drag = true; lx = e.clientX; ly = e.clientY; idle = 0; dom.setPointerCapture(e.pointerId); };
    const onUp = () => { drag = false; };
    const onMove = (e: PointerEvent) => { if (!drag) return; const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; vy = -dx * .0065; vp = dy * .004; yaw += vy; pitch = Math.max(-.12, Math.min(1.05, pitch + vp)); };
    dom.addEventListener('pointerdown', onDown); dom.addEventListener('pointerup', onUp); dom.addEventListener('pointercancel', onUp); dom.addEventListener('pointermove', onMove);

    function place() { cam.position.set(target.x + dist * Math.cos(pitch) * Math.sin(yaw), target.y + dist * Math.sin(pitch), target.z + dist * Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(target); }
    function resize() { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < .8 ? 40 : 28; target.y = w / h < .8 ? 1.55 : 1.62; cam.updateProjectionMatrix(); }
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
        b.m.emissiveIntensity = b.k * 3.2 * f + pop * 3; b.h.material.opacity = Math.min(1, b.k * .75 * f + pop * .4); b.h.scale.setScalar(haloS + pop * .35);
      });
      const after = on ? Math.max(0, fin - 2.5) : 0, glowIn = Math.min(1, after / 1.2), glowOut = on && fin > 9 ? Math.max(0, 1 - (fin - 9) / 3) : 1, w = glowIn * glowOut;
      const all = bulbs.every(b => b.lit) && (!on || fin > 2.5);
      starM.emissiveIntensity = (starOn ? .9 + Math.sin(t * 1.2) * .15 : 0);
      starHalo.material.opacity = starOn ? .35 : 0; starHalo.scale.setScalar(.9 + Math.sin(t * 1.2) * .05);
      inner.intensity = bulbs.reduce((a, b) => a + b.k, 0) * (1.44 / TOTAL) + w * 1.6;
      glass.color.copy(glassCold).lerp(glassWarm, w * .6 + (all ? .15 : 0)); glass.opacity = .22 + w * .08;
      snow.material.color.copy(snowCold).lerp(snowWarm, w * .7); snow.material.opacity = .75 + w * .2;
      if (on && fin > 2.5 && fin < 12) { const a = dg.attributes.position; for (let i = 0; i < D; i++) { a.setY(i, a.getY(i) + dv[i] * dt); a.setX(i, a.getX(i) + Math.sin(t + i) * .0015); } a.needsUpdate = true; dust.material.opacity = Math.min(.8, (fin - 2.5) * .8) * Math.max(0, 1 - (fin - 9) / 3); }
      else if (!on || fin >= 12) { dust.material.opacity = 0; if (on && fin >= 12) { const a = dg.attributes.position; for (let i = 0; i < D; i++) a.setY(i, .25 + Math.random() * .4); a.needsUpdate = true; fin = -1; } }
      if (on && !drag && fin < 9) { yaw += dt * .35 * Math.min(1, fin); pitch += (.26 - pitch) * dt * .8; }
      shake = Math.max(0, shake - dt * .25);
      const active = Math.round(BASE + (N - BASE) * shake); sg.setDrawRange(0, active);
      const p = sg.attributes.position, fall = 1 + shake * 1.6;
      for (let i = 0; i < active; i++) { let y = p.getY(i) - dt * spd[i] * fall; if (y < -.5) { y = 5.5; p.setX(i, (Math.random() - .5) * 9); } p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * .6 + i) * dt * .05); } p.needsUpdate = true;
      R.render(scene, cam);
    }
    R.setAnimationLoop(frame);
    const vis = () => R.setAnimationLoop(document.hidden ? null : frame);
    document.addEventListener('visibilitychange', vis);

    return () => {
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('devicemotion', onMotion);
      ro.disconnect(); R.setAnimationLoop(null);
      dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); dom.removeEventListener('pointercancel', onUp); dom.removeEventListener('pointermove', onMove);
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.(); });
      pmrem.dispose(); R.dispose(); dom.remove(); api.current = null;
    };
  }, [total, finaleKey]);

  useEffect(() => { api.current?.setLit(lit, star); }, [lit, star, total]);

  return <div ref={box} className={className} style={{ position: 'relative' }} />;
}
