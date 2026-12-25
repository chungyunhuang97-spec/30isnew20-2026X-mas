/**
 * 合唱的聲音處理。前三句用每個人的原音，不改音高和快慢：修音會讓聲音拖拍、變尖，像老鼠（Joe 12/25）。
 * 我們知道這句該唱哪些音，所以追音高（YIN）對到旋律上，只拿來決定每支錄音從哪一秒放起。
 * 只做數字運算，不碰瀏覽器 API。
 */
export type Melody = { midi: number; beats: number }[];
export type Sung = {
  /** 每個音的起點（秒），最後一個是收尾 */
  bounds: number[];
  /** 每個音該落在第幾拍，最後一個是收尾 */
  beats: number[];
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
  const fit = m.map((v, i) => path[i] > 0 && path[i] < N - 1 && v === v ? Math.min(3, Math.abs(v - melody[path[i] - 1].midi - key)) : NaN).filter(q => q === q);
  if (fit.length < n * .3 || fit.reduce((p, q) => p + q, 0) / fit.length > 1.1) return null;
  return { bounds, beats };
}

/** 原音從錄音的第幾秒放起，整句才最貼拍子。只挪起點，不改快慢；看每個音的中位數，單一個音抓錯不影響 */
export const startOf = (s: Sung, beat: number) => Math.max(0, median(s.bounds.slice(0, -1).map((b, i) => b - s.beats[i] * beat)) - PRE);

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
