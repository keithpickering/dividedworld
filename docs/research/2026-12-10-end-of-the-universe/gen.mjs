/**
 * Writes the End of the Universe mockup: Divided World's board in a skin taken from the owner's old forum, The End of
 * the Universe (an InvisionFree board, archived 2008-04-29), with a toy in the banner: Paper Spritey walking a 2.5D
 * circuit-board floor.
 *
 *   node docs/research/2026-12-10-end-of-the-universe/gen.mjs
 *
 * One self-contained HTML file, `eotu.html`, beside this script. The skin is CSS and SVG written into the page, as a
 * theme's own file must draw. The toy draws Spritey two ways, to compare: a vector paper puppet redrawn from the owner's
 * sprite sheet (owner/paper-teotu-sheet.jpg), the owner's 2013 vector drawing traced into a paper puppet rig (gen-rig.mjs,
 * rig.html), and the owner's own four-frame walk (owner/walk-*.png, cut from
 * owner/paper-spritey-walk.gif). A reference for the look and the feel, not code to copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rigSvg, rigCss } from './gen-rig.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const png = (f) => `data:image/png;base64,${fs.readFileSync(path.join(here, 'owner', f)).toString('base64')}`;
const walk = [0, 1, 2, 3].map((i) => png(`walk-${i}.png`));

/* ---- Spritey, the paper puppet. Faces the viewer's left; the toy mirrors him to face right. 70 by 104, feet at 100. ---- */
const INK = '#141018';
const GRAY = '#c4c4c8';
const SHADE = '#9d9da6';
const RED = '#e3123c';
const DRED = '#a00a28';
const GREEN = '#22a03a';
const shoe = (cls, x) => `<g class="${cls}"><g transform="translate(${x} 0)">
  <path d="M0 93c0-6 3-9 9-9h7c6 0 8 3 8 8v3c0 3-2 5-5 5H5c-3 0-5-2-5-5z" fill="${GRAY}" stroke="${INK}" stroke-width="2"/>
  <path d="M1.5 91.5h21" stroke="${RED}" stroke-width="2.2"/><path d="M3 96h18" stroke="${SHADE}" stroke-width="1.4"/>
  <g class="sole"><ellipse cx="12" cy="97" rx="10" ry="4" fill="#5a5a62" stroke="${INK}" stroke-width="1.6"/><path d="M5 97h14M6 95.5h12M6 98.5h12" stroke="#2a2a30" stroke-width=".8"/></g></g></g>`;
const puppet = `<svg class="pup" viewBox="-6 -4 82 108" width="82" height="108" aria-hidden="true">
<defs><filter id="paper" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius="1.8" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="edge"/><feMerge><feMergeNode in="edge"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<g filter="url(#paper)">
 ${shoe('foot-b', 12)}
 <g class="torso">
  <g class="arm-back"><path d="M14 64c-5 2-7 8-6 14l3 6" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M14 64c-5 2-7 8-6 14l3 6" fill="none" stroke="${GRAY}" stroke-width="5.4" stroke-linecap="round"/><circle cx="11" cy="85" r="5" fill="${GRAY}" stroke="${INK}" stroke-width="2"/></g>
  <path d="M15 72c0-11 7-15 17-15h5c11 0 18 4 18 15v10c0 9-7 12-15 12H30c-9 0-15-3-15-12z" fill="${GRAY}" stroke="${INK}" stroke-width="2"/>
  <path d="M16.5 86c6 4 30 4 37 0" fill="none" stroke="${RED}" stroke-width="2.6"/>
  <g class="chest"><rect x="20" y="61" width="21" height="7" rx="2.5" fill="${GREEN}" stroke="${INK}" stroke-width="1.6"/><path d="M23 64.5l2-1.6 2 1.6 2-1.6 2 1.6 2-1.6 2 1.6 2-1.6" fill="none" stroke="#0c4a16" stroke-width="1"/>
   <circle cx="29" cy="77" r="4.6" fill="${RED}" stroke="${DRED}" stroke-width="1.2"/></g>
  <g class="arm"><path d="M47 63c6 2 7 9 6 15l-1 5" fill="none" stroke="${INK}" stroke-width="9.5" stroke-linecap="round"/><path d="M47 63c6 2 7 9 6 15l-1 5" fill="none" stroke="${GRAY}" stroke-width="6" stroke-linecap="round"/><path d="M48.5 67.5l5 1.6M49.5 72l5 1" stroke="${RED}" stroke-width="2"/><circle cx="51" cy="84" r="5.4" fill="${GRAY}" stroke="${INK}" stroke-width="2"/></g>
  <g class="crossed"><path d="M17 70c8-4 26-4 36 0v8c-10 4-28 4-36 0z" fill="${GRAY}" stroke="${INK}" stroke-width="2"/><path d="M24 69.5v9M46 69.5v9" stroke="${RED}" stroke-width="2.2"/><circle cx="18.5" cy="74" r="4.6" fill="${GRAY}" stroke="${INK}" stroke-width="2"/><circle cx="52" cy="74" r="4.6" fill="${GRAY}" stroke="${INK}" stroke-width="2"/></g>
 </g>
 ${shoe('foot-f', 32)}
 <g class="head">
  <path d="M13 33c-12-3-17 5-14 12 2 5 8 7 14 4z" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M14 38c-6 0-9 3-9 7" fill="none" stroke="${DRED}" stroke-width="1.4"/>
  <path d="M11 26c0-6 3-8 9-8h27c6 0 9 2 9 8l-1 27c0 5-3 8-8 8H19c-5 0-8-3-8-8z" fill="${GRAY}" stroke="${INK}" stroke-width="2"/>
  <path d="M17 21C15 11 22 3 29 0c6 4 18 9 20 21z" fill="${RED}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M29 1c-1 7 1 14 5 20" fill="none" stroke="${DRED}" stroke-width="1.6"/>
  <path d="M54 30c14-5 22 3 19 12-2 7-10 9-20 5z" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M56 34c6-2 11 0 12 5" fill="none" stroke="${DRED}" stroke-width="1.4"/>
  <g class="back-fin"><path d="M37 32c9-6 18-1 17 8-1 7-9 10-16 5z" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M40 36c4-2 9-1 10 4" fill="none" stroke="${DRED}" stroke-width="1.4"/></g>
  <g class="face">
   <ellipse cx="26" cy="37" rx="3.6" ry="5.2" fill="#2a0410"/><ellipse cx="38" cy="37" rx="3.6" ry="5.2" fill="#2a0410"/>
   <circle cx="26.3" cy="37.4" r="1.4" fill="${RED}"/><circle cx="38.3" cy="37.4" r="1.4" fill="${RED}"/>
   <path class="smile" d="M21 49c7 5 15 4 20-1" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
   <path class="frown" d="M24 52c5-4 11-4 15 0" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
   <path class="brow" d="M21.5 30.5l8 3M42.5 30.5l-8 3" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
  </g>
 </g>
</g></svg>`;

/* ---- The galaxy and the black hole: the old board's thread icons, as spirals of five arms ---- */
const arms = (n, r, w) => Array.from({ length: n }, (_, i) => `<path d="M0 0C${r * 0.2} ${-r * 0.5} ${r * 0.85} ${-r * 0.55} ${r} ${-r * 0.1}" transform="rotate(${(360 / n) * i})" fill="none" stroke-width="${w}" stroke-linecap="round"/>`).join('');
const hole = (size) => `<svg class="swirl" viewBox="-12 -12 24 24" width="${size}" height="${size}" aria-hidden="true"><defs><radialGradient id="hg"><stop offset=".25" stop-color="#8c94ff" stop-opacity=".55"/><stop offset="1" stop-color="#1a1a6a" stop-opacity="0"/></radialGradient></defs><circle r="12" fill="url(#hg)"/><g class="spin">
<g stroke="#1c1a6a">${arms(5, 11.5, 4.4)}</g><g stroke="#5060e0">${arms(5, 10, 2.4)}</g><g stroke="#b8bcff" opacity=".7">${arms(5, 8, .9)}</g></g>
<circle r="4.2" fill="#000"/><circle r="4.6" fill="none" stroke="#c8ccff" stroke-width=".7" opacity=".9"/></svg>`;
const galaxy = (lit, size = 22, cls = '') => `<svg class="swirl ${cls}" viewBox="-12 -12 24 24" width="${size}" height="${size}" aria-hidden="true"><g class="spin">
<g stroke="${lit ? '#1c1a6a' : '#0a0a0e'}">${arms(5, 11, 4.2)}</g><g stroke="${lit ? '#4656c8' : '#2a2a32'}">${arms(5, 9.5, 2.4)}</g>
<circle r="${lit ? 4.6 : 4}" fill="${lit ? '#b8b8f4' : '#000'}"/>${lit ? '<circle r="2.2" fill="#e8e8ff"/>' : '<circle r="5" fill="none" stroke="#3a3a46" stroke-width=".8"/>'}
${[[7, -3], [-5, 7], [-8, -5], [3, 9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="${lit ? '#cfd0ff' : '#44444e'}"/>`).join('')}</g></svg>`;

const g = (d, filled) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}/></svg>`;
const GLYPH = { new: g('M8 3v10M3 8h10'), reply: g('M6.5 4L3 7.5 6.5 11M3 7.5h6a4 4 0 0 1 4 4v1'), quote: g('M2.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4zM9.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4z', true), spin: g('M12.5 8a4.5 4.5 0 1 1-1.4-3.3M11.5 2v3h-3'), edit: g('M3 13l.7-3.2 6.6-6.6 2.5 2.5-6.6 6.6z', true) };
const btn = (k, label, cls = '') => `<button class="btn ${cls}" type="button"><i>${GLYPH[k]}</i><span>${label}</span></button>`;

const boards = [
  ['General', 'Anything within the bounds of sanity goes.', 85, 613, 'hey wait', 'Littlink', true],
  ['Video Games', 'Discuss and post games of any kind here.', 51, 359, 'Online games, period', 'Julio', false],
  ['Fan Games', 'Your projects, your sprites, your demos. No vaporware shaming.', 15, 537, 'Sprites', 'Paper Zac', true],
  ['Help', 'If you need help, post your question here and someone is bound to answer.', 20, 147, 'Badges?', 'Shroomy', false],
];
const threads = [['Rate my avatar', 'Mrs. Hooligan', 0, true, false], ['The long one', 'Spritey', 169, true, true], ['Who keeps reacting with a thumbs up?', 'Spritey', 3, false, false]];

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The End of the Universe: a theme and a toy</title>
<meta name="claude:search" content="A mockup of a dark navy and periwinkle message-board theme with a circuit-board banner, glowing title bars and spinning galaxy thread icons. A small paper-cutout robot walks a 2.5D floor in the banner: press the floor to walk, press him to jump, or use the arrow keys. A retro 2000s forum skin with a Paper Mario style toy.">
<style>
:root{--ink:#9999ff;--ink-hi:#fff;--page:#000;--row1:#000066;--row2:#000045;--rule:#345487;--bar-edge:#bcd0ed;--desc:#8f8fd6;--led:#33ff66;
 --face:'Agency FB','Tw Cen MT Condensed','Bahnschrift Condensed','Roboto Condensed','Arial Narrow','Liberation Sans Narrow',sans-serif}
*{box-sizing:border-box}
html{background:#05050c}
body{margin:0;font:11px/1.45 Verdana,Tahoma,Arial,sans-serif;color:var(--ink);background:#05050c}
.note{max-width:1180px;margin:0 auto;padding:18px 16px 8px;color:#c8c8e8;font:13px/1.55 system-ui,sans-serif}
.note h1{font-size:20px;margin:0 0 6px;color:#fff}.note p{margin:.3em 0}.note kbd{border:1px solid #556;border-radius:3px;padding:0 4px;font-size:12px}
.note .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px}
.note label{display:inline-flex;gap:6px;align-items:center;background:#16162a;border:1px solid #334;border-radius:6px;padding:4px 10px;cursor:pointer}
.ref{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin:10px 0 0}.ref figure{margin:0}.ref img{display:block;max-width:100%;max-height:120px;border:1px solid #334}.ref figcaption{font-size:11px;color:#88a}
/* ===== the board, in the skin ===== */
.bd{max-width:1180px;margin:14px auto 40px;padding:0 10px;background:
 radial-gradient(1px 1px at 12% 30%,#6a6ad8 50%,transparent 51%),radial-gradient(1px 1px at 72% 12%,#4a4ab0 50%,transparent 51%),
 radial-gradient(1px 1px at 40% 70%,#4a4ab0 50%,transparent 51%),radial-gradient(1.5px 1.5px at 88% 55%,#8080e0 50%,transparent 51%),#000;
 background-size:220px 180px,300px 240px,260px 200px,340px 260px,auto}
.bd a{color:var(--ink)}.bd a:hover{color:var(--ink-hi)}
/* banner: deep space, a light from the lower left, and the floor the toy walks */
.banner{position:relative;height:200px;overflow:hidden;border:1px solid var(--rule);border-top:0;
 background:radial-gradient(120% 140% at -5% 115%,rgba(120,130,255,.38),rgba(60,60,200,.12) 35%,transparent 60%),
 linear-gradient(#000014,#050838 55%,#0b1260);outline:none;touch-action:manipulation}
.banner:focus-visible{box-shadow:inset 0 0 0 2px var(--led)}
.banner .stars{position:absolute;inset:0;background:
 radial-gradient(1px 1px at 20% 20%,#aab 50%,transparent 51%),radial-gradient(1px 1px at 55% 8%,#88a 50%,transparent 51%),
 radial-gradient(1px 1px at 63% 40%,#99c 50%,transparent 51%),radial-gradient(1.4px 1.4px at 82% 22%,#ccf 50%,transparent 51%),
 radial-gradient(1px 1px at 92% 46%,#77a 50%,transparent 51%),radial-gradient(1px 1px at 35% 44%,#66a 50%,transparent 51%);background-size:400px 120px;pointer-events:none}
.banner canvas{position:absolute;left:0;top:0;width:100%;height:100%}
.hole{position:absolute;right:9%;top:22px;width:110px;height:110px;pointer-events:none;filter:drop-shadow(0 0 14px rgba(120,120,255,.45))}
.hole svg{width:100%;height:100%}.hole .spin{animation:spin 14s linear infinite;transform-origin:0 0}
.logo{position:absolute;left:18px;top:14px;text-decoration:none;font-family:var(--face);font-stretch:condensed;line-height:1;white-space:nowrap;pointer-events:none}
.logo .ghost{position:absolute;left:-10px;top:-12px;font-size:104px;font-weight:700;letter-spacing:-2px;color:rgba(120,130,240,.16);transform:scaleY(1.25);transform-origin:top left}
.logo .w{position:relative;display:inline-block;font-size:46px;font-weight:400;letter-spacing:1px;text-transform:uppercase;transform:scaleY(1.3);transform-origin:bottom;
 color:#6f7ff0;background:linear-gradient(#b8c0ff,#6f7ff0 55%,#3d4cc4);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
 filter:drop-shadow(0 0 6px rgba(120,130,255,.55)) drop-shadow(1px 2px 0 #000018)}
.logo .w+.w{margin-left:.28em}.logo .w small{font-size:.62em;text-transform:none;letter-spacing:0}
.logo .sub{display:block;margin:16px 0 0 2px;font:bold 10px Verdana,sans-serif;letter-spacing:3px;color:var(--led);-webkit-text-fill-color:currentColor;text-shadow:0 0 6px rgba(51,255,102,.6)}
.search{position:absolute;right:10px;top:10px;display:flex;gap:4px;z-index:3}
.search input{width:150px;font:11px Verdana,Tahoma,sans-serif;background:#000033;border:1px solid var(--bar-edge);color:var(--ink);padding:3px 5px}
.search input::placeholder{color:#7a7ac8}
/* the toy's layer */
.actor{position:absolute;left:0;top:0;width:82px;height:108px;transform-origin:41px 104px;will-change:transform;cursor:pointer;z-index:2;touch-action:none}
.actor .shadow{position:absolute;left:21px;top:96px;width:40px;height:12px;border-radius:50%;background:radial-gradient(rgba(0,0,30,.7),transparent 70%);transition:opacity .2s}
.actor .flip{position:absolute;inset:0;transform-origin:41px 0;transition:transform .16s linear;transform-style:preserve-3d}
.actor.right .flip{transform:rotateY(180deg)}
.actor .lift{position:absolute;inset:0;transform-origin:41px 104px}
.actor img.gif{position:absolute;left:8px;top:1px;width:66px;height:103px;image-rendering:pixelated;display:none}
.actor .rig{position:absolute;left:4px;top:0;width:75px;height:108px;filter:drop-shadow(1px 2px 0 rgba(0,0,20,.35))}
.bd[data-art=gif] .actor img.gif{display:block}.bd[data-art=gif] .actor .pup,.bd[data-art=gif] .actor .rig{display:none}
.bd[data-art=pup] .actor .rig{display:none}.bd[data-art=rig] .actor .pup{display:none}
.bd[data-art=gif] .actor.right .flip{transform:scaleX(-1)}.bd[data-art=gif] .actor .flip{transform-origin:41px 0}
${rigCss}
/* poses */
.pup .crossed,.pup .frown,.pup .brow,.pup .arm-back,.pup .back-fin,.pup .sole{display:none}
.actor.grump .pup .crossed,.actor.grump .pup .frown,.actor.grump .pup .brow{display:inline}
.actor.grump .pup .arm,.actor.grump .pup .smile{display:none}
.actor.back .pup .face,.actor.back .pup .chest,.actor.back .pup .arm{display:none}
.actor.back .pup .arm-back{display:inline}
.actor.back .pup .arm-back{transform:translateX(40px) scaleX(-1);transform-origin:12px 0}
.actor.back.grump .pup .crossed{display:none}
.actor.walk .pup .foot-f .sole,.actor.walk .pup .foot-b .sole{display:inline}
/* the walk: one stride a .48s, the feet half a stride apart */
.pup g{transform-box:view-box}
.pup .foot-f{transform-origin:46px 97px}.pup .foot-b{transform-origin:26px 97px}
.actor.walk .pup .foot-f{animation:step .48s linear infinite}
.actor.walk .pup .foot-b{animation:step .48s linear infinite -.24s}
.actor.walk .pup .torso,.actor.walk .pup .head{animation:bob .24s ease-in-out infinite alternate}
.actor.walk .pup .arm{animation:swing .48s ease-in-out infinite;transform-origin:47px 63px}
@keyframes step{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(-2px,-5px) rotate(-11deg)}50%{transform:translate(0,0) rotate(0)}100%{transform:translate(0,0)}}
.actor.walk .pup .sole{opacity:0;animation:sole .48s linear infinite}
.actor.walk .pup .foot-b .sole{animation-delay:-.24s}
@keyframes sole{0%,8%{opacity:0}15%,38%{opacity:1}45%,100%{opacity:0}}
@keyframes bob{from{transform:translateY(0)}to{transform:translateY(-2.2px)}}
@keyframes swing{0%,100%{transform:rotate(9deg)}50%{transform:rotate(-9deg)}}
.actor.gone{transition:transform .9s cubic-bezier(.55,0,1,.45),opacity .9s;opacity:0}
/* nav, user strip */
.nav{display:flex;justify-content:space-between;gap:8px;margin:4px 0;padding:7px 10px;border:1px solid var(--bar-edge);background:#000033;font-size:10px;font-weight:bold}
.nav a{text-decoration:none;margin-right:12px}.nav .led{color:var(--led)}
.pg{padding:2px 0}
.crumb{font-weight:bold;padding:6px 0;margin:0}
/* buttons: chips on a board, pins along the long edges and an LED for a glyph */
.acts{display:flex;justify-content:flex-end;gap:10px;margin:6px 0 8px}
.btn{position:relative;display:inline-flex;align-items:center;gap:6px;padding:5px 11px 5px 7px;font:bold 10px Verdana,Tahoma,sans-serif;letter-spacing:.5px;text-transform:uppercase;color:#c8ccff;
 background:linear-gradient(#1a1a2e,#0a0a16);border:1px solid #5560c0;border-radius:2px;cursor:pointer;
 box-shadow:0 -3px 0 -1px #0000,inset 0 1px 0 rgba(160,170,255,.25)}
.btn::before,.btn::after{content:"";position:absolute;left:6px;right:6px;height:3px;background:repeating-linear-gradient(90deg,#9aa0b8 0 3px,transparent 3px 7px)}
.btn::before{top:-4px}.btn::after{bottom:-4px}
.btn i{display:grid;place-items:center;width:15px;height:15px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#b8ffcc,var(--led) 45%,#0a7a2a);color:#022a0c;box-shadow:0 0 6px rgba(51,255,102,.7)}
.btn i svg{width:9px;height:9px}
.btn:hover{color:#fff;border-color:#99a0ff}.btn:focus-visible{outline:2px solid var(--led);outline-offset:3px}
.btn.big{font-size:11px;padding:6px 13px 6px 8px}
/* tables: glow bars and the old "line thing" under each category's name */
.tbl{border:1px solid var(--rule);background:#000;margin:0 0 14px}
.cap{position:relative;padding:9px 0 11px 16px;font-weight:bold;letter-spacing:1px;color:var(--ink);font-size:12px}
.cap::after{content:"";position:absolute;left:8px;right:8px;bottom:3px;height:5px;background:
 radial-gradient(circle at 0 50%,var(--ink) 2.2px,transparent 2.6px),radial-gradient(circle at 100% 50%,var(--ink) 2.2px,transparent 2.6px),
 linear-gradient(90deg,var(--ink),rgba(153,153,255,.25) 40%,rgba(153,153,255,.25) 60%,var(--ink)) center/100% 1px no-repeat;filter:drop-shadow(0 0 3px rgba(153,153,255,.8))}
.th,.tr{display:grid;grid-template-columns:44px 1fr 70px 70px 210px;align-items:center}
.th{color:#fff;font-weight:bold;padding:8px 0;background:radial-gradient(60% 140% at 50% 50%,#2a2ab8,#0b0b5a 70%,#000033);border-top:1px solid #4040c0;border-bottom:1px solid #000}
.th span{padding:0 6px}.n{text-align:center}
.tr{border-top:1px solid #000}.tr>span{padding:7px 6px;align-self:stretch;display:flex;flex-direction:column;justify-content:center}
.tr .ic{align-items:center;background:var(--row2)}.tr .main{background:var(--row1)}.tr .n{background:var(--row2)}.tr .lp{background:var(--row1)}
.tr .tt{font-weight:bold}.tr small{font-size:10px;color:var(--desc)}
.tbl .foot{height:14px;background:linear-gradient(#000033,#000055)}
.th.t,.tr.t{grid-template-columns:44px 1fr 70px 170px}
.ft{display:flex;gap:10px;justify-content:flex-end;padding:9px 8px 10px;background:#000033;border-top:1px solid #000}
.swirl .spin{animation:spin 6s linear infinite;transform-origin:0 0}.swirl.dark .spin{animation-duration:9s;animation-direction:reverse}
@keyframes spin{to{transform:rotate(-360deg)}}
.legend{display:flex;gap:18px;justify-content:center;padding:6px 0 0;color:var(--desc);font-size:10px}.legend span{display:inline-flex;gap:5px;align-items:center}
.footer{text-align:center;color:var(--desc);font-size:10px;padding:10px 0 0}
@media (max-width:640px){.th,.tr{grid-template-columns:34px 1fr 54px}.th .lp,.tr .lp,.th .n+.n,.tr .n+.n{display:none}
 .logo .w{font-size:27px}.logo .ghost{font-size:72px}.search{display:none}.hole{width:64px;height:64px;right:3%;top:44px}.th.t,.tr.t{grid-template-columns:34px 1fr 54px}}
@media (prefers-reduced-motion:reduce){.swirl .spin,.hole .spin{animation:none}}
</style></head><body>
<section class="note">
<h1>The End of the Universe: a theme and a toy (mockup)</h1>
<p>Divided World's board in a skin taken from the owner's 2008 InvisionFree board: black page, periwinkle type, a circuit-board banner, glow bars, and the old board's galaxy and black-hole thread icons. The banner is a small 2.5D world: Paper Spritey walks its circuit-board floor.</p>
<p><b>Play:</b> press anywhere on the floor to walk there. Press Spritey to jump. With the banner focused (<kbd>Tab</kbd>), <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> walk and <kbd>Space</kbd> jumps. Leave him alone and he gets impatient. Walk him into the far right corner, under the black hole.</p>
<div class="row"><label><input type="radio" name="art" value="rig" checked> Spritey, the owner's 2013 drawing as a paper puppet rig (<a href="rig.html" style="color:#9cf">the rig</a>)</label><label><input type="radio" name="art" value="pup"> Spritey, redrawn freehand as a vector puppet</label><label><input type="radio" name="art" value="gif"> Spritey, the owner's own 2008 walk (4 frames)</label></div>
</section>
<div class="bd" id="bd" data-art="rig">
<header class="banner" id="banner" tabindex="0" aria-label="Banner. A toy: Spritey walks the floor. Press the floor to walk there, or use the arrow keys.">
 <div class="stars"></div>
 <canvas id="floor" aria-hidden="true"></canvas>
 <div class="hole" id="hole">${hole(110)}</div>
 <a class="logo" href="#"><span class="ghost">DW</span><span class="w">Divided</span> <span class="w">World</span><span class="sub">DW.GRIPE</span></a>
 <form class="search" onsubmit="return false"><input placeholder="Search..." aria-label="Search"></form>
 <div class="actor act" id="actor" role="img" aria-label="Spritey"><div class="shadow"></div><div class="lift"><div class="flip">${rigSvg()}${puppet}<img class="gif" alt="" src="${walk[0]}"></div></div></div>
</header>
<nav class="nav"><span><a href="#">· Rules</a><a href="#">· Updates</a></span><span><a href="#">Help</a><a href="#">Search</a><a href="#">Members</a><a href="#">Calendar</a></span></nav>
<nav class="nav"><span>Welcome back, <a href="#"><b>Paper Spritey</b></a> ( <a href="#">My Controls</a> · <a href="#">Log</a> )</span><span class="led">3 characters online</span></nav>
<div class="pg">
<div class="tbl"><div class="cap">DIVIDED WORLD COMMUNITY</div>
<div class="th"><span></span><span>Forum</span><span class="n">Topics</span><span class="n">Replies</span><span class="lp">Last Post Info</span></div>
${boards.map(([t, d, a, b, lt, by, lit]) => `<div class="tr"><span class="ic">${galaxy(lit, 26, lit ? '' : 'dark')}</span><span class="main"><a class="tt" href="#">${t}</a><small>${d}</small></span><span class="n">${a}</span><span class="n">${b}</span><span class="lp"><small>Dec 9 2026, 05:31 AM</small><span>In: <a href="#">${lt}</a></span><span>By: <a href="#">${by}</a></span></span></div>`).join('')}
<div class="foot"></div></div>
<p class="crumb"><a href="#">Divided World</a> › General</p>
<div class="acts">${btn('new', 'New Topic', 'big')}${btn('reply', 'Add Reply', 'big')}</div>
<div class="tbl"><div class="cap">GENERAL</div>
<div class="th t"><span></span><span>Topic Title</span><span class="n">Replies</span><span class="lp">Last Action</span></div>
${threads.map(([t, who, n, lit]) => `<div class="tr t"><span class="ic">${galaxy(lit, 22, lit ? '' : 'dark')}</span><span class="main"><a class="tt" href="#">${t}</a><small>${who}</small></span><span class="n">${n}</span><span class="lp"><small>Dec 9 2026</small><span>Last: <a href="#">${who}</a></span></span></div>`).join('')}
<div class="ft">${btn('quote', 'Quote')}${btn('spin', 'Spin Thread')}${btn('edit', 'Edit')}</div></div>
<div class="legend"><span>${galaxy(true, 16)} New posts</span><span>${galaxy(false, 16, 'dark')} No new posts</span></div>
<p class="footer">Powered by KayfaBB · Divided World</p>
</div></div>
<section class="note"><p><b>From the old board</b> (owner/), for reference:</p><div class="ref">
<figure><img src="owner/teotu-banner-2008.png" alt="The End of the Universe's 2008 banner"><figcaption>the 2008 banner</figcaption></figure>
<figure><img src="owner/teotu-gang.gif" alt="the TEotU gang"><figcaption>the gang</figcaption></figure>
<figure><img src="owner/spritey-2013.png" alt="Spritey, drawn in 2013" style="height:120px"><figcaption>the 2013 drawing</figcaption></figure>
<figure><img src="owner/paper-spritey-walk.gif" alt="Paper Spritey's walk" style="image-rendering:pixelated;height:120px"><figcaption>Paper Spritey's walk</figcaption></figure>
<figure><img src="owner/blackhole-lit.gif" alt="" style="image-rendering:pixelated;height:60px"> <img src="owner/blackhole-dark.gif" alt="" style="image-rendering:pixelated;height:60px"><figcaption>the thread icons</figcaption></figure>
</div></section>
<script>
const WALK=${JSON.stringify(walk)};
(()=>{
const banner=document.getElementById('banner'),cv=document.getElementById('floor'),actor=document.getElementById('actor'),
 lift=actor.querySelector('.lift'),gif=actor.querySelector('img.gif'),hole=document.getElementById('hole'),bd=document.getElementById('bd');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
/* The world: x along the banner in px at the nearest row, z from 0 (near) to 1 (far). A camera over a flat floor:
   at depth d a point sits K/d below the horizon and is drawn 1/d its near size, so the floor, Spritey and his shadow
   agree on one projection. */
let W=0,H=0,HOR=0,K=0;const D0=1,D1=2.7,MARGIN=26;
const depth=(z)=>D0+z*(D1-D0);
const proj=(x,z)=>{const d=depth(z);return{sx:W/2+(x-W/2)/d,sy:HOR+K/d,s:1/d}};
const unproj=(sx,sy)=>{const d=Math.min(D1,Math.max(D0,K/Math.max(1,sy-HOR)));return{x:W/2+(sx-W/2)*d,z:(d-D0)/(D1-D0)}};
/* the floor: circuit traces laid on the world grid, drawn once a size */
function rng(s){return()=>(s=(s*16807)%2147483647)/2147483647}
function drawFloor(){
 const r=devicePixelRatio||1;cv.width=W*r;cv.height=H*r;const c=cv.getContext('2d');c.setTransform(r,0,0,r,0,0);c.clearRect(0,0,W,H);
 const gr=c.createLinearGradient(0,HOR,0,H);gr.addColorStop(0,'rgba(10,16,90,0)');gr.addColorStop(.08,'rgba(14,22,110,.85)');gr.addColorStop(1,'#060a3a');
 c.fillStyle=gr;c.fillRect(0,HOR,W,H-HOR);
 const R=rng(7),P=(x,z)=>{const d=1+z;return[W/2+(x-W/2)/d,HOR+K/d]};
 /* traces: runs along x and into depth, jogging 45 degrees, each ending in a pad */
 const cell=36;const zs=[];for(let z=0;z<13;z+=.5)zs.push(z);
 c.lineCap='round';c.lineJoin='round';
 for(let i=0;i<Math.ceil(W*7/cell);i++){
  let x=-W*1.5+(i%Math.ceil(W*3.5/cell))*cell*2+R()*14,z=R()*R()*9;const pts=[[x,z]];let n=2+Math.floor(R()*4);
  while(n--){const k=R();if(k<.4)z+=.5+R()*2;else if(k<.75){const dx=(R()<.5?-1:1)*cell*(1+Math.floor(R()*2));x+=dx}else{z+=.5;x+=(R()<.5?-1:1)*cell*.5}pts.push([x,z])}
  const lw=(zz)=>2.2/(1+zz);
  c.beginPath();pts.forEach(([x,z],j)=>{const[a,b]=P(x,z);j?c.lineTo(a,b):c.moveTo(a,b)});
  const zm=pts[0][1];c.strokeStyle='rgba(70,100,255,'+Math.max(.1,0.75-zm*.045)+')';c.lineWidth=lw(zm);c.shadowColor='rgba(90,120,255,.9)';c.shadowBlur=6/(1+zm);c.stroke();
  for(const [x,z] of [pts[0],pts[pts.length-1]]){const[a,b]=P(x,z);const s=1/(1+z);c.beginPath();c.ellipse(a,b,5*s,Math.max(.3,3.4*s*s),0,0,7);c.lineWidth=1.6*s;c.strokeStyle='rgba(110,140,255,'+Math.max(.1,0.9-z*.05)+')';c.stroke();
   if(R()<.5){c.fillStyle='rgba(51,255,102,'+Math.max(.08,0.5-z*.03)+')';c.beginPath();c.ellipse(a,b,1.6*s,Math.max(.2,1.1*s*s),0,0,7);c.fill()}}
 }
 c.shadowBlur=0;
 /* chips: a few ICs lying on the board, pins along their long sides */
 for(let i=0;i<Math.ceil(W/170);i++){const x=-W*.2+R()*W*1.4,z=.15+R()*1.6,w=40+R()*30,dz=.5;
  const q=[P(x,z),P(x+w,z),P(x+w,z+dz),P(x,z+dz)];c.beginPath();q.forEach(([a,b],j)=>j?c.lineTo(a,b):c.moveTo(a,b));c.closePath();
  c.fillStyle='#070a2a';c.fill();c.strokeStyle='rgba(120,140,255,'+Math.max(.15,.7-z*.1)+')';c.lineWidth=1.2/(1+z);c.stroke();
  c.beginPath();for(let k=4;k<w-2;k+=7){const[a1,b1]=P(x+k,z),[a2,b2]=P(x+k,z-.09),[a3,b3]=P(x+k,z+dz),[a4,b4]=P(x+k,z+dz+.09);c.moveTo(a1,b1);c.lineTo(a2,b2);c.moveTo(a3,b3);c.lineTo(a4,b4)}
  c.strokeStyle='rgba(170,175,200,'+Math.max(.15,.8-z*.12)+')';c.lineWidth=1.4/(1+z);c.stroke();
  const[la,lb]=P(x+6,z+dz/2);c.fillStyle='rgba(51,255,102,'+Math.max(.2,.8-z*.1)+')';c.beginPath();c.arc(la,lb,1.4/(1+z),0,7);c.fill()}
 /* the near edge of the board, and a haze toward the horizon */
 const hz=c.createLinearGradient(0,HOR-4,0,HOR+22);hz.addColorStop(0,'rgba(5,8,56,1)');hz.addColorStop(1,'rgba(5,8,56,0)');c.fillStyle=hz;c.fillRect(0,HOR-4,W,26);
 c.fillStyle='rgba(140,150,255,.35)';c.fillRect(0,HOR,W,1);
}
/* ---- Spritey ---- */
const S={x:0,z:.25,face:-1,tx:null,tz:null,keys:new Set(),walking:false,vy:0,y:0,air:false,idle:0,back:false,gone:false,frame:0,ft:0};
const SPEED=150,DEPTH_SPEED=.9;let last=0,raf=0;
function layout(){
 W=banner.clientWidth;H=banner.clientHeight;HOR=Math.round(H*.55);K=(H-8-HOR)*D0;
 if(!S.x)S.x=W*.36;drawFloor();place();
}
function place(){
 const p=proj(S.x,S.z);const s=p.s*.95;
 actor.style.transform='translate('+(p.sx-41)+'px,'+(p.sy-104)+'px) scale('+s+')';
 actor.style.zIndex=String(2+Math.round((1-S.z)*10));
 lift.style.transform='translateY('+(-S.y)+'px)'+(S.squash?' scale('+(1+S.squash*.12)+','+(1-S.squash*.12)+')':'');
 actor.querySelector('.shadow').style.opacity=String(Math.max(.2,1-S.y/90));
}
function setPose(){
 actor.classList.toggle('walk',S.walking&&!S.air);actor.classList.toggle('right',S.face>0);actor.classList.toggle('back',S.back);
 actor.classList.toggle('grump',!S.walking&&!S.air&&S.idle>7);actor.classList.toggle('air',S.air);actor.classList.toggle('wince',S.gone||S.squash>.5);
}
function tick(t){
 const dt=Math.min(.05,(t-(last||t))/1000);last=t;
 let dx=0,dz=0;
 if(S.keys.size){S.tx=null;dx=(S.keys.has('r')-S.keys.has('l'));dz=(S.keys.has('u')-S.keys.has('d'))}
 else if(S.tx!=null){const ex=S.tx-S.x,ez=(S.tz-S.z)*170;const L=Math.hypot(ex,ez);if(L<3){S.tx=null}else{dx=ex/L;dz=ez/L}}
 const mv=Math.hypot(dx,dz);S.walking=mv>0;
 if(mv){dx/=mv;dz/=mv;S.x+=dx*SPEED*depth(S.z)*dt;S.z+=dz*DEPTH_SPEED*dt*(SPEED/170);S.idle=0;
  if(Math.abs(dx)>.25)S.face=dx>0?1:-1;S.back=dz>.6;}
 else{S.idle+=dt;if(S.back&&!S.air)S.back=false}
 S.z=Math.min(1,Math.max(0,S.z));const half=W/2;const lim=half*depth(S.z)-MARGIN*depth(S.z);S.x=Math.min(half+lim,Math.max(half-lim,S.x));
 if(S.air){S.vy-=1500*dt;S.y+=S.vy*dt;if(S.y<=0){S.y=0;S.air=false;S.squash=1}}
 if(S.squash){S.squash=Math.max(0,S.squash-dt*7)}
 /* the owner's walk: frames 1, 2, 3, 2 at the stride's pace */
 if(S.walking&&!S.air){S.ft+=dt;if(S.ft>.12){S.ft=0;S.frame=(S.frame+1)%4}gif.src=WALK[[1,2,3,0][S.frame]]}else if(gif.src!==WALK[0])gif.src=WALK[0];
 setPose();place();
 /* the far right corner, under the black hole: the end of the universe */
 const p=proj(S.x,S.z);if(S.z>.92&&p.sx>W*.8&&!S.gone)return swallow();
 if(S.walking||S.air||S.squash||S.keys.size)raf=requestAnimationFrame(tick);
 else{raf=0;last=0;idleTimer()}
}
let it=0;function idleTimer(){clearTimeout(it);it=setTimeout(()=>{S.idle=8;setPose()},7000)}
function go(){clearTimeout(it);if(!raf&&!S.gone){last=0;raf=requestAnimationFrame(tick)}}
function jump(){if(S.air||S.gone)return;S.air=true;S.vy=430;S.idle=0;go()}
function swallow(){
 S.gone=true;raf=0;S.tx=null;S.keys.clear();const hb=hole.getBoundingClientRect(),bb=banner.getBoundingClientRect();
 const hx=hb.left-bb.left+hb.width/2,hy=hb.top-bb.top+hb.height/2;
 actor.classList.add('gone');actor.style.transform='translate('+(hx-41)+'px,'+(hy-60)+'px) scale(.05) rotate(-720deg)';
 setTimeout(()=>{actor.classList.remove('gone');actor.style.transition='none';
  /* and out at the other end: he drops from the top of the banner, at the near left */
  S.x=W*.12;S.z=.15;S.y=H;S.vy=0;S.air=true;S.gone=false;S.face=1;S.back=false;place();actor.style.opacity='1';
  requestAnimationFrame(()=>{actor.style.transition='';go()})},1100);
}
banner.addEventListener('pointerdown',(e)=>{
 if(e.target.closest('.search,a')&&!e.target.closest('.logo'))return;
 if(e.target.closest('#actor')){jump();return}
 const b=banner.getBoundingClientRect();const sx=e.clientX-b.left,sy=e.clientY-b.top;if(sy<HOR-6)return;
 const w=unproj(sx,sy);S.tx=w.x;S.tz=Math.min(1,Math.max(0,w.z));go();
});
const KEY={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'u',ArrowDown:'d',a:'l',d:'r',w:'u',s:'d'};
banner.addEventListener('keydown',(e)=>{if(e.target!==banner)return;const k=KEY[e.key];if(k){S.keys.add(k);e.preventDefault();go()}else if(e.key===' '){e.preventDefault();jump()}});
banner.addEventListener('keyup',(e)=>{const k=KEY[e.key];if(k){S.keys.delete(k)}});
banner.addEventListener('blur',()=>S.keys.clear());
document.querySelectorAll('input[name=art]').forEach((r)=>r.addEventListener('change',()=>{if(r.checked)bd.dataset.art=r.value}));
new ResizeObserver(layout).observe(banner);layout();idleTimer();
if(new URLSearchParams(location.search).has('gif'))document.querySelector('input[value=gif]').click();
window.__toy={S,go,jump,proj,layout};
})();
</script></body></html>`;

fs.writeFileSync(path.join(here, 'eotu.html'), html);
console.log('wrote eotu.html', html.length);
