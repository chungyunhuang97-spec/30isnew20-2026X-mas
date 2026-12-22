/**
 * 臉部修圖（底片相機用）：只在臉部遮罩（lib/faceMask.ts）裡做，範圍跟著每張臉的大小走。
 *
 * 磨皮用「頻率分離」：
 *   紋理（毛孔、細毛，約臉寬 0.6% 以下的細節）原封保留，
 *   只把中等大小的不均（泛紅、斑、凹凸，約臉寬 2%）用保邊模糊抹勻，
 *   所以皮膚變勻但不會變成塑膠臉。
 * 去痘：在皮膚上找「比周圍一圈（約臉寬 3.5%）暗或紅」的小點，換成周圍的膚色，
 *   周圍只取皮膚上的點，不會把頭髮、背景的顏色拉進來；眼睛、鼻孔、嘴唇不在遮罩裡，不會被當成痘痘。
 */

const VS = `attribute vec2 p;varying vec2 uv;void main(){vec2 t=p*.5+.5;t.y=1.-t.y;uv=t;gl_Position=vec4(p,0.,1.);}`;

const FS = `precision highp float;varying vec2 uv;
uniform sampler2D src;uniform sampler2D mask;uniform vec2 texel;uniform float smoothAmt;uniform float spotAmt;uniform float texKeep;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec3 c=texture2D(src,uv).rgb;
  vec4 m=texture2D(mask,uv);
  float skin=m.r;
  if(skin<.004){gl_FragColor=vec4(c,1.);return;}
  float fw=max(m.g*255.*4.,40.);
  float rf=max(1.,fw*.006), rm=max(2.,fw*.02), rw=max(4.,fw*.035);
  // 細紋理：一小圈的平均
  vec3 fine=c;
  for(int i=0;i<8;i++){float a=float(i)*.7853982;fine+=texture2D(src,uv+vec2(cos(a),sin(a))*texel*rf).rgb;}
  fine/=9.;
  // 中等：保邊模糊（顏色差太多的不算，臉的輪廓、鼻樑不會糊）
  vec3 sum=fine;float ws=1.;
  // 外圈：只取皮膚上的點
  vec3 wide=vec3(0.);float wn=0.;
  for(int i=0;i<16;i++){
    float a=float(i)*.3926991+.2;vec2 d=vec2(cos(a),sin(a))*texel;
    for(int k=1;k<=3;k++){
      vec2 o=uv+d*rm*(.25+.25*float(k));
      vec3 s=texture2D(src,o).rgb;float dd=distance(s,fine);
      float w=exp(-dd*dd*60.)*texture2D(mask,o).r;
      sum+=s*w;ws+=w;
    }
    vec2 o2=uv+d*rw;float mk=texture2D(mask,o2).r;
    wide+=texture2D(src,o2).rgb*mk;wn+=mk;
  }
  vec3 base=sum/ws;
  vec3 tex=c-fine;
  wide=wn>.5?wide/wn:base;
  // 痘痘、痘疤：比周圍暗或紅
  float dark=lum(wide)-lum(fine);
  float red=(fine.r-fine.g)-(wide.r-wide.g);
  float spot=smoothstep(.015,.06,dark*spotAmt)+smoothstep(.012,.05,red*spotAmt);
  // 暗太多的是頭髮、睫毛影子、陰影，不是痘痘（痘痘頂多比周圍暗兩成多）
  spot=clamp(spot,0.,1.)*(1.-smoothstep(.22,.38,dark/max(lum(wide),.05)));
  // 磨皮：中頻抹勻、紋理留著
  vec3 sm=mix(c,base+tex*texKeep,smoothAmt);
  // 去痘：換成周圍的膚色，紋理留一點
  sm=mix(sm,wide+tex*texKeep*.6,spot*.9);
  gl_FragColor=vec4(mix(c,sm,skin),1.);
}`;

export class Retoucher {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private tex: WebGLTexture[];
  private u: Record<string, WebGLUniformLocation | null> = {};
  readonly canvas: HTMLCanvasElement;

  static create(): Retoucher | null {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
      return gl ? new Retoucher(c, gl) : null;
    } catch (e) { console.warn('retouch', e); return null; }
  }

  private constructor(c: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.canvas = c; this.gl = gl;
    const sh = (type: number, s: string) => {
      const o = gl.createShader(type)!; gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader');
      return o;
    };
    // 有些手機 fragment shader 沒有 highp，就退回 mediump
    const hi = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    const fs = hi && hi.precision > 0 ? FS : FS.replace('precision highp', 'precision mediump');
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
    this.prog = p; gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['src', 'mask', 'texel', 'smoothAmt', 'spotAmt', 'texKeep']) this.u[n] = gl.getUniformLocation(p, n);
    this.tex = [0, 1].map(() => {
      const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    });
    gl.uniform1i(this.u.src, 0); gl.uniform1i(this.u.mask, 1);
  }

  /**
   * smooth 磨皮 0 到 1；spot 去痘 0 到 12（跟調整器的拉桿同一個範圍，6 左右是一般強度）；
   * texture 磨皮時保留多少毛孔紋理（0 到 1）
   */
  render(raw: HTMLCanvasElement, mask: HTMLCanvasElement, o: { smooth: number; spot: number; texture?: number }): HTMLCanvasElement {
    const gl = this.gl, c = this.canvas, W = raw.width, H = raw.height;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    gl.viewport(0, 0, W, H); gl.useProgram(this.prog);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    gl.uniform2f(this.u.texel, 1 / W, 1 / H);
    gl.uniform1f(this.u.smoothAmt, Math.max(0, Math.min(1, o.smooth)));
    gl.uniform1f(this.u.spotAmt, Math.max(0, o.spot) / 6);
    gl.uniform1f(this.u.texKeep, o.texture ?? 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return c;
  }
}
