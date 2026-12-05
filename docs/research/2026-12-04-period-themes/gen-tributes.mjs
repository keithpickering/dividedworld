/**
 * Writes the period themes design session's second board: the four tributes, each with a scene, a lettered logo, a
 * material on its bars, a page ground and shapes of its own.
 *
 *   node docs/research/2026-12-04-period-themes/gen-tributes.mjs
 *
 * One self-contained HTML file. Every texture is CSS or an SVG written into the page, as a theme's own file must draw;
 * only display fonts are fetched. Colors are each theme's own (instances/divided-world/ui/themes/). A reference for the
 * look, not code to copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const svg = (s) => `url("data:image/svg+xml,${s.replace(/#/g, '%23').replace(/"/g, "'").replace(/\s+/g, ' ')}")`;
const X = 'xmlns="http://www.w3.org/2000/svg"';
const fanSite = fs.readFileSync(path.join(here, '../../../instances/divided-world/ui/themes/fan-site.css'), 'utf8');
const token = (name) => fanSite.match(new RegExp(`${name}: (.*);`))[1];

/* Grain: noise stretched along x, for wood and streaked stone. */
const streak = (op, seed = 4) => svg(`<svg ${X} width="360" height="90"><filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.5" numOctaves="3" seed="${seed}" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.8 0 0 0 -.6"/></filter><rect width="360" height="90" filter="url(#f)" opacity="${op}"/></svg>`);

/* ---- Blue Steel: a truss on a drafting grid ---- */
const truss = (() => { let d = '', dots = ''; for (let x = 20; x < 340; x += 40) { d += `M${x} 70L${x + 20} 30L${x + 40} 70`; dots += `<circle cx="${x + 20}" cy="30" r="2.5"/><circle cx="${x}" cy="70" r="2.5"/>`; }
  return svg(`<svg ${X} width="360" height="84"><g fill="none" stroke="#00507a" stroke-width="2" opacity=".4"><path d="M20 70H340M40 30H320${d}"/><path d="M0 76H360" stroke-width="4"/></g><g fill="#00507a" opacity=".55">${dots}<circle cx="340" cy="70" r="2.5"/></g></svg>`); })();

/* ---- Midnight: stars over hills ---- */
const night = (() => { let s = ''; let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 46; i++) s += `<circle cx="${(rnd() * 900).toFixed(0)}" cy="${(rnd() * 56).toFixed(0)}" r="${(0.5 + rnd() * 1.1).toFixed(1)}" fill="#fff" opacity="${(0.35 + rnd() * 0.65).toFixed(2)}"/>`;
  return svg(`<svg ${X} width="900" height="84" viewBox="0 0 900 84" preserveAspectRatio="xMidYMax slice">${s}<path d="M0 84V72Q80 54 170 68T360 62T560 70T760 58T900 68V84Z" fill="#241c48"/><path d="M0 84V78Q120 64 240 76T480 72T720 78T900 74V84Z" fill="#120e24"/></svg>`); })();

/* ---- Hot Debate: flames, and a hot-rod lick for the bars ---- */
const flames = svg(`<svg ${X} width="120" height="44"><defs><linearGradient id="g" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#fff27a"/><stop offset=".35" stop-color="#ffb000"/><stop offset=".75" stop-color="#e02a00"/><stop offset="1" stop-color="#7a0000"/></linearGradient></defs><path d="M0 44V28Q8 12 14 24Q20 2 28 22Q34 14 40 26Q48 0 56 24Q62 10 70 26Q78 4 86 22Q92 14 98 26Q106 8 112 24Q116 18 120 28V44Z" fill="url(#g)"/><path d="M0 44V38Q10 26 18 36Q26 20 34 34Q44 28 52 38Q60 22 70 36Q80 26 88 36Q98 24 106 36Q114 30 120 38V44Z" fill="#fff6b0" opacity=".7"/></svg>`);
const lick = svg(`<svg ${X} width="260" height="30" preserveAspectRatio="none"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#ffd21a"/><stop offset=".45" stop-color="#ff8a00"/><stop offset="1" stop-color="#c41200"/></linearGradient></defs><path d="M0 0H110C150 0 160 7 200 5C172 9 160 11 186 14C214 16 232 12 258 13C228 18 204 21 180 20C162 20 156 23 192 27C156 30 132 30 110 30H0Z" fill="url(#g)"/></svg>`);

/* ---- Fan Site: a level strip of our own blocks, and the theme's own mushroom ---- */
const block = (x, y, face = '#3456e0', hi = '#8aa0f0', lo = '#0a1468') => `<g transform="translate(${x} ${y})"><rect width="16" height="16" fill="${face}"/><path d="M0 16V0H16L14 2H2V14Z" fill="${hi}"/><path d="M16 0V16H0L2 14H14V2Z" fill="${lo}"/><circle cx="4.5" cy="4.5" r="1" fill="${lo}"/><circle cx="11.5" cy="4.5" r="1" fill="${lo}"/><circle cx="4.5" cy="11.5" r="1" fill="${lo}"/><circle cx="11.5" cy="11.5" r="1" fill="${lo}"/></g>`;
const ground = svg(`<svg ${X} width="16" height="16">${block(0, 0)}</svg>`);
const shroom = (cap, spot, face, ink) => `<path d="M2 10a8 7.5 0 0 1 16 0z" fill="${cap}" stroke="${ink}"/><circle cx="10" cy="6.3" r="2.3" fill="${spot}"/><path d="M5.5 10h9v4.5a3 3 0 0 1-3 3h-3a3 3 0 0 1-3-3z" fill="${face}" stroke="${ink}"/><path d="M8.6 11.8v2.6M11.4 11.8v2.6" stroke="${ink}" stroke-linecap="round"/>`;
const level = svg(`<svg ${X} width="900" height="84" viewBox="0 0 900 84" preserveAspectRatio="xMaxYMax slice">${[[40, 12], [130, 30], [260, 8], [380, 24], [470, 10], [600, 28], [700, 6], [850, 18]].map(([x, y]) => `<path d="M${x} ${y}l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z" fill="#22d4ff" opacity=".8"/>`).join('')}${block(560, 26, '#ffd21a', '#fff6a0', '#a86a00')}${block(576, 26)}${block(592, 26, '#ffd21a', '#fff6a0', '#a86a00')}${block(720, 52)}${block(736, 52)}${block(736, 36)}<g transform="translate(800 30) scale(1.9)">${shroom('#3456e0', '#22d4ff', '#c4d8ff', '#05082a')}</g></svg>`);

const g = (d, filled) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}/></svg>`;
const GLYPH = { new: g('M8 3v10M3 8h10'), reply: g('M6.5 4L3 7.5 6.5 11M3 7.5h6a4 4 0 0 1 4 4v1'), quote: g('M2.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4zM9.5 12V8a4 4 0 0 1 4-4v2a2 2 0 0 0-2 2h2v4z', true), spin: g('M12.5 8a4.5 4.5 0 1 1-1.4-3.3M11.5 2v3h-3'), edit: g('M3 13l.7-3.2 6.6-6.6 2.5 2.5-6.6 6.6z', true) };
const btn = (k, label, cls = '') => `<button class="btn ${cls}"><i>${GLYPH[k]}</i><span>${label}</span></button>`;
const STAR = 'M10 1.8l2.5 5.3 5.7.7-4.2 4 1.1 5.7L10 14.6 4.9 17.5 6 11.8 1.8 7.8l5.7-.7z';
const FLAME = 'M10 1.5c1 3.5 5 5 5 9.5a5 5 0 0 1-10 0c0-2 1-3 1.5-4.5.8 1 1.2 1.6 1.5 2.5C8.5 6.5 9.5 4 10 1.5z';
const ICON = {
  steel: (lit) => `<svg viewBox="0 0 22 18" width="22" height="18"><path d="M1.5 4.5h6l2 2h11v10h-19z" fill="${lit ? '#f3e3a6' : '#e9eef2'}" stroke="#1d3a52"/><path d="M2.5 8.5h17" stroke="#fff"/>${lit ? '<path d="M16 .8l1.2 2.6 2.8.3-2 2 .5 2.8L16 7.1l-2.5 1.4.5-2.8-2-2 2.8-.3z" fill="#e57a00" stroke="#8a3a00" stroke-width=".6"/>' : ''}</svg>`,
  night: (lit) => `<svg viewBox="0 0 20 20" width="20" height="20"><path d="${STAR}" fill="${lit ? '#ffb400' : 'none'}" stroke="${lit ? '#fff0b0' : '#a8a2e0'}" stroke-linejoin="round"/>${lit ? '<path d="M10 4.6l1.5 3.2" stroke="#fff6d0" stroke-linecap="round"/>' : ''}</svg>`,
  fire: (lit) => `<svg viewBox="0 0 20 20" width="20" height="20"><path d="${FLAME}" fill="${lit ? '#ff8a00' : '#2a1a14'}" stroke="${lit ? '#ffd21a' : '#7a4a3a'}" stroke-linejoin="round"/>${lit ? '<path d="M10 9c.6 1.6 2 2.2 2 4a2 2 0 0 1-4 0c0-1.6 1.4-2.2 2-4z" fill="#fff27a"/>' : ''}</svg>`,
  fan: (lit) => `<svg viewBox="0 0 20 20" width="22" height="22">${lit ? shroom('#ffd21a', '#ff3a2a', '#c4d8ff', '#05082a') : shroom('#18268a', '#2f44b8', '#3a4a9a', '#0a1250')}</svg>`,
};
const threads = [['Rate my avatar', 'Mrs. Hooligan', 0, true], ['The long one', 'Spritey', 169, true], ['Who keeps reacting with a thumbs up?', 'Spritey', 3, false]];
const board = (k) => `<div class="bd sk-${k}">
<header class="banner"><a class="logo"><b>Divided</b> <b>World</b></a><span class="sub">dw.gripe</span></header>
<nav class="nav"><a>Index</a><a>General</a><a>Video Games</a><a>Help</a><a>Search</a></nav>
<div class="pg"><p class="crumb"><a>Index</a> › General</p>
<div class="acts">${btn('new', 'New Thread', 'big')}${btn('reply', 'Post Reply', 'big')}</div>
<div class="tbl"><div class="cap"><span>General</span></div>
<div class="th"><span></span><span>Thread</span><span class="n">Replies</span><span class="lp">Last post</span></div>
${threads.map(([t, who, n, lit], i) => `<div class="tr r${i % 2}"><span class="ic">${ICON[k](lit)}</span><span><a class="tt">${t}</a><br><small>${who}</small></span><span class="n">${n}</span><span class="lp"><small>Oct 6, 2026</small></span></div>`).join('')}
<div class="ft">${btn('quote', 'Quote')}${btn('spin', 'Spin Thread')}${btn('edit', 'Edit')}</div></div></div></div>`;

const DIRS = [
  ['steel', 'Blue Steel', 'Scene: a steel truss on a drafting grid. Logo: stencil lettering over an orange rule. Bars: the old fade from steel blue to pale, ribbed, with one rounded shoulder. Buttons: small bordered tablets with pixel lettering and an orange chip. Icons: the folder, with an orange star for new posts.'],
  ['night', 'Midnight', 'Scene: stars over two ridgelines (no moon, tree or ghost: the Halloween pieces stay out). Logo: round lavender lettering that glows. Bars: the old skin’s wood grain under its purple. Buttons: rounded, with a gold disc. Icons: a gold star for new posts, a hollow one for none.'],
  ['fire', 'Hot Debate', 'Scene: the fire it has, drawn here as a still. Logo: slanted racing lettering in flame colors. Bars: a hot-rod flame lick running in from the left. Buttons: slanted coals lit from below. Icons: a flame for new posts, a cold ember for none.'],
  ['fan', 'Fan Site', 'Scene: a level strip of our own riveted blocks, with the page’s mushroom standing on it. Logo: chunky block lettering. Bars: the grid of squares it has, with a gold block as the bullet. Buttons: beveled blocks with corner rivets. Icons: the mushroom, lit gold for new posts and dim for none.'],
];

const css = `
*{box-sizing:border-box}body{margin:0;background:#101014;color:#ddd;font:13px/1.45 Verdana,Geneva,"DejaVu Sans",sans-serif;padding:20px 12px 60px}
h1{font:bold 20px/1.2 Verdana,sans-serif;margin:0 0 6px}h2{font:bold 16px Verdana,sans-serif;margin:34px 0 4px;color:#fff}.note{max-width:74ch;color:#aaa;margin:0 0 12px}.wrap{max-width:900px;margin:0 auto}
.bd{color:var(--fg);background:var(--page);padding:10px;font-size:12px}
.bd a{color:var(--link);text-decoration:underline;cursor:pointer}.bd small{color:var(--muted);font-size:10px}
.banner{position:relative;height:84px;border:1px solid var(--frame);border-bottom:0;overflow:hidden}
.sub{position:absolute;left:16px;bottom:6px;font-size:10px;color:var(--muted)}
.logo{position:absolute;left:16px;top:16px;text-decoration:none!important;white-space:nowrap}.logo b{font-weight:inherit}
.nav{display:flex;flex-wrap:wrap;gap:4px 16px;padding:7px 12px;border:1px solid var(--frame)}.nav a{color:var(--nav-fg)}
.pg{padding-top:10px}.crumb{margin:0 0 8px}.acts{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.tbl{border:1px solid var(--frame);background:var(--grid)}
.th,.tr{display:grid;grid-template-columns:40px 1fr 70px 110px;gap:1px}.th>span,.tr>span{padding:6px 8px}
.th>span{font-weight:bold;font-size:11px;background:var(--row3)}.tr{margin-top:1px}.tr.r0>span{background:var(--row1)}.tr.r1>span{background:var(--row2)}
.tr .n,.th .n{text-align:center}.tr .ic{display:grid;place-items:center;padding:0}.tt{font-weight:bold;font-size:13px}
.ft{margin-top:1px;background:var(--row3);padding:8px;display:flex;gap:10px;flex-wrap:wrap}
.btn{font:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px;margin:0}.btn i{font-style:normal;display:grid;place-items:center}.btn i svg{display:block;width:11px;height:11px}.btn.big i svg{width:14px;height:14px}
@media(max-width:560px){.th,.tr{grid-template-columns:36px 1fr 56px}.lp{display:none}.banner{height:76px}}

/* ---------- Blue Steel ---------- */
.sk-steel{--fg:#000;--muted:#3f4a52;--link:#00507a;--page:#e5e5e5;--frame:#8aa0ae;--grid:#a9b8c2;--row1:#efefef;--row2:#dee3e7;--row3:#d1d7dc;--nav-fg:#00507a}
.sk-steel .banner{background:${truss} right bottom no-repeat,linear-gradient(rgb(0 80 122/.1) 1px,transparent 1px) 0 0/12px 12px,linear-gradient(90deg,rgb(0 80 122/.1) 1px,transparent 1px) 0 0/12px 12px,linear-gradient(#fbfdfe,#d3dfe7)}
.sk-steel .logo{font:30px/1 "Saira Stencil One","Arial Black",sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#00507a;text-shadow:0 1px 0 #fff,2px 2px 0 #a9b8c2;border-bottom:4px solid #e57a00;padding-bottom:3px}
.sk-steel .logo b+b{color:#5f7a8c}
.sk-steel .nav{background:linear-gradient(#fff,#dde6ec 50%,#cbd8e1 51%,#c2ced8)}
.sk-steel .tbl{border-radius:9px 0 0 0;border-top:0}
.sk-steel .cap{border-radius:9px 0 0 0;margin:0 -1px;border:1px solid #003a5c;padding:7px 14px;color:#ffc37a;font-weight:bold;text-shadow:0 1px 0 #002a44;background:repeating-linear-gradient(90deg,rgb(255 255 255/.14) 0 1px,transparent 1px 4px),linear-gradient(rgb(255 255 255/.25),transparent 50%,rgb(0 0 0/.12)),linear-gradient(90deg,#004a75 0,#1f6a94 40%,#b9cbd8 100%)}
.sk-steel .btn{border:1px solid #00507a;border-radius:4px;background:linear-gradient(#fff,#dbe6ee);color:#00507a;padding:3px 9px 3px 3px;font:9px/1 Silkscreen,"Courier New",monospace;text-transform:uppercase;letter-spacing:.04em;box-shadow:inset 0 0 0 1px #fff,1px 1px 0 #a9b8c2}
.sk-steel .btn i{width:15px;height:15px;border-radius:2px;background:linear-gradient(#ffb04a,#e57a00);color:#fff;border:1px solid #8a3a00}.sk-steel .btn i svg{width:9px;height:9px}
.sk-steel .btn.big{font-size:11px;padding:5px 12px 5px 5px}.sk-steel .btn.big i{width:19px;height:19px}.sk-steel .btn.big i svg{width:12px;height:12px}

/* ---------- Midnight ---------- */
.sk-night{--fg:#fff;--muted:#a8a2e0;--link:#d7d6e1;--page:#121018;--frame:#000;--grid:#000;--row1:#312852;--row2:#372d5b;--row3:#1e1836;--nav-fg:#d7d6e1}
.sk-night .banner{background:${night} center bottom/cover,radial-gradient(60% 120% at 78% 110%,rgb(147 123 190/.55),transparent 70%),linear-gradient(#150f33,#2c2260 60%,#4a3c86);border-radius:6px 6px 0 0}
.sk-night .logo{font:700 34px/1 Fredoka,"Trebuchet MS",sans-serif;color:#e4deff;-webkit-text-stroke:1px #2a1f5c;text-shadow:0 0 6px #b9a6ff,0 0 16px #937bbe,0 3px 0 #1a1238}
.sk-night .nav{background:#000;border:1px solid #312852;border-radius:0 0 6px 6px}
.sk-night .tbl{border-radius:6px 6px 0 0;border-top:0}
.sk-night .cap{border-radius:6px 6px 0 0;border:1px solid #000;margin:0 -1px;padding:7px 14px;color:#d7d6e1;font-weight:bold;letter-spacing:1px;text-shadow:2px 2px 0 #000;background:${streak(.5)},linear-gradient(rgb(255 255 255/.12),transparent 55%),#3b3e5a}
.sk-night .th>span{color:#a8a2e0;background:#161935}
.sk-night .btn{border:1px solid #0c0824;border-radius:6px;background:linear-gradient(#4a40a0,#302970 55%,#241d5c);color:#fff;padding:3px 11px 3px 4px;font-weight:bold;font-size:10px;box-shadow:inset 0 1px 0 rgb(255 255 255/.25),0 2px 0 #0c0824}
.sk-night .btn i{width:17px;height:17px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe14a,#ffb400 60%,#a86a00);color:#2a1f5c;border:1px solid #5a3a00}
.sk-night .btn.big{font-size:12px;padding:5px 15px 5px 5px}.sk-night .btn.big i{width:22px;height:22px}

/* ---------- Hot Debate ---------- */
.sk-fire{--fg:#fff;--muted:#ff5a4a;--link:#ffcc00;--page:#000;--frame:#a01000;--grid:#5a0a00;--row1:#000;--row2:#0c0200;--row3:#160400;--nav-fg:#ffcc00}
.sk-fire .banner{background:${flames} left bottom repeat-x,radial-gradient(100% 90% at 50% 120%,#5a0a00,transparent 70%),#000}
.sk-fire .logo{font:36px/1 "Racing Sans One",Impact,sans-serif;letter-spacing:.02em;text-transform:uppercase;top:10px}
.sk-fire .logo b{background:linear-gradient(#fff27a,#ffb000 45%,#e02a00 80%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 0 #5a0a00) drop-shadow(0 0 8px rgb(255 120 0/.7))}
.sk-fire .sub{left:auto;right:12px;top:8px;bottom:auto}
.sk-fire .nav{background:#0c0200}
.sk-fire .cap{padding:7px 14px;color:#000;font:italic bold 13px Verdana,sans-serif;background:${lick} left center/260px 100% no-repeat,linear-gradient(#1a0500,#000)}
.sk-fire .th>span{color:#ffcc00}
.sk-fire .btn{transform:skewX(-14deg);border:1px solid #c41200;background:radial-gradient(120% 90% at 50% 130%,#ff6a00,transparent 70%),linear-gradient(#2a0c04,#120300);color:#ffd21a;padding:4px 12px;font:italic bold 10px Verdana,sans-serif;text-shadow:0 0 6px #ff6a00;box-shadow:0 0 0 1px #000,2px 2px 0 #5a0a00}
.sk-fire .btn>*{transform:skewX(14deg)}.sk-fire .btn{margin-left:4px}
.sk-fire .btn.big{font-size:13px;padding:7px 18px}

/* ---------- Fan Site ---------- */
.sk-fan{--fg:#c4d8ff;--muted:#a2bcf2;--link:#fff;--page:${token('--kb-page-bg')};--frame:#0a1250;--grid:#0a1250;--row1:#2234a8;--row2:#1d2e98;--row3:#18268a;--nav-fg:#ffff66}
.sk-fan .banner{background:${ground} left bottom repeat-x,${level} right bottom/auto 100% no-repeat,linear-gradient(#05082a,#12207a 70%,#192fa1);padding-bottom:16px}
.sk-fan .banner{background-position:left bottom,right 0 bottom 16px,0 0}
.sk-fan .logo{font:28px/1 Bungee,Impact,sans-serif;color:#ff3a2a;-webkit-text-stroke:5px #fff;paint-order:stroke fill;filter:drop-shadow(3px 3px 0 #0a1250);top:14px;left:20px}
.sk-fan .sub{bottom:20px;left:22px}
.sk-fan .nav{background:#05082a}
.sk-fan .cap{padding:7px 12px;color:#22d4ff;font:bold 12px "Courier New",monospace;letter-spacing:.22em;text-shadow:0 1px 0 #000;background:${token('--kb-head-bg')};display:flex;align-items:center;gap:10px}
.sk-fan .cap::before{content:"";width:16px;height:16px;flex:none;background:${svg(`<svg ${X} width="16" height="16">${block(0, 0, '#ffd21a', '#fff6a0', '#a86a00')}</svg>`)}}
.sk-fan .th>span{color:#22d4ff}
.sk-fan .btn{border:2px solid;border-color:#8aa0f0 #0a1468 #0a1468 #8aa0f0;outline:1px solid #05082a;background:radial-gradient(circle,#0a1468 1.2px,transparent 1.6px) 3px 3px/calc(100% - 6px) calc(100% - 6px),#3456e0;color:#ffff66;padding:4px 13px;font:10px/1 Silkscreen,"Courier New",monospace;text-transform:uppercase;letter-spacing:.06em;text-shadow:1px 1px 0 #05082a}
.sk-fan .btn i{display:none}
.sk-fan .btn.big{font-size:13px;padding:7px 18px;border-width:3px}
`;

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The tributes: a scene, a logo, a material and shapes for each</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bungee&family=Fredoka:wght@700&family=Racing+Sans+One&family=Saira+Stencil+One&family=Silkscreen&display=swap"><style>${css}</style></head><body><div class="wrap">
<h1>The tributes: a scene, a logo, a material and shapes for each</h1><p class="note">Each theme keeps its own colors and gains the four pieces the old skins had, plus a button and board icons shaped for it. All of it is CSS or SVG written into the page. Rough sketches for agreeing each theme's identity, not finished art. Minimal Green is left out: it is flat by its own design.</p>
${DIRS.map(([k, name, note]) => `<h2>${name}</h2><p class="note">${note}</p>${board(k)}`).join('\n')}
</div></body></html>`;
fs.writeFileSync(path.join(here, '01-tributes.html'), html);
