'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadModel, MODEL_BASE } from '@/lib/wardrobe';
import { guardNaN } from '@/lib/figure';

/**
 * 後台首映夜：正在拍賣的那件禮物盒。上下漂浮，滑鼠或手指靠近時朝那個方向傾斜（3D tilt）。
 * 顏色跟前台樹下同一盒（lib/giftColor）。
 */
export default function GiftFloat3D({ color, className, style }: { color: string | null | undefined; className?: string; style?: React.CSSProperties }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setColor: (c: string) => void } | null>(null);

  useEffect(() => {
    const el = host.current; if (!el) return;
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
    R.setClearColor(0, 0);
    el.appendChild(R.domElement); R.domElement.style.cssText = 'width:100%;height:100%;display:block';
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(R);
    scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55;
    const key = new THREE.DirectionalLight(0xffe2c0, 2.4); key.position.set(2, 3, 2.5); scene.add(key);
    const rim = new THREE.DirectionalLight(0xf2c98a, 1.6); rim.position.set(-2.5, 1.5, -2); scene.add(rim);
    scene.add(new THREE.AmbientLight(0x2a2622, .8));
    const cam = new THREE.PerspectiveCamera(30, 1, .01, 100);
    const pivot = new THREE.Group(); scene.add(pivot);
    const base = -.62; // 預設斜角，看得到正面和側面

    let cur = '', alive = true;
    /** 禮物整體往上抬，最低點也離影子有一段距離（12/14：原本下沉時會壓到影子） */
    let lift = 0, amp = .045;
    const setColor = (c: string) => {
      if (!c || c === cur) return; cur = c;
      loadModel(`${MODEL_BASE.url}/gift/gift_${c}.glb`).then(src => {
        if (!alive || cur !== c) return;
        const m = src.clone(true);
        m.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh) guardNaN(me.material as THREE.Material); });
        const b = new THREE.Box3().setFromObject(m), size = b.getSize(new THREE.Vector3()), ctr = b.getCenter(new THREE.Vector3());
        m.position.sub(ctr);
        pivot.clear(); pivot.add(m);
        const d = Math.max(size.x, size.y, size.z);
        lift = d * .1; amp = d * .05;
        cam.position.set(0, d * .5, d * 2.75); cam.lookAt(0, d * .06, 0);
      }).catch(() => { });
    };
    api.current = { setColor };

    // 傾斜：目標角度跟著指標，實際角度慢慢追上
    const tgt = { x: 0, y: 0 }, now = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      const near = Math.max(Math.abs(nx), Math.abs(ny)) < 1.8; // 靠近才反應
      tgt.y = near ? Math.max(-1, Math.min(1, nx)) * .26 : 0; // 約 15 度
      tgt.x = near ? Math.max(-1, Math.min(1, ny)) * .14 : 0; // 約 8 度
    };
    const reset = () => { tgt.x = 0; tgt.y = 0; };
    window.addEventListener('pointermove', onMove);
    // 手指放開、被系統取消（滑動頁面時常發生）都要回正，不然禮物會停在傾斜的半空中
    const onUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse') reset(); };
    window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
    window.addEventListener('touchend', reset, { passive: true }); window.addEventListener('touchcancel', reset, { passive: true });
    document.addEventListener('mouseleave', reset);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0; const t0 = performance.now();
    const loop = () => {
      const t = (performance.now() - t0) / 1000;
      now.x += (tgt.x - now.x) * .08; now.y += (tgt.y - now.y) * .08;
      pivot.rotation.set(now.x, base + now.y, 0);
      pivot.position.y = lift + (reduce ? 0 : (1 - Math.cos(t * Math.PI * 2 / 5)) / 2 * amp); // 5 秒一次，只往上浮，從最低點開始，和影子同步
      R.render(scene, cam);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); window.removeEventListener('touchend', reset); window.removeEventListener('touchcancel', reset); document.removeEventListener('mouseleave', reset);
      pm.dispose(); R.dispose(); R.domElement.remove(); api.current = null;
    };
  }, []);

  useEffect(() => { if (color) api.current?.setColor(color); }, [color]);

  return (
    <div className={className} style={{ position: 'relative', ...style }}>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
      <i aria-hidden style={{ position: 'absolute', left: '27%', right: '27%', bottom: '3%', height: '7%', borderRadius: '50%', background: 'radial-gradient(closest-side,rgba(0,0,0,.6),rgba(0,0,0,0))', animation: 'giftShade 5s ease-in-out infinite' }} />
      <style>{`@keyframes giftShade{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(.82);opacity:.55}}@media (prefers-reduced-motion:reduce){[style*=giftShade]{animation:none!important}}`}</style>
    </div>
  );
}
