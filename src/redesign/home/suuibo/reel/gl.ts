// 수의보 첫 화면 「릴스 · 전체본 모습」 — WebGL2 그리기.
// 전체본 r3(main_full.py frame)의 차례 그대로: 알 쌓기(더하기) → 노출(원상 13 · 띠 3.5, 위끝 0.84) → 번짐 두 단(σ 2.6 × 1.3 · σ 16 × 2.4, 화면 끝 3σ에서 줄임) → 어깨(0.62) → 바탕 위에.
// 알 하나 = 작은 가우스 점. 렌더기의 「화소에 나눠 담기 + σ 흐림」과 같은 넓이 · 같은 빛의 양.
const VS_DOT = `#version 300 es
in vec2 aPos; in vec2 aSt; in float aN;
uniform int uMode; uniform vec2 uRes; uniform vec4 uSig;
uniform vec2 uCen; uniform vec2 uRot; uniform float uS; uniform vec4 uWin; uniform float uWinF;
uniform float uSu; uniform float uCell; uniform float uXn; uniform float uY0; uniform float uCt; uniform float uHalf; uniform float uXmax; uniform float uFx; uniform float uFw;
out float vAmp; out float vInv; out float vSize;
void main() {
  bool big = aSt.y > 0.0; vec2 p; float w = 1.0;
  if (uMode == 0) {
    p = uCen + uS * vec2(uRot.x * aPos.x - uRot.y * aPos.y, uRot.y * aPos.x + uRot.x * aPos.y);
    if (uWinF > 0.0) w = clamp(min(min(p.x - uWin.x, uWin.z - p.x), min(p.y - uWin.y, uWin.w - p.y)) / uWinF, 0.0, 1.0);
  } else {
    float x = min(min(uXn, uXn - (uCt - aN + uHalf) * uCell) + aPos.x * uSu, uXmax);
    p = vec2(x, uY0 + aPos.y * uSu); w = clamp((x - uFx) / uFw, 0.0, 1.0);
  }
  float sig = big ? uSig.y : uSig.x, amp = (big ? uSig.w : uSig.z) * aSt.x * w;
  if (amp <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vAmp = 0.0; vInv = 0.0; vSize = 1.0; return; }
  vSize = 2.0 * ceil(2.6 * sig) + 1.0; gl_PointSize = vSize; vAmp = amp; vInv = 0.5 / (sig * sig);
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;
const FS_DOT = `#version 300 es
precision highp float;
in float vAmp; in float vInv; in float vSize; uniform vec2 uChan; out vec4 o;
void main() { vec2 d = (gl_PointCoord - 0.5) * vSize; float v = vAmp * exp(-dot(d, d) * vInv); o = vec4(v * uChan.x, v * uChan.y, 0.0, 1.0); }`;
const VS_QUAD = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
// 노출 + 글 둘레 판 끄기(가까이 숏의 이름 카드). 아래 두 셰이더가 함께 쓴다.
const RAW = `
uniform sampler2D uAcc; uniform vec2 uRes; uniform float uBandA; uniform vec4 uNk[10]; uniform int uNkN; uniform vec3 uNkP;   // uNkP = 넓힘(px) · 무른 폭(px) · 세기
float knock(vec2 pd, float pad, float soft) {
  float k = 0.0;
  for (int i = 0; i < 10; i++) { if (i >= uNkN) break; vec2 q = max(max(uNk[i].xy - pd, pd - uNk[i].zw), 0.0); float d = max(length(q) - pad, -soft * 2.0); k = max(k, 1.0 - smoothstep(-soft * 2.0, soft * 2.0, d)); }
  return k;
}
float rawAt(ivec2 c) {
  vec4 a = texelFetch(uAcc, clamp(c, ivec2(0), ivec2(uRes) - 1), 0);
  float v = 0.84 * (1.0 - exp(-13.0 * a.r)) + 0.84 * (1.0 - exp(-3.5 * a.g)) * uBandA;
  if (uNkN > 0 && uNkP.z > 0.0) v *= 1.0 - knock(vec2(float(c.x) + 0.5, uRes.y - float(c.y) - 0.5), uNkP.x, uNkP.y) * uNkP.z;
  return v;
}`;
const FS_HALF = `#version 300 es
precision highp float;${RAW}
out vec4 o;
void main() { ivec2 c = ivec2(gl_FragCoord.xy) * 2; o = vec4(0.25 * (rawAt(c) + rawAt(c + ivec2(1, 0)) + rawAt(c + ivec2(0, 1)) + rawAt(c + ivec2(1, 1))), 0.0, 0.0, 1.0); }`;
const FS_DOWN = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSrc; out vec4 o;
void main() { vec2 c = gl_FragCoord.xy * 4.0; float s = 0.0; for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) s += texture(uTex, (c + vec2(float(i) * 2.0 - 1.0, float(j) * 2.0 - 1.0)) / uSrc).r; o = vec4(0.25 * s, 0.0, 0.0, 1.0); }`;
const FS_BLUR = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; uniform vec2 uDir; uniform float uSigma; out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize; float s = 0.0, w = 0.0;
  for (int k = -14; k <= 14; k++) { float x = float(k), g = exp(-0.5 * x * x / (uSigma * uSigma)); s += g * texture(uTex, uv + uDir * x / uSize).r; w += g; }
  o = vec4(s / w, 0.0, 0.0, 1.0);
}`;
const FS_FINAL = `#version 300 es
precision highp float;${RAW}
uniform sampler2D uG1; uniform sampler2D uG2; uniform float uK; uniform float uFade; uniform vec3 uBg; uniform vec3 uInk; uniform vec2 uBot; uniform vec2 uKn;   // uKn = 글 둘레 번짐 줄임: 넓힘(px) · 세기
out vec4 o;
float edgeWin(vec2 p, float sigma) { float e = 2.0 * uK, d = min(min(p.x - e, uRes.x - 1.0 - e - p.x), min(p.y - e, uRes.y - 1.0 - e - p.y)); float w = clamp(d / (3.0 * sigma), 0.0, 1.0); return w * w; }
void main() {
  vec2 p = gl_FragCoord.xy, uv = p / uRes, pd = vec2(p.x, uRes.y - p.y);
  float raw = rawAt(ivec2(p));
  float glow = 1.3 * texture(uG1, uv).r * edgeWin(p, 2.6 * uK) + 2.4 * texture(uG2, uv).r * edgeWin(p, 16.0 * uK);
  if (uNkN > 0) { if (uNkP.z > 0.0) glow *= 1.0 - knock(pd, uNkP.x, uNkP.y) * uNkP.z; if (uKn.y > 0.0) glow *= 1.0 - knock(pd, uKn.x, 2.0 * uK) * uKn.y; }
  float x = raw + glow, g = x > 0.62 ? 0.84 - 0.22 * exp(-(x - 0.62) / 0.22) : x;
  g *= uFade;
  if (uBot.y > 0.0) g *= clamp((uBot.x - pd.y) / uBot.y, 0.0, 1.0);      // 휴대폰: 캡션 줄 위에서 판이 사라짐
  float n = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;      // 어두운 번짐의 띠 무늬를 막는 흩음(화소 자리로 정해짐)
  o = vec4(uBg + (uInk - uBg) * g + n / 255.0, 1.0);
}`;

export interface DotBatch { n: number; state: Uint16Array; upload(lo: number, hi: number): void; fill(lo: number, hi: number): void; free(): void; vao: WebGLVertexArrayObject }      // fill = 자리(와 소리 차례)를 lo ~ hi 알만큼 올림(나눠 올리기)
export interface RingDraw { batch: DotBatch; cx: number; cy: number; s: number; cos: number; sin: number; win: number[] | null; sig: number[]; first: number; count: number }
export interface BandDraw { batch: DotBatch; su: number; cell: number; xn: number; y0: number; ct: number; half: number; xmax: number; fx: number; fw: number; sig: number[]; first: number; count: number }
export interface FrameSpec { K: number; rings: RingDraw[]; bands: BandDraw[]; bandA: number; fade: number; nk: number[][]; nkAmt: number; nkPad: number; knAmt: number; clip: [number, number] | null }
export type ReelGL = NonNullable<ReturnType<typeof createReelGL>>;

const BG = [11 / 255, 11 / 255, 12 / 255], INK = [1, 1, 1];

/** WebGL2 그리기. 못 쓰는 기기(WebGL2 없음 · 반정밀 버퍼에 못 그림)면 null. */
export function createReelGL(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false }) as WebGL2RenderingContext | null;
  if (!ctx) return null;
  const gl: WebGL2RenderingContext = ctx;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const prog = (vs: string, fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as [number, string][]) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`suuibo reel shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aSt'); gl.bindAttribLocation(p, 2, 'aN');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`suuibo reel link: ${gl.getProgramInfoLog(p)}`);
    const u: Record<string, WebGLUniformLocation | null> = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  let P: Record<'dot' | 'half' | 'down' | 'blur' | 'final', ReturnType<typeof prog>>;
  try { P = { dot: prog(VS_DOT, FS_DOT), half: prog(VS_QUAD, FS_HALF), down: prog(VS_QUAD, FS_DOWN), blur: prog(VS_QUAD, FS_BLUR), final: prog(VS_QUAD, FS_FINAL) }; }
  catch (e) { console.warn(e); return null; }
  const quad = gl.createVertexArray()!;
  type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };
  const T: Record<string, Target> = {};
  let cw = 0, ch = 0, bytes = 0, bufBytes = 0, made = 0, freed = 0;
  function target(name: string, w: number, h: number, linear: boolean) {
    const old = T[name]; if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo); }
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    if (!tex || !fbo) { delete T[name]; return gl.isContextLost(); }
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE || gl.isContextLost();
    T[name] = { tex, fbo, w, h }; return ok;
  }
  /** 캔버스 크기(기기 px)를 맞춘다. 버퍼를 못 만들면 false. */
  function resize(w: number, h: number) {
    if (w === cw && h === ch) return true;
    cw = w; ch = h; canvas.width = w; canvas.height = h;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), ew = Math.ceil(hw / 4), eh = Math.ceil(hh / 4);
    const ok = target('acc', w, h, false) && target('h0', hw, hh, true) && target('h1', hw, hh, true) && target('e0', ew, eh, true) && target('e1', ew, eh, true);
    bytes = 8 * (w * h + 2 * hw * hh + 2 * ew * eh);
    return ok;
  }

  /** 알 묶음 하나(자리는 고정, 밝기만 프레임마다 바뀜). pos = x, y 둘씩 · nn = 띠에서 알마다 소리 차례(없으면 null). */
  // lazy = 자리만 잡고 내용은 fill()로 나눠 올린다(큰 묶음을 한 토막에 올리면 느린 기기에서 프레임이 밀린다).
  // 버퍼를 못 만들거나 메모리가 모자라면 던진다(부르는 쪽이 그 숏을 실패로 다룬다).
  function batch(pos: Float32Array, nn: Float32Array | null, lazy = false): DotBatch {
    const n = pos.length / 2, vao = gl.createVertexArray(), bp = gl.createBuffer(), bs = gl.createBuffer(), bn = nn ? gl.createBuffer() : null, lostNow = gl.isContextLost();
    const drop = () => { gl.deleteBuffer(bp); gl.deleteBuffer(bs); gl.deleteBuffer(bn); gl.deleteVertexArray(vao); };
    if (!lostNow && (!vao || !bp || !bs || (nn && !bn))) { drop(); throw new Error('suuibo reel: GL 버퍼를 못 만듦'); }
    const state = new Uint16Array(2 * n);
    if (!lostNow) while (gl.getError() !== gl.NO_ERROR) { /* 앞서 쌓인 오류 비움 */ }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, bp); if (lazy) gl.bufferData(gl.ARRAY_BUFFER, pos.byteLength, gl.STATIC_DRAW); else gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bs); gl.bufferData(gl.ARRAY_BUFFER, state.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 0, 0);
    if (bn) { gl.bindBuffer(gl.ARRAY_BUFFER, bn); if (lazy) gl.bufferData(gl.ARRAY_BUFFER, nn!.byteLength, gl.STATIC_DRAW); else gl.bufferData(gl.ARRAY_BUFFER, nn!, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0); }
    gl.bindVertexArray(null);
    if (!lostNow && gl.getError() !== gl.NO_ERROR && !gl.isContextLost()) { drop(); throw new Error('suuibo reel: GL 버퍼 할당 실패'); }
    const size = pos.byteLength + state.byteLength + (nn ? nn.byteLength : 0); bufBytes += size; made++;
    let gone = false;
    return {
      n, state, vao: vao!,
      upload(lo, hi) { if (hi <= lo || gone) return; gl.bindBuffer(gl.ARRAY_BUFFER, bs); gl.bufferSubData(gl.ARRAY_BUFFER, lo * 4, state, lo * 2, (hi - lo) * 2); },
      fill(lo, hi) {
        if (hi <= lo || gone) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferSubData(gl.ARRAY_BUFFER, lo * 8, pos, lo * 2, (hi - lo) * 2);
        if (bn) { gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferSubData(gl.ARRAY_BUFFER, lo * 4, nn!, lo, hi - lo); }
      },
      free() { if (gone) return; gone = true; drop(); bufBytes -= size; freed++; },
    };
  }

  const bindTex = (unit: number, t: Target) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); };
  function pass(pr: ReturnType<typeof prog>, dst: Target | null) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null); gl.viewport(0, 0, dst ? dst.w : cw, dst ? dst.h : ch); gl.useProgram(pr.p);
  }
  function rawUniforms(pr: ReturnType<typeof prog>, f: FrameSpec) {
    bindTex(0, T.acc); gl.uniform1i(pr.u.uAcc, 0); gl.uniform2f(pr.u.uRes, cw, ch); gl.uniform1f(pr.u.uBandA, f.bandA);
    const flat = new Float32Array(40); f.nk.slice(0, 10).forEach((r, i) => flat.set(r, 4 * i));
    gl.uniform4fv(pr.u.uNk, flat); gl.uniform1i(pr.u.uNkN, Math.min(f.nk.length, 10)); gl.uniform3f(pr.u.uNkP, f.nkPad * f.K, 7 * f.K, f.nkAmt);
  }
  function blur(src: Target, tmp: Target, sigma: number) {
    for (const [a, b, dx, dy] of [[src, tmp, 1, 0], [tmp, src, 0, 1]] as [Target, Target, number, number][]) {
      pass(P.blur, b); bindTex(0, a); gl.uniform1i(P.blur.u.uTex, 0); gl.uniform2f(P.blur.u.uSize, a.w, a.h); gl.uniform2f(P.blur.u.uDir, dx, dy); gl.uniform1f(P.blur.u.uSigma, Math.max(sigma, 0.3));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  /** 한 프레임. 좌표 · 크기는 모두 기기 px. */
  function frame(f: FrameSpec) {
    if (gl.isContextLost() || !T.acc) return;
    const d = P.dot, u = d.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.acc.fbo); gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(d.p); gl.uniform2f(u.uRes, cw, ch);
    gl.uniform1i(u.uMode, 0); gl.uniform2f(u.uChan, 1, 0); gl.vertexAttrib1f(2, 0);
    for (const r of f.rings) {
      if (r.count <= 0) continue;
      gl.uniform2f(u.uCen, r.cx, r.cy); gl.uniform2f(u.uRot, r.cos, r.sin); gl.uniform1f(u.uS, r.s); gl.uniform4f(u.uSig, r.sig[0], r.sig[1], r.sig[2], r.sig[3]);
      if (r.win) { gl.uniform4f(u.uWin, r.win[0], r.win[1], r.win[2], r.win[3]); gl.uniform1f(u.uWinF, r.win[4]); } else gl.uniform1f(u.uWinF, 0);
      gl.bindVertexArray(r.batch.vao); gl.drawArrays(gl.POINTS, r.first, r.count);
    }
    if (f.bandA > 0) {
      gl.uniform1i(u.uMode, 1); gl.uniform2f(u.uChan, 0, 1);
      for (const b of f.bands) {
        if (b.count <= 0) continue;
        gl.uniform1f(u.uSu, b.su); gl.uniform1f(u.uCell, b.cell); gl.uniform1f(u.uXn, b.xn); gl.uniform1f(u.uY0, b.y0); gl.uniform1f(u.uCt, b.ct); gl.uniform1f(u.uHalf, b.half); gl.uniform1f(u.uXmax, b.xmax);
        gl.uniform1f(u.uFx, b.fx); gl.uniform1f(u.uFw, b.fw); gl.uniform4f(u.uSig, b.sig[0], b.sig[1], b.sig[2], b.sig[3]);
        gl.bindVertexArray(b.batch.vao); gl.drawArrays(gl.POINTS, b.first, b.count);
      }
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(quad);
    pass(P.half, T.h0); rawUniforms(P.half, f); gl.drawArrays(gl.TRIANGLES, 0, 3);
    pass(P.down, T.e0); bindTex(0, T.h0); gl.uniform1i(P.down.u.uTex, 0); gl.uniform2f(P.down.u.uSrc, T.h0.w, T.h0.h); gl.drawArrays(gl.TRIANGLES, 0, 3);      // 큰 번짐은 흐리기 전 판에서
    blur(T.h0, T.h1, 2.6 * f.K / 2); blur(T.e0, T.e1, 16.0 * f.K / 8);
    pass(P.final, null); rawUniforms(P.final, f); bindTex(1, T.h0); gl.uniform1i(P.final.u.uG1, 1); bindTex(2, T.e0); gl.uniform1i(P.final.u.uG2, 2);
    gl.uniform1f(P.final.u.uK, f.K); gl.uniform1f(P.final.u.uFade, f.fade); gl.uniform3f(P.final.u.uBg, BG[0], BG[1], BG[2]); gl.uniform3f(P.final.u.uInk, INK[0], INK[1], INK[2]); gl.uniform2f(P.final.u.uKn, 6 * f.K, f.knAmt); gl.uniform2f(P.final.u.uBot, f.clip ? f.clip[0] : 0, f.clip ? f.clip[1] : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
  /** 바탕만 칠한다(자료가 아직 없을 때). */
  function blank() { if (gl.isContextLost()) return; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch); gl.clearColor(BG[0], BG[1], BG[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  function dispose() { Object.values(T).forEach(t => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  return { gl, resize, batch, frame, blank, dispose, lost: () => gl.isContextLost(), mem: () => ({ targets: bytes, buffers: bufBytes, made, freed, live: made - freed }) };
}
