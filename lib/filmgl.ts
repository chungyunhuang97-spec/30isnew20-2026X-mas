/**
 * 錄影濾鏡：WebGL 一次做完 鏡像裁切 → 輕微磨皮 → 3D LUT 調色。
 * LUT 可以讀標準 .cube 檔（Premiere / DaVinci / CapCut 匯出的都行），沒有就用內建的暖色底片調。
 */

const VS = `attribute vec2 p;varying vec2 uv;varying vec2 sp;uniform vec2 crop;uniform vec2 off;uniform float mirror;
void main(){vec2 t=p*.5+.5;t.y=1.-t.y;if(mirror>.5)t.x=1.-t.x;uv=off+t*crop;sp=p;gl_Position=vec4(p,0.,1.);}`;

const FS = `precision mediump float;varying vec2 uv;uniform sampler2D src;uniform sampler2D lut;uniform vec2 texel;
uniform float smoothAmt;uniform float lutAmt;uniform float N;uniform float time;uniform float filmAmt;uniform float sharpAmt;uniform float grainAmt;uniform float spotAmt;uniform float skinSharp;varying vec2 sp;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 lookup(vec3 c){
  c=clamp(c,0.,1.);
  float b=c.b*(N-1.);float b0=floor(b);float b1=min(b0+1.,N-1.);float f=b-b0;
  vec2 q=vec2((c.r*(N-1.)+.5)/(N*N),(c.g*(N-1.)+.5)/N);
  vec3 a=texture2D(lut,q+vec2(b0/N,0.)).rgb;vec3 d=texture2D(lut,q+vec2(b1/N,0.)).rgb;
  return mix(a,d,f);
}
void main(){
  vec3 c=texture2D(src,uv).rgb;
  // 膚色遮罩：偏暖、中等亮度
  float Y=dot(c,vec3(.299,.587,.114));
  float skin=smoothstep(.08,.3,c.r-c.b*.6)*smoothstep(.1,.3,Y)*(1.-smoothstep(.85,1.,Y));
  // 不磨皮時（合唱成片）整段跳過，省下每個像素 48 次取樣
  if(smoothAmt>0.){
  // 兩層：近的一圈保邊，遠的一圈把痘疤、泛紅這種小色塊抹平
  vec3 sum=c;float wsum=1.;vec3 wide=vec3(0.);float wn=0.;
  for(int i=0;i<12;i++){
    float a=float(i)*0.5235988;
    for(int k=1;k<=4;k++){
      vec2 o=vec2(cos(a+float(k)*.26),sin(a+float(k)*.26))*texel*float(k)*3.4;
      vec3 s=texture2D(src,uv+o).rgb;
      float d=distance(s,c);
      float w=exp(-d*d*28.)*(1.15-float(k)*.18);
      sum+=s*w;wsum+=w;
      if(k>=3){wide+=s;wn+=1.;}
    }
  }
  vec3 sm=sum/wsum;
  wide/=wn;
  // 痘疤：比周圍暗、比周圍紅的小點，往周圍平均拉
  float Yw=dot(wide,vec3(.299,.587,.114));
  float spot=clamp((Yw-Y)*7.*spotAmt,0.,1.)+clamp(((c.r-c.g)-(wide.r-wide.g))*6.*spotAmt,0.,1.);
  vec3 cleaned=mix(sm,wide,clamp(spot,0.,1.)*.85);
  // 只在膚色上做，保留一點原本的紋理，不會變塑膠臉
  vec3 outc=mix(c,cleaned,smoothAmt*skin);
  outc+= (c-sm)*.18*skin*smoothAmt;
  c=outc;
  }
  // 銳化：把細節拉回來，避免磨皮後糊糊的
  vec3 o4=(texture2D(src,uv+vec2(texel.x*1.3,0.)).rgb+texture2D(src,uv-vec2(texel.x*1.3,0.)).rgb+texture2D(src,uv+vec2(0.,texel.y*1.3)).rgb+texture2D(src,uv-vec2(0.,texel.y*1.3)).rgb)*.25;
  vec3 orig=texture2D(src,uv).rgb;
  // skinSharp 小於 1 時，膚色上少銳化（不然磨掉的毛孔、痘疤又被銳化拉回來）
  c+=(orig-o4)*.55*sharpAmt*(1.-skin*(1.-skinSharp));
  c=mix(c,lookup(clamp(c,0.,1.)),lutAmt);
  // 底片感：細顆粒（中間調最明顯）＋輕微暗角
  float L=dot(c,vec3(.299,.587,.114));
  float g=hash(gl_FragCoord.xy+fract(time)*vec2(97.,57.))-.5;
  c+=g*.075*grainAmt*(1.-abs(L-.5)*1.2);
  float v=dot(sp,sp);
  c*=1.-.28*filmAmt*v;
  gl_FragColor=vec4(c,1.);
}`;

export type Lut = { size: number; data: Uint8Array };

/** 內建：暖色底片感。黑位微抬、紅色加一點、對比中高、亮部偏暖，膚色不過飽和 */
export function warmFilmLut(size = 25): Lut {
  const data = new Uint8Array(size * size * size * 4);
  const curve = (x: number) => { const s = x * x * (3 - 2 * x); return .035 + (x * .45 + s * .55) * .94; };
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    let R = r / (size - 1), G = g / (size - 1), B = b / (size - 1);
    const L = .299 * R + .587 * G + .114 * B;
    // 輕微降飽和後再補紅，避免臉太橘
    R = L + (R - L) * .92; G = L + (G - L) * .9; B = L + (B - L) * .85;
    R = curve(R) * 1.035 + .006; G = curve(G) * 1.0; B = curve(B) * .93 + .018;
    // 亮部暖、暗部帶一點酒紅
    const hi = Math.max(0, L - .55) / .45, lo = Math.max(0, .35 - L) / .35;
    R += hi * .025 + lo * .02; G += hi * .012; B -= hi * .03 - lo * .012;
    // 排成 寬 size*size、高 size 的長條
    const x = b * size + r, y = g, j = (y * size * size + x) * 4;
    data[j] = Math.round(Math.min(1, Math.max(0, R)) * 255);
    data[j + 1] = Math.round(Math.min(1, Math.max(0, G)) * 255);
    data[j + 2] = Math.round(Math.min(1, Math.max(0, B)) * 255);
    data[j + 3] = 255;
  }
  return { size, data };
}

/** 解析 .cube（3D LUT）。.cube 的順序是 R 最快、再 G、再 B */
export function parseCube(text: string): Lut {
  let size = 0; const vals: number[] = [];
  let dmin = [0, 0, 0], dmax = [1, 1, 1];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'LUT_3D_SIZE') { size = parseInt(parts[1], 10); continue; }
    if (parts[0] === 'DOMAIN_MIN') { dmin = parts.slice(1, 4).map(Number); continue; }
    if (parts[0] === 'DOMAIN_MAX') { dmax = parts.slice(1, 4).map(Number); continue; }
    if (/^[A-Z_]/.test(parts[0])) continue;
    if (parts.length >= 3) vals.push(+parts[0], +parts[1], +parts[2]);
  }
  if (!size || vals.length < size * size * size * 3) throw new Error('LUT 檔格式不對');
  const data = new Uint8Array(size * size * size * 4);
  let n = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const j = (g * size * size + b * size + r) * 4;
    for (let k = 0; k < 3; k++) {
      const v = (vals[n * 3 + k] - dmin[k]) / ((dmax[k] - dmin[k]) || 1);
      data[j + k] = Math.round(Math.min(1, Math.max(0, v)) * 255);
    }
    data[j + 3] = 255; n++;
  }
  return { size, data };
}

export class FilmGL {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private srcTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private lutSize = 2;
  smooth = .5;
  /** 去痘強度倍數（1 是原本） */
  spot = 1;
  /** 膚色上的銳化比例（1 跟其他地方一樣，0 膚色完全不銳化） */
  skinSharp = 1;
  film = 1;
  /** 銳化與畫面內顆粒，沒設就跟 film 一樣（錄影維持原本的效果） */
  sharp: number | null = null;
  grain: number | null = null;
  lutAmount = 1;
  get canvas() { return this.gl.canvas as HTMLCanvasElement; }

  static create(canvas: HTMLCanvasElement): FilmGL | null {
    try {
      const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
      return gl ? new FilmGL(gl) : null;
    } catch { return null; }
  }

  private constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
    this.prog = p; gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['src', 'lut', 'texel', 'smoothAmt', 'lutAmt', 'N', 'crop', 'off', 'mirror', 'time', 'filmAmt', 'sharpAmt', 'grainAmt', 'spotAmt', 'skinSharp']) this.u[n] = gl.getUniformLocation(p, n);
    const mk = () => {
      const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.srcTex = mk(); this.lutTex = mk();
    gl.uniform1i(this.u.src, 0); gl.uniform1i(this.u.lut, 1);
    this.setLut(warmFilmLut());
  }

  setLut(l: Lut) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, l.size * l.size, l.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, l.data);
    this.lutSize = l.size;
  }

  /** 畫一格。cover 裁切成畫布比例，前鏡頭鏡像 */
  render(v: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement, mirror = true) {
    const gl = this.gl, c = gl.canvas as HTMLCanvasElement;
    const vw = (v as HTMLVideoElement).videoWidth || (v as HTMLImageElement).naturalWidth || v.width;
    const vh = (v as HTMLVideoElement).videoHeight || (v as HTMLImageElement).naturalHeight || v.height;
    if (!vw || !vh) return;
    gl.viewport(0, 0, c.width, c.height);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
    const ca = c.width / c.height, va = vw / vh;
    const crop: [number, number] = va > ca ? [ca / va, 1] : [1, va / ca];
    gl.uniform2f(this.u.crop, crop[0], crop[1]);
    gl.uniform2f(this.u.off, (1 - crop[0]) / 2, (1 - crop[1]) / 2);
    gl.uniform1f(this.u.mirror, mirror ? 1 : 0);
    gl.uniform2f(this.u.texel, 1 / vw, 1 / vh);
    gl.uniform1f(this.u.smoothAmt, this.smooth);
    gl.uniform1f(this.u.spotAmt, this.spot);
    gl.uniform1f(this.u.skinSharp, this.skinSharp);
    gl.uniform1f(this.u.lutAmt, this.lutAmount);
    gl.uniform1f(this.u.N, this.lutSize);
    gl.uniform1f(this.u.time, performance.now() / 1000);
    gl.uniform1f(this.u.filmAmt, this.film);
    gl.uniform1f(this.u.sharpAmt, this.sharp ?? this.film);
    gl.uniform1f(this.u.grainAmt, this.grain ?? this.film);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
