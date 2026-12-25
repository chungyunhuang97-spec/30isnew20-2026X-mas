/**
 * 合唱修音：每個人起的調不同、個別字會走音，這裡把大家移到同一個調，再把每個音輕推到旋律上。
 * 我們知道這句該唱哪些音，所以不用猜：
 *   追音高（YIN）→ 對旋律找出每個音從幾秒到幾秒、這個人唱什麼調 → 用 PSOLA 移音高和對拍（音色不變）
 * 每個音只修「整段偏掉」的量，抖音和滑音照原樣留著。
 * 只做數字運算，不碰瀏覽器 API。
 */
export type Melody = { midi: number; beats: number }[];
export type Sung = {
  x: Float32Array; sr: number;
  /** 每 HOP 秒一格的頻率，0 是沒唱出音 */
  f0: Float32Array;
  /** 每個音的起點（秒），最後一個是收尾 */
  bounds: number[];
  /** 每個音該落在第幾拍，最後一個是收尾 */
  beats: number[];
  /** 這支錄音唱的旋律 */
  melody: Melody;
  /** 這個人的調比譜高幾個半音 */
  key: number;
  /** 每個音偏離自己那個調多少半音 */
  err: number[];
};
const HOP = .005, PRE = .04;
const midiOf = (f: number) => 69 + 12 * Math.log2(f / 440);
const median = (a: number[]) => { const s = [...a].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 一句歌的音，相鄰同音合併（聽起來分不出界線） */
export const melodyOf = (notes: readonly (readonly [string, number, number, number])[]): Melody =>
  notes.reduce<Melody>((m, [, midi, beats]) => { const p = m[m.length - 1]; if (p?.midi === midi) p.beats += beats; else m.push({ midi, beats }); return m; }, []);

/** YIN 追音高，80 到 600 Hz */
function trackPitch(x: Float32Array, sr: number): Float32Array {
  const dec = Math.max(1, Math.round(sr / 16000)), fs = sr / dec, y = new Float32Array(Math.floor(x.length / dec));
  for (let i = 0; i < y.length; i++) { let s = 0; for (let j = 0; j < dec; j++) s += x[i * dec + j]; y[i] = s / dec; }
  const win = Math.round(fs * .025), lo = Math.floor(fs / 600), hi = Math.ceil(fs / 80), n = Math.floor(x.length / sr / HOP);
  const f0 = new Float32Array(n), level = new Float32Array(n), d = new Float32Array(hi + 2);
  for (let k = 0; k < n; k++) {
    const a = Math.round(k * HOP * fs - (win + hi) / 2); if (a < 0 || a + win + hi + 1 >= y.length) continue;
    let e = 0; for (let i = 0; i < win; i++) e += y[a + i] ** 2; level[k] = Math.sqrt(e / win);
    let sum = 0; d[0] = 1;
    for (let t = 1; t <= hi + 1; t++) { let s = 0; for (let i = 0; i < win; i++) { const q = y[a + i] - y[a + i + t]; s += q * q; } sum += s; d[t] = sum ? s * t / sum : 1; }
    let t = lo; while (t <= hi && d[t] > .18) t++;
    if (t > hi) continue;
    while (t < hi && d[t + 1] < d[t]) t++;
    const p = d[t - 1], c = d[t], q = d[t + 1], den = p - 2 * c + q;
    f0[k] = fs / (t + (den > 0 ? clamp((p - q) / (2 * den), -.5, .5) : 0));
  }
  const loud = [...level].sort((p, q) => p - q)[Math.floor(n * .97)] * .1;
  return f0.map((f, k) => {
    if (!f || level[k] < loud) return 0;
    const near = Array.from(f0.subarray(Math.max(0, k - 2), k + 3)).filter(v => v > 0); // 補掉單格跳動
    return near.length < 3 ? 0 : median(near);
  });
}

/** 把錄音對到旋律上。唱得太含糊、只有講話或現場大合唱時回 null，照原聲用 */
export function analyseSinging(x: Float32Array, sr: number, songAt: number, melody: Melody, beat: number): Sung | null {
  const f0 = trackPitch(x, sr), a = Math.max(0, Math.round((songAt - .1) / HOP)), b = Math.min(f0.length, Math.round((songAt + 3.15) / HOP));
  const n = b - a, m = Array.from(f0.subarray(a, b), f => f ? midiOf(f) : NaN), N = melody.length + 2;
  if (m.filter(v => v === v).length < n * .3) return null;
  const beats = melody.reduce((p, q) => [...p, p[p.length - 1] + q.beats], [0]);
  // 滑音時光看音高分不清換到哪個字，離該唱的時間超過 0.25 秒就加成本
  const late = (i: number, s: number) => { const t = (a + i) * HOP - songAt; return Math.max(0, beats[s - 1] * beat - .25 - t, t - beats[s] * beat - .25); };
  let best = Infinity, key = 0, path: number[] = [];
  const from = new Uint8Array(n * N);
  for (let K = -20; K <= 8; K += .1) {
    let D = new Float64Array(N).fill(Infinity);
    for (let i = 0; i < n; i++) {
      const E = new Float64Array(N), v = m[i], sung = v === v;
      for (let s = 0; s < N; s++) {
        const cost = s === 0 || s === N - 1 ? (sung ? 2 : 0) : sung ? Math.min(3, Math.abs(v - melody[s - 1].midi - K)) + 4 * late(i, s) : .6 + 4 * late(i, s);
        const stay = i ? D[s] : s ? Infinity : 0, move = i && s ? D[s - 1] : Infinity;
        from[i * N + s] = move < stay ? 1 : 0; E[s] = Math.min(stay, move) + cost;
      }
      D = E;
    }
    const end = D[N - 1] < D[N - 2] ? N - 1 : N - 2;
    if (D[end] < best) { best = D[end]; key = K; path = new Array(n); for (let i = n - 1, s = end; i >= 0; i--) { path[i] = s; s -= from[i * N + s]; } }
  }
  const at = (s: number) => { const i = path.findIndex(p => p >= s); return (a + (i < 0 ? n : i)) * HOP; };
  const bounds = Array.from({ length: N - 1 }, (_, i) => at(i + 1));
  const err = melody.map((note, i) => { const v = m.slice(Math.round(bounds[i] / HOP) - a, Math.round(bounds[i + 1] / HOP) - a).filter(q => q === q); return v.length ? median(v) - note.midi - key : 0; });
  const fit = m.map((v, i) => path[i] > 0 && path[i] < N - 1 && v === v ? Math.min(3, Math.abs(v - melody[path[i] - 1].midi - key)) : NaN).filter(q => q === q);
  if (fit.length < n * .3 || fit.reduce((p, q) => p + q, 0) / fit.length > 1.1) return null;
  return { x, sr, f0, bounds, beats, melody, key, err };
}

/** 差八度不算差，挑移得比較少的那邊。往上移的聲音會尖得像老鼠（Joe 12/25），所以最多往上 4 個半音，再多就改往下移 */
const UP = 4;
const wrap = (d: number) => d - 12 * Math.ceil((d - UP) / 12);
/** 全片共用的調：讓所有人移動的總距離最小，往上移的算三倍 */
export function commonKey(sung: Sung[]) {
  let best = Infinity, key = 0;
  for (let K = -6; K < 6; K += .1) { const c = sung.reduce((p, s) => { const d = wrap(K - s.key); return p + (d > 0 ? d * 3 : -d); }, 0); if (c < best - 1e-9) { best = c; key = K; } }
  return key;
}

/** 成片時間（這句第幾秒）→ 錄音時間。每個音對到固定的拍子上，最後一個音提早 rest 秒收掉；會拉得太長或太短的點就不拉 */
export function warpOf(s: Sung, beat: number, rest: number): (t: number) => number {
  const rel = s.bounds.map(b => b - s.bounds[0]);
  let pts = rel.map((r, i) => [PRE + s.beats[i] * beat - (i === rel.length - 1 ? rest : 0), s.bounds[0] + r]);
  for (;;) {
    const bad = pts.findIndex((p, i) => i > 0 && !((p[0] - pts[i - 1][0]) / (p[1] - pts[i - 1][1]) > .6 && (p[0] - pts[i - 1][0]) / (p[1] - pts[i - 1][1]) < 2.2));
    if (bad < 0) break; pts = pts.filter((_, i) => i !== bad);
  }
  return t => {
    const i = pts.findIndex(p => p[0] > t);
    if (i === 0) return pts[0][1] - (pts[0][0] - t);
    if (i < 0) { const p = pts[pts.length - 1]; return p[1] + t - p[0]; }
    const [p, q] = [pts[i - 1], pts[i]];
    return p[1] + (t - p[0]) / (q[0] - p[0]) * (q[1] - p[1]);
  };
}

/** 週期標記：有聲段每個週期標在波峰，無聲段每 5 毫秒一個 */
function marksOf(x: Float32Array, sr: number, f0: Float32Array) {
  const y = new Float32Array(x.length); // 磨平後找波峰才穩
  let s = 0; const r = 8; for (let i = 0; i < x.length; i++) { s += x[i] - (i >= 2 * r ? x[i - 2 * r] : 0); if (i >= r) y[i - r] = s; }
  let hi = 0, lo = 0; for (const v of y) { hi = Math.max(hi, v); lo = Math.min(lo, v); }
  const sign = hi >= -lo ? 1 : -1, out: { at: number; period: number; voiced: boolean }[] = [];
  for (let i = 0; i < x.length - 1;) {
    const f = f0[Math.min(f0.length - 1, Math.round(i / sr / HOP))], last = out[out.length - 1];
    if (!f) { const p = sr * HOP; i += p; out.push({ at: Math.round(i), period: p, voiced: false }); continue; }
    const p = sr / f, c = last?.voiced ? last.at + p : i + p / 2, w = last?.voiced ? p * .2 : p / 2;
    let k = Math.max(0, Math.floor(c - w)); const end = Math.min(x.length, Math.ceil(c + w)); if (end - k < 3) break;
    for (let j = k; j < end; j++) if (sign * y[j] > sign * y[k]) k = j;
    if (last && k <= last.at) k = Math.round(last.at + p);
    out.push({ at: k, period: p, voiced: true }); i = k + p * .6;
  }
  return out;
}

/** 輸出 seconds 秒修好的聲音，第 0 秒對到開口前 0.04 秒。唱成 target 的旋律（可以跟錄音唱的那句不同，拍數要一樣） */
export function retune(s: Sung, key: number, warp: (t: number) => number, seconds: number, target: Melody, beat: number): Float32Array {
  const { x, sr, f0, bounds, melody, err } = s, base = wrap(key - s.key);
  const kern = Array.from({ length: 49 }, (_, i) => Math.exp(-(((i - 24) / 8) ** 2) / 2)), ksum = kern.reduce((p, q) => p + q);
  /** 音與音之間平滑過去 */
  const smooth = (v: number[]) => v.map((_, k) => kern.reduce((p, w, i) => p + w * v[clamp(k + i - 24, 0, v.length - 1)], 0) / ksum);
  // 移多少 = 這一刻該唱的音（看成片時間）減掉他當時唱的音（看錄音時間）。走音最多修 1.5 個半音
  const from = smooth(Array.from(f0, (_, k) => { const n = bounds.findIndex(b => b > k * HOP), i = n < 0 ? err.length - 1 : Math.max(0, n - 1); return melody[i].midi + clamp(err[i], -1.5, 1.5); }));
  const to = smooth(Array.from({ length: Math.ceil(seconds / HOP) + 1 }, (_, k) => { let left = (k * HOP - PRE) / beat; return (target.find(q => (left -= q.beats) < 0) ?? target[target.length - 1]).midi; }));
  const marks = marksOf(x, sr, f0), len = Math.round(seconds * sr), out = new Float32Array(len), wt = new Float32Array(len);
  for (let o = 0, j = 0; o < len;) {
    const ti = warp(o / sr); if (ti * sr >= x.length - 10) break;
    while (j + 1 < marks.length && Math.abs(marks[j + 1].at - ti * sr) <= Math.abs(marks[j].at - ti * sr)) j++;
    const { at, period, voiced } = marks[j], h = Math.floor(period), c = Math.floor(o);
    for (let i = -h; i <= h; i++) {
      if (c + i < 0 || c + i >= len || at + i < 0 || at + i >= x.length) continue;
      const w = .5 + .5 * Math.cos(Math.PI * i / h); out[c + i] += x[at + i] * w; wt[c + i] += w;
    }
    o += voiced ? period / 2 ** ((base + to[Math.floor(o / sr / HOP)] - from[Math.min(from.length - 1, Math.floor(ti / HOP))]) / 12) : period;
  }
  return out.map((v, i) => v / Math.max(wt[i], .35));
}

/** 把一段聲音的音量拉平。r 是看前後幾格（10ms）的平均，越小跟得越快；最多推 most 倍 */
function ride(x: Float32Array, sr: number, a: number, b: number, r: number, most: number): Float32Array {
  const hop = Math.round(sr * .01), n = Math.floor(x.length / hop);
  const pow = Float64Array.from({ length: n }, (_, k) => { let s = 0; for (let i = k * hop; i < (k + 1) * hop; i++) s += x[i] * x[i]; return s / hop; });
  /** 前後 w 格加權平均，中間最重 */
  const smooth = (v: ArrayLike<number>, w: number) => Array.from({ length: n }, (_, k) => { let s = 0, m = 0; for (let i = Math.max(0, k - w); i <= Math.min(n - 1, k + w); i++) { const q = 1 + Math.cos(Math.PI * (i - k) / (w + 1)); s += v[i] * q; m += q; } return s / m; });
  const loud = smooth(pow, r).map(Math.sqrt), floor = Math.sqrt([...pow].filter(v => v > 0).sort((p, q) => p - q)[Math.floor(n * .1)] || 1e-10);
  const ref = loud.slice(a, b).sort((p, q) => p - q)[Math.floor((b - a) * .7)];
  // 接近底噪的地方少推，餐廳的雜音才不會跟著變大
  const want = loud.map(v => clamp(ref / Math.max(v, 1e-6), .25, most) ** clamp(Math.log2(v / floor) - 1, 0, 1));
  // 大聲的字前後先降下來，才不會一開口就爆
  const w = Math.ceil(r / 2), gain = smooth(want.map((_, k) => Math.min(...want.slice(Math.max(0, k - w), k + w + 1))), w);
  return x.map((v, i) => { const p = i / hop - .5, k = clamp(Math.floor(p), 0, n - 1), q = clamp(p - k, 0, 1); return v * (gain[k] * (1 - q) + gain[Math.min(n - 1, k + 1)] * q); });
}

/** 正著、反著各濾一次的低通，聲音不會往後拖，跟原聲相減就是剩下的高音 */
function lowpass(x: Float32Array, sr: number, hz: number): Float32Array {
  const k = 1 - Math.exp(-2 * Math.PI * hz / sr), y = x.slice();
  for (let pass = 0; pass < 2; pass++) { for (let i = 1; i < y.length; i++) y[i] = y[i - 1] + k * (y[i] - y[i - 1]); for (let i = y.length - 2; i >= 0; i--) y[i] = y[i + 1] + k * (y[i] - y[i + 1]); }
  return y;
}

/**
 * 大合唱拉平音量：iPhone 收音會自動壓掉一部分聲音，同一句裡大小聲差十幾分貝，連厚薄都會變。
 * 低、中、高音分開拉平，厚薄才會一致；合起來再快速拉一次，補字中間被壓掉的小洞。音高和拍子不動。
 * from 到 to（秒）是唱歌的範圍，回傳整段一樣長的聲音，唱歌時的平均音量是 level
 */
export function evenOut(x: Float32Array, sr: number, from: number, to: number, level: number): Float32Array {
  const n = Math.floor(x.length / Math.round(sr * .01)), a = clamp(Math.floor(from * 100), 0, n - 1), b = clamp(Math.floor(to * 100), a + 1, n);
  const low = lowpass(x, sr, 1100), under = lowpass(x, sr, 3500);
  const parts = [low, under.map((v, i) => v - low[i]), x.map((v, i) => v - under[i])].map((p, i) => ride(p, sr, a, b, 8, [10, 8, 4][i]));
  let y = x.map((_, i) => parts[0][i] + parts[1][i] + parts[2][i]);
  y = ride(ride(y, sr, a, b, 6, 6), sr, a, b, 3, 4);
  let s = 0; const i0 = Math.round(from * sr), i1 = Math.min(y.length, Math.round(to * sr)); for (let i = i0; i < i1; i++) s += y[i] * y[i];
  const g = s ? level / Math.sqrt(s / (i1 - i0)) : 1;
  return y.map(v => v * g);
}
