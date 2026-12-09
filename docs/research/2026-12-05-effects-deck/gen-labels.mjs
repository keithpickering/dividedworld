/**
 * Writes the Effects Deck design session's label board: three ways a card's name tag can come in and go out over a
 * segment, each played over a frame of every board look.
 *
 *   node docs/research/2026-12-05-effects-deck/gen-labels.mjs
 *
 * One self-contained HTML file (labels.html beside this one): the glass's fonts, five cards' art and marks, and seven
 * frames cut from the top of the period themes session's thread shots (docs/research/2026-12-04-period-themes/) are written into
 * it, so it opens anywhere. ffmpeg cuts the frames. A reference for the look and the timing, not code to copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const b64 = (p) => fs.readFileSync(path.join(root, p)).toString('base64');
const dataUrl = (p, type) => `data:${type};base64,${b64(p)}`;

const FONTS = [
  ['Anton', 400, 'normal', 'Anton-Regular'],
  ['Barlow Condensed', 600, 'normal', 'BarlowCondensed-SemiBold'],
  ['Barlow Condensed', 800, 'normal', 'BarlowCondensed-ExtraBold'],
  ['Barlow Condensed', 800, 'italic', 'BarlowCondensed-ExtraBoldItalic'],
];
const fontFaces = FONTS.map(([family, weight, style, file]) =>
  `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};src:url(${dataUrl(`instances/divided-world/ui/fonts/${file}.woff2`, 'font/woff2')}) format('woff2')}`).join('\n');

/* The five cards: name, alignment and rarity as their rules files give them. */
const CARDS = [
  { key: 'whoops', name: 'Whoops!', alignment: 'salty', rarity: 'common' },
  { key: 'steel-chair', name: 'Steel Chair', alignment: 'salty', rarity: 'common' },
  { key: 'tune-it-out', name: 'Tune It Out', alignment: 'salty', rarity: 'uncommon' },
  { key: 'autocorrect', name: 'Autocorrect', alignment: 'pepperoni', rarity: 'common' },
  { key: 'feelin-fab', name: "Feelin' Fab", alignment: 'sweet', rarity: 'common' },
].map((c) => ({
  ...c,
  art: dataUrl(`instances/divided-world/ui/cards/${c.key}/art.webp`, 'image/webp'),
  mark: dataUrl(`instances/divided-world/ui/cards/${c.key}/mark.svg`, 'image/svg+xml'),
}));

/* A 16:9 frame from the top of each look's thread shot: its banner and first post, above the HUD. */
const LOOKS = [
  ['house-light', 'House (light)'], ['house-dark', 'House (dark)'], ['blue-steel', 'Blue Steel'], ['midnight', 'Midnight'],
  ['hot-rod', 'Hot Debate'], ['fan-site', 'Fan Site'], ['minimal-green', 'Minimal Green'],
];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-labels-'));
const frames = LOOKS.map(([key, name]) => {
  const out = path.join(tmp, `${key}.jpg`);
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(root, `docs/research/2026-12-04-period-themes/${key}-thread-1440.png`),
    '-vf', 'crop=1440:810:0:0,scale=1280:720', '-q:v', '5', out]);
  if (r.status !== 0) throw new Error(`ffmpeg on ${key}: ${r.stderr}`);
  return { key, name, src: `data:image/jpeg;base64,${fs.readFileSync(out).toString('base64')}` };
});

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Effects Deck: the card label</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
${fontFaces}
:root{
 --ink:#f1ecff;--ink-2:#d9d2ee;--cyan:#19e3ff;--cyan-text:#9ef4ff;--gold:#ffd93d;
 --salty:#ff3d7f;--salty-text:#ff9cc0;--sweet:#2ee6ff;--pepperoni:#ff7a3d;
 --edge:rgba(196,228,255,.22);--edge-hi:rgba(196,228,255,.40);
 --glass:rgba(9,9,22,.58);
 --t:1; /* the time scale: 4 in slow motion */
 --expo:cubic-bezier(.16,1,.3,1);--back:cubic-bezier(.34,1.56,.64,1);--in:cubic-bezier(.7,0,.84,0);
}
*{box-sizing:border-box}
body{margin:0;background:#07050d;color:var(--ink);font:600 17px/1.45 'Barlow Condensed',sans-serif}
main{max-width:1280px;margin:0 auto;padding:24px 20px 60px}
h1{font:400 44px/1 Anton,sans-serif;letter-spacing:.01em;margin:0 0 6px}
p{color:var(--ink-2);max-width:72ch;margin:6px 0}
.controls{display:grid;gap:10px;margin:18px 0 14px}
.row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.row b{width:92px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;font-size:14px;color:var(--ink-2)}
button{font:700 16px/1 'Barlow Condensed',sans-serif;color:var(--ink);background:rgba(255,255,255,.06);border:1px solid var(--edge);padding:8px 12px;cursor:pointer}
button[aria-pressed=true]{color:#03141a;background:var(--cyan);border-color:var(--cyan)}
button:focus-visible{outline:2px solid var(--cyan);outline-offset:2px}
.stage{position:relative;aspect-ratio:16/9;width:100%;overflow:hidden;container-type:inline-size;background:#000 center/cover no-repeat;border:1px solid var(--edge)}
.notes{margin-top:18px;display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.notes section{border-top:2px solid var(--edge-hi);padding-top:8px}
.notes h2{font:400 24px/1.1 Anton,sans-serif;margin:0 0 4px}
.notes p{font-size:16px}
.tc{font:600 14px/1 'Barlow Condensed',monospace;color:var(--ink-2);margin-top:8px}

/* ----------------------------------------------------------------------------------------------------------------
 * The label's box. Sizes are in cqw of the 16:9 frame: at 1920 wide, 1cqw is 19.2px.
 * ------------------------------------------------------------------------------------------------------------- */
.label{position:absolute;left:3.4cqw;bottom:4.2cqw;pointer-events:none}
.stage[data-corner=right] .label{left:auto;right:3.4cqw}
.stage[data-corner=top] .label{bottom:auto;top:3.4cqw}
.label[data-a=salty]{--a:var(--salty);--a-text:var(--salty-text)}
.label[data-a=sweet]{--a:var(--sweet);--a-text:var(--sweet)}
.label[data-a=pepperoni]{--a:var(--pepperoni);--a-text:#ffb48a}
.label *{animation-fill-mode:both}
.ch{display:inline-block;white-space:pre}
.mask{display:inline-block;overflow:hidden;vertical-align:bottom;padding:.06em .04em 0}

/* ========== A. The seam plate: a lit seam draws, glass rises off it, the name comes up out of the glass ========== */
.A{display:grid;grid-template-columns:auto 1fr;align-items:end}
.A .seam{position:absolute;left:0;bottom:0;height:.16cqw;width:100%;transform-origin:left;
 background:linear-gradient(90deg,rgba(150,170,200,.5),var(--cyan-text) 34%,#fff 40%,var(--cyan-text) 46%,rgba(150,170,200,.45));
 box-shadow:0 0 .8cqw rgba(25,227,255,.55)}
.A .pane{position:relative;display:flex;align-items:center;gap:1.2cqw;padding:1cqw 2.6cqw 1.1cqw 1.2cqw;
 background:var(--glass);-webkit-backdrop-filter:blur(14px) saturate(1.25);backdrop-filter:blur(14px) saturate(1.25);
 clip-path:polygon(0 0,calc(100% - 1.6cqw) 0,100% 1.6cqw,100% 100%,0 100%);
 box-shadow:inset 0 1px 0 var(--edge-hi)}
.A .pane::after{content:'';position:absolute;inset:0;pointer-events:none;
 background:linear-gradient(180deg,rgba(255,255,255,.07),transparent 40%),linear-gradient(90deg,transparent calc(100% - 1.7cqw),var(--edge-hi) calc(100% - 1.6cqw),transparent calc(100% - 1.5cqw)) no-repeat top right/1.6cqw 1.6cqw}
.A .mark{width:4cqw;height:4cqw;display:grid;place-items:center}
.A .mark img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 .15cqw .2cqw rgba(0,0,0,.5))}
.A .words{display:grid;gap:.25cqw}
.A .name{font:400 3.3cqw/1 Anton,sans-serif;letter-spacing:.01em;color:#fff;transform:skewX(-10deg);transform-origin:left bottom;white-space:nowrap}
.A .kind{font:800 1.05cqw/1 'Barlow Condensed',sans-serif;text-transform:uppercase;color:var(--ink-2);white-space:nowrap;display:flex;align-items:center;gap:.6cqw}
.A .kind i{width:.75cqw;height:.75cqw;background:var(--a);transform:skewX(-12deg)}
.A .kind span{color:var(--a-text)}

.A.in .seam{animation:a-seam calc(260ms*var(--t)) var(--expo) both}
.A.in .pane{animation:a-rise calc(380ms*var(--t)) var(--expo) calc(120ms*var(--t)) both}
.A.in .mark{animation:a-pop calc(420ms*var(--t)) var(--back) calc(260ms*var(--t)) both}
.A.in .name .ch{animation:a-up calc(460ms*var(--t)) var(--expo) calc((300ms + var(--i)*22ms)*var(--t)) both}
.A.in .kind{animation:a-track calc(520ms*var(--t)) var(--expo) calc(470ms*var(--t)) both}
.A.out .name .ch{animation:a-leave calc(200ms*var(--t)) var(--in) calc(var(--i)*10ms*var(--t)) both}
.A.out .kind,.A.out .mark{animation:fade-out calc(160ms*var(--t)) linear both}
.A.out .pane{animation:a-sink calc(240ms*var(--t)) var(--in) calc(120ms*var(--t)) both}
.A.out .seam{animation:a-unseam calc(220ms*var(--t)) var(--in) calc(300ms*var(--t)) both}
@keyframes a-seam{from{transform:scaleX(0);opacity:0}8%{opacity:1}to{transform:scaleX(1)}}
@keyframes a-rise{from{clip-path:polygon(0 100%,calc(100% - 1.6cqw) 100%,100% 100%,100% 100%,0 100%)}to{clip-path:polygon(0 0,calc(100% - 1.6cqw) 0,100% 1.6cqw,100% 100%,0 100%)}}
@keyframes a-pop{from{transform:scale(.3) rotate(-25deg);opacity:0}to{transform:none;opacity:1}}
@keyframes a-up{from{transform:translateY(110%)}to{transform:none}}
@keyframes a-track{from{letter-spacing:.55em;opacity:0}to{letter-spacing:.14em;opacity:1}}
@keyframes a-leave{to{transform:translateY(-115%)}}
@keyframes fade-out{to{opacity:0}}
@keyframes a-sink{from{clip-path:polygon(0 0,calc(100% - 1.6cqw) 0,100% 1.6cqw,100% 100%,0 100%)}to{clip-path:polygon(0 100%,calc(100% - 1.6cqw) 100%,100% 100%,100% 100%,0 100%)}}
@keyframes a-unseam{from{transform:scaleX(1);transform-origin:right}to{transform:scaleX(0);transform-origin:right;opacity:.6}}

/* ========== B. The card toss: the card itself flips onto the corner, and its name tab slides out of it ========== */
.B{display:flex;align-items:flex-end;perspective:60cqw}
.B .card{position:relative;z-index:1;width:7.6cqw;aspect-ratio:540/840;border-radius:.5cqw;overflow:hidden;
 background:#0b0914 center top/cover no-repeat;border:.22cqw solid var(--a);
 box-shadow:0 .6cqw 1.4cqw rgba(0,0,0,.55),inset 0 0 0 .1cqw rgba(255,255,255,.25);transform-origin:50% 100%}
.B .card::before{content:'';position:absolute;inset:auto 0 0 0;height:38%;background:linear-gradient(transparent,rgba(5,4,12,.92) 40%)}
.B .card::after{content:'';position:absolute;inset:-20% -60%;background:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.55) 50%,transparent 58%);transform:translateX(-80%)}
.B .card b{position:absolute;left:0;right:0;bottom:.6cqw;text-align:center;font:400 .95cqw/1 Anton,sans-serif;color:#fff}
.B .tab{position:relative;margin:0 0 1.1cqw -.6cqw;padding:.8cqw 2.2cqw .9cqw 1.6cqw;background:var(--glass);
 -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-bottom:.18cqw solid var(--a);
 clip-path:polygon(0 0,100% 0,calc(100% - 1.2cqw) 100%,0 100%)}
.B .name{font:400 3.1cqw/1 Anton,sans-serif;color:#fff;white-space:nowrap;transform:skewX(-10deg)}
.B .kind{font:800 1cqw/1 'Barlow Condensed',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--a-text);margin-top:.35cqw;white-space:nowrap}
.B.in .card{animation:b-toss calc(620ms*var(--t)) var(--back) both}
.B.in .card::after{animation:b-shine calc(700ms*var(--t)) var(--expo) calc(520ms*var(--t)) both}
.B.in .tab{animation:b-tab calc(420ms*var(--t)) var(--expo) calc(380ms*var(--t)) both}
.B.in .name{animation:b-name calc(460ms*var(--t)) var(--expo) calc(450ms*var(--t)) both}
.B.in .kind{animation:b-kind calc(400ms*var(--t)) var(--expo) calc(560ms*var(--t)) both}
.B.out .tab{animation:b-untab calc(220ms*var(--t)) var(--in) both}
.B.out .card{animation:b-away calc(320ms*var(--t)) var(--in) calc(140ms*var(--t)) both}
@keyframes b-toss{from{transform:translate(-6cqw,8cqw) rotateY(-110deg) rotateZ(-24deg);opacity:0}30%{opacity:1}to{transform:rotateZ(-4deg)}}
@keyframes b-shine{to{transform:translateX(80%)}}
@keyframes b-tab{from{clip-path:polygon(0 0,0 0,0 100%,0 100%)}to{clip-path:polygon(0 0,100% 0,calc(100% - 1.2cqw) 100%,0 100%)}}
@keyframes b-name{from{transform:translateX(-30%) skewX(-10deg);opacity:0;filter:blur(.3cqw)}to{transform:skewX(-10deg);opacity:1;filter:none}}
@keyframes b-kind{from{opacity:0;transform:translateY(60%)}to{opacity:1;transform:none}}
@keyframes b-untab{to{clip-path:polygon(0 0,0 0,0 100%,0 100%)}}
@keyframes b-away{from{transform:rotateZ(-4deg)}to{transform:translate(-2cqw,6cqw) rotateY(95deg) rotateZ(10deg);opacity:0}}

/* ========== C. Two slabs: the alignment's color wipes in, a dark slab follows it, the name rides the second ========== */
.C{padding:0}
.C .slab{position:absolute;inset:0;transform-origin:left;transform:skewX(-10deg)}
.C .back{background:var(--a);inset:-.5cqw -.9cqw .5cqw .9cqw}
.C .front{background:rgba(8,6,16,.9);box-shadow:0 .4cqw 1.2cqw rgba(0,0,0,.45)}
.C .body{position:relative;display:flex;align-items:center;gap:1cqw;padding:.9cqw 2.4cqw 1cqw 1.6cqw}
.C .mark{width:3.2cqw;height:3.2cqw}
.C .mark img{width:100%;height:100%;object-fit:contain}
.C .name{font:400 3.2cqw/1 Anton,sans-serif;color:#fff;white-space:nowrap}
.C .kind{font:800 1cqw/1 'Barlow Condensed',sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--a-text);margin-top:.3cqw;white-space:nowrap}
.C.in .back{animation:c-wipe calc(300ms*var(--t)) var(--expo) both}
.C.in .front{animation:c-wipe calc(340ms*var(--t)) var(--expo) calc(70ms*var(--t)) both}
.C.in .mark{animation:a-pop calc(380ms*var(--t)) var(--back) calc(220ms*var(--t)) both}
.C.in .name{animation:c-slide calc(460ms*var(--t)) var(--expo) calc(170ms*var(--t)) both}
.C.in .kind{animation:c-slide calc(460ms*var(--t)) var(--expo) calc(260ms*var(--t)) both}
.C.out .name,.C.out .kind,.C.out .mark{animation:c-gone calc(180ms*var(--t)) var(--in) both}
.C.out .front{animation:c-unwipe calc(240ms*var(--t)) var(--in) calc(80ms*var(--t)) both}
.C.out .back{animation:c-unwipe calc(240ms*var(--t)) var(--in) calc(150ms*var(--t)) both}
@keyframes c-wipe{from{transform:skewX(-10deg) scaleX(0)}to{transform:skewX(-10deg) scaleX(1)}}
@keyframes c-unwipe{from{transform:skewX(-10deg) scaleX(1);transform-origin:right}to{transform:skewX(-10deg) scaleX(0);transform-origin:right}}
@keyframes c-slide{from{transform:translateX(-2.5cqw);opacity:0;filter:blur(.25cqw)}to{transform:none;opacity:1;filter:none}}
@keyframes c-gone{to{transform:translateX(2cqw);opacity:0;filter:blur(.2cqw)}}

/* The theme chip, a question the board puts beside the label: which look this segment is in. */
.look{position:absolute;right:3.4cqw;top:3cqw;font:800 .95cqw/1 'Barlow Condensed',sans-serif;letter-spacing:.18em;text-transform:uppercase;
 color:var(--ink);padding:.5cqw .9cqw;background:var(--glass);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-left:.2cqw solid var(--cyan);display:none}
.stage[data-look-chip=on] .look{display:block}
.stage[data-corner=right][data-look-chip=on] .look{right:auto;left:3.4cqw}
.look.in{animation:c-slide calc(400ms*var(--t)) var(--expo) calc(500ms*var(--t)) both}
.look.out{animation:c-gone calc(180ms*var(--t)) var(--in) both}

@media (prefers-reduced-motion:reduce){.label *,.look{animation-duration:1ms!important;animation-delay:0ms!important}}
</style></head><body><main>
<h1>Effects Deck: the card label</h1>
<p>Three ways the card's name can come in over a segment and go out at its end, drawn in the glass's type and the
cards' own art. The label loops here: in, held for about three seconds, out. Slow motion plays it at a quarter speed
so the easing can be read. The frames are stills of each board look from the period themes session; in the deck, the
post under the label is moving.</p>
<div class="controls">
 <div class="row" role="group" aria-label="Design"><b>Design</b>
  <button data-v="A" aria-pressed="true">A · Seam plate</button><button data-v="B" aria-pressed="false">B · Card toss</button><button data-v="C" aria-pressed="false">C · Two slabs</button></div>
 <div class="row" role="group" aria-label="Card"><b>Card</b>${CARDS.map((c, i) => `<button data-card="${i}" aria-pressed="${i === 0}">${c.name}</button>`).join('')}</div>
 <div class="row" role="group" aria-label="Look"><b>Look</b>${frames.map((f, i) => `<button data-look="${i}" aria-pressed="${i === 3}">${f.name}</button>`).join('')}</div>
 <div class="row" role="group" aria-label="Corner"><b>Corner</b>
  <button data-corner="left" aria-pressed="true">Bottom left</button><button data-corner="right" aria-pressed="false">Bottom right</button><button data-corner="top" aria-pressed="false">Top left</button></div>
 <div class="row"><b>Play</b>
  <button id="slow" aria-pressed="false">Slow motion</button><button id="chip" aria-pressed="false">Theme chip</button><button id="replay">Replay</button></div>
</div>
<div class="stage" id="stage" data-corner="left" data-look-chip="off" role="img" aria-label="A frame of the board with the label over it"></div>
<div class="tc" id="tc" aria-live="off"></div>
<div class="notes">
 <section><h2>A · Seam plate</h2><p>The glass's own seam draws across, lit at its hot spot; a pane of glass rises off
 it; the mark pops and the name comes up letter by letter out of the pane's edge; the kind line tracks in tight. Out,
 the letters lift away, the pane sinks back into the seam and the seam retracts. In 0.8 s, out 0.5 s.</p></section>
 <section><h2>B · Card toss</h2><p>The card's own face is tossed onto the corner, flipping in on its foot with an
 overshoot, and a shine crosses it as it lands; its name tab slides out from behind it. Out, the tab pulls in and the
 card flips away. Shows the art the deck is otherwise never shown. In 1.0 s, out 0.45 s.</p></section>
 <section><h2>C · Two slabs</h2><p>A broadcast lower third: a slab in the card's alignment color wipes in, a dark slab
 follows a beat behind and carries the mark and name; the color is left showing as an offset edge. Out, they wipe off
 to the right in the same order. Loudest of the three. In 0.7 s, out 0.4 s.</p></section>
</div>
</main>
<script>
const CARDS = ${JSON.stringify(CARDS.map(({ key, ...rest }) => ({ key, ...rest })))};
const LOOKS = ${JSON.stringify(frames)};
const KIND = (c) => c.alignment + ' · ' + c.rarity;
const stage = document.getElementById('stage'), tc = document.getElementById('tc');
const state = { v: 'A', card: 0, look: 3, slow: false };
const letters = (s) => [...s].map((ch, i) => '<span class="ch" style="--i:' + i + '">' + (ch === ' ' ? ' ' : ch.replace(/&/g, '&amp;').replace(/</g, '&lt;')) + '</span>').join('');
function labelHtml(c) {
  if (state.v === 'A') return '<div class="label A" data-a="' + c.alignment + '"><div class="pane"><div class="mark"><img alt="" src="' + c.mark + '"></div>' +
    '<div class="words"><div class="name"><span class="mask">' + letters(c.name) + '</span></div><div class="kind"><i></i><span>' + c.alignment + '</span>· ' + c.rarity + '</div></div></div><div class="seam"></div></div>';
  if (state.v === 'B') return '<div class="label B" data-a="' + c.alignment + '"><div class="card" style="background-image:url(' + c.art + ')"><b>' + c.name + '</b></div>' +
    '<div class="tab"><div class="name">' + c.name + '</div><div class="kind">' + KIND(c) + '</div></div></div>';
  return '<div class="label C" data-a="' + c.alignment + '"><div class="slab back"></div><div class="slab front"></div><div class="body"><div class="mark"><img alt="" src="' + c.mark + '"></div>' +
    '<div><div class="name">' + c.name + '</div><div class="kind">' + KIND(c) + '</div></div></div></div>';
}
let timers = [];
function play() {
  timers.forEach(clearTimeout); timers = [];
  const t = state.slow ? 4 : 1, c = CARDS[state.card];
  document.documentElement.style.setProperty('--t', t);
  stage.style.backgroundImage = 'url(' + LOOKS[state.look].src + ')';
  stage.innerHTML = labelHtml(c) + '<div class="look">' + LOOKS[state.look].name + '</div>';
  const label = stage.querySelector('.label'), look = stage.querySelector('.look');
  label.classList.add('in'); look.classList.add('in');
  const hold = 3000 * t, out = 700 * t, gap = 900 * t;
  tc.textContent = 'in · hold ' + (hold / 1000 / t).toFixed(1) + ' s · out' + (state.slow ? ' (at a quarter speed)' : '');
  timers.push(setTimeout(() => { label.classList.replace('in', 'out'); look.classList.replace('in', 'out'); }, hold));
  timers.push(setTimeout(play, hold + out + gap));
}
document.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { state.v = b.dataset.v; press('[data-v]', b); play(); });
document.querySelectorAll('[data-card]').forEach((b) => b.onclick = () => { state.card = +b.dataset.card; press('[data-card]', b); play(); });
document.querySelectorAll('[data-look]').forEach((b) => b.onclick = () => { state.look = +b.dataset.look; press('[data-look]', b); play(); });
document.querySelectorAll('[data-corner]').forEach((b) => b.onclick = () => { stage.dataset.corner = b.dataset.corner; press('[data-corner]', b); play(); });
document.getElementById('slow').onclick = (e) => { state.slow = !state.slow; e.target.setAttribute('aria-pressed', state.slow); play(); };
document.getElementById('chip').onclick = (e) => { const on = stage.dataset.lookChip !== 'on'; stage.dataset.lookChip = on ? 'on' : 'off'; e.target.setAttribute('aria-pressed', on); play(); };
document.getElementById('replay').onclick = play;
function press(sel, b) { document.querySelectorAll(sel).forEach((x) => x.setAttribute('aria-pressed', x === b)); }
document.fonts.ready.then(play);
</script></body></html>
`;
fs.writeFileSync(path.join(here, 'labels.html'), html);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`wrote labels.html (${(html.length / 1024).toFixed(0)} KB)`);
