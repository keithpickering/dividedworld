/**
 * Writes the period themes design session's first board: three directions for the House theme's identity.
 *
 *   node docs/research/2026-12-04-period-themes/gen.mjs
 *
 * One self-contained HTML file, each direction drawn light and dark. Every texture is CSS or an SVG written into the
 * page (no raster, nothing fetched but two display fonts), as a theme's own file must draw. A reference for the look,
 * not code to copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const svg = (s) => `url("data:image/svg+xml,${s.replace(/#/g, '%23').replace(/"/g, "'").replace(/\s+/g, ' ')}")`;

/* Brushed metal: noise stretched along x, grayscale, tileable. */
const brushed = (op) => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.85" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  1.6 0 0 0 -.45"/></filter><rect width="400" height="120" filter="url(#f)" opacity="${op}"/></svg>`);
/* Paper grain for the split skin's flat fields. */
const grain = (op) => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  1.2 0 0 0 -.4"/></filter><rect width="160" height="160" filter="url(#g)" opacity="${op}"/></svg>`);

/* The split world: day on the left, night on the right, a crack between. The same picture in light and dark. */
const stars = [[520,14,1.4],[560,40,1],[610,22,1.8],[655,52,1],[700,16,1.2],[742,38,1.6],[790,12,1],[830,46,1.3],[872,24,1],[598,64,1],[684,74,1.2],[770,66,1]].map(([x,y,r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join('');
const rays = Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8; return `<path d="M${(96 + Math.cos(a) * 30).toFixed(1)} ${(40 + Math.sin(a) * 30).toFixed(1)}L${(96 + Math.cos(a) * 44).toFixed(1)} ${(40 + Math.sin(a) * 44).toFixed(1)}" stroke="#000" stroke-width="3"/>`; }).join('');
const scene = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="120" viewBox="0 0 900 120" preserveAspectRatio="xMidYMid slice">
<defs><pattern id="d" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.3" fill="#000"/></pattern><pattern id="e" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.3" fill="#fff"/></pattern>
<linearGradient id="fl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="fd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="1"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>
<rect width="900" height="120" fill="#fff"/><rect y="40" width="450" height="80" fill="url(#d)"/><rect y="40" width="450" height="60" fill="url(#fl)"/>
<circle cx="96" cy="40" r="22" fill="#fff" stroke="#000" stroke-width="4"/>${rays}
<path d="M0 120V92Q60 62 130 86T260 80T380 70L450 96V120Z" fill="#000"/>
<path d="M436 0L462 0L448 22L470 40L444 62L466 84L450 120L900 120L900 0Z" fill="#000"/>
<rect x="450" y="40" width="450" height="80" fill="url(#e)" opacity=".55"/><rect x="450" y="40" width="450" height="60" fill="url(#fd)"/>
${stars}<path d="M806 22A24 24 0 1 0 834 58A19 19 0 1 1 806 22Z" fill="#fff"/>
<path d="M450 120L462 96Q520 66 600 84T740 74T900 90V120Z" fill="#fff"/>
<path d="M436 0L462 0L448 22L470 40L444 62L466 84L450 120" fill="none" stroke="#888" stroke-width="2"/></svg>`);

const ICON = {
  a: (lit) => `<svg viewBox="0 0 22 18" width="22" height="18"><path d="M1.5 4.5h6l2 2h11v10h-19z" fill="${lit ? 'var(--ic-new)' : 'var(--ic-off)'}" stroke="var(--ic-ink)"/><path d="M2.5 8.5h17" stroke="var(--ic-hi)"/>${lit ? '<path d="M5.5 1.5h9v5h-9z" fill="var(--ic-hi)" stroke="var(--ic-ink)"/>' : ''}</svg>`,
  b: (lit) => `<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="8.5" fill="var(--ic-off)" stroke="var(--ic-ink)" stroke-width="2"/>${lit ? '<path d="M10 1.5A8.5 8.5 0 0 1 10 18.5L8 14l3-3-3-4z" fill="var(--ic-ink)"/>' : ''}</svg>`,
  c: (lit) => `<svg viewBox="0 0 20 20" width="20" height="20"><rect x="1.5" y="1.5" width="17" height="17" rx="3" fill="#2a2a2a" stroke="#000"/><circle cx="10" cy="10" r="5.5" fill="${lit ? '#fff' : '#555'}" stroke="#000"/>${lit ? '<circle cx="10" cy="10" r="8" fill="#fff" opacity=".25"/><circle cx="8.2" cy="8.2" r="1.6" fill="#fff"/>' : '<circle cx="8.2" cy="8.2" r="1.3" fill="#888"/>'}</svg>`,
};
const g = (d, filled) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}/></svg>`;
/* Each glyph is drawn about the center of a 16 by 16 box, so it sits in the middle of its backdrop at any size. */
const GLYPH = {
  new: g('M8 3v10M3 8h10'),
  reply: g('M6.5 4L3 7.5 6.5 11M3 7.5h6a4 4 0 0 1 4 4v1'),
  quote: g('M2.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4zM9.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4z', true),
  spin: g('M12.5 8a4.5 4.5 0 1 1-1.4-3.3M11.5 2v3h-3'),
  edit: g('M3 13l.7-3.2 6.6-6.6 2.5 2.5-6.6 6.6z', true),
};
const btn = (k, label, cls = '') => `<button class="btn ${cls}"><i>${GLYPH[k]}</i><span>${label}</span></button>`;
const LOGO = {
  a: `<span class="orbit"></span><b>Divided</b><b>World</b>`,
  b: `<b>DIVIDED</b><b>WORLD</b>`,
  c: `<b>DIVIDED</b><b>WORLD</b>`,
};
const threads = [['Rate my avatar', 'Mrs. Hooligan', 0, true], ['The long one', 'Spritey', 169, true], ['Who keeps reacting with a thumbs up?', 'Spritey', 3, false]];

const board = (k, mode) => `<div class="bd sk-${k} ${mode}">
<header class="banner"><a class="logo">${LOGO[k]}</a><span class="sub">dw.gripe</span></header>
<nav class="nav"><a>Index</a><a>General</a><a>Video Games</a><a>Help</a><a>Search</a></nav>
<div class="pg"><p class="crumb"><u>Index</u> › General</p>
<div class="acts">${btn('new', 'New Thread', 'big')}${btn('reply', 'Post Reply', 'big')}</div>
<div class="tbl"><div class="cap"><span>General</span></div>
<div class="th"><span></span><span>Thread</span><span class="n">Replies</span><span class="lp">Last post</span></div>
${threads.map(([t, who, n, lit], i) => `<div class="tr r${i % 2}"><span class="ic">${ICON[k](lit)}</span><span><a class="tt">${t}</a><br><small>${who}</small></span><span class="n">${n}</span><span class="lp"><small>Oct 6, 2026</small></span></div>`).join('')}
<div class="ft">${btn('quote', 'Quote')}${btn('spin', 'Spin Thread')}${btn('edit', 'Edit')}</div></div></div></div>`;

const DIRS = [
  ['a', 'A. Factory (chosen)', 'The skin the software shipped with, and proud of it: pinstriped gloss bars with rounded caps, gel-pill buttons with a round icon, a product-style wordmark. What subSilver and the IPB default were.'],
  ['b', 'B. Split', 'The name made literal. A day-and-night banner cracked down the middle, the same picture in light and dark; halftone bars with a cut corner; two-tone sticker buttons with a hard shadow; half-moon board icons.'],
  ['c', 'C. Steel', 'The 2003 "tech" skin every clan site wore: brushed metal, carbon weave, chamfered tabs, riveted plate buttons with engraved pixel lettering, LED board icons.'],
];

const css = `
*{box-sizing:border-box}body{margin:0;background:#101014;color:#ddd;font:13px/1.45 Verdana,Geneva,"DejaVu Sans",sans-serif;padding:20px 12px 60px}
h1{font:bold 20px/1.2 Verdana,sans-serif;margin:0 0 6px}h2{font:bold 16px Verdana,sans-serif;margin:34px 0 4px;color:#fff}.note{max-width:70ch;color:#aaa;margin:0 0 12px}
.wrap{max-width:900px;margin:0 auto}.lab{font:10px Verdana;color:#888;text-transform:uppercase;letter-spacing:.1em;margin:14px 0 4px}
.bd{color:var(--fg);background:var(--page);padding:10px;font-size:12px}
.bd a{color:var(--link);text-decoration:underline;cursor:pointer}.bd small{color:var(--muted);font-size:10px}
.banner{position:relative;height:96px;border:1px solid var(--frame);border-bottom:0;overflow:hidden}
.sub{position:absolute;left:14px;bottom:6px;font-size:10px;color:var(--muted)}
.logo{position:absolute;left:14px;top:18px;text-decoration:none!important;white-space:nowrap}
.nav{display:flex;flex-wrap:wrap;gap:4px 16px;padding:7px 12px;border:1px solid var(--frame)}.nav a{color:var(--nav-fg)}
.pg{padding-top:10px}.crumb{margin:0 0 8px}.acts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.tbl{border:1px solid var(--frame);background:var(--grid)}
.th,.tr{display:grid;grid-template-columns:40px 1fr 70px 110px;gap:1px}.th>span,.tr>span{padding:6px 8px}
.th>span{font-weight:bold;font-size:11px}.tr{margin-top:1px}.tr.r0>span{background:var(--row1)}.tr.r1>span{background:var(--row2)}
.tr .n,.th .n{text-align:center}.tr .ic{display:grid;place-items:center;padding:0}.tt{font-weight:bold;font-size:13px}
.ft{margin-top:1px;background:var(--row3);padding:7px 8px;display:flex;gap:8px;flex-wrap:wrap}
.btn{font:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px;margin:0}.btn i{font-style:normal}.btn i svg{display:block;width:12px;height:12px}.btn.big i svg{width:15px;height:15px}
@media(max-width:560px){.th,.tr{grid-template-columns:36px 1fr 56px}.lp{display:none}.banner,.sk-a .banner{height:76px}}

/* ---------- A. Factory ---------- */
.sk-a{--fg:#000;--muted:#454545;--link:#000;--page:#d9d9d9;--frame:#4a4a4a;--grid:#8a8a8a;--row1:#f7f7f7;--row2:#ebebeb;--row3:#dedede;--nav-fg:#fff;--ic-ink:#1a1a1a;--ic-new:#8a8a8a;--ic-off:#e4e4e4;--ic-hi:#fff;
 --pin:repeating-linear-gradient(0deg,rgb(0 0 0/.07) 0 1px,transparent 1px 3px);--gel:linear-gradient(#fff,#d6d6d6 48%,#b2b2b2 52%,#e2e2e2);--gel-fg:#111;--gel-edge:#444;--gel-sh:0 1px 0 #fff}
.sk-a.dark{--fg:#e8e8e8;--muted:#b0b0b0;--link:#fff;--page:#141414;--frame:#000;--grid:#4a4a4a;--row1:#262626;--row2:#1f1f1f;--row3:#2e2e2e;--ic-ink:#000;--ic-new:#d0d0d0;--ic-off:#444;--ic-hi:#fff;
 --pin:repeating-linear-gradient(0deg,rgb(255 255 255/.05) 0 1px,transparent 1px 3px);--gel:linear-gradient(#7a7a7a,#555 48%,#3a3a3a 52%,#505050);--gel-fg:#fff;--gel-edge:#000;--gel-sh:0 1px 0 #000}
.sk-a .banner{background:var(--pin),radial-gradient(120% 160% at 0 0,#fff,#cfcfcf 60%,#b4b4b4)}.sk-a.dark .banner{background:var(--pin),radial-gradient(120% 160% at 0 0,#4a4a4a,#1c1c1c 60%,#0c0c0c)}
.sk-a .banner{height:84px}.sk-a .logo{top:14px;font:italic bold 28px/1 "Trebuchet MS",Tahoma,sans-serif;letter-spacing:-.02em;padding:4px 10px}
.sk-a .logo b{background:linear-gradient(#777,#111 55%,#444);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 #fff)}
.sk-a .logo b+b{margin-left:.22em;font-weight:normal}
.sk-a.dark .logo b{background:linear-gradient(#fff,#aaa 55%,#ddd);-webkit-background-clip:text;background-clip:text;filter:drop-shadow(0 1px 0 #000)}
.sk-a .orbit{position:absolute;inset:-6px -4px -8px -4px;border:2px solid #888;border-color:#888 transparent transparent #888;border-radius:50%;transform:rotate(-8deg);opacity:.7}
.sk-a .nav{background:linear-gradient(#6a6a6a,#474747 50%,#383838 51%,#2b2b2b)}
.sk-a .tbl{border-radius:10px 10px 0 0;border-top:0;background-clip:padding-box}
.sk-a .cap{border-radius:9px 9px 0 0;padding:8px 12px;color:#fff;font-weight:bold;text-shadow:0 1px 0 #000;background:repeating-linear-gradient(0deg,rgb(255 255 255/.07) 0 1px,transparent 1px 3px),linear-gradient(#8a8a8a,#4d4d4d 50%,#333 51%,#1c1c1c);border:1px solid var(--frame);margin:0 -1px;box-shadow:inset 0 1px 0 rgb(255 255 255/.5)}
.sk-a .cap span::before{content:"»";display:inline-grid;place-items:center;width:15px;height:15px;margin-right:8px;border-radius:3px;background:linear-gradient(#fff,#bbb);color:#222;text-shadow:none;font-size:11px;border:1px solid #111}
.sk-a .th>span{background:linear-gradient(#fff,#e2e2e2 50%,#d4d4d4 51%,#c6c6c6);text-shadow:0 1px 0 #fff}.sk-a.dark .th>span{background:linear-gradient(#3e3e3e,#333 50%,#2a2a2a 51%,#232323);text-shadow:0 1px 0 #000}
.sk-a .btn{border-radius:999px;border:1px solid var(--gel-edge);background:var(--gel);color:var(--gel-fg);padding:2px 12px 2px 3px;font-weight:bold;font-size:10px;text-shadow:var(--gel-sh);box-shadow:inset 0 1px 0 rgb(255 255 255/.7),0 1px 2px rgb(0 0 0/.4)}
.sk-a .btn i{width:19px;height:19px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#999,#222 70%);color:#fff;border:1px solid #000}
.sk-a .btn.big{font-size:12px;padding:4px 16px 4px 4px}.sk-a .btn.big i{width:24px;height:24px}

/* ---------- B. Split ---------- */
.sk-b{--fg:#000;--muted:#3d3d3d;--link:#000;--page:${grain(.5)},#e6e6e6;--frame:#000;--grid:#000;--row1:#fff;--row2:#f0f0f0;--row3:#dcdcdc;--nav-fg:#fff;--ic-ink:#000;--ic-off:#fff;--ink:#000;--paper:#fff}
.sk-b.dark{--fg:#f0f0f0;--muted:#bdbdbd;--link:#fff;--page:${grain(.35)},#0e0e0e;--frame:#fff;--grid:#777;--row1:#1c1c1c;--row2:#141414;--row3:#262626;--ic-ink:#fff;--ic-off:#000;--ink:#fff;--paper:#000}
.sk-b .banner{background:${scene} center/cover;border-width:2px 2px 0}
.sk-b .logo{left:50%;top:22px;transform:translateX(-50%);font:42px/1 Anton,Impact,Haettenschweiler,"Arial Narrow Bold",sans-serif;letter-spacing:.03em;display:flex;gap:.5em}
.sk-b .logo b{font-weight:normal}
.sk-b .logo b:first-child{color:#000;-webkit-text-stroke:5px #fff;paint-order:stroke fill;filter:drop-shadow(3px 3px 0 #000)}
.sk-b .logo b+b{color:#fff;-webkit-text-stroke:5px #000;paint-order:stroke fill;filter:drop-shadow(3px 3px 0 #fff)}
.sk-b .sub{left:auto;right:12px;color:#fff;mix-blend-mode:difference}
.sk-b .nav{background:#000;border-width:2px}.sk-b.dark .nav{background:#fff;--nav-fg:#000}
.sk-b .tbl{border-width:2px}
.sk-b .cap{padding:7px 12px;color:var(--paper);font:17px/1.2 Anton,Impact,sans-serif;letter-spacing:.08em;text-transform:uppercase;background:linear-gradient(90deg,var(--ink) 0 38%,transparent 92%),radial-gradient(circle,var(--ink) 1.5px,transparent 1.8px) 0 0/6px 6px,var(--paper);clip-path:polygon(0 0,calc(100% - 22px) 0,100% 100%,0 100%)}
.sk-b .th>span{background:var(--row3);text-transform:uppercase;font-size:10px;letter-spacing:.08em}
.sk-b .btn{border:2px solid var(--ink);background:var(--paper);color:var(--ink);padding:0 10px 0 0;font:12px/1 Anton,Impact,sans-serif;letter-spacing:.08em;text-transform:uppercase;box-shadow:3px 3px 0 var(--ink);gap:8px}
.sk-b .btn i{background:var(--ink);color:var(--paper);width:22px;height:22px;display:grid;place-items:center;font:13px Verdana;clip-path:polygon(0 0,100% 0,72% 100%,0 100%);padding-right:4px}
.sk-b .btn.big{font-size:16px;padding-right:14px}.sk-b .btn.big i{width:30px;height:30px;font-size:16px}

/* ---------- C. Steel ---------- */
.sk-c{--fg:#000;--muted:#404040;--link:#000;--page:${brushed(.25)},#cfcfcf;--frame:#222;--grid:#6a6a6a;--row1:#f2f2f2;--row2:#e4e4e4;--row3:#d2d2d2;--nav-fg:#eee;
 --plate:${brushed(.5)},linear-gradient(#f4f4f4,#bdbdbd 45%,#9c9c9c 55%,#cfcfcf);--plate-fg:#0c0c0c;--plate-sh:0 1px 0 #fff;--rivet:radial-gradient(circle at 35% 30%,#fff,#777 55%,#222 60%,transparent 64%)}
.sk-c.dark{--fg:#e6e6e6;--muted:#b4b4b4;--link:#fff;--page:${brushed(.2)},#161616;--frame:#000;--grid:#444;--row1:#272727;--row2:#202020;--row3:#303030;
 --plate:${brushed(.5)},linear-gradient(#6c6c6c,#484848 45%,#303030 55%,#4a4a4a);--plate-fg:#f2f2f2;--plate-sh:0 -1px 0 #000;--rivet:radial-gradient(circle at 35% 30%,#ddd,#666 55%,#000 60%,transparent 64%)}
.sk-c .banner{background:var(--rivet) 6px 6px/9px 9px no-repeat,var(--rivet) calc(100% - 6px) 6px/9px 9px no-repeat,linear-gradient(135deg,transparent 45%,rgb(255 255 255/.5) 50%,transparent 55%) 0 0/300% 100%,${brushed(.6)},linear-gradient(#ececec,#a8a8a8 60%,#8c8c8c)}
.sk-c.dark .banner{background:var(--rivet) 6px 6px/9px 9px no-repeat,var(--rivet) calc(100% - 6px) 6px/9px 9px no-repeat,linear-gradient(135deg,transparent 45%,rgb(255 255 255/.12) 50%,transparent 55%) 0 0/300% 100%,${brushed(.5)},linear-gradient(#555,#2a2a2a 60%,#1a1a1a)}
.sk-c .banner::after{content:"";position:absolute;left:0;right:0;bottom:0;height:14px;border-top:1px solid #000;background:linear-gradient(45deg,transparent 40%,#999 40% 60%,transparent 60%) 0 0/14px 14px,linear-gradient(-45deg,transparent 40%,#777 40% 60%,transparent 60%) 7px 7px/14px 14px,#3a3a3a}
.sk-c .logo{top:22px;left:24px;font:900 28px/1 Orbitron,"Arial Black",sans-serif;letter-spacing:.12em;color:#6a6a6a;text-shadow:0 1px 0 #fff,0 -1px 0 #222;display:flex;gap:.5em}
.sk-c.dark .logo{color:#1c1c1c;text-shadow:0 1px 0 #8a8a8a,0 -1px 0 #000}
.sk-c .logo b+b{color:#222}.sk-c.dark .logo b+b{color:#cfcfcf;text-shadow:0 1px 0 #000}
.sk-c .sub{bottom:18px;left:26px;font:9px Silkscreen,"Courier New",monospace;letter-spacing:.1em;text-transform:uppercase}
.sk-c .nav{background:linear-gradient(27deg,#151515 5px,transparent 5px) 0 5px/10px 10px,linear-gradient(207deg,#151515 5px,transparent 5px) 5px 0/10px 10px,linear-gradient(27deg,#222 5px,transparent 5px) 0 10px/10px 10px,linear-gradient(207deg,#222 5px,transparent 5px) 5px 5px/10px 10px,linear-gradient(90deg,#1b1b1b 5px,transparent 5px) 0 0/10px 10px,#262626;font:10px Silkscreen,"Courier New",monospace;text-transform:uppercase;letter-spacing:.05em}.sk-c .nav a{text-decoration:none}
.sk-c .tbl{border-top:0;background:none}.sk-c .tr,.sk-c .th,.sk-c .ft{outline:1px solid var(--frame)}.sk-c .tr>span,.sk-c .th>span{box-shadow:0 0 0 .5px var(--grid)}
.sk-c .cap{display:flex;align-items:flex-end;border-bottom:3px solid #222}.sk-c.dark .cap{border-color:#000}
.sk-c .cap span{display:inline-block;padding:7px 34px 5px 14px;color:#fff;font:11px Silkscreen,"Courier New",monospace;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 0 #000;background:repeating-linear-gradient(0deg,rgb(0 0 0/.35) 0 1px,transparent 1px 2px),linear-gradient(#777,#2c2c2c);clip-path:polygon(0 8px,8px 0,calc(100% - 24px) 0,100% 100%,0 100%)}
.sk-c .cap span::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#fff;box-shadow:0 0 5px 1px #fff;margin-right:9px;vertical-align:1px}
.sk-c .th>span{background:repeating-linear-gradient(0deg,rgb(0 0 0/.06) 0 1px,transparent 1px 2px),var(--row3);font:10px Silkscreen,"Courier New",monospace;text-transform:uppercase;letter-spacing:.06em}
.sk-c .btn{position:relative;border:1px solid #1a1a1a;background:var(--plate);color:var(--plate-fg);padding:5px 17px;font:10px/1 Silkscreen,"Courier New",monospace;letter-spacing:.08em;text-transform:uppercase;text-shadow:var(--plate-sh);box-shadow:inset 0 1px 0 rgb(255 255 255/.75),inset 0 -1px 0 rgb(0 0 0/.35),inset 1px 0 0 rgb(255 255 255/.3),1px 2px 2px rgb(0 0 0/.45);clip-path:polygon(4px 0,calc(100% - 4px) 0,100% 4px,100% calc(100% - 4px),calc(100% - 4px) 100%,4px 100%,0 calc(100% - 4px),0 4px)}
.sk-c .btn::before,.sk-c .btn::after{content:"";position:absolute;top:50%;width:6px;height:6px;margin-top:-3px;background:var(--rivet)}.sk-c .btn::before{left:5px}.sk-c .btn::after{right:5px}
.sk-c .btn i{display:none}.sk-c .btn.big{font-size:12px;padding:8px 22px}
`;

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>House theme: three identities</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Orbitron:wght@900&family=Silkscreen&display=swap"><style>${css}</style></head><body><div class="wrap">
<h1>House theme: three identities</h1><p class="note">Each keeps the House's rule (black, white and grays; color only on the game's pieces) and finds its identity in shape, texture and lettering. Everything here is CSS or SVG written into the page: no raster, so it stays sharp on any display. Rough sketches for choosing a direction, not finished art.</p>
${DIRS.map(([k, name, note]) => `<h2>${name}</h2><p class="note">${note}</p><div class="lab">Light</div>${board(k, 'light')}<div class="lab">Dark</div>${board(k, 'dark')}`).join('\n')}
</div></body></html>`;
fs.writeFileSync(path.join(here, '00-house.html'), html);
