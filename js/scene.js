/* The 3D part of the DPVP website: players with their real skins, an arena, and two of them in a fight.
   Plain WebGL without a library. Everything here is optional, the page works without it. */
window.DP3 = (() => {
'use strict';

/* ------------------------------------------------------------ skins */

/** Our own two fighters, for everybody whose skin is not known. Drawn here, 64 x 64 like every skin. */
const TEAM = [
  { hi: '#ff8078', mid: '#e5383b', lo: '#a3161f', dk: '#5f0c15', cloth: '#2a1a22', visor: '#ffd36b' },
  { hi: '#8fd6ff', mid: '#2f97ec', lo: '#1a5fae', dk: '#0f3767', cloth: '#1a2130', visor: '#d8f6ff' }
];
const knights = [];
function knight(i) {
  if (knights[i]) return knights[i];
  const T = TEAM[i], c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = (col, x, y, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  // one face of armour: light on top, dark below, a few worn pixels
  const plate = (x, y, w, h, a = T.mid, b = T.lo, top = T.hi) => { r(a, x, y, w, h); r(top, x, y, w); r(b, x, y + h - 1, w); r(b, x + w - 1, y, 1, h); for (let n = 0; n < w * h / 9; n++) r(n % 2 ? b : top, x + (n * 5 + 2) % w, y + (n * 7 + 3) % h); };
  const steel = '#3b333f', steelHi = '#5b5160', steelLo = '#241d27';
  // helmet: sides, face, back, top, bottom
  for (const x of [0, 8, 16, 24]) plate(x, 8, 8, 8);
  plate(8, 0, 8, 8, T.mid, T.mid); r(T.lo, 16, 0, 8, 8);
  r(T.mid, 8, 8, 8, 8); r(T.hi, 8, 8, 8, 1); r(T.lo, 8, 15, 8, 1); r(steelLo, 8, 11, 8, 2); r(T.visor, 10, 11, 1, 2); r(T.visor, 13, 11, 1, 2); r(T.hi, 8, 13, 8, 1); r(T.dk, 10, 14); r(T.dk, 13, 14); r(T.dk, 11, 15, 2, 1);
  r(steelLo, 5, 11, 3, 2); r(steelLo, 16, 11, 3, 2);
  // crest on the second layer
  r(T.visor, 43, 0, 2, 8); r(T.visor, 43, 8, 2, 1); r(T.visor, 59, 8, 2, 5);
  // body
  plate(20, 20, 8, 12); plate(32, 20, 8, 12); plate(16, 20, 4, 12); plate(28, 20, 4, 12); r(T.mid, 20, 16, 8, 4); r(T.dk, 28, 16, 8, 4);
  r(T.visor, 23, 22, 2, 4); r(T.visor, 22, 23, 4, 1); r(steelLo, 16, 28, 24, 2); r(T.visor, 23, 28, 2, 2); r(T.cloth, 16, 30, 24, 2);
  // arms and legs, right and left
  const limb = (x, y, w, arm) => { for (const [X, W] of [[0, 4], [4, w], [4 + w, 4], [8 + w, w]]) { r(T.cloth, x + X, y + 4, W, 12); plate(x + X, y + 4, W, arm ? 4 : 5); r(steel, x + X, y + (arm ? 12 : 11), W, arm ? 4 : 5); r(steelHi, x + X, y + (arm ? 12 : 11), W); } r(T.hi, x + 4, y, w, 4); r(steelLo, x + 4 + w, y, w, 4); };
  limb(40, 16, 4, true); limb(32, 48, 4, true); limb(0, 16, 4); limb(16, 48, 4);
  return knights[i] = c;
}

const pics = new Map();
/** Loads a skin once. Old skins (64 x 32) get their left arm and leg here. */
function skin(url) {
  if (!url) return Promise.resolve(null);
  if (!pics.has(url)) pics.set(url, new Promise(done => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (im.naturalHeight === im.naturalWidth) return done(im);
      const k = im.naturalWidth / 64, c = document.createElement('canvas'); c.width = c.height = 64 * k;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0);
      g.drawImage(im, 0, 16 * k, 16 * k, 16 * k, 16 * k, 48 * k, 16 * k, 16 * k); g.drawImage(im, 40 * k, 16 * k, 16 * k, 16 * k, 32 * k, 48 * k, 16 * k, 16 * k);
      done(c);
    };
    im.onerror = () => done(null);
    im.src = url;
  }));
  return pics.get(url);
}

/* ------------------------------------------------------------ numbers */

const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const T = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const S = (x, y = x, z = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
const RX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const RY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const RZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
const all = (...m) => m.reduce(mul);
function eyes(e, t) {
  let z = [e[0] - t[0], e[1] - t[1], e[2] - t[2]]; const n = v => { const l = Math.hypot(...v) || 1; return v.map(i => i / l); }, x3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  z = n(z); const x = n(x3([0, 1, 0], z)), y = x3(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -d(x, e), -d(y, e), -d(z, e), 1]);
}
const lens = (fov, asp, near, far, sx = 0, sy = 0) => { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const mix = (a, b, t) => a + (b - a) * t;
const turn = (a, b, t) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

/* ------------------------------------------------------------ shapes */

// one corner: place 3, direction 3, picture 2, colour 3, glow 1
class Shape {
  constructor() { this.v = []; }
  quad(p, n, uv, c, glow = 0) { for (const i of [0, 3, 2, 0, 2, 1]) this.v.push(...p[i], ...n, uv[i][0], uv[i][1], ...c, glow); }
  /** A box. `skip` leaves out sides nobody can see, `uv` gives the picture of every side. */
  box(a, b, c, glow = 0, skip = '', uv = null) {
    const [x, y, z] = a, [X, Y, Z] = b, w = X - x, h = Y - y, d = Z - z;
    const sides = [['f', [[x, Y, Z], [X, Y, Z], [X, y, Z], [x, y, Z]], [0, 0, 1], w, h], ['k', [[X, Y, z], [x, Y, z], [x, y, z], [X, y, z]], [0, 0, -1], w, h], ['r', [[x, Y, z], [x, Y, Z], [x, y, Z], [x, y, z]], [-1, 0, 0], d, h], ['l', [[X, Y, Z], [X, Y, z], [X, y, z], [X, y, Z]], [1, 0, 0], d, h], ['t', [[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], [0, 1, 0], w, d], ['b', [[x, y, Z], [X, y, Z], [X, y, z], [x, y, z]], [0, -1, 0], w, d]];
    for (const [k, p, n, W, H] of sides) if (!skip.includes(k)) { const u = uv ? uv[k] : [0, 0, W, H]; this.quad(p, n, [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]], c, glow); }
    return this;
  }
}
/** Many cubes of the same size. Sides between two of them are left out. */
function cubes(shape, map, size = 1, at = [0, 0, 0]) {
  for (const [k, [c, glow]] of map) {
    const [x, y, z] = k.split(',').map(Number), has = (a, b, d) => map.has(`${x + a},${y + b},${z + d}`);
    const skip = (has(0, 0, 1) ? 'f' : '') + (has(0, 0, -1) ? 'k' : '') + (has(-1, 0, 0) ? 'r' : '') + (has(1, 0, 0) ? 'l' : '') + (has(0, 1, 0) ? 't' : '') + (has(0, -1, 0) ? 'b' : '');
    if (skip.length < 6) shape.box([at[0] + x * size, at[1] + y * size, at[2] + z * size], [at[0] + (x + 1) * size, at[1] + (y + 1) * size, at[2] + (z + 1) * size], c, glow, skip, { f: [0, 0, 1, 1], k: [0, 0, 1, 1], r: [0, 0, 1, 1], l: [0, 0, 1, 1], t: [0, 0, 1, 1], b: [0, 0, 1, 1] });
  }
  return shape;
}

const PX = .94 / 16;
/** The six parts of a player. Every part is built around the point it turns at. */
function body(slim) {
  const o = {}, part = (name, at, a, b, u, v, U, V, puff) => {
    const [w, h, d] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const uv = (x, y) => ({ r: [x, y + d, x + d, y + d + h], f: [x + d, y + d, x + d + w, y + d + h], l: [x + d + w, y + d, x + 2 * d + w, y + d + h], k: [x + 2 * d + w, y + d, x + 2 * d + 2 * w, y + d + h], t: [x + d, y, x + d + w, y + d], b: [x + d + w, y, x + d + 2 * w, y + d] });
    const s64 = q => Object.fromEntries(Object.entries(q).map(([k, r]) => [k, r.map(n => n / 64)])), s = new Shape(), W = [1, 1, 1];
    s.box(a.map(n => n * PX), b.map(n => n * PX), W, 0, '', s64(uv(u, v)));
    s.box(a.map(n => (n - puff) * PX), b.map(n => (n + puff) * PX), W, 0, '', s64(uv(U, V)));
    o[name] = { at: at.map(n => n * PX), shape: s };
  };
  part('head', [0, 24, 0], [-4, 0, -4], [4, 8, 4], 0, 0, 32, 0, .5);
  part('body', [0, 24, 0], [-4, -12, -2], [4, 0, 2], 16, 16, 16, 32, .25);
  part('ra', [-5, 22, 0], slim ? [-2, -10, -2] : [-3, -10, -2], [1, 2, 2], 40, 16, 40, 32, .25);
  part('la', [5, 22, 0], [-1, -10, -2], slim ? [2, 2, 2] : [3, 2, 2], 32, 48, 48, 48, .25);
  part('rl', [-2, 12, 0], [-2, -12, -2], [2, 0, 2], 0, 16, 0, 32, .24);
  part('ll', [2, 12, 0], [-2, -12, -2], [2, 0, 2], 16, 48, 0, 48, .25);
  return o;
}
/** A sword made of small cubes, in the colours of one side. */
function blade(i) {
  const c = i ? { a: '#e0f6ff', b: '#6cc7ff', d: '#2272c4' } : { a: '#ffd9d4', b: '#ff6a63', d: '#b81f29' }, m = new Map(), put = (x, y, h, g = 0) => m.set(`0,${y},${x}`, [rgb(h), g]);
  for (let n = 5; n < 14; n++) { put(n, n, c.b, .35); put(n + 1, n, c.d, .2); put(n, n + 1, c.a, .5); }
  put(14, 14, c.a, .5);
  for (const [x, y] of [[2, 7], [3, 6], [4, 5], [5, 4], [6, 3], [7, 2], [3, 7], [7, 3]]) put(x, y, (x + y) % 2 ? '#ffc94d' : '#d9922a', .15);
  for (const [x, y] of [[4, 4], [3, 3], [2, 2]]) put(x, y, x % 2 ? '#7a4033' : '#542a26');
  for (const [x, y] of [[1, 1], [0, 1], [1, 0], [0, 0]]) put(x, y, '#ffc94d', .15);
  return cubes(new Shape(), m, 1.02 * PX, [-.5 * PX, -3 * PX, -3 * PX]);
}

/** The arena: a round floor, one half red, one half blue, on an island, with the V of the logo behind it. */
function arena(small) {
  const s = new Shape(), R = dice(41), m = new Map(), put = (x, y, z, c, g = 0) => m.set(`${x},${y},${z}`, [rgb(c), g]);
  const pick = (...l) => l[Math.floor(R() * l.length)];
  for (let x = -11; x <= 11; x++) for (let z = -11; z <= 11; z++) {
    const r = Math.hypot(x, z); if (r > 10.4) continue;
    const L = x < 0, mid = x === 0;
    let c = mid ? '#4b4050' : L ? pick('#5a2830', '#542530', '#60303a') : pick('#26415f', '#223a58', '#2b4a69'), g = 0;
    if (r > 9.2) c = pick('#39303d', '#332a37', '#40364a');
    else if (Math.abs(r - 6) < .5) { c = mid ? '#b98a35' : L ? '#96262f' : '#2668a6'; g = .3; }
    else if (r < 1.6) c = mid ? '#8a6a33' : L ? '#7a2a33' : '#2b557f';
    put(x, -1, z, c, g);
    // the island below
    for (let y = -2; y > -8; y--) if (r < 10.8 + y * 1.25 + (R() - .5) * 1.6) put(x, y, z, pick('#2f2732', '#2a222d', '#352b39'));
  }
  // battlements at the back and the sides
  for (let a = 0; a < 40; a++) { const t = a / 40 * Math.PI * 2, x = Math.round(Math.cos(t) * 10), z = Math.round(Math.sin(t) * 10); if (z < 3 && a % 2) put(x, 0, z, pick('#4a3f50', '#443949')); }
  // four pillars with a light on top
  for (const [x, z, h] of [[-8, -5, 5], [8, -5, 5], [-10, 1, 3], [10, 1, 3]]) { for (let y = 0; y < h; y++) put(x, y, z, y === h - 1 ? '#5b4f61' : pick('#443949', '#3d3342')); }
  cubes(s, m);
  if (!small) {
    // far islands
    for (const [X, Y, Z, n] of [[-24, 2, -26, 4], [25, 5, -30, 5], [-13, 9, -38, 3], [15, -7, -24, 3], [-31, -9, -34, 5]]) { const q = new Map(); for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) for (let y = 0; y > -n; y--) if (Math.hypot(x, z) < n + y * .9 + R() * .6) q.set(`${x},${y},${z}`, [rgb(y ? pick('#2f2732', '#352b39') : X < 0 ? pick('#5a2830', '#6a2c36') : pick('#26415f', '#2b4a69')), 0]); cubes(s, q, 1, [X, Y, Z]); }
    const A = window.DPART;
    if (A) { const q = new Map(), H = A.rows.length, W = A.rows[0].length, col = A.pal.map(rgb); A.rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') for (let d = 0; d < 3; d++) q.set(`${x},${H - 1 - y},${d}`, [col[ch.charCodeAt(0) - 97], .3]); })); cubes(s, q, .46, [-W * .23, -7.5, -46]); }
  }
  return s;
}
const STAND = [['#ffc94d', '#d9922a', 1.7], ['#d5dce5', '#97a1ae', 1.15], ['#d98f56', '#9c5a2c', .75]];
function stands() {
  const s = new Shape();
  STAND.forEach(([a, b, h], i) => { const x = [0, -1.75, 1.75][i]; s.box([x - .8, 0, -.7], [x + .8, h, .7], rgb(a), .12, 'b'); s.box([x - .84, h, -.74], [x + .84, h + .1, .74], rgb(a), .3); s.box([x - .84, 0, -.74], [x + .84, .12, .74], rgb(b), .05, 'b'); });
  return s;
}
const tile = () => new Shape().box([-.8, -.35, -.8], [.8, 0, .8], rgb('#4a3f50'), .05).box([-.86, -.12, -.86], [.86, -.02, .86], rgb('#e5383b'), .3);

/* ------------------------------------------------------------ the stage */

const VS = `attribute vec3 p,n;attribute vec2 u;attribute vec4 c;uniform mat4 V,M;varying vec3 N,W;varying vec2 U;varying vec4 C;void main(){vec4 w=M*vec4(p,1.);W=w.xyz;N=mat3(M)*n;U=u;C=c;gl_Position=V*w;}`;
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D T;uniform float K,H,B;uniform vec3 E;uniform vec2 F;varying vec3 N,W;varying vec2 U;varying vec4 C;
void main(){
  vec3 n=normalize(N),b=C.rgb;
  if(K>1.5){vec2 g=floor(U*14.)+.5-7.;float a=length(g)<6.6?.38:0.;gl_FragColor=vec4(0.,0.,0.,a*B);return;}
  if(K>.5){vec4 t=texture2D(T,U);if(t.a<.5)discard;b=t.rgb;}
  else{vec2 g=floor(fract(U)*16.);vec3 id=floor(W-n*.02);float h=fract(sin(dot(vec3(g,dot(id,vec3(1.,7.,13.))),vec3(12.9898,78.233,37.719)))*43758.5453);
    b*=1.+(h-.5)*(B>.5?.13:.06);if(B>.5){if(g.x<.5||g.y>14.5)b*=.8;else if(g.y<.5||g.x>14.5)b*=1.12;}}
  vec3 l=vec3(.5,.45,.53)+vec3(1.,.94,.9)*.62*max(0.,dot(n,normalize(vec3(.2,.75,.6))))+vec3(1.,.25,.2)*.5*max(0.,-n.x)+vec3(.2,.55,1.)*.5*max(0.,n.x);
  l+=vec3(.5,.06,.05)*smoothstep(1.,12.,-W.x)*.5+vec3(.05,.2,.5)*smoothstep(1.,12.,W.x)*.5;
  vec3 o=b*mix(l,vec3(1.2),C.a);
  o=mix(o,vec3(1.,.18,.16),H);
  float a=1.-smoothstep(F.x,F.y,distance(E,W));
  gl_FragColor=vec4(o*a,a);
}`;
const PV = `attribute vec4 p;attribute vec4 c;uniform mat4 V;uniform float Z;varying vec4 C;void main(){gl_Position=V*vec4(p.xyz,1.);gl_PointSize=max(1.,p.w*Z/gl_Position.w);C=c;}`;
const PF = `precision mediump float;varying vec4 C;void main(){gl_FragColor=vec4(C.rgb*C.a,C.a);}`;

const calm = matchMedia('(prefers-reduced-motion:reduce)');
let bodies;

class Stage {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('no WebGL');
    this.canvas = canvas; this.time = 0; this.dead = false; this.tex = new Map(); this.points = [];
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link'); const o = { p, u: {}, a: {} }; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; o.u[n] = gl.getUniformLocation(p, n); } for (let i = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i--;) { const n = gl.getActiveAttrib(p, i).name; o.a[n] = gl.getAttribLocation(p, n); } return o; };
    this.main = prog(VS, FS); this.dots = prog(PV, PF); this.dotBuf = gl.createBuffer();
    bodies ||= [body(false), body(true)];
    this.parts = bodies.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, { at: v.at, buf: this.load(v.shape) }])));
    this.swords = [this.load(blade(0)), this.load(blade(1))];
    this.shade = this.load({ v: (() => { const s = new Shape(); s.quad([[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 0]); return s.v; })() });
    this.home = [this.picture(knight(0)), this.picture(knight(1))];
    this.seen = true;
    this.io = new IntersectionObserver(e => { this.seen = e[e.length - 1].isIntersecting; this.wake(); }); this.io.observe(canvas);
    this.ro = new ResizeObserver(() => { this.size(); this.once(); }); this.ro.observe(canvas);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.dead = true; canvas.classList.add('off'); });
    this.loop = this.loop.bind(this); this.size();
  }
  load(shape) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shape.v), gl.STATIC_DRAW); return { b, n: shape.v.length / 12 }; }
  picture(src) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  /** Puts a skin on an actor. Until it is here (or when it does not come) the knight of that side stands in. */
  dress(actor, look, side) {
    const url = look?.url || ''; actor.side = side; actor.slim = false; actor.tex = this.home[side]; actor.url = url;
    if (!url) return;
    skin(url).then(im => { if (!im || this.dead || actor.url !== url) return; try { if (!this.tex.has(url)) this.tex.set(url, this.picture(im)); actor.tex = this.tex.get(url); actor.slim = !!look.slim; this.once(); } catch { /* the knight stays */ } });
  }
  size() { const c = this.canvas, r = Math.min(devicePixelRatio || 1, 1.75), w = Math.max(1, Math.round(c.clientWidth * r)), h = Math.max(1, Math.round(c.clientHeight * r)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } this.asp = w / h; }
  see(proj, eye, at, fog = [60, 90]) { const gl = this.gl, m = this.main; this.eye = eye; this.V = mul(proj, eyes(eye, at)); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.useProgram(m.p); gl.uniformMatrix4fv(m.u.V, false, this.V); gl.uniform3fv(m.u.E, eye); gl.uniform2fv(m.u.F, fog); gl.uniform1f(m.u.H, 0); }
  /** kind: 0 blocks, 1 skin, 2 shadow */
  draw(o, M, kind = 0, extra = 1) { const gl = this.gl, m = this.main; gl.bindBuffer(gl.ARRAY_BUFFER, o.b); let at = 0; for (const [n, k] of [['p', 3], ['n', 3], ['u', 2], ['c', 4]]) { gl.enableVertexAttribArray(m.a[n]); gl.vertexAttribPointer(m.a[n], k, gl.FLOAT, false, 48, at); at += k * 4; } gl.uniform1f(m.u.K, kind); gl.uniform1f(m.u.B, extra); gl.uniformMatrix4fv(m.u.M, false, M); gl.drawArrays(gl.TRIANGLES, 0, o.n); }
  shadow(x, y, z, k = 1) { const gl = this.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); this.draw(this.shade, all(T(x, y + .015, z), S(1.05)), 2, k); gl.depthMask(true); gl.disable(gl.BLEND); }
  /** One player. pose: yaw, head (yaw, pitch), step (phase, amount), hit 0..1, hurt 0..1 */
  actor(a, x, y, z, o = {}) {
    const gl = this.gl, m = this.main, P = this.parts[a.slim ? 1 : 0], t = this.time, h = o.hit || 0, amt = o.amt || 0, ph = o.step || 0;
    gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1f(m.u.H, (o.hurt || 0) * .55);
    const twist = h ? Math.sin(Math.sqrt(h) * Math.PI * 2) * .3 : 0, f = 1 - Math.pow(1 - h, 4);
    const base = all(T(x, y, z), RY(o.yaw || 0)), sway = Math.sin(t * 1.7 + (a.side || 0) * 2) * .035, up = all(base, RY(twist));
    const put = (k, r, from = up) => { const p = P[k]; const M = all(from, T(...p.at), r); this.draw(p.buf, M, 1); return M; };
    put('body', T(0, 0, 0));
    put('head', all(RY((o.look || 0) - twist), RX(o.pitch || 0)), base);
    const arm = o.arm ? all(RZ(-.12), RX(o.arm)) : all(RZ(-.06 - sway - Math.sin(h * Math.PI) * .35), RY(twist * 1.2 - (h ? Math.sin(h * Math.PI) * .5 : 0)), RX(Math.cos(ph) * amt * .5 - .32 - (h ? Math.sin(f * Math.PI) * 1.35 + Math.sin(h * Math.PI) * .5 : 0)));
    const hand = put('ra', arm); put('la', all(RZ(.06 + sway), RX(o.cheer ? -2.7 + Math.sin(t * 5) * .18 : -Math.cos(ph) * amt + twist * .6)));
    put('rl', RX(-Math.cos(ph) * amt * 1.25), base); put('ll', RX(Math.cos(ph) * amt * 1.25), base);
    if (o.sword !== false) this.draw(this.swords[a.side || 0], all(hand, T(-1 * PX, -9 * PX, .6 * PX), RX(.18), S(1.12)), 0, 0);
    gl.uniform1f(m.u.H, 0);
  }
  spark(p) { if (this.points.length < 260) this.points.push(p); }
  specks(dt) {
    const gl = this.gl, d = this.dots, keep = [], out = [];
    for (const p of this.points) { p.t += dt; if (p.t > p.life) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= p.g * dt; keep.push(p); const a = Math.min(1, p.t * 6, (p.life - p.t) / p.life * 2); out.push(p.x, p.y, p.z, p.s, p.c[0], p.c[1], p.c[2], a); }
    this.points = keep; if (!out.length) return;
    gl.useProgram(d.p); gl.uniformMatrix4fv(d.u.V, false, this.V); gl.uniform1f(d.u.Z, this.canvas.height); gl.bindBuffer(gl.ARRAY_BUFFER, this.dotBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
    for (let i = 0; i < 8; i++) if (i !== d.a.p && i !== d.a.c) gl.disableVertexAttribArray(i);
    gl.enableVertexAttribArray(d.a.p); gl.vertexAttribPointer(d.a.p, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(d.a.c); gl.vertexAttribPointer(d.a.c, 4, gl.FLOAT, false, 32, 16);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.POINTS, 0, out.length / 8); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  /** Where a place of the scene is on the page, in pixels of the canvas box. */
  spot(x, y, z) { const V = this.V, w = V[3] * x + V[7] * y + V[11] * z + V[15]; return [(1 + (V[0] * x + V[4] * y + V[8] * z + V[12]) / w) / 2 * this.canvas.clientWidth, (1 - (V[1] * x + V[5] * y + V[9] * z + V[13]) / w) / 2 * this.canvas.clientHeight]; }
  /** Two name tags over two heads: inside the picture, and never on top of each other. */
  labels(els, at, dt) {
    if (!els[0] || !els[1]) return at.forEach((p, i) => this.label(els[i], ...p));
    const W = this.canvas.clientWidth, q = at.map(p => this.spot(...p)), w = els.map(e => e.offsetWidth / 2 + 4), h = els[0].offsetHeight + 4;
    q.forEach((p, i) => { p[0] = Math.min(W - w[i], Math.max(w[i], p[0])); p[1] = Math.max(h, p[1]); });
    const near = Math.abs(q[0][0] - q[1][0]) < w[0] + w[1], up = q[0][1] <= q[1][1] ? 0 : 1; this.high ??= up;
    if (!near && !(this.lift > .5)) this.high = up;
    const hi = q[this.high], lo = q[1 - this.high]; this.lift = (this.lift || 0) + ((near ? Math.max(0, h - (lo[1] - hi[1])) : 0) - (this.lift || 0)) * Math.min(1, dt * 10);
    hi[1] = Math.max(h, hi[1] - this.lift); if (near && lo[1] < hi[1] + h) lo[1] = hi[1] + h;
    els.forEach((e, i) => { e.style.transform = `translate(${q[i][0].toFixed(1)}px,${q[i][1].toFixed(1)}px) translate(-50%,-100%)`; });
  }
  label(el, x, y, z) { if (!el) return; const [a, b] = this.spot(x, y, z); el.style.transform = `translate(${a.toFixed(1)}px,${b.toFixed(1)}px) translate(-50%,-100%)`; }
  wake() { if (this.dead || this.going || !this.seen || document.hidden) return; if (calm.matches && this.shown) return; this.going = true; this.last = 0; requestAnimationFrame(this.loop); }
  /** One picture right now, also while nothing moves. */
  once() { if (!this.going && !this.dead && this.shown) this.frame(0); }
  loop(now) {
    if (this.dead || !this.seen || document.hidden) { this.going = false; return; }
    const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : 0; this.last = now; this.time += dt;
    this.frame(dt); this.shown = true; this.canvas.classList.add('on');
    if (calm.matches) { this.going = false; return; }
    requestAnimationFrame(this.loop);
  }
  end() { this.dead = true; this.io.disconnect(); this.ro.disconnect(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) open.forEach(s => s.wake()); });
const open = new Set();
/** Starts a scene, or gives back nothing when this browser can not do it. */
function start(canvas, make) { try { const s = new Stage(canvas); make(s); open.add(s); s.stop = () => { open.delete(s); s.end(); }; s.wake(); return s; } catch (e) { console.info('3D is off:', e.message); canvas.classList.add('off'); return null; } }

/* ------------------------------------------------------------ two players in a fight */

const TICK = .05;
/** The movement of the game itself: 20 steps a second, the same pull down, the same push of a hit. */
class Fight {
  constructor(seed = 5) {
    this.R = dice(seed); this.f = [-1, 1].map((s, i) => ({ i, x: s * 2.4, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: -s * Math.PI / 2, side: 1, hurt: 0, hit: 0, cool: 0, step: 0, amt: 0, p: {} }));
    this.turn = 0; this.left = 1; this.wait = 26; this.rush = false; this.events = []; this.keep();
  }
  keep() { for (const a of this.f) a.p = { x: a.x, y: a.y, z: a.z, yaw: a.yaw, step: a.step, amt: a.amt, hit: a.hit, hurt: a.hurt }; }
  tick() {
    this.keep(); const R = this.R;
    if (!this.rush && --this.wait <= 0) { this.rush = true; this.left = R() < .45 ? 1 : R() < .7 ? 2 : 3; this.long = 0; }
    if (this.rush && ++this.long > 70) { this.rush = false; this.wait = 12; }
    for (const a of this.f) {
      const b = this.f[1 - a.i], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d, on = a.y <= 0, mine = this.rush && this.turn === a.i;
      a.yaw = turn(a.yaw, Math.atan2(dx, dz), .5);
      if (R() < .025) a.side *= -1;
      let fw = mine ? 1 : d > 4.4 ? .8 : d < 3 ? -.75 : 0, st = a.side * (mine ? .25 : .6);
      if (a.hurt > 5) { fw = 0; st = 0; }
      // nobody walks off the floor, and the fight stays wide for whoever watches
      const pull = Math.max(0, Math.hypot(a.x, a.z * 1.6) - 2.6) * .02;
      const sp = on ? .118 : .026; a.vx += (nx * fw - nz * st) * sp - a.x * pull; a.vz += (nz * fw + nx * st) * sp - a.z * (pull + .012);
      if (mine && on && d < 4.1 && d > 2.6 && R() < .5) { a.vy = .42; a.vx += nx * .16; a.vz += nz * .16; }
      if (a.hit) { a.hit += 1 / 6; if (a.hit >= 1) a.hit = 0; }
      if (a.cool) a.cool--;
      if (a.hurt) a.hurt--;
      if (mine && d < 2.55 && !a.cool && b.hurt < 2) {
        const crit = a.y > .05 && a.vy < 0; a.hit = .001; a.cool = 11; b.hurt = 10;
        b.vx = b.vx / 2 + nx * .62; b.vz = b.vz / 2 + nz * .62; b.vy = Math.min(.4, b.vy / 2 + .4); a.vx *= .6; a.vz *= .6;
        this.events.push({ crit, x: b.x, y: b.y + 1.1, z: b.z, by: a.i, nx, nz });
        if (--this.left <= 0) { this.rush = false; this.turn = R() < .72 ? 1 - a.i : a.i; this.wait = 14 + Math.floor(R() * 26); }
      }
      a.x += a.vx; a.y += a.vy; a.z += a.vz;
      a.vy = (a.vy - .08) * .98; if (a.y <= 0) { a.y = 0; if (a.vy < 0) a.vy = 0; }
      const drag = on ? .546 : .91; a.vx *= drag; a.vz *= drag;
      const v = Math.hypot(a.x - a.p.x, a.z - a.p.z); a.amt = mix(a.amt, Math.min(1, v * 4.2), .4); a.step += Math.min(1, v * 4) * .66;
    }
  }
}

/** The big picture of the home page and of a comparison: two players fight in the arena. */
function duel(canvas, { tags = [], shift = () => [0, 0], far = 11.6, seed, small } = {}) {
  return start(canvas, s => {
    const world = s.load(arena(small)), gem = [s.load(new Shape().box([-.32, -.32, -.32], [.32, .32, .32], rgb('#ff5a55'), .9)), s.load(new Shape().box([-.32, -.32, -.32], [.32, .32, .32], rgb('#59b9ff'), .9))];
    const who = [{}, {}], fight = new Fight(seed); let rest = 0, mx = 0, cam = 0;
    s.dress(who[0], null, 0); s.dress(who[1], null, 1);
    s.set = (a, b) => { const k = JSON.stringify([a, b]); if (k === s.key) return; s.key = k; s.dress(who[0], a, 0); s.dress(who[1], b, 1); };
    for (let i = 0; i < 60; i++) fight.tick(); fight.events = [];
    const move = e => { mx = (e.clientX / innerWidth - .5) * 2; }; addEventListener('pointermove', move, { passive: true });
    const stop = s.end.bind(s); s.end = () => { removeEventListener('pointermove', move); stop(); };
    const E = dice(9);
    s.frame = dt => {
      rest += dt; while (rest >= TICK) { rest -= TICK; fight.tick(); }
      const k = rest / TICK, t = s.time, [sx, sy] = shift(s.asp), wide = Math.max(1, 1.5 / s.asp); cam += (mx - cam) * Math.min(1, dt * 3);
      const a = Math.sin(t * .11) * .14 + cam * .1, D = far * wide;
      s.see(lens(.62, s.asp, .5, 120, sx, sy), [Math.sin(a) * D, 2.1 + D * .1, Math.cos(a) * D], [0, 1.5, 0], [D + 26, D + 62]);
      s.draw(world, T(0, 0, 0));
      for (const [i, x, y, z] of [[0, -7.5, 5.9, -4.5], [1, 8.5, 5.9, -4.5], [0, -9.5, 3.9, 1.5], [1, 10.5, 3.9, 1.5]]) s.draw(gem[i], all(T(x, y + Math.sin(t * 1.6 + x) * .12, z), RY(t * .9 + x), RX(.62), RZ(.78)), 0, 0);
      const at = fight.f.map(f => ({ x: mix(f.p.x, f.x, k), y: mix(f.p.y, f.y, k), z: mix(f.p.z, f.z, k), yaw: turn(f.p.yaw, f.yaw, k), step: mix(f.p.step, f.step, k), amt: mix(f.p.amt, f.amt, k), hit: f.hit ? mix(f.p.hit, f.hit, k) : 0, hurt: Math.max(0, mix(f.p.hurt, f.hurt, k)) / 10 }));
      at.forEach(p => s.shadow(p.x, 0, p.z, Math.max(.3, 1 - p.y * .7)));
      at.forEach((p, i) => { s.actor(who[i], p.x, p.y, p.z, { ...p, pitch: .06 }); });
      s.labels(tags, at.map(p => [p.x, p.y + 2.18, p.z]), dt);
      for (const e of fight.events.splice(0)) for (let i = 0; i < (e.crit ? 16 : 7); i++) s.spark({ x: e.x, y: e.y + (E() - .5) * .7, z: e.z, vx: e.nx * 2 + (E() - .5) * 5, vy: 1 + E() * 3, vz: e.nz * 2 + (E() - .5) * 5, g: 7, t: 0, life: .35 + E() * .4, s: .1 + E() * .07, c: rgb(e.crit ? (i % 3 ? '#ffd76b' : '#ffffff') : e.by ? '#8fd6ff' : '#ff8078') });
      if (E() < dt * 9) { const x = (E() - .5) * 26; s.spark({ x, y: -3 + E() * 2, z: -10 + E() * 16, vx: (E() - .5) * .4, vy: .7 + E() * .8, vz: 0, g: -.05, t: 0, life: 5 + E() * 4, s: .05 + E() * .05, c: rgb(x < 0 ? '#ff7a5c' : '#6cc7ff') }); }
      s.specks(dt);
    };
  });
}

/** Places one to three. */
function podium(canvas, { tags = [] } = {}) {
  return start(canvas, s => {
    const world = s.load(stands()), who = [{}, {}, {}], E = dice(3); [0, 1, 0].forEach((k, i) => s.dress(who[i], null, k));
    s.set = l => { const k = JSON.stringify(l); if (k === s.key) return; s.key = k; l.forEach((x, i) => s.dress(who[i], x, i === 1 ? 1 : 0)); };
    s.frame = dt => {
      const D = 11.2 * Math.max(1, 1.12 / s.asp); s.see(lens(.5, s.asp, .5, 60), [0, 2.5, D], [0, 1.92, 0]);
      s.draw(world, T(0, 0, 0), 0, 0);
      [0, -1.75, 1.75].forEach((x, i) => {
        const y = STAND[i][2] + .1, t = s.time + i * 1.3; s.shadow(x, y, 0);
        s.actor(who[i], x, y, 0, { yaw: [0, .32, -.32][i] + Math.sin(t * .5) * .08, look: Math.sin(t * .7) * .18, pitch: .03, arm: i ? 0 : -2.55 + Math.sin(t * 1.5) * .06, cheer: i === 0 && t % 7 < 2.2 });
        s.label(tags[i], x, y + 2.14, 0);
      });
      if (E() < dt * 5) s.spark({ x: (E() - .5) * 1.4, y: 2 + E(), z: (E() - .5), vx: (E() - .5) * .4, vy: .5 + E() * .6, vz: 0, g: 0, t: 0, life: 1.6, s: .06, c: rgb('#ffd76b') });
      s.specks(dt);
    };
  });
}

/** One player to look at from every side: drag to turn. */
function viewer(canvas) {
  return start(canvas, s => {
    const world = s.load(tile()), who = {}; s.dress(who, null, 0); let yaw = -.45, drag = null, spin = 0, idle = 0;
    s.set = (look, side = 0) => { const k = JSON.stringify([look, side]); if (k === s.key) return; s.key = k; s.dress(who, look, side); };
    canvas.addEventListener('pointerdown', e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (drag === null) return; const d = (e.clientX - drag) * .012; drag = e.clientX; yaw += d; spin = d * 40; idle = 0; s.once(); });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { drag = null; });
    canvas.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); yaw += e.key === 'ArrowLeft' ? -.3 : .3; idle = 0; s.once(); } });
    s.frame = dt => {
      idle += dt; if (drag === null) { yaw += spin * dt; spin *= Math.pow(.02, dt); if (idle > 3) yaw += dt * .35; }
      s.see(lens(.46, s.asp, .3, 40), [0, 1.7, 6.4 * Math.max(1, .62 / s.asp)], [0, .96, 0]);
      const M = RY(yaw); s.draw(world, M, 0, 0); s.shadow(0, 0, 0);
      s.actor(who, 0, 0, 0, { yaw, look: Math.sin(s.time * .6) * .22, pitch: Math.sin(s.time * .43) * .05, hit: s.time % 6 < .4 && !calm.matches ? s.time % 6 / .4 : 0 });
    };
  });
}

return { duel, podium, viewer, knight };
})();
