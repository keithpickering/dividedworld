/* Record, written 2026-12-31. The Deplatformer bench: the tower drawn, played and timed. The world's rules are sim.js's; the post's picture is snap.js's. */
import * as T from 'three';
import data from './data.js';
import { snap } from './snap.js';
import { tower, pose, body, step, knock, under, chance, STEP, COLUMN, FLOOR } from './sim.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), post = $('post'), row = $('row');
$('author').src = data.author;
const KINDS = [['😂', 0], ['🔥', 0], ['💯', 0], ['❤️', 0], ['🤬', 1], ['🍅', 1], ['🤮', 1], ['🚩', 1], ['👍', 2], ['🙏', 2], ['💡', 2], ['🫡', 2], ['🤦', 3], ['👎', 3], ['🥱', 3], ['🙄', 3]];
const CAP = 3, GRACE = 5;
const SKINS = {
  house: { sky: ['#4f8fd0', '#dcebfa'], trim: '#2a5d9f', dark: '#123e7a', floor: '#a9c6e6', gear: '#7fa6d3', ink: '#fff', light: 1.15 },
  dark: { sky: ['#010208', '#16315a'], trim: '#2f5fa8', dark: '#0d1e38', floor: '#13294a', gear: '#1e3a66', ink: '#8ec4ff', light: 1 },
  rod: { sky: ['#050000', '#b33400'], trim: '#ff7a00', dark: '#5a1500', floor: '#230a04', gear: '#8a2a00', ink: '#ffcc00', light: 1.05 },
  fan: { sky: ['#000008', '#04103c'], trim: '#19a24a', dark: '#0b5a28', floor: '#0e76a4', gear: '#0b3a55', ink: '#ffff66', light: 1.05 },
  green: { sky: ['#000000', '#013301'], trim: '#1f9a22', dark: '#003a02', floor: '#012b02', gear: '#045a08', ink: '#98cf40', light: 1 },
};
const rainbow = ['#ff4f9a', '#ff9a3c', '#ffe94a', '#53e68a', '#46b4ff', '#b06bff'];

/* Drawing. */
let gl;
try { gl = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); } catch (e) { $('go').textContent = 'No 3D here'; throw e; }
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
const cam = new T.PerspectiveCamera(50, 1, 0.1, 160);
const img = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
const caps = new T.Texture(await img(data.caps)); caps.needsUpdate = true;
const faceTex = new T.Texture(await img(data.face)); faceTex.colorSpace = T.SRGBColorSpace; faceTex.magFilter = T.NearestFilter; faceTex.needsUpdate = true;
const glyphs = new Map();
const glyph = (e) => { if (!glyphs.has(e)) glyphs.set(e, paint(128, 128, (x) => { x.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, 64, 70); })); return glyphs.get(e); };

/* The game's own chair: its vertices, and each surface looked up in its material's lit ball by the way it faces. */
const chairMat = new T.ShaderMaterial({
  side: T.DoubleSide, uniforms: { caps: { value: caps } },
  vertexShader: 'attribute vec2 mat; varying vec3 n; varying vec2 m; void main(){ n = normalMatrix * normal; m = mat; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D caps; varying vec3 n; varying vec2 m; void main(){ vec3 k = normalize(n); if (!gl_FrontFacing) k = -k; vec2 b = k.xy * .46 + .5; vec3 c = texture2D(caps, vec2((floor(m.x + .5) + b.x) / 14., b.y)).rgb; gl_FragColor = vec4(c * mix(.45, 1., m.y), 1.); }',
});
function chairModel() {
  const raw = bytes(data.meshes ? data.bytes : ''), v = new DataView(raw.buffer), n = data.meshes.vertices, g = new T.Group();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), mat = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = v.getInt16(i * 12 + k * 2, true) / 256; nor[i * 3 + k] = v.getInt8(i * 12 + 6 + k) / 127; } mat[i * 2] = v.getUint8(i * 12 + 9); mat[i * 2 + 1] = v.getUint8(i * 12 + 10) / 255; }
  const index = new Uint16Array(raw.buffer.slice(n * 12));
  const add = (name, y, z, turn, off) => {
    const p = data.meshes.parts[name], geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('mat', new T.BufferAttribute(mat, 2));
    geo.setIndex(new T.BufferAttribute(index.slice(p.first, p.first + p.count), 1));
    const m = new T.Mesh(geo, chairMat), h = new T.Group(); m.frustumCulled = false; m.position.set(0, off, z); h.position.y = y; h.rotation.x = turn; h.add(m); g.add(h);
  };
  const rad = Math.PI / 180;
  add('chair-back', 0, 0, 0, 0); add('chair-seat', -13, 2, 88 * rad, 19); add('chair-rear', -13, -2, -32 * rad, 29);
  g.scale.set(0.019, -0.019, 0.019);
  const o = new T.Group(); o.add(g); return o;
}
const chair = chairModel(); chair.visible = false;

/* Sound. */
let audio = null; const buffers = {};
async function hear() {
  if (audio) { void audio.resume(); return; }
  try { audio = new (window.AudioContext ?? window.webkitAudioContext)(); for (const [k, b] of Object.entries(data.sounds)) buffers[k] = await audio.decodeAudioData(bytes(b).buffer); } catch { /* silent */ }
}
const play = (name, rate = 1, gain = 0.5) => { if (!audio || !buffers[name] || $('mute').checked) return; const s = audio.createBufferSource(), g = audio.createGain(); s.buffer = buffers[name]; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(audio.destination); s.start(); };

/* The level. */
let W = null, seed = Math.floor(Math.random() * 1e6), scene, meshes = [], items = [], tapes = [], loose = [], me, shadow, ring, star, gears = [], picture = null;
let b, t = 0, clock = 0, running = false, won = false, falls = 0, hits = 0, best = 0, camA = Math.PI / 2, camY = 0, nudge = 0, held = [], sent = [], thrown = null, nextThrow = 6, rnd, acc = 0, last = 0, frames = 0, slow = 0, saidTill = 0, wonAt = 0;
const lit = (color, more = {}) => new T.MeshLambertMaterial({ color, ...more });

function gearShape(r, teeth) {
  const s = new T.Shape();
  for (let i = 0; i < teeth; i++) for (const [f, k] of [[0, 0.84], [0.28, 0.84], [0.36, 1], [0.64, 1], [0.72, 0.84]]) { const a = ((i + f) / teeth) * Math.PI * 2; s[i === 0 && f === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r * k, Math.sin(a) * r * k); }
  const hole = new T.Path(); hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true); s.holes.push(hole);
  return new T.ExtrudeGeometry(s, { depth: r * 0.16, bevelEnabled: false });
}
function skyOf(skin, fab) {
  const s = SKINS[skin];
  return paint(1024, 512, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h * 0.72); g.addColorStop(0, s.sky[0]); g.addColorStop(1, s.sky[1]); x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (fab) { for (let i = 0; i < w; i++) { const y = Math.sin((i / w) * Math.PI * 4) * 34; const k = x.createLinearGradient(0, y, 0, h * 0.8 + y); rainbow.concat(rainbow).forEach((c, j, all) => k.addColorStop(j / (all.length - 1), c)); x.fillStyle = k; x.fillRect(i, 0, 1, h); } x.fillStyle = 'rgb(255 255 255/.16)'; for (let i = -h; i < w; i += 90) { x.beginPath(); x.moveTo(i, h); x.lineTo(i + h, 0); x.lineTo(i + h + 26, 0); x.lineTo(i + 26, h); x.fill(); } return; }
    if (skin === 'house') { x.fillStyle = 'rgb(255 255 255/.75)'; const r = chance(5); for (let i = 0; i < 16; i++) { const cx = r() * w, cy = h * (0.2 + r() * 0.42), k = 14 + r() * 22; for (let j = 0; j < 5; j++) { x.beginPath(); x.ellipse(cx + (j - 2) * k * 0.8, cy + Math.abs(j - 2) * k * 0.14, k, k * 0.55, 0, 0, 7); x.fill(); } } }
    if (skin === 'dark') { const r = chance(8); for (let i = 0; i < 260; i++) { x.fillStyle = `rgb(190 215 255/${0.3 + r() * 0.7})`; x.fillRect(r() * w, r() * h * 0.7, 2, 2); } }
    if (skin === 'rod') { const r = chance(3); for (let i = 0; i < 90; i++) { const cx = r() * w, k = 20 + r() * 80, y = h * 0.66; const f = x.createLinearGradient(0, y - k * 1.6, 0, y); f.addColorStop(0, '#ff8a0000'); f.addColorStop(0.6, '#ff6a00cc'); f.addColorStop(1, '#ffd000'); x.fillStyle = f; x.beginPath(); x.moveTo(cx - 22, y); x.quadraticCurveTo(cx - 14, y - k * 0.7, cx + 6, y - k * 1.6); x.quadraticCurveTo(cx + 8, y - k * 0.6, cx + 24, y); x.fill(); } }
    if (skin === 'fan') { for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) { const cx = i * 86 + (j % 2) * 43 + 30, cy = j * 82 + 30; x.fillStyle = '#10144e'; x.beginPath(); x.ellipse(cx, cy, 30, 24, 0, Math.PI, 0); x.fill(); x.fillStyle = '#1b1f60'; x.fillRect(cx - 17, cy, 34, 18); x.fillStyle = '#000016'; x.fillRect(cx - 8, cy + 3, 4, 10); x.fillRect(cx + 5, cy + 3, 4, 10); } }
    if (skin === 'green') { x.strokeStyle = '#0b6a0f'; x.lineWidth = 2; for (let i = 0; i <= w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let i = 0; i <= h; i += 32) { x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } }
  });
}

/** Where on the post a piece of the picture is, in the post's own px. */
const region = (geo, face, r) => { const uv = geo.attributes.uv, { w, h } = picture; const at = [[0, 0], [1, 0], [0, 1], [1, 1]]; at.forEach(([u, v], i) => uv.setXY(face * 4 + i, (r.x + u * r.w) / w, 1 - (r.y + v * r.h) / h)); uv.needsUpdate = true; };

async function build() {
  $('go').textContent = 'Loading…'; $('press').hidden = false; running = false;
  const on = (id) => $(id).checked, skin = $('skin').value, S = SKINS[skin];
  post.dataset.skin = skin; post.classList.toggle('fab', on('fab')); post.classList.toggle('inked', on('ink'));
  row.classList.add('shut'); stage.hidden = false; for (const x of post.querySelectorAll('.tape i')) x.hidden = !on('tape');
  $('reacts').innerHTML = tally();
  const t0 = performance.now();
  await $('author').decode?.().catch(() => {});
  /* The row is hidden while it is shut, and a hidden box still has its size; its copy is shown. */
  let trouble = '';
  try { picture = await snap(post, { leave: on('tape') ? 'untaped' : '' }); } catch (e) { trouble = String(e.message ?? e); const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 512, 512); picture = { canvas: c, w: 512, h: 512, scale: 1, tries: 0 }; }
  const took = performance.now() - t0;
  const tex = new T.CanvasTexture(picture.canvas); tex.colorSpace = T.SRGBColorSpace; tex.wrapS = T.RepeatWrapping; tex.anisotropy = gl.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;

  scene?.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m && m !== chairMat) { m.map?.dispose?.(); m.dispose(); } });
  glyphs.clear();
  W = tower(seed, +$('tall').value); rnd = chance(seed + 77); scene = new T.Scene(); meshes = []; items = []; tapes = []; loose = []; gears = [];
  const haze = on('fog') ? '#8a5fc0' : S.sky[1];
  scene.fog = on('fog') ? new T.Fog(haze, 7, 21) : new T.Fog(haze, 40, 110);
  const dome = new T.Mesh(new T.SphereGeometry(80, 32, 20), new T.MeshBasicMaterial({ map: on('fog') ? null : skyOf(skin, on('fab')), color: on('fog') ? haze : '#fff', side: T.BackSide, fog: false })); scene.add(dome); scene.userData.dome = dome;
  scene.add(new T.HemisphereLight('#ffffff', S.floor, 1.9 * S.light)); const sun = new T.DirectionalLight('#fff', 1.5 * S.light); sun.position.set(12, 30, 18); scene.add(sun);

  /* The column wears the side of the row with the author on it. */
  const r0 = post.getBoundingClientRect(), box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - r0.left, y: r.top - r0.top, w: r.width, h: r.height }; };
  const side = box(post.querySelector('.side')), words = box(post.querySelector('.words'));
  const sq = box($('author'));
  const colTex = paint(1024, 512, (x) => { x.fillStyle = S.dark; x.fillRect(0, 0, 1024, 512); for (let i = 0; i < 4; i++) { x.fillStyle = S.trim; x.fillRect(i * 256, 0, 10, 512); const k = picture.scale; x.drawImage(picture.canvas, sq.x * k, sq.y * k, sq.w * k, sq.h * k, i * 256 + 58, 90, 150, 150); x.strokeStyle = S.ink; x.lineWidth = 6; x.strokeRect(i * 256 + 58, 90, 150, 150); } x.fillStyle = S.trim; x.fillRect(0, 0, 1024, 26); x.fillRect(0, 330, 1024, 12); });
  colTex.wrapS = colTex.wrapT = T.RepeatWrapping; colTex.repeat.y = Math.max(1, Math.round(W.height / 10));
  const col = new T.Mesh(new T.CylinderGeometry(COLUMN, COLUMN, W.height, 32, 1, true), lit('#fff', { map: colTex })); col.position.y = W.height / 2; scene.add(col);
  const cap = new T.Mesh(new T.CylinderGeometry(COLUMN + 0.25, COLUMN + 0.25, 0.4, 40), lit(S.trim)); cap.position.y = W.top - 0.2; scene.add(cap);
  const floor = new T.Mesh(new T.CylinderGeometry(FLOOR, FLOOR - 1.5, 1.4, 48), [lit(S.dark), lit('#fff', { map: paint(512, 512, (x) => { x.fillStyle = S.floor; x.fillRect(0, 0, 512, 512); x.strokeStyle = S.trim; x.lineWidth = 6; for (const k of [90, 170, 250]) { x.beginPath(); x.arc(256, 256, k, 0, 7); x.stroke(); } for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; x.beginPath(); x.moveTo(256 + Math.cos(a) * 205, 256 + Math.sin(a) * 205); x.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240); x.stroke(); } }) }), lit(S.dark)]); floor.position.y = -0.7; scene.add(floor);
  /* Clockwork: gears on the column, turning, and great ones far off. */
  const gm = lit(S.gear), g1 = gearShape(1.7, 12), g2 = gearShape(9, 18);
  for (let i = 0; i < W.height / 3.2; i++) { const a = W.platforms[0].a - i * 1.35 - 0.6, g = new T.Group(), m = new T.Mesh(g1, gm); g.position.set(Math.cos(a) * COLUMN * 0.98, 2.4 + i * 3.2, Math.sin(a) * COLUMN * 0.98); g.rotation.y = Math.PI / 2 - a; g.add(m); scene.add(g); gears.push([m, (i % 2 ? -1 : 1) * 0.65]); }
  for (let i = 0; i < 7; i++) { const a = i * 0.9, m = new T.Mesh(g2, gm), g = new T.Group(); g.position.set(Math.cos(a) * 34, 3 + ((i * 11) % Math.max(12, W.height)), Math.sin(a) * 34); g.rotation.y = Math.PI / 2 - a; g.add(m); scene.add(g); gears.push([m, i % 2 ? 0.12 : -0.12]); }

  /* The platforms, each with a piece of the words on its top and its front, in reading order from the bottom up. */
  const cols = Math.max(1, Math.round(words.w / 215)), fw = words.w / cols, top = lit('#fff', { map: tex, emissive: '#fff', emissiveMap: tex, emissiveIntensity: 0.28 }), edge = lit(S.trim), low = lit(S.dark), warn = lit('#e8483a');
  const rows = Math.max(1, Math.ceil(words.h / (fw * 0.76)));
  const tapeEls = on('tape') ? [...post.querySelectorAll('.tape')].map((el) => ({ el, box: box(el), said: el.querySelector('i').textContent })) : [];
  W.platforms.forEach((p, i) => {
    const n = i % (cols * rows), fh = (fw * p.d) / p.w, r = { x: words.x + (n % cols) * fw, y: Math.min(words.y + Math.floor(n / cols) * fw * 0.76, picture.h - fh - 2), w: fw, h: fh };
    const geo = new T.BoxGeometry(p.w, p.h, p.d); region(geo, 2, r); region(geo, 4, { x: r.x, y: Math.max(words.y, r.y), w: fw, h: (fw * p.h) / p.w });
    const trim = p.kind === 'sink' ? warn : edge, m = new T.Mesh(geo, [trim, trim, top, low, top, trim]); scene.add(m); meshes.push(m); m.userData = { r, geo };
    if (p.kind === 'spin') { const ax = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 1.5, 16), low); ax.position.y = -0.9; m.add(ax); }
    if (p.kind === 'lift') { const rod = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 5, 10), low); rod.position.y = -2.8; m.add(rod); }
    for (const s of [-1, 1]) { const lip = new T.Mesh(new T.BoxGeometry(p.w + 0.1, 0.1, 0.09), trim); lip.position.set(0, p.h / 2 - 0.02, (s * p.d) / 2); m.add(lip); }
    /* Autocorrect's tape lies over the word it changed, and curls off when it is stepped on. */
    for (const { box: q, said } of tapeEls) {
      const cx = q.x + q.w / 2, cy = q.y + q.h / 2; if (p.kind === 'belt' || cx < r.x || cx > r.x + r.w || cy < r.y || cy > r.y + r.h) continue;
      const k = p.w / fw, tw = (q.w + 12) * k, th = (q.h + 6) * k, g = new T.PlaneGeometry(tw, th, 20, 1); g.rotateX(-Math.PI / 2);
      const face = paint(256, 64, (x) => { x.fillStyle = '#f3e9b8'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#26210f'; x.font = 'bold 38px "Courier New",monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(said, 128, 34, 244); });
      const strip = new T.Mesh(g, new T.MeshLambertMaterial({ map: face, side: T.DoubleSide })); strip.position.set((cx - r.x) * k - p.w / 2, p.h / 2 + 0.03, (cy - r.y) * k - p.d / 2); m.add(strip);
      tapes.push({ strip, p, tw, th, flat: g.attributes.position.array.slice(), peel: 0.16, going: false, lx: strip.position.x, lz: strip.position.z, fly: 0 });
    }
  });
  for (const x of tapes) curl(x);

  /* The reactions, one to a platform but the first and last, dealt a group at a time so each group is as common as the rest. */
  const by = [0, 1, 2, 3].map((q) => KINDS.map((k, i) => [k, i]).filter(([k]) => k[1] === q)); let round = [];
  W.platforms.slice(1, -1).forEach((p, i) => {
    if (!round.length) round = [0, 1, 2, 3].sort(() => rnd() - 0.5);
    const q = round.pop(), [kind] = by[q][Math.floor(rnd() * 4)];
    const s = new T.Sprite(new T.SpriteMaterial({ map: glyph(kind[0]), transparent: true })); s.scale.setScalar(0.95); scene.add(s);
    items.push({ kind: kind[0], s, p, lx: (rnd() - 0.5) * p.w * 0.45, lz: (i % 2 ? 1 : -1) * p.d * 0.27, state: 'there', left: 0, back: 0 });
  });

  me = new T.Group();
  const skinFace = new T.MeshBasicMaterial({ map: faceTex }), hat = lit('#3a5fc4'), head = new T.Mesh(new T.BoxGeometry(0.82, 0.82, 0.82), [skinFace, skinFace, hat, hat, skinFace, skinFace]), torso = new T.Mesh(new T.BoxGeometry(0.5, 0.4, 0.36), lit('#e03a3e')), foot = new T.BoxGeometry(0.22, 0.2, 0.34), shoe = lit('#2a1a10');
  head.position.y = 0.95; torso.position.y = 0.38; const f1 = new T.Mesh(foot, shoe), f2 = new T.Mesh(foot, shoe); f1.position.set(-0.15, 0.1, 0); f2.position.set(0.15, 0.1, 0); me.add(head, torso, f1, f2); me.userData = { head, torso, f1, f2 }; scene.add(me);
  shadow = new T.Mesh(new T.CircleGeometry(0.46, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); scene.add(shadow);
  ring = new T.Mesh(new T.RingGeometry(0.9, 1.08, 32), new T.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, side: T.DoubleSide, depthTest: false })); ring.visible = false; scene.add(ring);
  const ss = new T.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i / 10) * Math.PI * 2, k = i % 2 ? 0.46 : 1.05; ss[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); }
  star = new T.Mesh(new T.ExtrudeGeometry(ss, { depth: 0.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2 }).translate(0, 0, -0.15), new T.MeshPhongMaterial({ color: '#ffc400', emissive: '#a65a00', shininess: 90 })); star.position.set(0, W.top + 1.5, 0); scene.add(star); scene.add(chair);

  b = body(); t = 0; clock = 0; won = false; falls = hits = best = 0; camA = Math.PI / 2; camY = 0; nudge = 0; held = []; sent = []; thrown = null; nextThrow = 5; chair.visible = false; acc = 0; frames = 0; slow = 0; wonAt = 0; $('say').textContent = '';
  size(); draw(0);
  const gpu = (() => { const e = gl.getContext().getExtension('WEBGL_debug_renderer_info'); return e ? gl.getContext().getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unnamed'; })();
  $('diag').textContent = `${trouble ? `The post could not be pictured: ${trouble}` : `Post pictured in ${took.toFixed(0)} ms (${picture.canvas.width} by ${picture.canvas.height}, ${picture.tries + 1} passes)`}. Graphics: ${gpu}. Tower ${seed}.`;
  $('go').textContent = 'Start'; $('how').textContent = matchMedia('(pointer:coarse)').matches ? 'Left thumb runs, right thumb jumps. Hold Jump to go higher.' : 'Arrow keys or WASD to run, Space to jump. Hold it to go higher. Drag to look round.';
}
function curl(x) {
  /* The end past `1 - peel` rolls up and back over a small cylinder. */
  const pos = x.strip.geometry.attributes.position, rad = 0.13, from = x.tw / 2 - x.peel * x.tw * 1.25;
  for (let i = 0; i < pos.count; i++) { const px = x.flat[i * 3], z = x.flat[i * 3 + 2], over = px - from - z * 0.35; if (over <= 0) { pos.setXYZ(i, px, 0, z); continue; } const a = Math.min(over / rad, Math.PI * 1.15); pos.setXYZ(i, px - over + Math.sin(a) * rad - Math.max(0, over / rad - a) * rad, (1 - Math.cos(a)) * rad, z); }
  pos.needsUpdate = true; x.strip.geometry.computeVertexNormals();
}
const tally = () => { const base = { '😂': 4, '👍': 2, '🙄': 1 }; for (const k of sent) base[k] = (base[k] ?? 0) + 1; return Object.entries(base).map(([k, n]) => `<span${sent.includes(k) ? ' class="mine"' : ''}>${k} ${n}</span>`).join('') + '<small>Reactions on this post</small>'; };
const say = (words, s = 1.6) => { $('say').textContent = words; saidTill = clock + s; };

/* Play. */
const keys = new Set(), stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 }; let leap = false;
function want() {
  let x = stick.x, y = stick.y;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1; if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1; if (keys.has('ArrowUp') || keys.has('KeyW')) y += 1; if (keys.has('ArrowDown') || keys.has('KeyS')) y -= 1;
  const n = Math.max(1, Math.hypot(x, y)); x /= n; y /= n;
  const a = camA + nudge, c = Math.cos(a), s = Math.sin(a);
  return { x: s * x - c * y, z: -c * x - s * y, jump: leap || keys.has('Space') };
}
function drop(why) {
  if (held.length) say(why === 'hit' ? 'Knocked loose!' : 'Dropped it!');
  for (const it of held) { it.state = 'loose'; it.back = 1.5; it.v = [(rnd() - 0.5) * 6, 7, (rnd() - 0.5) * 6]; it.at = [b.x, b.y + 1, b.z]; }
  held = [];
}
function tick() {
  const did = step(W, b, t, want()); t += STEP; clock += STEP;
  if ($('ink').checked) b.slick = typeof b.on === 'number' && W.platforms[b.on].id % 3 === 1; else b.slick = false;
  best = Math.max(best, b.y);
  if (did.jumped) play('jump', 1, 0.3);
  if (did.landed > 0.5) play('bump', 1, Math.min(0.5, did.landed * 0.06));
  if (did.landed > 5) { falls++; drop('fall'); }
  for (const it of items) {
    if (it.state === 'held') { it.left -= STEP; if (it.left <= 0) { it.state = 'sent'; sent.push(it.kind); held = held.filter((x) => x !== it); say(`${it.kind} sent`); play('coin', 1.35, 0.4); $('reacts').innerHTML = tally(); } continue; }
    if (it.state === 'loose') { it.v[1] -= 18 * STEP; it.at = it.at.map((v, i) => v + it.v[i] * STEP); it.back -= STEP; if (it.back <= 0) it.state = 'there'; continue; }
    if (it.state !== 'there' || held.length + sent.length >= CAP || held.some((x) => x.kind === it.kind) || sent.includes(it.kind)) continue;
    if (Math.hypot(it.x - b.x, it.z - b.z) < 0.78 && Math.abs(it.y - (b.y + 0.75)) < 1.05) { it.state = 'held'; it.left = GRACE; held.push(it); play('coin', 1, 0.45); }
  }
  for (const x of tapes) {
    if (!x.going && b.on === x.p.id) { const [lx, lz] = local(x.p); if (Math.abs(lx - x.lx) < x.tw / 2 + 0.35 && Math.abs(lz - x.lz) < x.th / 2 + 0.4) { x.going = true; play('peel', 1, 0.6); } }
    if (x.going && x.fly < 2) { x.peel = Math.min(1, x.peel + STEP * 2.6); if (x.peel >= 1) { x.fly += STEP; x.strip.position.y += STEP * (3 - x.fly * 2); x.strip.position.x -= STEP * 2; x.strip.rotation.x += STEP * 5; if (x.fly >= 2) x.strip.visible = false; } else curl(x); }
  }
  if ($('chair').checked) chairs();
  if (!won && b.on === 'top' && Math.hypot(b.x, b.z) < 1.5) { won = true; wonAt = 0; for (const it of held) { it.state = 'sent'; sent.push(it.kind); } held = []; $('reacts').innerHTML = tally(); say('Got it!', 9); play('coin', 0.7, 0.6); }
}
const local = (p) => { const q = pose(p, t), dx = b.x - q.x, dz = b.z - q.z, c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
function chairs() {
  if (!thrown) {
    if (b.y < 2.5 || b.stun > 0) { nextThrow = Math.max(nextThrow, 1.5); return; }
    nextThrow -= STEP; ring.visible = nextThrow < 0.9;
    if (nextThrow > 0) return;
    ring.visible = false;
    const a = Math.atan2(b.z, b.x) + (rnd() < 0.5 ? -1 : 1) * (0.75 + rnd() * 0.3), from = new T.Vector3(Math.cos(a) * 17, b.y + 5, Math.sin(a) * 17), T1 = 0.95;
    const aim = new T.Vector3(b.x + b.vx * 0.55, b.y + 0.7, b.z + b.vz * 0.55);
    thrown = { p: from, v: new T.Vector3((aim.x - from.x) / T1, (aim.y - from.y) / T1 + 0.5 * 9 * T1, (aim.z - from.z) / T1), hit: false }; chair.visible = true; play('peel', 0.5, 0.5);
    return;
  }
  const c = thrown; c.v.y -= 9 * STEP; c.p.addScaledVector(c.v, STEP); chair.position.copy(c.p); chair.rotation.x += 9 * STEP; chair.rotation.z += 6 * STEP;
  if (!c.hit && b.stun <= 0 && Math.hypot(c.p.x - b.x, c.p.y - b.y - 0.7, c.p.z - b.z) < 1.05) { c.hit = true; hits++; const n = Math.hypot(c.v.x, c.v.z); drop('hit'); knock(b, c.v.x / n, c.v.z / n); play('hit', 1, 0.8); c.v.multiplyScalar(-0.25); c.v.y = 6; if (!$('say').textContent) say('Steel chair!'); }
  const r = Math.hypot(c.p.x, c.p.z);
  if (!c.hit && r < COLUMN + 0.5 && c.p.y < W.top) { c.v.x *= -0.5; c.v.z *= -0.5; c.p.x *= 1.15; c.p.z *= 1.15; play('clang', 1, 0.4); }
  if (c.p.y < 0) { play('clang', 1, 0.35); thrown = null; chair.visible = false; nextThrow = 4 + rnd() * 4; }
}

function draw(dt) {
  meshes.forEach((m, i) => { const p = W.platforms[i], q = pose(p, t), shake = p.kind === 'sink' && p.load > 0 ? Math.sin(t * 60) * 0.035 : 0; m.position.set(q.x + shake, q.y - p.h / 2, q.z); m.rotation.y = q.yaw; if (p.kind === 'belt') { const r = m.userData.r; region(m.userData.geo, 2, { ...r, x: r.x - (p.dir * t * 2 * r.w) / p.w }); } });
  for (const [m, w] of gears) m.rotation.z = t * w;
  for (const it of items) {
    if (it.state === 'there') { const q = pose(it.p, t), c = Math.cos(q.yaw), s = Math.sin(q.yaw); it.x = q.x + it.lx * c + it.lz * s; it.z = q.z - it.lx * s + it.lz * c; it.y = q.y + 0.95 + Math.sin(t * 2.4 + it.p.id) * 0.1; it.s.position.set(it.x, it.y, it.z); it.s.visible = true; const no = held.length + sent.length >= CAP || held.some((x) => x.kind === it.kind) || sent.includes(it.kind); it.s.material.opacity = no ? 0.25 : 1; it.s.scale.setScalar(0.95); }
    else if (it.state === 'held') { const a = t * 3.6 + held.indexOf(it) * 2.1; it.s.position.set(b.x + Math.cos(a) * 0.95, b.y + 0.9 + Math.sin(a * 1.4) * 0.15, b.z + Math.sin(a) * 0.95); it.s.scale.setScalar(0.62); it.s.material.opacity = it.left < 1.5 && Math.floor(t * 9) % 2 ? 0.45 : 1; }
    else if (it.state === 'loose') { it.s.position.set(...it.at); it.s.scale.setScalar(0.7); it.s.material.opacity = 0.8; } else it.s.visible = false;
  }
  const { f1, f2, head, torso } = me.userData, run = Math.hypot(b.vx, b.vz), g = b.on !== null, k = Math.sin(t * 17) * Math.min(1, run / 4) * (g ? 1 : 0.3);
  me.position.set(b.x, b.y, b.z); me.rotation.set(0, b.face, 0); if (b.stun > 0) me.rotation.set(t * 11, b.face, 0);
  f1.position.z = k * 0.26; f2.position.z = -k * 0.26; f1.position.y = 0.1 + Math.max(0, k) * 0.14; f2.position.y = 0.1 + Math.max(0, -k) * 0.14; head.position.y = 0.95 + (g ? Math.abs(k) * 0.05 : 0.04); torso.rotation.x = g ? 0.08 * Math.min(1, run / 5) : -0.15;
  const uy = under(W, b, t); shadow.position.set(b.x, uy + 0.02, b.z); shadow.material.opacity = 0.5 - Math.min(0.28, (b.y - uy) * 0.06); shadow.scale.setScalar(1 - Math.min(0.45, (b.y - uy) * 0.07));
  star.rotation.y = t * 2 + wonAt * wonAt * 6; if (won) star.position.y = W.top + 1.5 + wonAt * 1.2;

  /* The camera stays outside and looks in, so it needs no thumb of its own. */
  const r = Math.hypot(b.x, b.z);
  if (r > 2.2) { let turn = Math.atan2(b.z, b.x) - camA; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); camA += turn * (1 - Math.exp(-dt * 5)); }
  if (stick.look === undefined) nudge *= Math.exp(-dt * (run > 1 ? 1.4 : 0));
  camY += (b.y - camY) * (dt ? 1 - Math.exp(-dt * (b.y < camY ? 9 : 5)) : 1);
  const a = camA + nudge, wide = Math.min(1.25, Math.max(1, 1.05 / cam.aspect)), d = r + 8.6 * wide; cam.position.set(Math.cos(a) * d, camY + 6.3 * wide, Math.sin(a) * d);
  cam.lookAt(Math.cos(a) * r * 0.62, camY + 1.5, Math.sin(a) * r * 0.62);
  ring.position.set(b.x, b.y + 0.7, b.z); ring.quaternion.copy(cam.quaternion); if (ring.visible) ring.scale.setScalar(1 + nextThrow * 1.6);
  scene.userData.dome.position.copy(cam.position);
  gl.render(scene, cam);
  $('at').textContent = `${Math.min(100, Math.max(0, Math.round((b.y / W.top) * 100)))}% up · ${clock.toFixed(0)} s`;
  const slots = [...sent.map((k) => `<div class="slot sent"><span>${k}</span></div>`), ...held.map((i) => `<div class="slot" style="--left:${(i.left / GRACE).toFixed(3)}"><span>${i.kind}</span></div>`)]; while (slots.length < CAP) slots.push('<div class="slot"></div>'); const html = slots.join(''); if ($('got').dataset.was !== html) { $('got').innerHTML = html; $('got').dataset.was = html; }
  if (clock > saidTill && $('say').textContent) $('say').textContent = '';
}
function loop(now) {
  if (!running) return;
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; frames++; if (dt > 0.025) slow++;
  if (won) { wonAt += dt; t += dt; draw(dt); if (wonAt > 1.7) return finish(); return void requestAnimationFrame(loop); }
  acc += dt; while (acc >= STEP) { acc -= STEP; tick(); }
  draw(dt); requestAnimationFrame(loop);
}
function finish() {
  running = false; stage.classList.remove('on', 'full'); stage.hidden = true; row.classList.remove('shut'); keys.clear(); leap = false;
  runs.unshift({ s: +clock.toFixed(1), n: W.platforms.length, falls, hits, got: sent.join(' '), on: ['chair', 'fab', 'fog', 'tape', 'ink'].filter((i) => $(i).checked).join(', '), slow: Math.round((slow / Math.max(1, frames)) * 100), seed });
  try { localStorage.setItem('deplatformer-runs-1', JSON.stringify(runs.slice(0, 40))); } catch { /* this page's only */ } list();
  post.tabIndex = -1; post.focus({ preventScroll: true });
}
let runs = []; try { runs = JSON.parse(localStorage.getItem('deplatformer-runs-1')) ?? []; } catch { /* none */ }
const list = () => { $('runs').innerHTML = runs.length ? runs.map((r) => `<li>${Math.floor(r.s / 60)}:${String(Math.floor(r.s % 60)).padStart(2, '0')} for ${r.n} platforms. Falls ${r.falls}, chairs taken ${r.hits}. ${r.got ? `Left ${r.got}` : 'Left nothing'}. With ${r.on || 'no effects'}. ${r.slow}% of frames slow.</li>`).join('') : '<li>None yet.</li>'; }; list();
function start() { void hear(); $('press').hidden = true; stage.classList.add('on'); stage.focus({ preventScroll: true }); running = true; last = performance.now(); requestAnimationFrame(loop); }
function pause() { if (!running || won) return; running = false; keys.clear(); leap = false; stick.x = stick.y = 0; stage.classList.remove('on'); $('press').hidden = false; $('go').textContent = 'Keep climbing'; $('how').textContent = 'Paused.'; }

$('go').onclick = () => { if (W && !/Loading/.test($('go').textContent)) start(); };
$('full').onclick = () => { const f = stage.classList.toggle('full'); $('full').setAttribute('aria-label', f ? 'Back to the post' : 'Fill the screen'); size(); if (!running) draw(0); };
stage.addEventListener('keydown', (e) => { if (!running) return; if (e.code === 'Escape') { pause(); return; } if (/^(Arrow|Key[WASD]$|Space$)/.test(e.code)) { keys.add(e.code); e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
new IntersectionObserver(([e]) => { if (e.intersectionRatio < 0.3) pause(); }, { threshold: [0, 0.3] }).observe(stage);

const pad = $('pad'), nub = $('nub'), leapB = $('leap');
const lean = (x, y) => { const n = Math.hypot(x, y), k = Math.min(1, 46 / (n || 1)); nub.firstElementChild.style.transform = `translate(${x * k}px,${y * k}px)`; const m = Math.min(1, n / 40); stick.x = n > 6 ? (x / n) * m : 0; stick.y = n > 6 ? (-y / n) * m : 0; };
pad.addEventListener('pointerdown', (e) => { if (stick.id !== null || !running) return; stick.id = e.pointerId; pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(); stick.ox = e.clientX; stick.oy = e.clientY; nub.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;bottom:auto`; e.preventDefault(); });
pad.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) lean(e.clientX - stick.ox, e.clientY - stick.oy); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, (e) => { if (e.pointerId === stick.id) { stick.id = null; nub.style.cssText = ''; lean(0, 0); } });
leapB.addEventListener('pointerdown', (e) => { leap = true; leapB.setPointerCapture(e.pointerId); e.preventDefault(); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) leapB.addEventListener(n, () => { leap = false; });
for (const el of [stage]) for (const n of ['touchstart', 'touchmove', 'contextmenu']) el.addEventListener(n, (e) => { if (running && !(e.target instanceof HTMLButtonElement && e.target !== leapB)) e.preventDefault(); }, { passive: false });
$('view').addEventListener('pointerdown', (e) => { stick.look = e.clientX; $('view').setPointerCapture(e.pointerId); });
$('view').addEventListener('pointermove', (e) => { if (stick.look === undefined) return; nudge = Math.max(-1.2, Math.min(1.2, nudge + (e.clientX - stick.look) * 0.006)); stick.look = e.clientX; if (!running && W) draw(0); });
for (const n of ['pointerup', 'pointercancel']) $('view').addEventListener(n, () => { stick.look = undefined; });
if (matchMedia('(pointer:coarse)').matches) stage.classList.add('coarse');

function size() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
new ResizeObserver(() => { size(); if (W && !running && !stage.hidden) draw(0); }).observe(stage);
let queue = Promise.resolve(); const again = () => { queue = queue.then(build).catch((e) => { $('diag').textContent = String(e?.stack ?? e); }); };
for (const id of ['skin', 'tall', 'chair', 'fab', 'fog', 'tape', 'ink']) $(id).onchange = again;
$('deal').onclick = () => { seed = Math.floor(Math.random() * 1e6); again(); };
again();
window.bench = { get s() { return { b, t, W, held, sent, won, hits, falls, items, running }; }, tick, draw, keys, set seed(v) { seed = v; again(); }, ready: () => queue };
