/**
 * The short ad's opening, drawn: `draw(t)` puts the picture of second `t` on the canvas, the same picture every time. WebGL2, no library.
 * Layers, back to front: our own hill and sky (drawn once, `HILL`), the themes' rings, the desktop's pixel sprites, far stars, the coin (a solid,
 * ray-marched), near stars, the cursor. A second target holds only what glows, and the last pass blurs that over the picture.
 * `open.html?tall` draws the portrait film's: the same second for second, in a tall frame with a camera of its own (timeline.mjs) and tall pictures.
 * The motion is timeline.mjs's. `window.adReady` resolves when the pictures are in.
 */
import { LENGTH, DESK, COIN, FOLDER, CLICKS, BOOM, NOVA, THEMES, cursorAt, cameraAt, smooth, mix, span } from './timeline.mjs';

const TALL = new URLSearchParams(location.search).has('tall');
const W = TALL ? 1080 : 1920, H = TALL ? 1920 : 1080;
/* How much of the supernova's space the picture shows: a tall one is narrower, so it stands further back. The shaders take the two as text. */
const VIEW = TALL ? [1.4 * W / H, 1.4] : [1.7778, 1], SPAN = `vec2(${VIEW.map((n) => n.toFixed(4)).join(',')})`;
const canvas = document.getElementById('c'); canvas.width = W; canvas.height = H;
const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false });
gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear');

const VS = `#version 300 es
out vec2 v; void main(){ v = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(v*2.-1.,0,1); }`;
const NOISE = `
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }`;
const prog = (vs, fs) => {
  const p = gl.createProgram();
  for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
  return { p, u };
};
const tex = (w, h, inner, format, type, src, filter = gl.LINEAR) => {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  if (src) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, inner, format, type, src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); }
  else gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
};
const target = (...ts) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); ts.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return f; };
const half = (w, h) => tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
const bind = (u, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };

/* The wallpaper lies flat on the desktop: it slides and grows exactly as the icons do. One desktop pixel covers PAPER.per of its units (its first
   screen was 640 by 360 of them), pinned so the icon sits where the supernova's framing wants it; GROUND is as much land as the camera ever sees. */
const PAPER = { per: 3.992, x: 302.1, y: 175.3, at: { x: COIN.x, y: COIN.y + 6 } };
const GROUND = TALL ? { x0: -60, x1: 1240, y0: -500, y1: 860, fine: 3.4 } : { x0: -60, x1: 1210, y0: -90, y1: 505, fine: 4.5 };
/* ---- our own hill --------------------------------------------------------------------------------------------------------------------------- */
const HILL = prog(VS, `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform vec4 ground; ${NOISE}
/* The hill behind the icons, and a second one to the right of it, where the cursor starts. */
float crest(float x){ return .335+.115*sin(x*2.15-.35)+.028*sin(x*5.1+1.2)+.165*exp(-pow((x-2.86)/.56,2.)); }
float back(float x){ return .30+.085*sin(x*1.9+2.75)+.02*sin(x*4.+.4); }
void main(){ vec2 p=vec2(mix(ground.x,ground.y,v.x)/360.,1.-mix(ground.w,ground.z,v.y)/360.);
  vec3 sky=mix(vec3(.70,.85,.985),vec3(.10,.33,.80),pow(clamp((p.y-.28)/.72,0.,1.),.62));
  /* cloud: long wisps, and two banks */
  vec2 q=p*vec2(1.5,3.4)+vec2(.4,0); q.x+=.55*fbm(q*1.1+7.);
  float c=fbm(q*1.45+vec2(2.3,8.4)); float bank=exp(-pow((p.y-.66-.10*sin(p.x*2.2+.6))/.15,2.))*.21+exp(-pow((p.y-.44)/.06,2.))*.12;
  float clear=smoothstep(1.65,2.25,p.x); bank*=1.-.55*clear; float d=smoothstep(.50,.80,c+bank-.085*clear); float lit=fbm(q*1.45+vec2(2.3,8.4)+vec2(.10,.24));
  vec3 cl=mix(vec3(1.),vec3(.76,.85,.95),smoothstep(.40,.74,lit)*.75);
  sky=mix(sky,cl,d*.93);
  float px=1./1440.; float cb=back(p.x), cf=crest(p.x);
  vec3 col=sky;
  /* the far hill, hazed */
  { float dd=(cb-p.y); float n=fbm(p*vec2(30,90)); vec3 g=mix(vec3(.30,.60,.22),vec3(.47,.74,.27),n); g*=mix(1.12,.80,smoothstep(0.,.2,dd)); g=mix(g,vec3(.62,.80,.86),.30); col=mix(col,g,smoothstep(-px,px,dd)); }
  /* the near hill: light rolling over it, a cloud's shadow, blades that get longer toward us */
  { float dd=(cf-p.y); float dep=clamp(dd/.45,0.,1.); vec2 gp=vec2(p.x, dd);
    float blades=fbm(vec2(gp.x*mix(520.,120.,dep),gp.y*mix(190.,42.,dep))); float soft=fbm(gp*vec2(5.,9.)+3.); float sh=smoothstep(.36,.64,fbm(vec2(p.x*1.7+dd*1.2,dd*3.4)+11.));
    vec3 g=mix(vec3(.16,.44,.07),vec3(.50,.79,.16),clamp(soft*.75+blades*.55-.12,0.,1.)); g=mix(g,vec3(.70,.90,.28),smoothstep(.055,.0,dd)*.55); g*=mix(.62,1.10,sh); g*=mix(1.04,.70,dep*dep);
    for(int k=0;k<2;k++){ float cell=k==0?190.:85.; vec2 fp=vec2(p.x,dd*1.7)*cell, id=floor(fp); float hh=h1(id+float(k)*17.); vec2 off=vec2(h1(id+3.3),h1(id+8.1))*.5+.25; float f=smoothstep(.17,.05,length((fract(fp)-off)*vec2(1.,.75)))*step(k==0?.86:.95,hh)*(k==0?smoothstep(.03,.10,dd)*smoothstep(.34,.16,dd):smoothstep(.16,.30,dd)); g=mix(g,mix(vec3(.99,.93,.45),vec3(1.),step(.985,hh)),f*.75); }
    col=mix(col,g,smoothstep(-px*1.5,px*1.5,dd+ (blades-.5)*.004)); }
  o=vec4(col,1); }`);
const HW = Math.round((GROUND.x1 - GROUND.x0) * GROUND.fine), HH = Math.round((GROUND.y1 - GROUND.y0) * GROUND.fine);
const hill = tex(HW, HH, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
{ const f = target(hill); gl.viewport(0, 0, HW, HH); gl.useProgram(HILL.p); gl.uniform4f(HILL.u.ground, GROUND.x0, GROUND.x1, GROUND.y0, GROUND.y1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, hill); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.deleteFramebuffer(f); }

/* ---- the desktop's pixels -------------------------------------------------------------------------------------------------------------------- */
const pix = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; paint(x, c); return { w, h, c }; };
const put = (x, rows, key, ox = 0, oy = 0) => rows.forEach((r, j) => [...r].forEach((ch, i) => { if (key[ch]) { x.fillStyle = key[ch]; x.fillRect(ox + i, oy + j, 1, 1); } }));
const ARROW = ['X           ', 'XX          ', 'X.X         ', 'X..X        ', 'X...X       ', 'X....X      ', 'X.....X     ', 'X......X    ', 'X.......X   ', 'X........X  ', 'X.........X ', 'X......XXXXX', 'X...X..X    ', 'X..X X..X   ', 'X.X  X..X   ', 'XX    X..X  ', 'X     X..X  ', '       X..X ', '       XXX  '];
/* A 7-row capital face, one pixel to the stroke, for the two labels. */
const FACE = { D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'], I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'], V: ['#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..', '..#..'], E: ['####', '#...', '#...', '###.', '#...', '#...', '####'], W: ['#..#..#', '#..#..#', '#..#..#', '#..#..#', '.#.#.#.', '.#.#.#.', '..#.#..'], O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'], L: ['#...', '#...', '#...', '#...', '#...', '#...', '####'], G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.####'], N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'], C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'], A: ['..#..', '..#..', '.#.#.', '.#.#.', '#####', '#...#', '#...#'], ' ': ['...', '...', '...', '...', '...', '...', '...'] };
const label = (s, on) => { const w = [...s].reduce((n, c) => n + FACE[c][0].length + 1, -1); return pix(w + 7, 13, (x) => { if (on) { x.fillStyle = '#2f62c8'; x.fillRect(0, 0, w + 6, 12); } for (const [dx, dy, col] of on ? [[0, 0, '#fff']] : [[1, 1, 'rgba(0,0,0,.85)'], [0, 1, 'rgba(0,0,0,.35)'], [0, 0, '#fff']]) { let at = 3 + dx; for (const c of s) { put(x, FACE[c], { '#': col }, at, 3 + dy); at += FACE[c][0].length + 1; } } }); };
/* A manila folder, three quarters on, a sheet of paper showing. Ours: the owner's own pixels, a letter to a color, from its fifth row down. */
const INK = { X: '#8a5f10', x: '#c7951e', w: '#ffffff', g: '#d4d4d4', a: '#fff3b8', b: '#ffe183', c: '#fbd465', d: '#f3cf62', e: '#f5c74f', f: '#eab93f', h: '#e9b93c', s: 'rgba(16,16,16,.18)', S: 'rgba(7,7,7,.33)' };
const MANILA = [
  '..xxxxxxxxx.....................',
  '.xbbbbbbbbhx....................',
  '.xbddddddddxs...................',
  '.xbddddddddxxxxxxxxxxxxxxxx.....',
  '.xbddddddddbbbbbbbbbbbbbbbhx....',
  '.xbddwwwwwwwwwwwwwwwwwwwwghXs...',
  '.xbddwwwwwwwwwwwwwwwwwwwwghXs...',
  '.xbhxxxxxxxxxxxxxxxxxxxxxxxxxx..',
  '.xbxcaaaaaaaaaaaaaaaaaaaaaaaafxs',
  '.xbxabbbbbbbbbbbbbbbbbbbbbbbbcXs',
  '.xdxabbbbbbbbbbbbbbbbbbbbbbbbcXs',
  '.xhxabbbbbbbbbbbbbbbbbbbbbbbbfXs',
  '.xxbcccccccccccccccccccccccceXSs',
  '.xXbcccccccccccccccccccccccceXs.',
  '.xXbcccccccccccccccccccccccceXs.',
  '.xXbcccccccccccccccccccccccceXs.',
  '.XxeeeeeeeeeeeeeeeeeeeeeeeefxXs.',
  '.XceeeeeeeeeeeeeeeeeeeeeeeefXSs.',
  '.XceeeeeeeeeeeeeeeeeeeeeeeefXs..',
  '.XceeeeeeeeeeeeeeeeeeeeeeeefXs..',
  'XxfffffffffffffffffffffffffxXs..',
  'XffffffffffffffffffffffffffXSs..',
  'XffffffffffffffffffffffffffXs...',
  'XxffffffffffffffffffffffffxXs...',
  '.XXXXXXXXXXXXXXXXXXXXXXXXXXSs...',
  '..ssssssssssssssssssssssssss....',
];
const folder = () => pix(32, 32, (x) => put(x, MANILA, INK, 0, 4));
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`no picture at ${src}`)); i.src = src; });
const S = {}; let boards;
/** The six boards as one texture of six layers, so a pixel looks up only the one it shows. */
const stack = (pics) => {
  const t = gl.createTexture(), A = gl.TEXTURE_2D_ARRAY, { width, height } = pics[0]; gl.bindTexture(A, t); gl.texStorage3D(A, 1 + Math.floor(Math.log2(Math.max(width, height))), gl.RGBA8, width, height, pics.length); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  pics.forEach((p, i) => { if (p.width !== width || p.height !== height) throw new Error('the theme pictures are not all one size'); const c = document.createElement('canvas'); c.width = width; c.height = height; c.getContext('2d').drawImage(p, 0, 0); gl.texSubImage3D(A, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, c); });
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(A); gl.texParameteri(A, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(A, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(A, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
};
const sprite = (p) => ({ w: p.w, h: p.h, t: tex(0, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, p.c, gl.NEAREST) });
window.adReady = (async () => {
  const coin = await image('./coin.svg');
  S.coin = sprite(pix(34, 34, (x) => { x.imageSmoothingEnabled = true; x.drawImage(coin, 1, 0, 32, 32); }));
  S.folder = sprite(folder()); S.arrow = sprite(pix(12, 19, (x) => put(x, ARROW, { X: '#000', '.': '#fff' }))); S.shade = sprite(pix(12, 19, (x) => put(x, ARROW, { X: 'rgba(0,0,0,.38)', '.': 'rgba(0,0,0,.38)' })));
  S.dw = sprite(label('DIVIDED WORLD')); S.dwOn = sprite(label('DIVIDED WORLD', true)); S.gc = sprite(label('GOON CAVE'));
  const pics = []; for (const k of THEMES) { pics.push(await image(`./themes${TALL ? '-tall' : ''}/${k}.png`)); }
  boards = stack(pics);
})();

/* ---- the layers ------------------------------------------------------------------------------------------------------------------------------ */
/* Behind everything: the hill, then each theme in a turning, five-pointed ring over the one before. */
const BACK = prog(VS, `#version 300 es
precision highp float; precision highp sampler2DArray; in vec2 v; layout(location=0) out vec4 o; layout(location=1) out vec4 g;
uniform sampler2D hill; uniform sampler2DArray th; uniform int first; uniform vec4 view; uniform float R[6], age[6]; uniform float tau, suck, soft;
vec3 board(int i, vec2 uv, vec2 dx, vec2 dy){ return textureGrad(th,vec3(uv,float(i)),dx,dy).rgb; }
void main(){ vec2 p=(v-.5)*${SPAN}; float r=length(p), a=atan(p.y,p.x);
  vec2 hv=view.xy+(v-.5)*view.zw; 
  vec3 c=vec3(0); vec3 gl=vec3(0);
  if(first<0) { vec2 d=(v-.5)*suck; float n=suck>.001?12.:1.; for(float i=0.;i<n;i++) c+=textureLod(hill,hv-d*view.zw*(i/12.),soft).rgb/n; c*=1.+suck*.5; }
  for(int i=0;i<6;i++){ if(R[i]<=0.||i<first) continue;
    float w=(a-1.5708)*5.+(age[i]*2.6*(mod(float(i),2.)<.5?1.:-1.))*5.+3.14159*0.; float ph=abs(mod(w/5.+.6283,1.2566)-.6283); const float ri=.50; vec2 dv=vec2(ri*.80902-1.,ri*.58779); float sr=ri*.58779/(cos(ph)*dv.y-sin(ph)*dv.x); float star=R[i]*mix(sr*1.12,1.,smoothstep(.18,.60,age[i])); float e=star-r; 
    float k=clamp(age[i]/.62,0.,1.); float rot=(1.-k)*(1.-k)*(mod(float(i),2.)<.5?.5:-.5); float zoom=mix(.62,1.,1.-pow(1.-k,3.))+ .05*age[i];
    vec2 q=mat2(cos(rot),-sin(rot),sin(rot),cos(rot))*p; float lens=1.-.30*exp(-max(e,0.)*9.)*(1.-k*.6); q*=lens*mix(1.5,1.,k); vec2 uv=q/${SPAN}/ (1.+.06*age[i]) +.5;
    vec2 dx=dFdx(uv), dy=dFdy(uv); vec3 b=e>-.01?board(i,clamp(uv,.002,.998),dx,dy):vec3(0); b*=1.-.35*exp(-max(e,0.)*16.)*(1.-k*.5);
    float aa=fwidth(e)+.0008; float in_=smoothstep(-aa,aa,e);
    c*=1.-.45*exp(-max(-e,0.)*14.)*(1.-in_);
    c=mix(c,b,in_);
    vec3 hue=.55+.45*cos(6.2832*(a/6.2832+float(i)*.17+vec3(0.,.33,.67))+age[i]*3.);
    float band=exp(-abs(e)*150.); float halo=exp(-abs(e)*26.); vec3 rim=mix(hue,vec3(1),.55);
    c=mix(c,rim,band*.95); gl=mix(gl,vec3(0),in_); float lt=i<2?.45:1.; gl+=(hue*halo*.55+rim*band*.8)*lt; }
  o=vec4(c,1); g=vec4(gl,1); }`);
/* A flat picture of the desktop: pixels stay square, however it is stretched or turned. */
const SPR = prog(`#version 300 es
uniform vec2 at, size, pivot; uniform float turn; uniform vec2 squash; out vec2 uv;
void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); uv=c; vec2 q=(c-pivot)*size*squash; q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q; vec2 s=at+q; gl_Position=vec4(s/vec2(${W / 2}.,${H / 2}.)*vec2(1,-1)+vec2(-1,1),0,1); uv.y=1.-c.y; }`, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D t; uniform vec4 tint; uniform float alpha, glow; uniform vec2 texel; layout(location=0) out vec4 o; layout(location=1) out vec4 g;
void main(){ vec2 px=uv*texel, f=fwidth(px); vec2 s=(floor(px)+clamp(fract(px)/max(f,1e-5),0.,.5)+clamp((fract(px)-1.)/max(f,1e-5)+.5,0.,.5))/texel; vec4 c=texture(t,s); c.rgb=mix(c.rgb,tint.rgb*c.a,tint.a); o=c*alpha; g=vec4(tint.rgb*c.a*glow*alpha,c.a*alpha); }`);
/* Stars: each a rounded, bevelled five-pointed solid seen as it tumbles; the near ones are out of focus. */
const STAR = prog(`#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 hue; uniform float tau; uniform float near_; uniform vec2 mid;
out vec2 q; out vec4 col; out float blur; out float tilt; out float kind; out float turn_;
void main(){ float born=a.x, age=tau-born; vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; gl_Position=vec4(2,2,2,1); q=c*1.35; if(age<0.||age>a.w) return;
  float th=a.y+age*b.x+ .9*log(1.+age*6.)*sign(b.x); float r=.16+a.z*(1.-exp(-age*2.1)); float z=mix(4.6,.16,pow(clamp(age/a.w,0.,1.),1.35))+b.w;
  bool nr=z<1.; if(nr!=(near_>.5)||z<.12) return;
  vec2 p=vec2(cos(th),sin(th)*.96)*r*1.55/z; float s=b.y/z*smoothstep(0.,.10,age);
  float sp=b.z+age*(3.+4.*fract(b.z*7.)); tilt=cos(sp*.83+b.z*3.); turn_=sp; col=hue; kind=hue.a; blur=clamp((.85-z)*1.5,0.,1.)*.55;
  float ca=cos(sp),sa=sin(sp); vec2 e=mat2(ca,sa,-sa,ca)*(q*vec2(mix(1.,abs(tilt),.72),1.)); if(kind>.5) e=q;
  vec2 P=p+e*s+mid; gl_Position=vec4(P/${SPAN}*2.,0,1); }`, `#version 300 es
precision highp float; in vec2 q; in vec4 col; in float blur,tilt,kind,turn_; layout(location=0) out vec4 o; layout(location=1) out vec4 g;
float star(vec2 p,float r,float rf){ const vec2 k1=vec2(.809016994,-.587785252),k2=vec2(-k1.x,k1.y); p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r; vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r); return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
void main(){ if(kind>.5){ vec2 a=abs(q); float s=exp(-a.x*13.)*exp(-a.y*1.9)+exp(-a.y*13.)*exp(-a.x*1.9); s*=smoothstep(1.35,.6,max(a.x,a.y)); float tw=.6+.4*sin(turn_*5.); vec3 c=mix(col.rgb,vec3(1),.5)*s*tw; o=vec4(c,0.); g=vec4(c*.55,0.); return; }
  float d=star(q,.86,.50)-.13; float w=fwidth(d)*.8+blur*.42; float al=smoothstep(w,-w,d); if(al<.002) discard;
  vec2 e=vec2(.012,0); float hx=min(-(star(q+e.xy,.86,.50)-.13),.30)-min(-(star(q-e.xy,.86,.50)-.13),.30), hy=min(-(star(q+e.yx,.86,.50)-.13),.30)-min(-(star(q-e.yx,.86,.50)-.13),.30);
  float cs=cos(turn_),sn=sin(turn_); vec2 nn=mat2(cs,sn,-sn,cs)*vec2(-hx,-hy)/.024; vec3 n=normalize(vec3(nn*.95+vec2(tilt*.35,0.),1.)); vec3 L=normalize(vec3(-.45,.75,.62));
  float df=clamp(dot(n,L),0.,1.), rf=pow(clamp(dot(reflect(-L,n),vec3(0,0,1)),0.,1.),22.);
  vec3 c=col.rgb*(.42+.85*df); c=mix(c,c*c*1.05,.35*(1.-df)); c+=vec3(1.,.97,.9)*rf*.95; c=mix(c,col.rgb*.16,smoothstep(-.085,-.055,d)*(1.-blur)*.85); c+=col.rgb*.22*smoothstep(.2,1.,n.y);
  float A=al*mix(1.,.72,blur); o=vec4(c*A,A); g=vec4((col.rgb*.16+vec3(1)*rf*.6)*A,A); }`);
/* The coin: a disc with a rounded edge, ray-marched; board above, glass below, the seam between them lit. */
const COINP = prog(VS, `#version 300 es
precision highp float; in vec2 v; layout(location=0) out vec4 o; layout(location=1) out vec4 g; uniform vec3 pos; uniform float ry, rx, rz, tau, dark, on; uniform vec2 sq;
const float RR=1., TH=.115, BV=.055;
float sd(vec3 p){ vec2 d=abs(vec2(length(p.xy),p.z))-vec2(RR-BV,TH-BV); float c=min(max(d.x,d.y),0.)+length(max(d,0.))-BV; 
  float f=TH-abs(p.z); /* the dots, dished a little */ vec2 u=abs(p.xy)-vec2(0,.533); float hole=length(vec2(p.x,abs(p.y)-.533))-.20; if(f<.05) c=max(c,-(length(vec3(p.x,abs(p.y)-.533,abs(p.z)-TH-.62))-.655)); return c; }
mat3 M; vec3 sky(vec3 d){ vec3 c=mix(vec3(.10,.07,.22),vec3(.62,.80,1.),smoothstep(-.3,.9,d.y)); 
  c+=vec3(1.5,1.45,1.35)*smoothstep(.80,.86,dot(d,normalize(vec3(-.55,.7,.45)))); c+=vec3(.9,1.0,1.2)*smoothstep(.16,.10,abs(d.x-.62))*smoothstep(-.5,.1,d.y)*.8; c+=vec3(.75,.15,1.)*smoothstep(.55,1.,dot(d,normalize(vec3(.4,-.8,.3))))*.8; c+=vec3(0.,.7,.9)*smoothstep(.75,.95,dot(d,normalize(vec3(-.9,-.1,-.2))))*.7; return c; }
void main(){ o=vec4(0); g=vec4(0); vec2 p=(v-.5)*${SPAN}; vec3 rd=normalize(vec3((p-pos.xy*0.)/sq,-1.)), ro=vec3(0);
  float cy=cos(ry),sy=sin(ry),cx=cos(rx),sx=sin(rx),cz=cos(rz),sz=sin(rz); M=mat3(cz,sz,0,-sz,cz,0,0,0,1)*mat3(1,0,0,0,cx,sx,0,-sx,cx)*mat3(cy,0,-sy,0,1,0,sy,0,cy); mat3 I=transpose(M);
  vec3 c=vec3(pos.xy,-pos.z); vec3 lo=I*(ro-c), ld=I*rd; float bq=dot(lo,ld), cq=dot(lo,lo)-1.06, dq=bq*bq-cq; if(dq<0.&&cq>0.) return; float t=max(0.,-bq-sqrt(max(dq,0.))), tm=-bq+sqrt(max(dq,0.)), mn=1e3; bool hit=false;
  for(int i=0;i<90;i++){ float d=sd(lo+ld*t); mn=min(mn,d/max(t,.05)); if(d<.0005*max(t,.2)){hit=true;break;} t+=d*.9; if(t>tm+.01) break; }
  float px=${(VIEW[1] / H).toFixed(9)}; float al=hit?1.:smoothstep(px*1.1,0.,mn); if(al<=0.) return; vec3 q=lo+ld*t; vec2 e=vec2(.0012,0);
  vec3 n=normalize(vec3(sd(q+e.xyy)-sd(q-e.xyy),sd(q+e.yxy)-sd(q-e.yxy),sd(q+e.yyx)-sd(q-e.yyx))); vec3 wn=M*n, wr=reflect(rd,wn);
  float r=length(q.xy), face=smoothstep(.55,.9,abs(n.z)); float fw=.004*max(t,.3);
  vec3 top=vec3(.965,.975,1.), bot=mix(vec3(.55,.14,.98),vec3(.13,.05,.30),clamp(length(q.xy-vec2(0,-.95))/1.25,0.,1.)); float up=smoothstep(-fw,fw,q.y); vec3 base=mix(bot,top,up); vec3 em=vec3(0); float gloss=mix(.55,.22,up);
  float dt=length(vec2(q.x,abs(q.y)-.533))-.20; float dm=smoothstep(fw,-fw,dt)*face; vec3 dc=q.y>0.?vec3(.027,.02,.05):vec3(.945,.925,1.); base=mix(base,dc,dm); 
  float ring=smoothstep(.935-fw,.935+fw,r)*1.; base=mix(base,vec3(.05,.035,.09),ring); gloss=mix(gloss,.75,ring);
  float seam=abs(q.y); float sm=smoothstep(.062+fw,.062-fw,seam); base=mix(base,mix(vec3(.10,.89,1.),vec3(.80,.98,1.),step(0.,q.y)),sm); em+=vec3(.10,.80,1.)*(sm*1.25+.55*exp(-max(seam-.06,0.)*14.)); 
  vec3 L=normalize(vec3(-.45,.75,.62)); float df=clamp(dot(wn,L)*.55+.55,0.,1.2); float fr=pow(1.-clamp(dot(-rd,wn),0.,1.),4.); vec3 env=sky(wr);
  vec3 col=base*(.30+.78*df)+env*(gloss*(.16+.84*fr))+em*.55; float inDot=dm*step(0.,q.y); col=mix(col,vec3(.012,.008,.025),max(inDot*dark, dark*dark*0.)); 
  col*=1.-.16*dark*(1.-inDot); em*=1.-.75*dark; vec3 gg=em*.8+max(env-1.25,0.)*gloss*.8*(1.-inDot*dark); col=mix(col,vec3(1.),on*.0);
  o=vec4(col*al,al); g=vec4(gg*al,al); }`);
/* The burst itself: a ball of light that is gone in a third of a second, its rays, and a thin ring running out from it. */
const BALL = prog(VS, `#version 300 es
precision highp float; in vec2 v; uniform float u; layout(location=0) out vec4 o; layout(location=1) out vec4 g; ${NOISE}
void main(){ vec2 p=(v-.5)*${SPAN}; float r=length(p),a=atan(p.y,p.x); float f=exp(-u*9.); float ray=pow(vn(vec2(a*7.+3.,u*3.)),3.)*exp(-r*(2.2+u*7.))*2.4; float core=exp(-r*r*(26.+u*160.)); float ring=exp(-abs(r-u*3.4)*(70.-u*60.))*exp(-u*5.);
  vec3 c=vec3(1.,.96,.86)*core*f*1.5+vec3(1.,.86,.55)*ray*f+vec3(.7,.9,1.)*ring*.8; o=vec4(c*.8,0.); g=vec4(c*.7,0.); }`);
/* Last: the glow over the picture, the edges a little dark, the grain, and the black at the end. */
const GLOW = prog(VS, `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D b;
vec3 gw(vec2 u){ vec3 s=vec3(0); for(float l=2.;l<7.;l++){ vec2 e=exp2(l)/vec2(${W}.,${H}.)*.6; s+=(textureLod(b,u+e*vec2(1,1),l).rgb+textureLod(b,u+e*vec2(-1,1),l).rgb+textureLod(b,u+e*vec2(1,-1),l).rgb+textureLod(b,u+e*vec2(-1,-1),l).rgb)*.25*mix(.5,.32,(l-2.)/4.); } return s; }
void main(){ o=vec4(gw(v),1); }`);
const POST = prog(VS, `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D a,b; uniform float t,black,vig,shake; ${NOISE}
void main(){ vec2 d=v-.5; float r2=dot(d,d); vec3 c=vec3(texture(a,.5+d*(1.+shake*r2)).r,texture(a,v).g,texture(a,.5+d*(1.-shake*r2)).b); vec3 gl=texture(b,v).rgb; c=c+gl*(1.-.45*clamp(c,0.,1.)); c*=1.-vig*smoothstep(.10,.62,r2*1.35); c+=(h1(v*vec2(${W}.,${H}.)+fract(t*7.13)*91.)-.5)*.018; o=vec4(mix(c,vec3(0),black),1); }`);

/* ---- the stars' own numbers ------------------------------------------------------------------------------------------------------------------ */
const rng = (() => { let a = 20031024; return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), a | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; })();
/* The Aura orbs' six colors, and a gold. */
const HUES = [[.64, .33, .95], [.20, .55, 1.], [.16, .86, .50], [1., .83, .18], [1., .52, .14], [1., .24, .38], [1., .90, .42]];
const N = 1500, inst = new Float32Array(N * 12);
for (let i = 0; i < N; i++) {
  const first = i < 260, tiny = i % 5 < 2; const born = first ? NOVA.burst + rng() * 0.07 : NOVA.burst + 0.05 + Math.pow(rng(), 0.9) * 1.75;
  const arm = Math.floor(rng() * 5) * Math.PI * 2 / 5, th = arm + born * 6.4 + (rng() - 0.5) * (first ? 6.3 : 0.42);
  const h = HUES[Math.floor(rng() * HUES.length)];
  inst.set([born, th, (first ? 1.5 : 0.7) + rng() * (first ? 1.9 : 1.1), (first ? 0.60 : 0.95) + rng() * (first ? 0.35 : 0.5), 1.5 + rng() * 1.5, tiny ? 0.07 + rng() * 0.13 : 0.045 + Math.pow(rng(), 2.2) * 0.12, rng() * 6.28, (rng() - 0.5) * 0.7, h[0], h[1], h[2], tiny ? 1 : 0], i * 12);
}
const starVao = gl.createVertexArray(); gl.bindVertexArray(starVao); const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
gl.bindVertexArray(vao);

const colorT = half(W, H), glowT = half(W, H), scene = target(colorT, glowT);
gl.bindTexture(gl.TEXTURE_2D, glowT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
const softT = half(W / 4, H / 4), soft = target(softT);
const accT = half(W, H), acc = target(accT);
const SHOW = prog(VS, `#version 300 es
precision highp float; in vec2 v; uniform sampler2D a; uniform float k; out vec4 o; void main(){ o=vec4(texture(a,v).rgb*k,1); }`);

const back = (u) => 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);

/** Draws second `t` into the scene's targets, and then through the last pass into `into`. */
function one(t, into) {
  const tau = t - BOOM, cam = cameraAt(t, TALL), cur = cursorAt(Math.min(t, BOOM + 0.3)), n = NOVA;
  const shakeAmt = tau > n.burst ? Math.exp(-(tau - n.burst) * 5) * 16 : 0;
  const jx = Math.sin(t * 97) * shakeAmt, jy = Math.sin(t * 121 + 1) * shakeAmt;
  const sx = (x) => W / 2 + (x - cam.x) * cam.z + jx, sy = (y) => H / 2 + (y - cam.y) * cam.z + jy;
  gl.bindFramebuffer(gl.FRAMEBUFFER, scene); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND);
  /* Flat with the icons, all the way: no parallax. Depth begins with the burst. */
  const hz = cam.z / PAPER.per, hx = PAPER.x + (cam.x - PAPER.at.x) * PAPER.per, hy = PAPER.y + (cam.y - PAPER.at.y) * PAPER.per;
  const blast = smooth(span(tau, n.burst - 0.02, n.burst + 0.3));
  gl.useProgram(BACK.p); bind(BACK.u.hill, 0, hill); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, boards); gl.uniform1i(BACK.u.th, 1);
  /* The last ring that already covers the whole picture: nothing under it is worth drawing. */
  gl.uniform1i(BACK.u.first, n.rings.reduce((k, r, i) => (tau - r > n.ring ? i : k), -1));
  const gw = GROUND.x1 - GROUND.x0, gh = GROUND.y1 - GROUND.y0, vw = W / hz / gw, vh = H / hz / gh, vx = (hx - GROUND.x0) / gw, vy = 1 - (hy - GROUND.y0) / gh;
  if (vx < vw / 2 || vx > 1 - vw / 2 || vy < vh / 2 || vy > 1 - vh / 2) throw new Error(`the camera leaves the wallpaper at ${t}`);
  gl.uniform4f(BACK.u.view, vx, vy, vw, vh);
  const age = n.rings.map((r) => Math.max(0, tau - r)); gl.uniform1fv(BACK.u.age, age); gl.uniform1fv(BACK.u.R, age.map((a) => (a > 0 ? 1.45 * Math.pow(Math.min(1.25, a / n.ring), 1.55) + 0.02 : 0)));
  gl.uniform1f(BACK.u.tau, tau); gl.uniform1f(BACK.u.suck, blast * 0.55); gl.uniform1f(BACK.u.soft, mix(Math.max(0, Math.log2(GROUND.fine / hz)), 1.75, smooth(span(t, 8.9, BOOM + n.burst))));
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const spr = (s, x, y, { k = cam.z, turn = 0, q = [1, 1], pivot = [0.5, 0.5], tint = [0, 0, 0, 0], alpha = 1, glow = 0 } = {}) => {
    gl.useProgram(SPR.p); bind(SPR.u.t, 0, s.t); gl.uniform2f(SPR.u.at, x, y); gl.uniform2f(SPR.u.size, s.w * k, s.h * k); gl.uniform2f(SPR.u.pivot, ...pivot); gl.uniform1f(SPR.u.turn, turn); gl.uniform2f(SPR.u.squash, ...q); gl.uniform4f(SPR.u.tint, ...tint); gl.uniform1f(SPR.u.alpha, alpha); gl.uniform1f(SPR.u.glow, glow); gl.uniform2f(SPR.u.texel, s.w, s.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  /* What the burst throws clear of the icon: it goes outward, turning, and past the camera. */
  const fling = (x, y, spin, more = 1) => { const a = Math.max(0, tau - n.burst), dx = x - COIN.x, dy = y - COIN.y, l = Math.hypot(dx, dy) || 1, d = 900 * a * more + 1700 * a * a; return { x: sx(x) + dx / l * d, y: sy(y) + dy / l * d - 200 * a + 900 * a * a, turn: a * spin, k: cam.z * (1 + a * 1.7) }; };
  const picked = t >= CLICKS[0].down, gone = tau > n.burst + 0.9;
  if (!gone) {
    const f = fling(FOLDER.x, FOLDER.y, 7), fl = fling(FOLDER.x, FOLDER.y + 23.5, -5), dl = fling(COIN.x, COIN.y + 23.5, 4, 0.7);
    const nudge = tau > 0 && tau < n.burst ? Math.sin(tau * 60) * 0.5 * cam.z * (1 - tau / n.burst) : 0;
    spr(S.folder, f.x, f.y, { turn: f.turn, k: f.k }); spr(S.gc, fl.x, fl.y, { turn: fl.turn, k: fl.k });
    spr(picked ? S.dwOn : S.dw, dl.x, dl.y + nudge, { turn: dl.turn, k: dl.k });
  }
  /* The icon: pressed, flat, tall, gone. Its foot stays where it stood until it leaps. */
  const mid = { x: mix(sx(COIN.x), W / 2, smooth(span(tau, 0.2, n.burst + 0.1))), y: mix(sy(COIN.y), H / 2, smooth(span(tau, 0.2, n.burst + 0.1))) };
  if (tau < n.burst) {
    const sq = smooth(span(tau, 0, 0.2)), st = smooth(span(tau, n.stretch - 0.04, n.burst - 0.04)), wob = tau > 0.12 && tau < 0.32 ? Math.sin((tau - 0.12) * 62) * 0.07 : 0;
    const qy = tau < 0 ? 1 : mix(mix(1, 0.30, sq) + wob, 1.75, st), qx = tau < 0 ? 1 : mix(mix(1, 1.62, sq) - wob, 0.46, st);
    const lit = Math.pow(st, 9), leap = st * 3 * cam.z;
    spr(S.coin, mid.x + 0.5 * cam.z, mid.y + 17 * cam.z - leap, { q: [qx, qy], pivot: [0.5, 1], tint: tau < 0 ? [0.18, 0.38, 0.80, picked ? 0.42 : 0] : [1, 1, 1, mix(0.0, 1, lit)], glow: lit * 1.2 });
  }
  if (tau > n.burst - 0.05) {
    const u = tau - n.burst, rush = span(tau, n.rush, n.black), rr = Math.pow(rush, 2.4);
    const stars = (near) => { gl.bindVertexArray(starVao); gl.useProgram(STAR.p); gl.uniform1f(STAR.u.tau, tau); gl.uniform1f(STAR.u.near_, near); gl.uniform2f(STAR.u.mid, jx * VIEW[1] / H, -jy * VIEW[1] / H); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); gl.bindVertexArray(vao); };
    stars(0);
    if (u < 0.5) { gl.useProgram(BALL.p); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(BALL.u.u, Math.max(0, u)); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    if (u > 0) {
      const pop = back(Math.min(1, u / 0.34)); const z0 = mix(5.0, 3.5, smooth(span(u, 0.25, 1.2))), z = mix(z0, 0.125, 1 - Math.pow(1 - rr, 1.0));
      const aim = smooth(span(tau, n.rush - 0.1, n.black - 0.35)); const turns = Math.PI * 2 * 5; const ry = -turns * (1 - Math.pow(1 - span(tau, n.burst, n.black - 0.28), 1.9));
      gl.useProgram(COINP.p); const s = Math.max(0.02, pop), bob = Math.sin(u * 5) * 0.05 * (1 - aim);
      gl.uniform3f(COINP.u.pos, 0, -0.533 * aim * 1 + bob, z / s); gl.uniform1f(COINP.u.ry, ry); gl.uniform1f(COINP.u.rx, 0.30 * Math.sin(u * 3.1) * (1 - aim)); gl.uniform1f(COINP.u.rz, -0.22 * Math.cos(u * 2.3) * (1 - aim));
      gl.uniform1f(COINP.u.dark, smooth(span(tau, n.rush + 0.3, n.black - 0.2))); gl.uniform2f(COINP.u.sq, 1, 1); gl.uniform1f(COINP.u.tau, tau); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    stars(1);
  }
  /* The cursor, over everything until it is blown away. */
  if (tau < n.burst + 0.8) { const c = fling(cur.x, cur.y, -11, 1.2), off = 1.6 * c.k; const o = { turn: c.turn, k: c.k, pivot: [0, 0] }; spr(S.shade, c.x + off, c.y + off, o); spr(S.arrow, c.x, c.y, o); }
  gl.disable(gl.BLEND);

  gl.bindTexture(gl.TEXTURE_2D, glowT); gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindFramebuffer(gl.FRAMEBUFFER, soft); gl.viewport(0, 0, W / 4, H / 4); gl.useProgram(GLOW.p); bind(GLOW.u.b, 0, glowT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, W, H); gl.useProgram(POST.p); bind(POST.u.a, 0, colorT); bind(POST.u.b, 2, softT); gl.uniform1f(POST.u.t, t); gl.uniform1f(POST.u.black, tau >= n.black ? 1 : 0); gl.uniform1f(POST.u.vig, mix(0.30, 0.62, smooth(span(tau, n.burst, n.burst + 1.4)))); gl.uniform1f(POST.u.shake, blast * 0.02);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
/** The picture of second `t`, as an average of `k` moments across the frame (a camera's open shutter). */
export function draw(t, k = 1, shutter = 0.55 / 60) {
  if (k > 1) { gl.bindFramebuffer(gl.FRAMEBUFFER, acc); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  for (let i = 0; i < k; i++) { if (k > 1) { gl.enable(gl.BLEND); } one(t + (i / k) * shutter, k > 1 ? sub : null); if (k > 1) { gl.bindFramebuffer(gl.FRAMEBUFFER, acc); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(SHOW.p); bind(SHOW.u.a, 0, subT); gl.uniform1f(SHOW.u.k, 1 / k); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); } }
  if (k > 1) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(SHOW.p); bind(SHOW.u.a, 0, accT); gl.uniform1f(SHOW.u.k, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
}
const subT = half(W, H), sub = target(subT);
window.adDraw = async (t, k) => { draw(t, k); const e = gl.getError(); if (e) throw new Error(`WebGL error ${e} at ${t}`); const b = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.97)); const a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
window.adLength = LENGTH;
