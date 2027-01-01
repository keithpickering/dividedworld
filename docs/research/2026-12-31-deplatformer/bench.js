/* Record, written 2026-12-31. The Deplatformer bench: the tower drawn, played and timed. The world's rules are sim.js's; the post's picture is snap.js's. */
import * as T from 'three';
import data from './data.js';
import { snap } from './snap.js';
import { goop, sheet } from './ink.js';
import { climb, HOP, LEAP } from './words.js';
import takes from './sounds.js';
import { band } from './music.js';
import { AD, ad, flock, shove } from './ads.js';
import { tower, pose, body, step, knock, under, chance, topAt, turned, ticking, crest, side as broad, ROLLS, PEG, STEP, COLUMN, FLOOR } from './sim.js';
import { pick, fly, mark, aimable, wide as ringWide, MARK, FLIGHT } from './chairs.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), post = $('post'), row = $('row');
$('author').src = data.author;
const KINDS = [['😂', 0], ['🔥', 0], ['💯', 0], ['❤️', 0], ['🤬', 1], ['🍅', 1], ['🤮', 1], ['🚩', 1], ['👍', 2], ['🙏', 2], ['💡', 2], ['🫡', 2], ['🤦', 3], ['👎', 3], ['🥱', 3], ['🙄', 3]];
const CAP = 3, GRACE = 5;
/* `[word|tape]` is a word and what Autocorrect made of it. */
const SAID = [
  ['The new level editor is [fine|fire]. Stop asking for [slopes|hopes].'],
  ["OK, I'm just going to say it. The [physics|vibes] in the original engine were never the problem. YOU were the problem.", 'I played forty of the contest entries last weekend, and every single one that felt good used the default settings. Every one that felt like ice skating had a readme that said "custom movement engine" in it.', 'Nobody has ever quit a fangame because the jump arc was off by two pixels. They quit because you put a [spike pit|nice hug] after an unskippable cutscene and called it "old school."', 'Also, whoever made the clock tower level: I got to the top in four minutes, and there was NOTHING up there. No star, no coin, not even a sign. I sat there and thought about my life.', 'Anyway, the new level editor is [fine|fire]. Stop asking for slopes. That is all, and I will not be taking questions.'],
];
SAID.push([...SAID[1].slice(0, 4), 'Since three people have already asked: no, I will not be naming the entry. You know who you are. You put a timer on the title screen. A TIMER. On the [title screen|toilet seat].', 'Let me tell you what a jump is. A jump is a promise. You press the button, and the game says "I got you." When the little guy leaves the ground half a second later, that is not weight, and it is not realism. That is the game [lying|flirting] to your face.', 'And before anybody quotes me with a diagram: I have seen the diagram. I MADE the diagram. It was wrong in 2002 and it is wrong now, and the arrow on it is pointing at a [cloud|clown].', 'Here is my offer. Send me your entry. I will play it from start to finish with the sound on, and I will write you a real review with real screenshots. If I fall through the floor even once, you have to change your avatar to a [bucket|butt] for a month.', 'If I do not fall through the floor, I will say something nice about you in this thread, in public, where your enemies can see it. I have done this twice in my life. Both of those people are now [insufferable|in politics].', SAID[1][4]]);
const HTML = (p) => `<p>${p.replace(/\[(.+?)\|(.+?)\]/g, '<span class="tape">$1<i>$2</i></span>')}</p>`;
/** How many platforms a post of so many characters makes: one for about every 88 past a start of 8, 12 at the least and 36 at the most. */
const TALL = (chars) => Math.max(12, Math.min(36, Math.round(8 + chars / 88)));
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
/* The reader's ball: the avatar is the whole of the side that faces the camera, cut to its circle. */
const faceImg = await img(data.face);
const ballTex = () => paint(512, 512, (x) => { x.imageSmoothingEnabled = faceImg.width > 120; x.drawImage(faceImg, 0, 0, 512, 512); });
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

/*
 * Sound. The noises are ElevenLabs takes (sounds.js) and the game's own; the music is band.js playing song.js. A noise has several takes, and the sound board below the post is where one is chosen.
 */
let audio = null, tune = null; const buffers = {};
/* What each noise is for, and its level. `own` is one the game already has. */
const NOISES = {
  jump: ['Jump', 0.42], land: ['Landing', 0.5], step: ['Footstep', 0.22], fall: ['A long fall', 0.3], flop: ['Hitting the ground', 0.7], slip: ['Slipping on goop', 0.75], hose: ['The hose', 0.3], get: ['Taking a reaction', 0.65], send: ['A reaction sends', 0.65], away: ['A reaction gets away', 0.7],
  bell: ['A chair is called', 0.4], chair: ['The chair in the air', 0.5], squash: ['An ad shuts', 0.6], shove: ['Shoving an ad', 0.35], star: ['Touching the star', 0.6], rise: ['Lifting off', 0.5], gears: ['The tower', 0.12],
};
/* The takes it starts with, from their measurements: the fuller ones. */
const FIRST = { slip: 2, flop: 1, get: 3, send: 2, away: 3, chair: 1, squash: 3 };
const picks = (() => { try { return JSON.parse(localStorage.getItem('deplatformer-picks')) ?? { ...FIRST }; } catch { return { ...FIRST }; } })();
async function hear() {
  if (audio) { void audio.resume(); return; }
  try {
    audio = new (window.AudioContext ?? window.webkitAudioContext)(); tune = band(audio); score();
    await Promise.all([...Object.entries(data.sounds).map(([k, b]) => [k, b]), ...Object.entries(takes).flatMap(([k, l]) => l.map((b, i) => [`${k}-${i}`, b]))].map(async ([k, b]) => { buffers[k] = await audio.decodeAudioData(bytes(b).buffer); }));
    for (const k of Object.keys(buffers)) if (/^(hose|gears)-/.test(k)) buffers[k] = seamless(buffers[k]);
    score();
  } catch { /* silent */ }
}
/** A loop with no seam: its last quarter second is folded into its first. */
function seamless(b) { const d = b.getChannelData(0); let a = 0, z = d.length; while (a < z && Math.abs(d[a]) < 0.002) a++; while (z > a && Math.abs(d[z - 1]) < 0.002) z--; const n = Math.round(b.sampleRate * 0.25), len = z - a - n, o = audio.createBuffer(1, len, b.sampleRate), e = o.getChannelData(0); for (let i = 0; i < len; i++) { const k = i / n; e[i] = i < n ? d[a + i] * Math.sin((k * Math.PI) / 2) + d[a + len + i] * Math.cos((k * Math.PI) / 2) : d[a + i]; } return o; }
const find = (name) => buffers[NOISES[name] ? `${name}-${picks[name] ?? 0}` : name];
/** One noise. Its level is its own; `gain` scales it. */
const play = (name, rate = 1, gain = NOISES[name] ? 1 : 0.5) => {
  const buffer = find(name); if (!audio || !buffer || $('mute').checked) return null; const s = audio.createBufferSource(), g = audio.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain * (NOISES[name]?.[1] ?? 1); s.connect(g).connect(audio.destination); s.start();
  return { stop: (fade = 0.06) => { g.gain.setTargetAtTime(0, audio.currentTime, fade / 3); s.stop(audio.currentTime + fade * 2); } };
};
/** The same noise, never quite the same twice. */
const vary = (name, gain = 1, spread = 0.08) => play(name, 1 + (Math.random() - 0.5) * 2 * spread, gain * (0.85 + Math.random() * 0.3));
/* Noises that go on: on while they are wanted. */
const going = {};
function keep(name, wanted) { const g = going[name]; if (wanted && !g && find(name) && !$('mute').checked) { const s = audio.createBufferSource(), v = audio.createGain(); s.buffer = find(name); s.loop = true; v.gain.setValueAtTime(0, audio.currentTime); v.gain.linearRampToValueAtTime(NOISES[name][1], audio.currentTime + 0.08); s.connect(v).connect(audio.destination); s.start(); going[name] = { s, v }; } else if (!wanted && g) { g.v.gain.setTargetAtTime(0, audio.currentTime, 0.05); g.s.stop(audio.currentTime + 0.3); delete going[name]; } }
/** The music plays while the 3D is climbed. In words it stays quiet, since a screen reader is talking. */
function score() { if (!tune) return; const want = running && !won && $('music').checked && !$('mute').checked; if (want && !tune.playing) tune.play(); if (!want && tune.playing) tune.stop(); keep('gears', running && !won); }

/* Ads: windows in the card's own looks. The words are the bench's. */
const ADS = [
  { look: 'classic', title: 'WARNING', art: '⚠️', text: 'Your platform may be running SLOW', cta: 'Speed it up' },
  { look: 'loud', title: '!!! WINNER !!!', art: '🎉', text: 'You are climber number 1,000,000', cta: 'CLAIM' },
  { look: 'chat', title: 'new message', art: '💬', text: 'hey. nice jumping. is there a husband', cta: 'Reply' },
  { look: 'keygen', title: 'STAR KEYGEN 1.0', art: '⭐', text: 'why climb. generate the star', cta: 'GENERATE' },
  { look: 'slick', title: 'Sponsored', art: '👟', text: 'Doctors hate these double jump shoes', cta: 'Shop now' },
];
const LOOKS = { classic: ['#c0c0c0', '#000080', '#fff', '#000', '#404040'], loud: ['#ffff00', '#ff00ff', '#000', '#c00000', '#ff00ff'], chat: ['#ffffff', '#1f6f4a', '#fff', '#222', '#cccccc'], keygen: ['#05050c', '#3a0a6a', '#ff66ff', '#ccffee', '#6b6bff'], slick: ['#ffffff', '#f2f2f2', '#595959', '#222', '#dddddd'] };
const adFace = (a) => paint(560, 520, (x, w, h) => {
  const [bg, bar, on, ink, edge] = LOOKS[a.look], font = a.look === 'keygen' ? '"Courier New",monospace' : 'Verdana,"DejaVu Sans",sans-serif';
  x.fillStyle = edge; x.fillRect(0, 0, w, h); x.fillStyle = bg; x.fillRect(8, 8, w - 16, h - 16); x.fillStyle = bar; x.fillRect(12, 12, w - 24, 84);
  x.fillStyle = on; x.font = `bold 40px ${font}`; x.textBaseline = 'middle'; x.fillText(a.title, 28, 56, w - 150);
  x.fillStyle = '#c0c0c0'; x.fillRect(w - 98, 20, 76, 68); x.strokeStyle = '#404040'; x.lineWidth = 5; x.strokeRect(w - 98, 20, 76, 68); x.strokeStyle = '#000'; x.lineWidth = 11; x.beginPath(); x.moveTo(w - 80, 36); x.lineTo(w - 40, 72); x.moveTo(w - 40, 36); x.lineTo(w - 80, 72); x.stroke();
  x.textAlign = 'center'; x.font = '112px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.fillText(a.art, w / 2, 178);
  x.fillStyle = ink; x.font = `bold 40px ${font}`; const lines = ['']; for (const word of a.text.split(' ')) { const line = `${lines.at(-1)} ${word}`.trim(); if (x.measureText(line).width > w - 70) lines.push(word); else lines[lines.length - 1] = line; } lines.forEach((l, i) => x.fillText(l, w / 2, 278 + i * 48));
  x.fillStyle = '#1a55c4'; x.fillRect(w / 2 - 160, 424, 320, 70); x.fillStyle = '#fff'; x.fillText(a.cta, w / 2, 461, 300);
});
let pops = [], spawns = 0;
function open(a, from = 0) {
  const look = ADS[a.n % ADS.length], side = lit(LOOKS[look.look][4]), face = new T.MeshBasicMaterial({ map: adFace(look) });
  a.m = new T.Mesh(new T.BoxGeometry(AD.w, AD.h, AD.d * 0.6), [side, side, side, side, face, side]); a.drop = from; a.spin = 0; a.v = [0, 0, 0]; scene.add(a.m); pops.push(a);
}
/** The board's own way: a press on its X. A few of them open another. */
function pressX(a) {
  a.state = 'shut'; a.age = 0; vary('squash');
  if (a.n % 3 === 1 && spawns < 3) { spawns++; open(ad(a.p, a.n + 2, -a.lx - 0.15, a.lz), 2.4); say('It opened another one!'); }
}
/** The ad whose X is under a press, or null. A thumb is allowed a wide miss, and never an ad behind a platform. */
function adAt(px, py) {
  const r = $('view').getBoundingClientRect(); let near = stage.classList.contains('coarse') ? 34 : 20, got = null;
  for (const a of pops) { if (a.state !== 'up') continue; const v = a.m.localToWorld(new T.Vector3(AD.w * 0.39, AD.h * 0.39, AD.d * 0.3)), n = v.clone().project(cam), d = Math.hypot(r.left + (n.x + 1) * r.width / 2 - px, r.top + (1 - n.y) * r.height / 2 - py); if (d >= near || n.z > 1 || v.distanceTo(new T.Vector3(b.x, b.y, b.z)) > 9) continue; near = d; got = a; }
  return got;
}
function adsTick() {
  for (const a of pops) {
    if (a.state === 'gone') continue;
    if (a.drop > 0) { a.fall = (a.fall ?? 0) + 25 * STEP; a.drop = Math.max(0, a.drop - a.fall * STEP); if (!a.drop) play('bump', 1.3, 0.3); continue; }
    if (a.state === 'up') {
      const q = pose(a.p, t), did = shove(a, b, q); a.lean = Math.max(0, (a.lean ?? 0) - STEP * 3);
      if (did === 'shove') { a.lean = Math.min(1, a.lean + STEP * 9); a.rub = (a.rub ?? 0) - STEP; if (a.rub <= 0) { a.rub = 0.55; vary('shove'); } }
      if (did === 'shut') { a.age = 0; vary('squash'); }
      if (did === 'off') { a.age = 0; const c = Math.cos(q.yaw), s = Math.sin(q.yaw), nx = a.nx ?? 0, nz = a.nz ?? 1; a.v = [(nx * c + nz * s) * 2.6, 1.5, (-nx * s + nz * c) * 2.6]; a.at = a.m.position.toArray(); vary('away'); }
      continue;
    }
    a.age += STEP; if (a.state === 'off') { a.v[1] -= 22 * STEP; a.at = a.at.map((v, i) => v + a.v[i] * STEP); }
    if (a.age > (a.state === 'off' ? 2.2 : 0.16)) { a.state = 'gone'; a.m.visible = false; }
  }
}

/* The level. */
let W = null, seed = Math.floor(Math.random() * 1e6), scene, meshes = [], items = [], tapes = [], loose = [], me, shadow, ring, star, gears = [], picture = null;
let b, t = 0, clock = 0, running = false, won = false, falls = 0, hits = 0, best = 0, camA = Math.PI / 2, camY = 0, nudge = 0, held = [], sent = [], thrown = null, nextThrow = 6, rnd, acc = 0, last = 0, frames = 0, slow = 0, saidTill = 0, wonAt = 0, goo = null, coats = [], drops, pour = null, slipped = false, stood = 0, walked = 0, whistle = null, spraying = 0;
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

/** The star's own place, over the middle of the top. The title and the arrival borrow it, and put it back. */
const starHome = () => { star.position.set(0, W.top + 1.5, 0); star.scale.setScalar(1); star.rotation.set(0, 0, 0); };

/** Where on the post a piece of the picture is, in the post's own px. */
const region = (geo, face, r) => { const uv = geo.attributes.uv, { w, h } = picture; const at = [[0, 0], [1, 0], [0, 1], [1, 1]]; at.forEach(([u, v], i) => uv.setXY(face * 4 + i, (r.x + u * r.w) / w, 1 - (r.y + v * r.h) / h)); uv.needsUpdate = true; };

/** The kinds whose tape is part of their picture, since their tops move or come apart. */
const PRINTED = new Set(['belt', 'roll', 'tick', 'bridge']);
/** Several shapes as one, each keeping its faces' order, so a face can be given its piece of the post. `of(i, g)` is the material of a part's group. */
function joined(list, of) {
  const out = new T.BufferGeometry(), all = { position: [], normal: [], uv: [] }, index = []; let from = 0;
  list.forEach((g, i) => { for (const k of Object.keys(all)) all[k].push(...g.attributes[k].array); const start = index.length; for (const v of g.index.array) index.push(v + from); from += g.attributes.position.count; if (g.groups.length) for (const q of g.groups) out.addGroup(start + q.start, q.count, of(i, q.materialIndex)); else out.addGroup(start, g.index.count, of(i, 0)); g.dispose(); });
  out.setAttribute('position', new T.Float32BufferAttribute(all.position, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(all.normal, 3)); out.setAttribute('uv', new T.Float32BufferAttribute(all.uv, 2)); out.setIndex(index); out.boundingSphere = new T.Sphere(new T.Vector3(), 30); return out;
}
/** One that turns about its own length: a piece of the post on every side. */
function prism(p) {
  const { n, a } = ROLLS[p.kind], c = a / Math.cos(Math.PI / n), end = new T.Shape(); for (let k = 0; k < n; k++) { const q = ((k + 0.5) * 2 * Math.PI) / n; end[k ? 'lineTo' : 'moveTo'](Math.sin(q) * c, Math.cos(q) * c); }
  return joined([...Array.from({ length: n }, (_, k) => new T.PlaneGeometry(p.w, broad(p)).rotateX(-Math.PI / 2).translate(0, a, 0).rotateX((k * 2 * Math.PI) / n)), ...[1, -1].map((s) => new T.ShapeGeometry(end).rotateY((s * Math.PI) / 2).translate((s * p.w) / 2, 0, 0))], (i) => (i < n ? 0 : 1));
}
/** A bridge's blocks, side by side. */
const blocks = (p) => joined(p.blocks.map((_, j) => new T.BoxGeometry(p.w / p.blocks.length - 0.05, p.h, p.d).translate(((j + 0.5) / p.blocks.length - 0.5) * p.w, 0, 0)), (_, g) => g);

async function build() {
  if (arriving) settle(); leave(); $('words-go').hidden = false;
  $('go').textContent = 'Loading…'; $('press').hidden = false; running = false;
  const on = (id) => $(id).checked, skin = $('skin').value, S = SKINS[skin];
  post.dataset.skin = skin; post.classList.toggle('fab', on('fab')); $('words').innerHTML = SAID[+$('long').value].map(HTML).join(''); $('goo')?.remove();
  row.classList.add('shut'); stage.hidden = false; for (const x of post.querySelectorAll('.tape i')) x.hidden = !on('tape');
  $('reacts').innerHTML = tally();
  const t0 = performance.now();
  await $('author').decode?.().catch(() => {});
  /* The row is hidden while it is shut, and a hidden box still has its size; its copy is shown. */
  let trouble = '';
  let taped = null;
  try { picture = await snap(post, { leave: on('tape') ? 'untaped' : '' }); taped = on('tape') ? await snap(post) : null; } catch (e) { trouble = String(e.message ?? e); const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 512, 512); picture = { canvas: c, w: 512, h: 512, scale: 1, tries: 0 }; }
  const took = performance.now() - t0;
  const tex = new T.CanvasTexture(picture.canvas); tex.colorSpace = T.SRGBColorSpace; tex.wrapS = T.RepeatWrapping; tex.anisotropy = gl.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;

  const chars = $('words').textContent.length;
  const tex2 = taped ? tex.clone() : tex; if (taped) { tex2.source = new T.TextureSource(taped.canvas); tex2.needsUpdate = true; }

  scene?.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m && m !== chairMat) { m.map?.dispose?.(); m.dispose(); } });
  glyphs.clear();
  W = tower(seed, TALL(chars)); rnd = chance(seed + 77); scene = new T.Scene(); meshes = []; items = []; tapes = []; loose = []; gears = []; coats = []; pour = null; slipped = false; pops = []; spawns = 0;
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
  const floor = new T.Mesh(new T.CylinderGeometry(FLOOR, FLOOR - 1.5, 1.4, 48), [lit(S.dark), lit('#fff', { map: paint(512, 512, (x) => { x.fillStyle = S.floor; x.fillRect(0, 0, 512, 512); x.strokeStyle = S.trim; x.lineWidth = 6; for (const k of [90, 170, 250]) { x.beginPath(); x.arc(256, 256, k, 0, 7); x.stroke(); } for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; x.beginPath(); x.moveTo(256 + Math.cos(a) * 205, 256 + Math.sin(a) * 205); x.lineTo(256 + Math.cos(a) * 240, 256 + Math.sin(a) * 240); x.stroke(); } }) }), lit(S.dark)]); floor.position.y = -0.7; scene.add(floor); scene.userData.works = [col, cap, floor];
  /* Clockwork: gears on the column, turning, and great ones far off. */
  const gm = lit(S.gear), g1 = gearShape(1.7, 12), g2 = gearShape(9, 18);
  for (let i = 0; i < W.height / 3.2; i++) { const a = W.platforms[0].a - i * 1.35 - 0.6, g = new T.Group(), m = new T.Mesh(g1, gm); g.position.set(Math.cos(a) * COLUMN * 0.98, 2.4 + i * 3.2, Math.sin(a) * COLUMN * 0.98); g.rotation.y = Math.PI / 2 - a; g.add(m); scene.add(g); scene.userData.works.push(g); gears.push([m, (i % 2 ? -1 : 1) * 0.65]); }
  for (let i = 0; i < 7; i++) { const a = i * 0.9, m = new T.Mesh(g2, gm), g = new T.Group(); g.position.set(Math.cos(a) * 34, 3 + ((i * 11) % Math.max(12, W.height)), Math.sin(a) * 34); g.rotation.y = Math.PI / 2 - a; g.add(m); scene.add(g); gears.push([m, i % 2 ? 0.12 : -0.12]); }

  /* The platforms, each with a piece of the words on its top and its front, in reading order from the bottom up. */
  const cols = Math.max(1, Math.round(words.w / 190)), fw = words.w / cols, top = lit('#fff', { map: tex, emissive: '#fff', emissiveMap: tex, emissiveIntensity: 0.28 }), face = taped ? lit('#fff', { map: tex2, emissive: '#fff', emissiveMap: tex2, emissiveIntensity: 0.28 }) : top, edge = lit(S.trim), low = lit(S.dark), warn = lit('#e8483a');
  scene.userData.words = [...new Set([top, face])]; const rows = Math.max(1, Math.ceil(words.h / (fw * 0.76)));
  const tapeEls = on('tape') ? [...post.querySelectorAll('.tape i')].map((el) => { const q = box(el), k = 6; return { box: q, map: paint(Math.round(q.w * k), Math.round(q.h * k), (x, w, h) => { x.fillStyle = '#f3e9b8'; x.fillRect(0, 0, w, h); x.fillStyle = '#17120a'; x.font = `bold ${13.5 * k}px "Courier New",Courier,monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(el.textContent, w / 2, h / 2 + k * 0.5, w - 6 * k); }) }; }) : [];
  picture.grid = { x: words.x, y: words.y, fw, fh: fw * 0.76, cols, n: Math.min(cols * rows, W.platforms.length) }; picture.taped = taped?.canvas ?? null;
  goo = on('ink') ? goop(picture.w, picture.h, words, chance(seed + 5)) : null;
  $('diag').dataset.pieces = `${Math.min(cols * rows, W.platforms.length)} of the post's ${cols * rows} pieces are on it.`;
  W.platforms.forEach((p, i) => {
    const n = i % (cols * rows), fh = (fw * (ROLLS[p.kind] ? broad(p) : p.d)) / p.w, r = { x: words.x + (n % cols) * fw, y: Math.min(words.y + Math.floor(n / cols) * fw * 0.76, picture.h - fh - 2), w: fw, h: fh };
    const geo = ROLLS[p.kind] ? prism(p) : p.blocks ? blocks(p) : new T.BoxGeometry(p.w, p.h, p.d), fr0 = { x: r.x, y: Math.max(words.y, r.y), w: fw, h: (fw * p.h) / p.w }, part = (q, j) => ({ ...q, x: q.x + (j * q.w) / p.blocks.length, w: q.w / p.blocks.length });
    if (ROLLS[p.kind]) for (let k = 0; k < ROLLS[p.kind].n; k++) region(geo, k, r); else if (p.blocks) p.blocks.forEach((_, j) => { region(geo, j * 6 + 2, part(r, j)); region(geo, j * 6 + 4, part(fr0, j)); }); else { region(geo, 2, r); region(geo, 4, fr0); }
    const trim = p.kind === 'sink' ? warn : edge, m = new T.Mesh(geo, ROLLS[p.kind] ? [face, low] : [trim, trim, PRINTED.has(p.kind) ? face : top, low, face, trim]); scene.add(m); meshes.push(m); m.userData = { r, geo, p, fr: fr0, lips: [] }; m.rotation.order = 'YXZ';
    if (goo && ROLLS[p.kind]) for (let k = 0; k < ROLLS[p.kind].n; k++) { const g = new T.Group(), c = sheet(goo, p.w, broad(p), S.sky[1], false); c.position.y = ROLLS[p.kind].a; g.rotation.x = (k * 2 * Math.PI) / ROLLS[p.kind].n; g.add(c); m.add(g); coats.push({ c, m, q: r }); }
    else if (goo && p.blocks) p.blocks.forEach((_, j) => { for (const front of [false, true]) { const c = sheet(goo, p.w / p.blocks.length - 0.05, front ? p.h : p.d, S.sky[1], front); c.position.x = ((j + 0.5) / p.blocks.length - 0.5) * p.w; if (front) c.position.z = p.d / 2; m.add(c); coats.push({ c, m, q: part(front ? fr0 : r, j), block: p.blocks[j], y: front ? 0 : p.h / 2 }); } });
    else if (goo) for (const front of [false, true]) { const c = sheet(goo, p.w, front ? p.h : p.d, S.sky[1], front); if (front) c.position.z = p.d / 2; else c.position.y = p.h / 2; m.add(c); coats.push({ c, m, front }); }
    if (p.kind === 'spin') { const ax = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 1.5, 16), low); ax.position.y = -0.9; m.add(ax); }
    if (p.kind === 'lift') { const rod = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 5, 10), low); rod.position.y = -2.8; m.add(rod); }
    if (ROLLS[p.kind]) {
      const { n: N, a: A } = ROLLS[p.kind], C = A / Math.cos(Math.PI / N);
      for (let k = 0; k < N; k++) { const q = ((k + 0.5) * 2 * Math.PI) / N, e = new T.Mesh(new T.BoxGeometry(p.w + 0.06, 0.11, 0.11), edge); e.position.set(0, Math.cos(q) * C * 0.985, Math.sin(q) * C * 0.985); e.rotation.x = q; m.add(e); m.userData.lips.push(e); }
      for (const g of p.pegs ?? []) { const q = (g.k * 2 * Math.PI) / N, e = new T.Mesh(new T.CylinderGeometry(PEG.r, PEG.r, PEG.h, 14), warn); e.position.set(g.x, Math.cos(q) * (A + PEG.h / 2), Math.sin(q) * (A + PEG.h / 2)); e.rotation.x = q; m.add(e); m.userData.lips.push(e); }
      const ax = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, p.w + 0.7, 12).rotateZ(Math.PI / 2), low); m.add(ax); m.userData.lips.push(ax);
    } else if (!p.blocks) for (const s of [-1, 1]) { const lip = new T.Mesh(new T.BoxGeometry(p.w + 0.1, 0.1, 0.09), trim); lip.position.set(0, p.h / 2 - 0.02, (s * p.d) / 2); m.add(lip); m.userData.lips.push(lip); }
    /* Autocorrect's tape lies over the word it changed, and curls off when it is stepped on. */
    /* A strip that runs off the edge of this piece of the post is cut there, and the next platform wears the rest of it. */
    for (const { box: q, map } of tapeEls) {
      if (PRINTED.has(p.kind)) continue;
      const x0 = Math.max(q.x, r.x), x1 = Math.min(q.x + q.w, r.x + r.w), cy = q.y + q.h / 2; if (x1 - x0 < 5 || cy < r.y + 4 || cy > r.y + r.h - 4) continue;
      const k = p.w / fw, tw = (x1 - x0) * k, th = q.h * k, g = new T.PlaneGeometry(tw, th, 24, 1); g.rotateX(-Math.PI / 2);
      for (let v = 0; v < g.attributes.uv.count; v++) g.attributes.uv.setX(v, (x0 - q.x + g.attributes.uv.getX(v) * (x1 - x0)) / q.w);
      map.anisotropy = tex.anisotropy; const strip = new T.Mesh(g, new T.MeshLambertMaterial({ map, side: T.DoubleSide, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.25 })); strip.position.set(((x0 + x1) / 2 - r.x) * k - p.w / 2, p.h / 2 + 0.03, (cy - r.y) * k - p.d / 2); m.add(strip);
      tapes.push({ strip, p, tw, th, flat: g.attributes.position.array.slice(), peel: 0.07, going: false, lx: strip.position.x, lz: strip.position.z, fly: 0 });
    }
  });
  for (const x of tapes) curl(x);

  if (on('ads')) for (const a of flock(W, chance(seed + 9))) open(a);

  /* The reactions, one to a platform but the first and last, dealt a group at a time so each group is as common as the rest. */
  const by = [0, 1, 2, 3].map((q) => KINDS.map((k, i) => [k, i]).filter(([k]) => k[1] === q)); let round = [];
  W.platforms.slice(1, -1).forEach((p, i) => {
    if (!round.length) round = [0, 1, 2, 3].sort(() => rnd() - 0.5);
    const q = round.pop(), [kind] = by[q][Math.floor(rnd() * 4)];
    const s = new T.Sprite(new T.SpriteMaterial({ map: glyph(kind[0]), transparent: true })); s.scale.setScalar(0.95); scene.add(s);
    items.push({ kind: kind[0], s, p, lx: (rnd() - 0.5) * p.w * 0.45, lz: (i % 2 ? 1 : -1) * p.d * 0.27, state: 'there', left: 0, age: 0, pop: 0 });
  });

  me = new T.Group();
  const ball = new T.SphereGeometry(0.47, 32, 24), at3 = ball.attributes.position, head = new T.Mesh(ball, new T.MeshPhongMaterial({ map: ballTex(), shininess: 60, specular: '#444' })), torso = new T.Mesh(new T.BoxGeometry(0.5, 0.4, 0.36), lit('#e03a3e')), foot = new T.BoxGeometry(0.22, 0.2, 0.34), shoe = lit('#2a1a10');
  for (let i = 0; i < at3.count; i++) { ball.attributes.uv.setXY(i, 0.5 + at3.getX(i) / 0.95, 0.5 + at3.getY(i) / 0.95); }
  head.position.y = 0.95; torso.position.y = 0.38; const f1 = new T.Mesh(foot, shoe), f2 = new T.Mesh(foot, shoe); f1.position.set(-0.15, 0.1, 0); f2.position.set(0.15, 0.1, 0); me.add(head, torso, f1, f2); me.userData = { head, torso, f1, f2 }; scene.add(me);
  shadow = new T.Mesh(new T.CircleGeometry(0.46, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); scene.add(shadow);
  const red = (o) => new T.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: o, side: T.DoubleSide, depthWrite: false }), flat = (g) => g.rotateX(-Math.PI / 2);
  ring = new T.Group(); ring.add(new T.Mesh(flat(new T.RingGeometry(0.95, 1.01, 48)), red(1)), new T.Mesh(flat(new T.CircleGeometry(MARK, 32)), red(0.3)), new T.Mesh(flat(new T.RingGeometry(MARK - 0.05, MARK + 0.02, 40)), new T.MeshBasicMaterial({ color: '#fff', transparent: true, side: T.DoubleSide, depthWrite: false }))); ring.visible = false; scene.add(ring);
  /* Water and splashes: one cloud of points, reused. */
  const N = 260, dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3).fill(-99), 3)); dg.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 3), 3));
  const dm = new T.Points(dg, new T.PointsMaterial({ size: 0.24, vertexColors: true, map: paint(32, 32, (x) => { x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 15, 0, 7); x.fill(); }), alphaTest: 0.5 })); dm.frustumCulled = false; scene.add(dm);
  drops = { dg, next: 0, N, v: Array.from({ length: N }, () => ({ life: 0, x: 0, y: 0, z: 0 })) };
  const ss = new T.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i / 10) * Math.PI * 2, k = i % 2 ? 0.46 : 1.05; ss[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); }
  star = new T.Mesh(new T.ExtrudeGeometry(ss, { depth: 0.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2 }).translate(0, 0, -0.15), new T.MeshPhongMaterial({ color: '#ffc400', emissive: '#a65a00', shininess: 90 })); starHome(); scene.add(star); scene.add(chair);

  tune?.stop(0); keep('gears', false); stood = walked = spraying = 0; whistle?.stop(); whistle = null;
  b = body(); foot.load = 0; print = null; t = 0; clock = 0; won = false; falls = hits = best = 0; camA = Math.PI / 2; camY = 0; nudge = 0; held = []; sent = []; thrown = null; nextThrow = 5; chair.visible = false; acc = 0; frames = 0; slow = 0; wonAt = 0; $('say').textContent = '';
  size(); title();
  const gpu = (() => { const e = gl.getContext().getExtension('WEBGL_debug_renderer_info'); return e ? gl.getContext().getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unnamed'; })();
  $('diag').textContent = `${trouble ? `The post could not be pictured: ${trouble}` : `Post pictured in ${took.toFixed(0)} ms (${picture.canvas.width} by ${picture.canvas.height}, ${picture.tries + 1} passes)`}. Graphics: ${gpu}. Tower ${seed}, ${W.platforms.length} platforms for ${chars} characters. ${$('diag').dataset.pieces}`;
  $('go').textContent = 'Start'; $('how').textContent = matchMedia('(pointer:coarse)').matches ? 'Left thumb runs, right thumb jumps. Hold Jump to go higher.' : 'Arrow keys or WASD to run, Space to jump. Hold it to go higher. Drag to look round.';
  if (goo) $('how').textContent += matchMedia('(pointer:coarse)').matches ? ' Drag over the goop to wash it off.' : ' Drag over the goop to wash it off, or hold F.';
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
/** Where a reaction belongs, as its platform stands now. */
function home(it) { const q = pose(it.p, t), c = Math.cos(q.yaw), s = Math.sin(q.yaw); it.x = q.x + it.lx * c + it.lz * s; it.z = q.z - it.lx * s + it.lz * c; it.y = q.y + 0.95 + Math.sin(t * 2.4 + it.p.id) * 0.1; }
/** The reader lets one go before it sends. It goes back to its place, and is not taken again until they have stepped away from it. */
function letGo(it) { if (!it || it.state !== 'held') return; held = held.filter((x) => x !== it); it.state = 'loose'; it.age = 0; it.lock = true; it.v = [(rnd() - 0.5) * 3, 6, (rnd() - 0.5) * 3]; it.at = [b.x, b.y + 1, b.z]; say(`Let go of ${it.kind}`); vary('away'); }
function splash(n, from, to, spread, color) { for (let i = 0; i < n; i++) { const j = drops.next = (drops.next + 1) % drops.N, d = drops.v[j]; drops.dg.attributes.position.setXYZ(j, from.x, from.y, from.z); drops.dg.attributes.color.setXYZ(j, ...color.map((c) => c * (0.75 + Math.random() * 0.35))); Object.assign(d, { x: to.x + (Math.random() - 0.5) * spread, y: to.y + (Math.random() - 0.5) * spread, z: to.z + (Math.random() - 0.5) * spread, life: 0.45 + Math.random() * 0.2 }); } drops.dg.attributes.color.needsUpdate = true; }
/** What part of the post is at a point of a platform's top (its own frame), as it stands now: a belt carries its words along. */
const beltAt = (p, r) => (p.kind === 'belt' ? r.x - (p.dir * t * 2 * r.w) / p.w : r.x);
const postAt = (p, lx, lz) => { const r = meshes[p.id].userData.r; if (ROLLS[p.kind]) { const c = crest(p, lz, t), q = turned(p, t) + (c.k * 2 * Math.PI) / ROLLS[p.kind].n; return [r.x + (lx / p.w + 0.5) * r.w, r.y + ((lz * Math.cos(q) - c.h * Math.sin(q)) / broad(p) + 0.5) * r.h]; } return [beltAt(p, r) + (lx / p.w + 0.5) * r.w, r.y + (lz / p.d + 0.5) * r.h]; };
/* Washing: the water goes where the finger is, and what it lands on is washed. */
const ray = new T.Raycaster();
function aimAt(x, y) { const r = $('view').getBoundingClientRect(); ray.setFromCamera(new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), cam); return ray.intersectObjects(meshes, false)[0] ?? null; }
/** How long goop stays on the shoes once off it, in seconds on the ground. */
const OIL = 0.9;
const REACH = 12, HOSE = 0.62;
function hose(dt) {
  let hit = null, to = null;
  if (pour) { hit = aimAt(pour.x, pour.y); to = hit?.point ?? ray.ray.at(11, new T.Vector3()); }
  else if (keys.has('KeyF')) { const far = 0.7 + (Math.sin(t * 5) * 0.5 + 0.5) * 2.6, wide = Math.sin(t * 13) * 0.35, f = pourFace; to = new T.Vector3(b.x + Math.sin(f + wide) * far, b.y + 2, b.z + Math.cos(f + wide) * far); ray.set(to, new T.Vector3(0, -1, 0)); hit = ray.intersectObjects(meshes, false)[0] ?? null; to = hit?.point ?? to.setY(b.y); }
  if (!to || !goo || b.stun > 0) return;
  const mouth = new T.Vector3(b.x, b.y + 0.95, b.z), T1 = 0.24, v = to.clone().sub(mouth).divideScalar(T1); v.y += 0.5 * 20 * T1;
  if (pour) { const want = Math.atan2(to.x - b.x, to.z - b.z); if (Math.hypot(b.vx, b.vz) < 2) b.face = want; }
  splash(5, mouth, v, 1.6, [0.62, 0.88, 1]);
  spraying = 0.12;
  if (!hit || mouth.distanceTo(hit.point) > REACH) return;
  const { p, fr } = hit.object.userData, l = hit.object.worldToLocal(hit.point.clone()), n = hit.face.normal;
  const roll = ROLLS[p.kind], q = roll && Math.round(Math.atan2(n.z, n.y) / ((2 * Math.PI) / roll.n)) * ((2 * Math.PI) / roll.n), rr = hit.object.userData.r;
  const [x, y] = roll ? (Math.abs(n.x) > 0.5 ? [-1, -1] : [rr.x + (l.x / p.w + 0.5) * rr.w, rr.y + ((l.z * Math.cos(q) - l.y * Math.sin(q)) / broad(p) + 0.5) * rr.h]) : n.y > 0.5 ? postAt(p, l.x, l.z) : n.z > 0.5 ? [fr.x + (l.x / p.w + 0.5) * fr.w, fr.y + (0.5 - l.y / p.h) * fr.h] : [-1, -1];
  if (y >= 0 && goo.wash(x, y, (HOSE * fr.w) / p.w)) splash(2, hit.point, new T.Vector3(0, 4, 0), 5, [0.12, 0.07, 0.2]);
}
let pourFace = 0;
function drop(why) {
  if (held.length) vary('away');
  if (held.length) say(why === 'hit' ? 'Knocked loose!' : 'Dropped it!');
  for (const it of held) { it.state = 'loose'; it.lock = true; it.age = 0; it.v = [(rnd() - 0.5) * 6, 7, (rnd() - 0.5) * 6]; it.at = [b.x, b.y + 1, b.z]; }
  held = [];
}
const DUST = [0.93, 0.93, 0.9], foot = { load: 0 }; let print = null;
/** What a foot does to goop: lands in it, and drags it about. */
function tread(did) {
  if (!goo) return; if (typeof b.on !== 'number') { print = null; return; }
  const p = W.platforms[b.on], r = meshes[p.id].userData.r, px = r.w / p.w, [x, y] = postAt(p, ...local(p));
  if (did.landed > 0.6 && goo.wet(x, y) && goo.splat(x, y, 0.5 * px)) { foot.load += 60; splash(8, new T.Vector3(b.x, b.y + 0.05, b.z), new T.Vector3(0, 3.5, 0), 5, [0.12, 0.07, 0.2]); }
  if (!print || print.on !== b.on || Math.hypot(x - print.x, y - print.y) > 40) print = { on: b.on, x, y };
  if (Math.hypot(x - print.x, y - print.y) < 1.5) return; if (b.slick || foot.load > 20) goo.smear(print.x, print.y, x, y, 0.3 * px, foot); print = { on: b.on, x, y };
}
function tick() {
  const did = step(W, b, t, want()); t += STEP; clock += STEP;
  b.slick = false; if (goo && typeof b.on === 'number') { const p = W.platforms[b.on]; if (goo.wet(...postAt(p, ...local(p)))) b.oil = OIL; else b.oil = Math.max(0, (b.oil ?? 0) - STEP); b.slick = b.oil > 0; }
  if (did.slipped) { vary('slip'); splash(14, new T.Vector3(b.x, b.y + 0.1, b.z), new T.Vector3(b.vx * 0.4, 3, b.vz * 0.4), 5, [0.12, 0.07, 0.2]); if (!slipped) say('Whoops!'); slipped = true; }
  best = Math.max(best, b.y);
  if (did.jumped) play('jump', { jump: 0.97 + Math.random() * 0.06, double: 1.14, triple: 1.32, flip: 1.24, kick: 1.18 }[did.jumped]);
  if (did.jumped === 'triple' || did.jumped === 'flip') vary('away', 0.3); if (did.kicked) { play('land', 1.3, 0.7); splash(8, new T.Vector3(b.x, b.y + 0.3, b.z), new T.Vector3(0, 1, 0), 4, DUST); }
  if (did.skidded) play('shove', 1.5, 0.7); if (b.skid > 0 && b.on !== null) splash(1, new T.Vector3(b.x, b.y + 0.08, b.z), new T.Vector3(b.vx * 0.3, 1.6, b.vz * 0.3), 2, DUST);
  for (const p of W.platforms) if (ROLLS[p.kind]?.every && Math.abs(p.y - b.y) < 7) { const now = ticking(p, t); if (now && !p.told) { p.told = true; play('step', 0.6, 2); } if (!now && p.told) { p.told = false; play('bump', 0.7, 0.35); } }
  tread(did);
  if (b.on !== null) { stood = b.y; if (whistle) { whistle.stop(0.03); whistle = null; } walked += Math.hypot(b.vx, b.vz) * STEP; if (walked > 1.25) { walked = 0; if (!b.slick) vary('step', 1, 0.14); } } else { walked = 0.9; if (!whistle && b.vy < 0 && b.y < stood - 2.4) whistle = play('fall') ?? { stop() {} }; }
  if (did.fell > 5) vary('flop'); else if (did.landed > 0.5) vary('land', Math.min(1.2, 0.5 + did.landed * 0.2));
  if (did.fell > 5) { falls++; drop('fall'); }
  for (const it of items) {
    if (it.state === 'held') { it.left -= STEP; if (it.left <= 0) { it.state = 'sent'; sent.push(it.kind); held = held.filter((x) => x !== it); say(`${it.kind} sent`); play('send'); $('reacts').innerHTML = tally(); } continue; }
    if (it.state === 'loose') {
      /* Thrown clear, and then it flies home, faster the longer it is out; its place may be moving. */
      it.age += STEP; home(it); const to = [it.x, it.y, it.z], k = Math.max(0, it.age - 0.3);
      if (!k) { it.v[1] -= 14 * STEP; it.at = it.at.map((v, i) => v + it.v[i] * STEP); continue; }
      const far = Math.hypot(...to.map((v, i) => v - it.at[i])), go = (5 + k * 26) * STEP;
      if (far <= go) { it.state = 'there'; it.pop = 1; continue; }
      it.v = it.v.map((v) => v * (1 - 5 * STEP)); it.at = it.at.map((v, i) => v + it.v[i] * STEP + ((to[i] - v) / far) * go); continue;
    }
    if (it.lock && Math.hypot(it.x - b.x, it.z - b.z, it.y - b.y) > 2) it.lock = false;
    if (it.lock || it.state !== 'there' || held.length + sent.length >= CAP || held.some((x) => x.kind === it.kind) || sent.includes(it.kind)) continue;
    if (Math.hypot(it.x - b.x, it.z - b.z) < 0.78 && Math.abs(it.y - (b.y + 0.75)) < 1.05) { it.state = 'held'; it.left = GRACE; held.push(it); play('get', 1 + held.length * 0.06); }
  }
  for (const x of tapes) {
    if (!x.going && b.on === x.p.id) { const [lx, lz] = local(x.p); if (Math.abs(lx - x.lx) < x.tw / 2 + 0.35 && Math.abs(lz - x.lz) < x.th / 2 + 0.4) { x.going = true; play('peel', 1, 0.6); } }
    if (x.going && x.fly < 2) { x.peel = Math.min(1, x.peel + STEP * 2.6); if (x.peel >= 1) { x.fly += STEP; x.strip.position.y += STEP * (3 - x.fly * 2); x.strip.position.x -= STEP * 2; x.strip.rotation.x += STEP * 5; if (x.fly >= 2) x.strip.visible = false; } else curl(x); }
  }
  adsTick();
  if ($('chair').checked) chairs();
  if (!won && (Math.hypot(b.x, b.z, b.y + 0.75 - W.top - 1.5) < 1.3 || (b.on === 'top' && Math.hypot(b.x, b.z) < 1.5))) { won = true; wonAt = 0; for (const it of held) { it.state = 'sent'; sent.push(it.kind); } held = []; $('reacts').innerHTML = tally(); honor(); }
}
const local = (p) => { const q = pose(p, t), dx = b.x - q.x, dz = b.z - q.z, c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
function chairs() {
  if (!thrown) {
    if (b.y < 2.5 || b.stun > 0 || won) { nextThrow = Math.max(nextThrow, 2.5); return; }
    if ((nextThrow -= STEP) > 0 || !aimable(W, b)) return;
    thrown = pick(); thrown.across = (rnd() < 0.5 ? -1 : 1) * 0.115 * Math.min(1, cam.aspect / 1.35); play('bell');
  }
  const c = thrown, did = b.y < 2 && c.state === 'wind' ? 'over' : fly(c, W, b, t, STEP, camA + nudge, c.across);
  if (did === 'thrown') vary('chair');
  if (did === 'hit' || did === 'missed') {
    const p = W.platforms[c.on], [x, y, z] = mark(c, W, t); play('clang', 1, 0.45); splash(10, new T.Vector3(x, y + 0.1, z), new T.Vector3(0, 2.5, 0), 6, DUST); if (goo) goo.splat(...postAt(p, c.lx, c.lz), (0.8 * meshes[p.id].userData.r.w) / p.w);
    if (did === 'hit') { hits++; drop('hit'); knock(b, ...c.way); play('hit', 1, 0.8); if (!$('say').textContent) say('Steel chair!'); }
  }
  if (did === 'over') { if (c.state === 'off' && c.p[1] < 1) play('clang', 1, 0.25); thrown = null; nextThrow = 4 + rnd() * 4; }
}

function draw(dt) {
  meshes.forEach((m, i) => { const p = W.platforms[i], q = pose(p, t), shake = p.kind === 'sink' && p.load > 0 ? Math.sin(t * 60) * 0.035 : 0; m.position.set(q.x + shake, q.y - p.h / 2, q.z); m.rotation.set(ROLLS[p.kind] ? turned(p, t) + (ROLLS[p.kind].every && ticking(p, t) ? Math.sin(t * 70) * 0.035 : 0) : 0, q.yaw, 0);
    if (p.blocks) { const at = m.userData.geo.attributes.position, base = (m.userData.base ??= at.array.slice()); p.blocks.forEach((k, j) => { k.show = k.drop > 9 ? -999 : -k.drop - Math.max(0, k.back ?? 0) * 2.5 + (k.load > 0 && !k.drop ? Math.sin(t * 65 + j) * 0.045 : 0); for (let v = j * 24; v < j * 24 + 24; v++) at.setY(v, base[v * 3 + 1] + k.show); }); at.needsUpdate = true; }
    if (p.kind === 'belt') { const r = m.userData.r; region(m.userData.geo, 2, { ...r, x: beltAt(p, r) }); } });
  for (const { c, m, front, q: own, block, y } of coats) { const { r, fr, p } = m.userData, q = own ?? (front ? fr : r); if (block) c.position.y = y + block.show; c.material.uniforms.reg.value.set((front || own ? q.x : beltAt(p, q)) / picture.w, q.y / picture.h, q.w / picture.w, q.h / picture.h); c.material.uniforms.time.value = t; }
  if (dt) { const at = drops.dg.attributes.position; drops.v.forEach((d, i) => { if (d.life <= 0) return; d.life -= dt; d.y -= 20 * dt; if (d.life <= 0) at.setXYZ(i, 0, -99, 0); else at.setXYZ(i, at.getX(i) + d.x * dt, at.getY(i) + d.y * dt, at.getZ(i) + d.z * dt); }); at.needsUpdate = true; }
  for (const a of pops) {
    if (a.state === 'gone') continue;
    if (a.state === 'off') { a.m.position.set(...a.at); a.m.rotateX(dt * 5); continue; }
    const q = pose(a.p, t), c = Math.cos(q.yaw), s = Math.sin(q.yaw), k = a.state === 'shut' ? Math.max(0.02, 1 - (a.age ?? 0) / 0.16) : 1;
    a.m.position.set(q.x + a.lx * c + a.lz * s, q.y + (AD.h / 2) * k + a.drop, q.z - a.lx * s + a.lz * c); a.m.rotation.set(0, q.yaw + AD.turn, Math.sin(t * 30) * 0.05 * (a.lean ?? 0)); a.m.scale.set(1, k, 1); a.m.updateMatrixWorld();
  }
  for (const [m, w] of gears) m.rotation.z = t * w;
  for (const it of items) {
    if (it.state === 'there') { home(it); it.pop = Math.max(0, it.pop - dt * 3); it.s.position.set(it.x, it.y, it.z); it.s.visible = true; const no = held.length + sent.length >= CAP || held.some((x) => x.kind === it.kind) || sent.includes(it.kind); it.s.material.opacity = no ? 0.25 : 1; it.s.scale.setScalar(0.95 + Math.sin(it.pop * Math.PI) * 0.35); }
    else if (it.state === 'held') { const a = t * 1.7 + held.indexOf(it) * 2.1; it.s.position.set(b.x + Math.cos(a) * 0.95, b.y + 0.9 + Math.sin(a * 1.4) * 0.15, b.z + Math.sin(a) * 0.95); it.s.scale.setScalar(0.62); it.s.material.opacity = it.left < 1.5 && Math.floor(t * 9) % 2 ? 0.45 : 1; }
    else if (it.state === 'loose') { it.s.position.set(...it.at); it.s.scale.setScalar(0.7); it.s.material.opacity = 0.8; } else it.s.visible = false;
  }
  const { f1, f2, head, torso } = me.userData, run = Math.hypot(b.vx, b.vz), g = b.on !== null, k = Math.sin(t * 17) * Math.min(1, run / 4) * (g ? 1 : 0.3);
  /* Somersaults go round the middle of them, not their feet. */
  const spin = b.trick === 'triple' ? ease(b.air / 0.85) * Math.PI * 2 : b.trick === 'flip' ? ease(b.air / 0.75) * Math.PI * 2 : 0;
  me.rotation.set(0, b.face, 0, 'YXZ'); if (b.stun > 0) me.rotation.x = t * 11; else if (b.slick) me.rotation.set(-0.35, b.face, Math.sin(t * 19) * 0.3, 'YXZ'); else if (b.trick === 'triple') me.rotation.x = spin; else if (b.trick === 'flip') me.rotation.z = -spin; else if (b.skid > 0) me.rotation.x = -0.45; else if (b.trick === 'kick' && b.air < 0.3) me.rotation.x = 0.5;
  me.position.set(0, -0.7, 0).applyEuler(me.rotation).add(spot.set(b.x, b.y + 0.7, b.z)); if (!spin && !b.stun) me.position.set(b.x, b.y, b.z);
  f1.position.z = k * 0.26; f2.position.z = -k * 0.26; f1.position.y = 0.1 + Math.max(0, k) * 0.14; f2.position.y = 0.1 + Math.max(0, -k) * 0.14; head.position.y = 0.95 + (g ? Math.abs(k) * 0.05 : 0.04); torso.rotation.x = g ? 0.08 * Math.min(1, run / 5) : -0.15;
  const uy = under(W, b, t); shadow.position.set(b.x, uy + 0.02, b.z); shadow.material.opacity = 0.5 - Math.min(0.28, (b.y - uy) * 0.06); shadow.scale.setScalar(1 - Math.min(0.45, (b.y - uy) * 0.07));
  star.rotation.y = t * 2;

  /* The camera stays outside and looks in, so it needs no thumb of its own. */
  const r = Math.hypot(b.x, b.z);
  if (r > 2.2) { let turn = Math.atan2(b.z, b.x) - camA; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); camA += turn * (1 - Math.exp(-dt * 5)); }
  if (stick.look === undefined) nudge *= Math.exp(-dt * (run > 1 ? 1.4 : 0));
  camY += (b.y - camY) * (dt ? 1 - Math.exp(-dt * (b.y < camY ? 9 : 5)) : 1);
  const a = camA + nudge, wide = Math.min(1.25, Math.max(1, 1.05 / cam.aspect)), d = r + 8.6 * wide; cam.position.set(Math.cos(a) * d, camY + 6.3 * wide, Math.sin(a) * d);
  cam.lookAt(Math.cos(a) * r * 0.62, camY + 1.5, Math.sin(a) * r * 0.62);
  if (swoop > 0) { swoop = Math.max(0, swoop - dt / 0.9); const e = swoop * swoop * (3 - 2 * swoop), q = cam.quaternion.clone(), at = cam.position.clone(); cam.position.copy(from); cam.lookAt(aimed); cam.position.lerpVectors(at, from, e); cam.quaternion.slerpQuaternions(q, cam.quaternion.clone(), e); }
  if (won && !calm()) ceremony(dt);
  chair.visible = Boolean(thrown); if (thrown) { chair.position.set(...thrown.p); const a = thrown.age; if (thrown.state === 'wind') chair.rotation.set(Math.sin(a * 16) * 0.25 - 0.3, camA, 0.2); else chair.rotation.set(t * 8, camA, t * 5); }
  ring.visible = thrown?.state === 'fly'; if (ring.visible) { const [x, y, z] = mark(thrown, W, t); ring.position.set(x, y + (goo ? 0.2 : 0.06), z); ring.children[0].scale.setScalar(ringWide(thrown)); ring.children[1].material.opacity = 0.22 + 0.4 * Math.min(1, thrown.age / FLIGHT); }
  scene.userData.dome.position.copy(cam.position);
  /* The face keeps to the camera, and leans a little the way it runs. */
  { cam.updateMatrixWorld(); me.updateMatrixWorld(); const look = new T.Vector3(b.vx, 0, b.vz).applyQuaternion(cam.quaternion.clone().invert()), lean = new T.Quaternion().setFromEuler(new T.Euler(0, Math.max(-0.4, Math.min(0.4, look.x * 0.065)), -Math.max(-0.2, Math.min(0.2, look.x * 0.03)))); head.quaternion.copy(me.quaternion).invert().multiply(cam.quaternion).multiply(lean); if (b.stun > 0) head.rotateZ(t * 11); else if (spin) head.rotateZ((Math.sin(b.face - cam.rotation.y) > 0 ? -1 : 1) * spin); }
  gl.render(scene, cam);
  $('at').textContent = `${Math.min(100, Math.max(0, Math.round((b.y / W.top) * 100)))}% up · ${clock.toFixed(0)} s`;
  [...$('got').children].forEach((el, i) => { const k = i < sent.length ? sent[i] : held[i - sent.length]?.kind ?? '', it = i < sent.length ? null : held[i - sent.length], cls = `slot${i < sent.length ? ' sent' : it ? ' held' : ''}`; if (el.className !== cls) el.className = cls; if (el.firstChild.textContent !== k) { el.firstChild.textContent = k; el.setAttribute('aria-label', it ? `Let go of ${k}` : k ? `${k} sent` : 'Empty'); } if (it) el.style.setProperty('--left', (it.left / GRACE).toFixed(3)); el.disabled = !it; });
  if (clock > saidTill && $('say').textContent) $('say').textContent = '';
}
/*
 * The title screen: one drawing, kept as a picture. Nothing in it moves and it needs no 3D once it is made, so a cover that lies over this one (a jigsaw, a television) shows it as it shows any row.
 */
const LETTERS = ['#ff4b3e', '#ffb400', '#38c172', '#3d8bff'];
/** The game's own lettering, a block letter to a platform. */
function lettering(x, word, cx, top, size, drop = null) {
  const step = size * 0.69; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.font = `900 ${size}px Impact,"Arial Black",Haettenschweiler,"DejaVu Sans",sans-serif`;
  [...word].forEach((l, i) => {
    if (l === ' ') return;
    const off = i - (word.length - 1) / 2, d = drop ? drop(i) : 0; if (d === null) return; x.save(); x.translate(0, -d * (top + size * 1.2)); x.translate(cx + off * step, top + off * off * size * 0.011 + (i % 2 ? -1 : 1) * size * 0.045); x.rotate(off * 0.022 + (i % 2 ? 0.05 : -0.05)); const m = x.measureText(l).width, sq = Math.min(1.1, (step * 0.96) / m); x.scale(sq, 1.12);
    x.lineWidth = size * 0.2; x.strokeStyle = '#140a2c'; for (let j = 8; j >= 0; j--) x.strokeText(l, 0, j * size * 0.016); x.lineWidth = size * 0.07; x.strokeStyle = '#fff'; x.strokeText(l, 0, 0);
    const g = x.createLinearGradient(0, -size / 2, 0, size / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.35, LETTERS[i % 4]); g.addColorStop(1, LETTERS[i % 4]); x.fillStyle = g; x.fillText(l, 0, 0); x.restore();
  });
}
let swoop = 0; const from = new T.Vector3(), aimed = new T.Vector3();
function titlePose(w, h) { const a = Math.PI / 2 + 0.42, wide = Math.max(1, 1.15 / (w / h)); from.set(Math.cos(a) * (13 + 4 * wide), 1.5, Math.sin(a) * (13 + 4 * wide)); aimed.set(0, 6.2 + wide, 0); }
const see = (across, up, far) => { const y = Math.tan(cam.fov * Math.PI / 360) * far; return new T.Vector3(across * y * cam.aspect, up * y, -far).applyMatrix4(cam.matrixWorld); };
/** The camera, the star and the climber where the title has them. */
function posed(w, h) {
  titlePose(w, h); cam.fov = 58; cam.position.copy(from); cam.lookAt(aimed); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); scene.userData.dome.position.copy(cam.position);
  star.position.copy(see(0.66, -0.02, 13)); star.scale.setScalar(1.25); star.quaternion.copy(cam.quaternion); star.rotateY(-0.45); star.rotateZ(0.12);
  me.position.copy(see(0.66, -0.8, 10.5)).setY(0); shadow.position.set(me.position.x, 0.02, me.position.z); me.updateMatrixWorld(); me.userData.head.quaternion.copy(me.quaternion).invert().multiply(cam.quaternion);
}
/** The name, a block letter to a platform, and whose post it is. */
function named(x, w, h, drop = null, line = 1) {
  const size = Math.min(w / 8.6, 92), top = h * 0.2; lettering(x, 'DEPLATFORMER', w / 2, top, size, drop); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.globalAlpha = line;
  x.font = `bold ${Math.max(11, size * 0.2)}px Verdana,"DejaVu Sans",sans-serif`; x.lineWidth = 4; x.strokeStyle = '#140a2c'; x.fillStyle = '#fff'; const by = `BASED ON THE POST BY ${post.querySelector('.side b, .side strong, .side a')?.textContent.toUpperCase() ?? ''}`; x.strokeText(by, w / 2, top + size * 1.12, w - 24); x.fillText(by, w / 2, top + size * 1.12, w - 24); x.globalAlpha = 1;
}
function title() {
  const w = stage.clientWidth, h = stage.clientHeight, k = gl.getPixelRatio(), c = $('title'); if (!w || !h) return;
  c.width = Math.round(w * k); c.height = Math.round(h * k); draw(0);
  posed(w, h);
  gl.render(scene, cam); const x = c.getContext('2d'); x.drawImage($('view'), 0, 0, c.width, c.height);
  starHome(); cam.fov = 50; cam.updateProjectionMatrix();
  x.scale(k, k); named(x, w, h);
  stage.classList.add('title');
}
/*
 * The arrival: the first time a reader meets the tower. The post stands as it is for a moment, shakes, and comes apart. Each platform's piece of the words leaves its own place on the page for its place on the tower, lowest first; the
 * pieces no platform has fall away; the name drops in. The last frame is the title's own. A press goes straight to the title.
 */
const COMES = { look: 0.9, shake: 0.45, fly: 0.75, name: 1.75, end: 2.75 };
let arriving = null;
function shards(w, h) {
  const r0 = post.getBoundingClientRect(), k = picture.scale, whole = document.createElement('canvas'), src = picture.taped ?? picture.canvas; whole.width = src.width; whole.height = src.height; const x = whole.getContext('2d'); x.drawImage(src, 0, 0); if (goo) x.drawImage(goo.picture(), 0, 0, src.width, src.height);
  const map = new T.CanvasTexture(whole); map.colorSpace = T.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = T.LinearFilter; const mat = new T.MeshBasicMaterial({ map, side: T.DoubleSide, fog: false }), g = new T.Group(), any = chance(seed + 41), { x: wx, y: wy, fw, fh, cols, n } = picture.grid;
  const xs = [0]; for (let q = wx - Math.floor(wx / fw) * fw; q < picture.w - 2; q += fw) if (q > 2) xs.push(q); xs.push(picture.w);
  const ys = [0]; for (let q = wy - Math.floor(wy / fh) * fh; q < picture.h - 2; q += fh) if (q > 2) ys.push(q); ys.push(picture.h);
  for (let j = 0; j + 1 < ys.length && ys[j] < h; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const r = { x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] }, c = Math.round((r.x - wx) / fw), l = Math.round((r.y - wy) / fh), geo = new T.PlaneGeometry(r.w, r.h); region(geo, 0, r);
    /* One a platform has is a hole as soon as that platform goes. */
    const own = c >= 0 && c < cols && l >= 0 && Math.abs(r.x - wx - c * fw) < 2 && Math.abs(r.y - wy - l * fh) < 2 ? l * cols + c : -1, m = new T.Mesh(geo, mat); m.userData = { r, own: own >= 0 && own < n ? own : -1, v: [(any() - 0.5) * 3.2, 0.6 + any() * 2.4, 0.8 + any() * 2.2], w: [(any() - 0.5) * 7, (any() - 0.5) * 6, (any() - 0.5) * 5], wait: any() * 0.22 }; g.add(m);
  }
  void r0; return { g, mat, map };
}
/** Where a piece of the page is, in the scene: `far` from the title's camera, the size it has on the page. */
const onPage = (r, w, h, far, out) => { const u = (2 * Math.tan(cam.fov * Math.PI / 360) * far) / h; out.copy(see(0, 0, far)).add(new T.Vector3((r.x - 1 + r.w / 2 - w / 2) * u, (h / 2 - (r.y - 1) - r.h / 2) * u, 0).applyQuaternion(cam.quaternion)); return u; };
function settle() {
  if (!arriving) return; const A = arriving; arriving = null; clearTimeout(A.timer); cancelAnimationFrame(A.frame); stage.removeEventListener('pointerdown', A.skip); row.removeEventListener('pointerdown', A.skip);
  if (A.sh) { scene.remove(A.sh.g); A.sh.g.children.forEach((m) => m.geometry.dispose()); A.sh.mat.dispose(); A.sh.map.dispose(); }
  if (A.works) for (const [o, y] of A.works) o.position.y = y; if (A.fog) Object.assign(scene.fog, A.fog);
  for (const m of meshes) { m.visible = true; for (const l of m.userData.lips) l.visible = true; m.scale.setScalar(1); m.rotation.set(0, 0, 0); } for (const a of pops) { a.m.visible = true; } me.scale.setScalar(1); me.visible = shadow.visible = true; page(1); t = 0;
  row.classList.remove('comes', 'shakes', 'out'); row.classList.add('shut'); row.style.height = row.style.transition = ''; $('reacts').style.visibility = ''; size(); title(); $('press').hidden = false;
}
function arrive() {
  if (!W || running) return; if (arriving) settle(); leave(); stage.hidden = false; $('goo')?.remove(); $('press').hidden = true;
  if (goo) { const c = goo.picture(); c.id = 'goo'; c.style.cssText = `width:${picture.w}px;height:${picture.h}px`; post.append(c); }
  const A = arriving = { skip: () => settle(), e: 0, last: 0, heard: -1 }; row.classList.remove('shut'); row.classList.add('comes'); stage.addEventListener('pointerdown', A.skip); row.addEventListener('pointerdown', A.skip);
  A.timer = setTimeout(() => {
    if (document.hidden) return settle();
    if (calm()) { size(); title(); const h0 = row.offsetHeight; row.style.height = `${h0}px`; row.classList.add('shut', 'fades', 'out'); row.style.height = ''; A.timer = setTimeout(() => { row.classList.remove('fades'); settle(); }, 420); return; }
    row.classList.add('shakes'); play('gears', 0.7, 5)?.stop(COMES.shake);
    A.timer = setTimeout(() => apart(A), COMES.shake * 1000);
  }, COMES.look * 1000);
}
function apart(A) {
  size(); const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return settle();
  t = -COMES.end; draw(0); posed(w, h); A.sh = shards(w, h); scene.add(A.sh.g);
  A.works = scene.userData.works.map((o) => [o, o.position.y]); A.fog = scene.fog && { near: scene.fog.near, far: scene.fog.far };
  A.at = meshes.map((m) => { const r = m.userData.r, v = new T.Vector3(), u = onPage(r, w, h, 10, v), k = (r.w * u) / m.userData.p.w; v.addScaledVector(new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), (m.userData.p.h / 2) * k); return { v, k }; }); const X = new T.Matrix4(), r_ = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), u_ = new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), b_ = new T.Vector3(0, 0, 1).applyQuaternion(cam.quaternion); A.flat = new T.Quaternion().setFromRotationMatrix(X.makeBasis(r_, b_, u_.clone().negate()));
  A.back = b_; A.gap = Math.min(0.06, 0.62 / meshes.length);
  const h0 = row.getBoundingClientRect().height; row.classList.remove('shakes'); row.classList.add('shut', 'out'); const h1 = stage.offsetHeight; row.style.height = `${h0}px`; void row.offsetHeight; row.style.transition = 'height .7s ease-in-out'; row.style.height = `${h1}px`;
  play('squash', 0.7); play('flop', 1.25, 0.6); play('rise', 1.5, 0.5);
  A.last = performance.now(); pieces(A, 0, w, h); A.frame = requestAnimationFrame(function go(now) { if (arriving !== A) return; const dt = Math.min(0.05, (now - A.last) / 1000); A.last = now; A.e += dt; if (A.e >= COMES.end || document.hidden) return settle(); pieces(A, dt, stage.clientWidth, stage.clientHeight); A.frame = requestAnimationFrame(go); });
}
/** At 0 the words are lit as the page is, by nothing but themselves, so the break shows no change; at 1 the tower's sun lights them. */
const page = (v) => { for (const m of scene.userData.words) { m.color.setScalar(v); m.emissiveIntensity = 1 - 0.72 * v; } };
const pop = (v) => { const k = Math.max(0, Math.min(1, v)); return k <= 0 ? 0 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; };
const turnTo = new T.Quaternion(), spot = new T.Vector3();
function pieces(A, dt, w, h) {
  const e = A.e, kd = gl.getPixelRatio(), c = $('title'); t = e - COMES.end; draw(0); posed(w, h);
  const up = ease(e / 1.25); for (const [o, y] of A.works) o.position.y = y - 17 * (1 - up); if (A.fog) { scene.fog.near = A.fog.near + 40 * (1 - up); scene.fog.far = A.fog.far + 90 * (1 - up); }
  page(ease(e / 0.8)); const landed = (i) => e - (0.12 + i * A.gap + COMES.fly); let down = -1;
  meshes.forEach((m, i) => {
    const q = A.at[i], go = Math.max(0, Math.min(1, (e - 0.12 - i * A.gap) / COMES.fly)), k = ease(go), lift = Math.sin(Math.min(1, e / 0.12) * Math.PI / 2) * 0.5 * (1 - k), bow = Math.sin(k * Math.PI), to = m.position.clone(), since = landed(i);
    if (since >= 0) down = i; turnTo.copy(m.quaternion);
    m.position.lerpVectors(spot.copy(q.v).addScaledVector(A.back, lift - (i >= picture.grid.n ? 0.08 : 0) - i * 0.002), to, k).addScaledVector(A.back, bow * 1.2); m.position.y += bow * 2.4 - (since > 0 && since < 0.25 ? Math.sin(since / 0.25 * Math.PI) * 0.16 : 0);
    m.quaternion.slerpQuaternions(A.flat, turnTo, k); m.scale.setScalar(q.k + (1 - q.k) * k); m.visible = i < picture.grid.n || go > 0; for (const l of m.userData.lips) l.visible = go > 0; if (m.userData.p.kind === 'belt') region(m.userData.geo, 2, m.userData.r);
  });
  if (down > A.heard) { A.heard = down; if (landed(down) < 0.1 && down < 16) play('land', 0.75 + down * 0.055, 0.55); }
  A.sh.g.children.forEach((m) => {
    const { r, own, v, w: turn, wait } = m.userData, s = Math.max(0, e - 0.05 - wait), u = onPage(r, w, h, 10.05, m.position); m.scale.setScalar(u); m.quaternion.copy(cam.quaternion); m.visible = own < 0 && m.position.y - 14 * s * s > -12; if (!m.visible) return;
    m.position.add(spot.set(v[0] * s, v[1] * s - 7 * s * s, v[2] * s).applyQuaternion(cam.quaternion)); m.rotateX(turn[0] * s); m.rotateY(turn[1] * s); m.rotateZ(turn[2] * s);
  });
  for (const it of items) it.s.scale.multiplyScalar(Math.max(0.001, pop(landed(W.platforms.indexOf(it.p)) / 0.3))); for (const a of pops) { const z = pop((landed(W.platforms.indexOf(a.p)) - 0.1) / 0.25); a.m.visible = z > 0.02; a.m.scale.set(z, z, z); }
  /* The star spins in, and the climber drops to the floor beside the name. */
  const s1 = (e - COMES.name + 0.2) / 0.45, d = Math.max(0, 1 - Math.max(0, e - COMES.name) / 0.4); star.scale.setScalar(Math.max(0.001, 1.25 * pop(s1))); star.rotateY((1 - ease(s1)) * 7); me.position.y = d * d * 9; me.visible = shadow.visible = e > COMES.name; shadow.material.opacity = 0.42 * (1 - d); const sq = Math.max(0, Math.sin(Math.min(1, Math.max(0, e - COMES.name - 0.4) / 0.18) * Math.PI)) * 0.22; me.scale.set(1 + sq, 1 - sq, 1 + sq);
  const W2 = Math.round(w * kd), H2 = Math.round(h * kd); if (c.width !== W2 || c.height !== H2) { c.width = W2; c.height = H2; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W2, H2); gl.render(scene, cam); stage.classList.add('title');
  if (e > COMES.name) { x.scale(kd, kd); named(x, w, h, (i) => { const q = (e - COMES.name - i * 0.035) / 0.34; return q <= 0 ? null : q >= 1 ? Math.sin(Math.min(1, (q - 1) / 0.7) * Math.PI) * 0.07 : 1 - q * q; }, ease((e - COMES.name - 0.72) / 0.2)); }
  for (let i = 0; i < 12; i += 2) { const at = COMES.name + i * 0.035 + 0.34; if (e - dt < at && e >= at) play('land', 0.62 + i * 0.01, 0.9); } const at = COMES.name + 0.4; if (e - dt < at && e >= at) play('flop', 1.5, 0.5);
}
function loop(now) {
  if (!running) return;
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; frames++; if (dt > 0.025) slow++;
  if (won) {
    const was = wonAt; wonAt += dt; t += dt * (wonAt < END.catch ? 0.15 : 1); draw(dt); const at = calm() ? { card: 0.25, white: 1.6, end: 2.2 } : END;
    if (was < at.card && wonAt >= at.card) card(); if (!calm() && was < at.lift && wonAt >= at.lift) rise();
    $('white').style.opacity = String(Math.min(1, Math.max(0, (wonAt - at.white) / (at.end - at.white))) ** 1.4);
    if (wonAt > at.end) return open_(finish); return void requestAnimationFrame(loop);
  }
  acc += dt; while (acc >= STEP) { acc -= STEP; tick(); }
  if (Math.hypot(b.vx, b.vz) > 1 && !b.slick) pourFace = b.face;
  spraying = Math.max(0, spraying - Math.max(0, dt)); hose(dt); keep('hose', spraying > 0); draw(dt); requestAnimationFrame(loop);
}
/*
 * The climb in words. It reads the same tower, words, reactions, tape, goop and ads the 3D built, and draws no 3D at all.
 */
/*
 * The ending. The reader is let in the moment the star is touched, so nothing here can keep them out: a press skips it, and a page left in the middle of it is open when they come back.
 * The star circles them, small and bright; the card; then up into the sky and into white, and the white clears on the post.
 */
const END = { catch: 0.3, card: 1.45, lift: 2.75, white: 3.35, end: 4.35 }, calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const ease = (v) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
let glow = null, was = null;
function honor() {
  stage.classList.add('won'); $('say').textContent = ''; keys.clear(); leap = false; thrown = null; chair.visible = false; ring.visible = false; was = { cam: cam.position.clone(), turn: cam.quaternion.clone(), star: star.position.clone(), a: camA + nudge, x: b.x, y: b.y, z: b.z };
  glow = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, map: paint(256, 256, (x) => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgb(255 250 220)'); g.addColorStop(0.16, 'rgb(255 225 120/.8)'); g.addColorStop(0.5, 'rgb(255 190 60/.16)'); g.addColorStop(1, 'rgb(255 190 60/0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.translate(128, 128); for (let i = 0; i < 12; i++) { x.rotate(Math.PI / 6); const l = i % 2 ? 122 : 84, r = x.createLinearGradient(0, 0, l, 0); r.addColorStop(0, 'rgb(255 245 200/.85)'); r.addColorStop(1, 'rgb(255 245 200/0)'); x.fillStyle = r; x.beginPath(); x.moveTo(0, -7); x.lineTo(l, 0); x.lineTo(0, 7); x.fill(); } }) }));
  scene.add(glow); glow.scale.setScalar(0.01); score(); play('star');
}
const GOLD = [1, 0.86, 0.35];
function ceremony(dt) {
  const e = wonAt, near = ease((e - END.catch) / 1.0), up = Math.max(0, e - END.lift), a = was.a + 0.35 * near;
  /* They float a little while it circles, hang there for the card, and then go. */
  const y = was.y + 0.55 * ease((e - END.catch) / 0.9) + Math.sin(e * 3) * 0.05 * near + 7.5 * up * up, x = was.x * (1 - near * 0.4), z = was.z * (1 - near * 0.4);
  me.position.set(x, y, z); me.rotation.set(0, Math.PI / 2 - a + up * up * 5, 0); const { f1, f2, torso } = me.userData; f1.position.set(-0.15, 0.02, 0.05); f2.position.set(0.15, 0.06, -0.06); torso.rotation.x = 0;
  shadow.position.set(x, W.top + 0.02, z); shadow.scale.setScalar(Math.max(0.1, 1 - (y - was.y) * 0.2)); shadow.material.opacity = Math.max(0, 0.4 - (y - was.y) * 0.1);
  /* Down from its place, twice round, and in at their side. */
  const round = ease((e - END.catch) / 1.15), turn = a + 0.4 + round * Math.PI * 3.4, wide = 1.15 + Math.sin(round * Math.PI) * 0.35, sx = x + Math.cos(turn) * wide, sz = z + Math.sin(turn) * wide, sy = y + 0.75 + (1 - round) * 0.9, from_ = ease((e - END.catch) / 0.35);
  star.position.set(was.star.x + (sx - was.star.x) * from_, was.star.y + (sy - was.star.y) * from_, was.star.z + (sz - was.star.z) * from_); star.scale.setScalar(1 - 0.62 * from_ + (e < END.catch ? Math.sin((e / END.catch) * Math.PI) * 0.25 : 0)); star.rotation.y = Math.PI / 2 - a + (1 - round) * 9 + Math.sin(e * 4) * 0.25;
  glow.position.copy(star.position); glow.material.rotation = e * 0.7; glow.scale.setScalar(1.5 + 1.1 * from_ + Math.sin(e * 9) * 0.12 + 3.5 * ease(up / 1.2));
  if (dt && e > END.catch) { splash(up ? 5 : 2, star.position, new T.Vector3(0, up ? -1 : 2.2, 0), up ? 4 : 3, Math.random() < 0.4 ? [1, 1, 1] : GOLD); }
  /* In close, and then it only looks up after them. */
  const back = 5.4 * Math.max(1, 0.8 / cam.aspect), to = new T.Vector3(Math.cos(a) * back + x * 0.6, was.y + 1.55, Math.sin(a) * back + z * 0.6), see = new T.Vector3(x, was.y + 0.85 + (y - was.y) * (up ? Math.min(1, 0.5 + up) : 0.5), z);
  cam.position.lerpVectors(was.cam, to, near); cam.lookAt(see); cam.quaternion.slerpQuaternions(was.turn, cam.quaternion.clone(), near);
}
/** POST GET! */
function card() {
  const c = $('card'), w = c.clientWidth || row.clientWidth, h = c.clientHeight, k = Math.min(2, devicePixelRatio); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.scale(k, k); lettering(x, 'POST GET!', w / 2, h / 2, Math.min(w / 6.8, 100)); c.classList.add('on');
  if (tune && !$('mute').checked) tune.fanfare();
}
const rise = () => play('rise');
/** Under the white the tower goes and the post comes, and the row draws in to the post's height before the white clears. */
function open_(then) {
  const veil = $('white'), h0 = row.getBoundingClientRect().height, whole = veil.classList.contains('full'); veil.style.opacity = '1'; $('card').classList.remove('on');
  then(); const h1 = row.getBoundingClientRect().height, still = calm() || whole; if (whole) row.scrollIntoView({ block: 'center' });
  if (!still) { row.style.height = `${h0}px`; void row.offsetHeight; row.style.transition = 'height .45s ease-in-out'; row.style.height = `${h1}px`; }
  setTimeout(() => { row.style.height = row.style.transition = ''; veil.classList.add('clears'); veil.style.opacity = '0'; setTimeout(() => veil.classList.remove('clears', 'full'), 1100); }, still ? 120 : 480);
}
const skip = () => { if (running && won && wonAt > 0.7 && wonAt < END.white) wonAt = calm() ? 1.6 : END.white + 0.35; };
stage.addEventListener('pointerdown', () => skip()); stage.addEventListener('keydown', (e) => { if (!e.repeat && /^(Escape|Enter|Space)$/.test(e.code)) skip(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && running && won) open_(finish); });

let game = null; const SAYS = [];
/** Every word of the post and where it stands, once, so that a platform reads out the words its picture shows. */
function wordsAt() {
  const r0 = post.getBoundingClientRect(), all = [], walk = document.createTreeWalker($('words'), NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const tape = n.parentElement.localName === 'i'; if (tape && !$('tape').checked) continue; const under = !tape && $('tape').checked && n.parentElement.classList.contains('tape'); for (const m of n.data.matchAll(/\S+/g)) { range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); const q = range.getClientRects()[0]; if (q) all.push({ text: m[0], x: q.left - r0.left + q.width / 2, y: q.top - r0.top + q.height / 2, tape, under }); } }
  return all;
}
function tell() {
  stage.hidden = true; $('told').classList.add('on'); void hear(); SAYS.length = 0; sent = []; $('reacts').innerHTML = tally();
  row.classList.add('words-on'); const words = wordsAt();
  const peeled = new Set(), shut = new Set(), began = performance.now();
  const at = (i) => {
    const p = W.platforms[i], r = meshes[i].userData.r, here = words.filter((o) => o.x >= r.x && o.x <= r.x + r.w && o.y >= r.y && o.y <= r.y + r.h), taped = here.filter((o) => o.tape), wet = (o) => goo?.wet(o.x, o.y);
    const said = []; let row0 = null; for (const o of here) { if (o.tape ? peeled.has(i) : o.under && !peeled.has(i)) continue; const word = wet(o) ? 'goop' : o.text; if (row0 !== null && Math.abs(o.y - row0) > 6 && said.at(-1) !== '…') said.push('…'); row0 = o.y; if (word !== 'goop' || said.at(-1) !== 'goop') said.push(word); }
    const it = items.find((x) => x.p === p && !sent.includes(x.kind)), a = pops.find((x) => x.p === p && !shut.has(i));
    return {
      said: said.map((x) => (x === 'goop' ? '(goop)' : x)).join(' '), item: it ? { kind: it.kind, near: it.lx < 0 } : null, ad: a ? ADS[a.n % ADS.length].text : null, shut: () => { shut.add(i); vary('squash'); },
      wet: goo ? [goo.wet(r.x + r.w * 0.28, r.y + r.h / 2), here.some(wet)] : [false, false],
      peel: taped.length && !peeled.has(i) ? () => { peeled.add(i); play('peel', 1, 0.6); return `Tape peels off: it said “${taped.map((o) => o.text).join(' ')}”.`; } : null,
    };
  };
  game = climb(W, { at, seed, chairs: $('chair').checked, now: () => performance.now(), can: (k) => !sent.includes(k) && sent.length + game.s.held.length < CAP, send: (k) => { sent.push(k); play('send'); $('reacts').innerHTML = tally(); }, wash: (i) => { const r = meshes[i].userData.r; for (let n = 0; n < 12; n++) for (let x = 0; x <= r.w; x += 24) for (let y = 0; y <= r.h; y += 24) goo.wash(r.x + x, r.y + y, 26); play('hose', 1.3, 1.4)?.stop(0.5); } });
  game.began = began; told(game.start()); $('told-keys').querySelector('button').focus({ preventScroll: true });
}
function told(line) {
  if (!line) return; const g = game.s; SAYS.push(line); $('told-lines').innerHTML = ''; for (const l of SAYS.slice(-12)) { const p = document.createElement('p'); p.textContent = l; $('told-lines').append(p); } $('told-lines').scrollTop = 1e6;
  $('told-say').textContent = ''; requestAnimationFrame(() => { $('told-say').textContent = line; });
  $('told-at').textContent = `${g.won ? 'At the top' : g.on < 0 ? 'On the ground' : `Platform ${g.on + 1} of ${W.platforms.length}`}${g.held.length ? ` · ${g.held.map((h) => h.kind).join('')}` : ''}`;
  const u = game.use(), b1 = $('told-keys').querySelector('[data-k=use]'), b2 = $('told-keys').querySelector('[data-k=letgo]'); b1.textContent = u?.label ?? 'Nothing to do here'; b1.setAttribute('aria-disabled', String(!u)); b2.textContent = g.held.length ? `Let go ${g.held.at(-1).kind}` : 'Let go'; b2.setAttribute('aria-disabled', String(!g.held.length));
  if (!g.won) map();
}
/** A still diagram of the two numbers: what each jump makes, and where the next one is. It changes only on a press. */
function map() {
  const d = game.gap(), g = game.s, X = (n) => 70 + n * 50, Y = (n) => 180 - n * 34, zone = (j, o) => `<path d="M${X(0)} ${Y(0)}V${Y(j.up + 0.35)}H${X(j.off + 0.35)}V${Y(0)}z" fill="currentColor" opacity="${o}"/>`;
  let out = zone(LEAP, 0.1) + zone(HOP, 0.13); for (let i = 1; i <= 8; i++) out += `<text x="${X(i)}" y="203" text-anchor="middle">${i}</text>`; for (let i = 1; i <= 4; i++) out += `<text x="8" y="${Y(i) + 5}">${i}</text>`;
  const S = SKINS[$('skin').value], plate = (x, y, c, t) => `<rect x="${x}" y="${y}" width="70" height="15" rx="2" fill="${c}" stroke="#fff" stroke-width="2"/>${t}`;
  out += plate(0, Y(0), S.trim, `<circle cx="44" cy="${Y(0) - 13}" r="12" fill="#3d8bff" stroke="#fff" stroke-width="2"/>${g.slide ? `<text x="4" y="${Y(0) - 8}">slip</text>` : ''}`);
  const x = Math.min(X(d.off), 446), y = Math.max(8, Y(d.up)); out += plate(x, y, g.on + 1 >= W.platforms.length ? '#ffb400' : S.trim, g.on + 1 >= W.platforms.length ? `<text x="${x + 35}" y="${y - 4}" text-anchor="middle" font-size="24">★</text>` : '');
  if (g.chair === 0) out += '<text x="30" y="40" font-size="30">🪑</text>';
  $('told-map').innerHTML = `<g fill="currentColor" font-family="Courier New,monospace" font-size="14">${out}</g>`;
}
const SOUND = { hop: ['jump', 1.1], leap: ['jump', 0.85], duck: ['land', 1.5], wait: ['step', 1] };
function pressWord(k) {
  if (!game || game.s.won) return; const falls0 = game.s.falls, hits0 = game.s.hits, held0 = game.s.held.length, line = game.press(k); if (SOUND[k]) play(...SOUND[k]); if (game.s.falls > falls0) { if (game.s.hits > hits0) play('hit', 1, 0.7); const w = play('fall', 1.2); setTimeout(() => { w?.stop(); play('flop'); }, 650); } else if (game.s.landed && !game.s.won) setTimeout(() => play(game.s.slide ? 'slip' : 'land'), 260); if (game.s.held.length > held0) play('get'); if (game.s.chair === 0) play('bell');
  told(line);
  if (game.s.won) { $('white').classList.remove('full'); $('card').classList.remove('full'); play('star'); card(); clock = (performance.now() - game.began) / 1000; falls = game.s.falls; hits = game.s.hits; const n = game.s.beats; frames = 1; slow = 0; setTimeout(() => { $('white').classList.add('clears'); $('white').style.opacity = '1'; }, 1700); setTimeout(() => { open_(() => { leave(); finish(); }); runs[0].words = n; try { localStorage.setItem('deplatformer-runs-2', JSON.stringify(runs.slice(0, 40))); } catch { /* this page's only */ } list(); }, 2500); }
}
function leave() { game = null; row.classList.remove('words-on'); $('told').classList.remove('on'); }
$('told-keys').onclick = (e) => { const k = e.target.closest('button'); if (k && k.getAttribute('aria-disabled') !== 'true') pressWord(k.dataset.k); };
$('told').addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = { h: 'hop', l: 'leap', w: 'wait', d: 'duck', e: 'use', x: 'letgo', r: 'again' }[e.key.toLowerCase()]; if (e.key === 'Escape') { leave(); again(); } else if (k && !(k === 'use' && !game?.use())) { e.preventDefault(); pressWord(k); } });
$('told-out').onclick = () => { leave(); again(); };
$('words-go').onclick = () => { if (W && !/Loading/.test($('go').textContent)) tell(); };

function finish() {
  whistle?.stop(); whistle = null; keep('hose', false);
  running = false; score(); stage.classList.remove('on', 'full', 'won'); stage.hidden = true; row.classList.remove('shut'); keys.clear(); leap = false; pour = null;
  if (goo && goo.left() > 0.02) { const c = goo.picture(); c.id = 'goo'; c.style.cssText = `width:${picture.w}px;height:${picture.h}px`; post.append(c); }
  runs.unshift({ s: +clock.toFixed(1), n: W.platforms.length, falls, hits, got: sent.join(' '), on: ['chair', 'fab', 'fog', 'tape', 'ink', 'ads'].filter((i) => $(i).checked).join(', '), slow: Math.round((slow / Math.max(1, frames)) * 100), seed });
  try { localStorage.setItem('deplatformer-runs-2', JSON.stringify(runs.slice(0, 40))); } catch { /* this page's only */ } list();
  post.tabIndex = -1; post.focus({ preventScroll: true });
}
let runs = []; try { runs = JSON.parse(localStorage.getItem('deplatformer-runs-2')) ?? []; } catch { /* none */ }
const list = () => { $('runs').innerHTML = runs.length ? runs.map((r) => `<li>${Math.floor(r.s / 60)}:${String(Math.floor(r.s % 60)).padStart(2, '0')} for ${r.n} platforms. Falls ${r.falls}, chairs taken ${r.hits}. ${r.got ? `Left ${r.got}` : 'Left nothing'}. With ${r.on || 'no effects'}. ${r.slow}% of frames slow.${r.words ? ` In words, ${r.words} presses.` : ''}</li>`).join('') : '<li>None yet.</li>'; }; list();
function start() { void hear(); $('white').classList.toggle('full', stage.classList.contains('coarse') || stage.classList.contains('full')); $('card').classList.toggle('full', $('white').classList.contains('full')); if (stage.classList.contains('coarse') && !stage.classList.contains('full')) { stage.classList.add('full'); $('full').setAttribute('aria-label', 'Back to the post'); size(); } if (stage.classList.contains('title')) { stage.classList.remove('title'); titlePose(stage.clientWidth, stage.clientHeight); swoop = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 1; } $('press').hidden = true; stage.classList.add('on'); stage.focus({ preventScroll: true }); running = true; score(); last = performance.now(); requestAnimationFrame(loop); }
function pause() { if (!running || won) return; if (stage.classList.contains('coarse')) stage.classList.remove('full'); running = false; keep('hose', false); void audio?.suspend(); keys.clear(); leap = false; pour = null;
  /* A chair on its way, or being aimed, is called off: nobody comes back to one in the face. */
  thrown = null; chair.visible = false; ring.visible = false; nextThrow = Math.max(nextThrow, 3); stick.x = stick.y = 0; stage.classList.remove('on'); $('press').hidden = false; $('words-go').hidden = true; $('go').textContent = 'Keep climbing'; $('how').textContent = 'Paused. Jump again as you land to go higher. Turn hard at a run and jump to flip.'; }

$('go').onclick = () => { if (W && !/Loading/.test($('go').textContent)) start(); };
$('full').onclick = () => { const f = stage.classList.toggle('full'); $('white').classList.toggle('full', f); $('card').classList.toggle('full', f); $('full').setAttribute('aria-label', f ? 'Back to the post' : 'Fill the screen'); size(); if (!running && !arriving && W) (stage.classList.contains('title') ? title : draw)(0); };
stage.addEventListener('keydown', (e) => { if (!running) return; if (e.code === 'Escape') { pause(); return; } if (/^(Arrow|Key[WASDFX]$|Space$)/.test(e.code) && !e.ctrlKey && !e.metaKey) { if (e.code === 'KeyX' && !e.repeat) letGo(held.at(-1)); keys.add(e.code); e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); settle(); } });
new IntersectionObserver(([e]) => { if (e.intersectionRatio < 0.3) pause(); }, { threshold: [0, 0.3] }).observe(stage);

const pad = $('pad'), nub = $('nub'), leapB = $('leap');
const lean = (x, y) => { const n = Math.hypot(x, y), k = Math.min(1, 46 / (n || 1)); nub.firstElementChild.style.transform = `translate(${x * k}px,${y * k}px)`; const m = Math.min(1, n / 40); stick.x = n > 6 ? (x / n) * m : 0; stick.y = n > 6 ? (-y / n) * m : 0; };
pad.addEventListener('pointerdown', (e) => { if (stick.id !== null || !running) return; stick.id = e.pointerId; pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(); stick.ox = e.clientX; stick.oy = e.clientY; nub.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;bottom:auto`; e.preventDefault(); });
pad.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) lean(e.clientX - stick.ox, e.clientY - stick.oy); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, (e) => { if (e.pointerId === stick.id) { stick.id = null; nub.style.cssText = ''; lean(0, 0); } });
leapB.addEventListener('pointerdown', (e) => { leap = true; leapB.setPointerCapture(e.pointerId); e.preventDefault(); });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) leapB.addEventListener(n, () => { leap = false; });
for (const el of [stage]) for (const n of ['touchstart', 'touchmove', 'contextmenu']) el.addEventListener(n, (e) => { if (running && !(e.target instanceof HTMLButtonElement && e.target !== leapB)) e.preventDefault(); }, { passive: false });
/* A press on a reaction in orbit lets it go, wherever else the press would have gone. */
stage.addEventListener('pointerdown', (e) => {
  if (!running || !held.length) return;
  const slot = e.target.closest?.('.slot'); let it = slot ? held[[...$('got').children].indexOf(slot) - sent.length] : null;
  if (!slot && e.target !== leapB) { const r = $('view').getBoundingClientRect(); let near = 46; for (const h of held) { const v = h.s.position.clone().project(cam), d = Math.hypot(r.left + (v.x + 1) * r.width / 2 - e.clientX, r.top + (1 - v.y) * r.height / 2 - e.clientY); if (d < near) { near = d; it = h; } } }
  if (it) { letGo(it); e.stopPropagation(); e.preventDefault(); }
}, true);
stage.addEventListener('pointerdown', (e) => { if (!running || e.target === leapB) return; const a = adAt(e.clientX, e.clientY); if (a) { pressX(a); e.stopPropagation(); e.preventDefault(); } }, true);
$('view').addEventListener('pointerdown', (e) => { $('view').setPointerCapture(e.pointerId); if (running && goo && aimAt(e.clientX, e.clientY)) { pour = { x: e.clientX, y: e.clientY, id: e.pointerId }; return; } stick.look = e.clientX; });
$('view').addEventListener('pointermove', (e) => { if (pour?.id === e.pointerId) { pour.x = e.clientX; pour.y = e.clientY; } });
$('view').addEventListener('pointermove', (e) => { if (stick.look === undefined) return; nudge = Math.max(-1.2, Math.min(1.2, nudge + (e.clientX - stick.look) * 0.006)); stick.look = e.clientX; if (!running && W) draw(0); });
for (const n of ['pointerup', 'pointercancel']) $('view').addEventListener(n, (e) => { if (pour?.id === e.pointerId) pour = null; else stick.look = undefined; });
if (matchMedia('(pointer:coarse)').matches) stage.classList.add('coarse');

function size() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
new ResizeObserver(() => { size(); if (W && !running && !arriving && !stage.hidden) (stage.classList.contains('title') ? title : draw)(0); }).observe(stage);
let queue = Promise.resolve(); const again = () => { queue = queue.then(build).catch((e) => { $('diag').textContent = String(e?.stack ?? e); }); };
for (const id of ['skin', 'long', 'chair', 'fab', 'fog', 'tape', 'ink', 'ads']) $(id).onchange = again;
$('deal').onclick = () => { seed = Math.floor(Math.random() * 1e6); again(); };
again(); queue.then(arrive);
$('arrive').onclick = async () => { await hear(); again(); await queue; row.scrollIntoView({ block: 'nearest' }); arrive(); };
/* The sound board. Playing a take uses it from then on. */
{
  const board = $('takes'), show = () => { $('picks').textContent = Object.keys(NOISES).map((k) => `${k} ${(picks[k] ?? 0) + 1}`).join(', '); };
  const hush = () => { if (audio?.state === 'suspended') { tune.stop(0); keep('gears', false); } };
  for (const [k, [label]] of Object.entries(NOISES)) {
    const div = document.createElement('div'); div.setAttribute('role', 'group'); div.setAttribute('aria-label', label); div.innerHTML = `<span>${label}</span>`;
    takes[k].forEach((_, i) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = i + 1; x.setAttribute('aria-label', `${label}, take ${i + 1}`); x.setAttribute('aria-pressed', String((picks[k] ?? 0) === i)); x.onclick = async () => { hush(); await hear(); keep(k, false); picks[k] = i; try { localStorage.setItem('deplatformer-picks', JSON.stringify(picks)); } catch { /* this page's only */ } for (const y of div.querySelectorAll('button')) y.setAttribute('aria-pressed', String(y === x)); show(); play(k)?.stop(/^(hose|gears)$/.test(k) ? 2.5 : 4); }; div.append(x); });
    board.append(div);
  }
  show();
  $('hear-tune').onclick = async () => { hush(); await hear(); const on = tune.playing; if (on) tune.stop(); else tune.play(); $('hear-tune').textContent = on ? 'Play the tune' : 'Stop the tune'; };
  $('hear-star').onclick = async () => { hush(); await hear(); tune.stop(); $('hear-tune').textContent = 'Play the tune'; play('star'); tune.fanfare(audio.currentTime + 1.15); setTimeout(() => play('rise'), 2450); };
  for (const id of ['mute', 'music']) $(id).addEventListener('change', () => { if (!running) { tune?.stop(); $('hear-tune').textContent = 'Play the tune'; } score(); });
}
/** The bench's shortcut to the ending: a few steps from the star. */
$('near').onclick = async () => { if (!stage.hidden && !W) return; again(); await queue; while ($('go').textContent !== 'Start') await new Promise((r) => { setTimeout(r, 50); }); start(); Object.assign(b, { x: Math.cos(camA) * 2.6, z: Math.sin(camA) * 2.6, y: W.top + 0.4, vy: 0 }); };
window.bench = { arrive, settle, COMES, get arriving() { return arriving; }, get wonAt() { return wonAt; }, set wonAt(v) { wonAt = v; }, card, get game() { return game; }, get audio() { return audio; }, get tune() { return tune; }, going, buffers, tell, get s() { return { b, t, W, held, sent, won, hits, falls, items, running, goo, pops, meshes, tapes, ring, thrown, nextThrow, picture, cam }; }, postAt, pause, start, local, set next(v) { nextThrow = v; }, set running(v) { running = v; }, tick, draw, keys, set seed(v) { seed = v; again(); }, ready: () => queue };
