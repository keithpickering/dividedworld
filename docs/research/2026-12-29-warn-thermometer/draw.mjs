/* Draws the warn thermometer mocks: `node draw.mjs` writes 01-styles.html, its frames, the nine pictures the build ships (art/), and 02-technique.html. The art is the owner's own sprites (2000s), widened or slimmed. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));

/* ---- pixel: art pixels, two screen pixels each ---- */
const INK = { b: '#000000', a: '#000035', c: '#6ca4ff', d: '#bbd5ff', e: '#b30000', g: '#ff8c8c', h: '#ffffff', i: '#dd0000', j: '#156dff', n: '#000082' };
const svgOf = (rows, scale = 2) => {
  const H = rows.length, W = Math.max(...rows.map((r) => r.length)); let out = '';
  rows.forEach((r, y) => { for (let x = 0; x < r.length;) { let n = 1; while (r[x + n] === r[x]) n++; if (r[x] !== '.') out += `<path fill="${INK[r[x]]}" d="M${x} ${y}h${n}v1h-${n}z"/>`; x += n; } });
  return `<svg class="t" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">${out}</svg>`;
};
/* The owner's sprite, 17 tall: the bulb's 17 columns as drawn; the tube redrawn by column so its length and fill are free. */
const BIG = ['.....abbbbba.....', '...abbcdddcbba...', '..abcddeeeddcba..', '.abcdeeghgeedcba.', '.bcdeighhhgiedcbb', 'abdeiighhhgiiedcc', 'bcdeiiighgiiiieee', 'bceeiiiiiiiiiiiii', 'bceeiiiiiiiiiiiii', 'bceeiiiiiiiiiieee', 'bjjeiiiiiiiiieeee', 'abjeeiiiiiiieejjj', '.bjjeeeiiiieejjbb', '.abjjeeeeeeejjba.', '..abjjjeeejjjba..', '...abbjjjjjbba...', '.....abbbbba.....'];
const bigFull = 'bceiieejb', bigGlass = 'bcdhdccjb', bigTick = 'bceiebbbb', bigGlassTick = 'bcdhcnbbb';
/* The same thermometer slimmed: a 13 pixel bulb and a 7 pixel tube. */
const SLIM = ['....bbbbb....', '..bbcdddcbb..', '.bcdeeeeedcb.', '.bdeghgiiedbb', 'bcdihhhiiiedc', 'bceighgiiiiii', 'bceiiiiiiiiii', 'bceiiiiiiiiee', 'bjeiiiiiiiejj', '.bjeiiiiiejbb', '.bjjeeeeejjb.', '..bbjjjjjbb..', '....bbbbb....'];
const slimFull = 'bciiejb', slimGlass = 'bdhdcjb', slimTick = 'bciebbb', slimGlassTick = 'bdhnbbb';
/* The owner's spill, columns 61 to 81 of the burst sprite, its rows 9 to 21; the tube's broken end is its column 64. */
const SPILL = ['....eeeeee...........', '....biighgee.........', '....ebiiiggie........', '....beeeeihgie.......', '....eeeeeeihie.......', '....b...eeeggiei.....', '......eeeeiihiigiie..', '.....eeeeeiiggiiiee..', '.....eeeeeeiiieiee...', '.eabaeeeeeeieeeeeeee.', 'ebbdbeeeeeeeeeeeeeaba', 'ebjcbeeeeeeeeee..ebcb', 'eeaba....eeee.....ba.'];
const TW = 72;
function pixel(kind, points, size = 10) {
  const big = kind === 'big', bulb = big ? BIG : SLIM, bw = bulb[0].length, top = big ? 4 : 3, th = big ? 9 : 7;
  const end = TW - 2, first = end - 50, reach = first + Math.round(50 * points / size);
  const g = bulb.map((r) => (r + '.'.repeat(TW)).slice(0, TW).split(''));
  for (let x = bw; x < TW; x++) for (let k = 0; k < th; k++) {
    const on = x < reach, tick = x > first && x < end && (x - first) % 10 === 0;
    let c = (on ? (tick ? (big ? bigTick : slimTick) : big ? bigFull : slimFull) : tick ? (big ? bigGlassTick : slimGlassTick) : big ? bigGlass : slimGlass)[k];
    if (x === TW - 1) c = k === 0 || k === th - 1 ? '.' : 'b';
    if (x === TW - 2 && k > 0 && k < th - 1) c = k < th - 2 ? 'c' : 'j';
    g[top + k][x] = c;
  }
  return svgOf(g.map((r) => r.join('')));
}
function pixelBurst(kind) {
  const big = kind === 'big', bulb = big ? BIG : SLIM, bw = bulb[0].length, top = big ? 4 : 3, th = big ? 9 : 7, cut = 54;
  const g = Array.from({ length: top + 2 + SPILL.length }, (_, y) => ((bulb[y] ?? '') + '.'.repeat(TW)).slice(0, TW).split(''));
  const jag = big ? [1, 0, -1, 0, 1, 0, -1, 0, -1] : [1, 0, -1, 0, -1, 0, -1];
  for (let k = 0; k < th; k++) for (let x = bw; x <= cut + jag[k]; x++) {
    const tick = x > 20 && x < cut - 2 && (x - 20) % 10 === 0;
    g[top + k][x] = x === cut + jag[k] ? 'b' : (tick ? (big ? bigTick : slimTick) : big ? bigFull : slimFull)[k];
  }
  SPILL.forEach((r, y) => [...r].forEach((c, x) => { const X = cut - 3 + x, Y = top + 2 + y; if (c !== '.' && X < TW && g[Y][X] === '.') g[Y][X] = c; }));
  while (g.at(-1).every((c) => c === '.')) g.pop();
  return svgOf(g.map((r) => r.join('')));
}

/* ---- gel and flat: vector, 144 by 24 ---- */
let uid = 0;
const RED = '#c81616';
function smooth(style, points, burst = false, redOnly = false) {
  const id = `g${uid++}`, gel = style === 'gel', W = 144, cy = 11, first = 24, end = 139, reach = burst ? 118 : first + (end - first) * points / 10;
  const grad = (n, stops) => `<linearGradient id="${id}${n}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const defs = gel ? grad('r', [[0, '#e07a7a'], [.48, '#d23434'], [.52, RED], [1, '#9c0f0f']]) + grad('t', [[0, '#ffffff'], [.48, '#f3f7ff'], [.52, '#dfe6f8'], [1, '#c3cdea']]) + grad('b', [[0, '#fff'], [1, '#c3cdea']]) + grad('s', [[0, '#ffffffd9'], [1, '#ffffff33']]) : '';
  const red = gel ? `url(#${id}r)` : RED, glass = gel ? `url(#${id}t)` : '#e9edf6', glassB = gel ? `url(#${id}b)` : '#e9edf6', edge = gel ? '#5a6480' : '#3b4154';
  const r = gel ? 6 : 0, x1 = burst ? 120 : W - .5;
  const outline = burst
    ? `M18.9 5.5H${x1}l-3 3 3.5 2.5-3.5 3 2 2.5H18.9A10 10 0 1 1 18.9 5.5Z`
    : gel ? `M18.9 5.5H${x1 - r}a5.5 5.5 0 0 1 0 11H18.9A10 10 0 1 1 18.9 5.5Z` : `M18.9 5.5H${x1}v11H18.9A10 10 0 1 1 18.9 5.5Z`;
  const cap = !burst && points >= 10 && gel ? 3 : 0;
  const ticks = [1, 2, 3, 4].map((n) => first + (end - first) * n / 5).filter((x) => x < x1 - 6).map((x) => `<path d="M${x.toFixed(1)} 12.5V16" stroke="#000" stroke-opacity="${gel ? .5 : .65}"/>`).join('');
  const spill = burst ? `<g>${gel ? '<ellipse cx="129" cy="22.6" rx="13" ry="2.6" fill="#0004"/>' : ''}<path d="M116.5 8h4.5c5 0 8 2.500 9.500 6.500 5 .5 11.500 1.500 11.500 4.500 0 3.200-6 4-12.500 4s-13-.7-13-3.700c0-2 2.500-3 5-3.600-.5-1.500-1.500-2.200-3.500-2.200h-1.500z" fill="${red}" stroke="${gel ? '#7a0c0c' : 'none'}" stroke-width=".6"/>${gel ? '<ellipse cx="131.500" cy="17.200" rx="6" ry="1.500" fill="#fff" fill-opacity=".5"/><path d="M119 9.200c4-.2 7 1.300 8.500 4" stroke="#fff" stroke-opacity=".55" stroke-width="1.200" fill="none" stroke-linecap="round"/>' : ''}</g>` : '';
  const column = `<path d="M11 7.500H${reach - cap}${cap ? 'a3.500 3.500 0 0 1 0 7' : 'v7'}H11z" fill="${red}"/>`;
  /* The filled picture's red alone, its ticks cut at the red's foot: the glass, the edge, the bulb and the shadow under it are the empty picture's, drawn once. */
  if (redOnly) return `<svg class="t" width="${W}" height="26" viewBox="0 0 ${W} 26"><defs>${defs.split('</linearGradient>')[0]}${defs ? '</linearGradient>' : ''}</defs><path d="M18 7.500H${reach - cap}${cap ? 'a3.500 3.500 0 0 1 0 7' : 'v7'}H18z" fill="${red}"/>${ticks.replaceAll('V16', 'V14.500')}</svg>`;
  return `<svg class="t" width="${W}" height="26" viewBox="0 0 ${W} 26"><defs>${defs}</defs>${gel ? `<path d="${outline}" transform="translate(0 1.200)" fill="#0003" stroke="#0003"/>` : ''}<path d="${outline}" fill="${glass}" stroke="${edge}"/>${gel ? `<path d="M20 6.700H${x1 - 7}" stroke="#fff"/>` : ''}${column}<circle cx="10.500" cy="${cy}" r="7.500" fill="${red}"/>${gel ? `<ellipse cx="10.500" cy="7.300" rx="5.200" ry="3.100" fill="url(#${id}s)"/>` : ''}${ticks}${spill}</svg>`;
}
const now = (n) => `<svg class="t" viewBox="0 0 84 16" width="84" height="16"><rect x="7" y="4.500" width="75.500" height="7" rx="3.500" fill="#fff" stroke="#000"/><rect x="7" y="6" width="${74.5 * n / 10}" height="4" fill="#d01818"/><circle cx="7.500" cy="8" r="6.500" fill="#d01818" stroke="#000"/></svg>`;

/* ---- the frame: one theme's postbits, on the real stylesheets ---- */
const THEMES = [['house', 'House', 'theme.css', '', 'light'], ['house-dark', 'House, dark', 'theme.css', '', 'dark'], ['midnight', 'Midnight', 'themes/midnight.css', '', 'dark'], ['hot-rod', 'Hot Debate', 'themes/hot-rod.css', '', 'dark'], ['minimal-green', 'Minimal Green', 'themes/minimal-green.css', 'flat', 'dark'], ['blue-steel', 'Blue Steel', 'themes/blue-steel.css', 'pixel', 'light'], ['fan-site', 'Fan Site', 'themes/fan-site.css', 'pixel', 'dark']];
const bit = (label, art, name = 'Pipewrench') => `<div class="cell"><small class="cap">${label}</small><div class="kb-postbit" data-kb-postbit="side"><div class="kb-postbit-text"><span class="kb-postbit-name"><a href="#">${name}</a></span><span class="kb-postbit-group"><span class="kb-group-bar" data-kb-face="hatch" data-kb-ground="plain" style="--kb-group-color:#2f7fd0">Regular</span></span><span class="kb-postbit-warn kb-small"><span>${art[0]}</span>${art[1]}</span></div></div></div>`;
const row = (cells) => `<div class="row">${cells.map((c) => bit(...c)).join('')}</div>`;
const W = (n) => `Warnings: ${n}/10`;
function frame([key, , href, bars, mode]) {
  const ui = '../../../engine/ui', dw = '../../../instances/divided-world/ui';
  const body = bars === 'pixel'
    ? row([['Today', [W(6), now(6)]], ['A: slim, 2 of 10', [W(2), pixel('slim', 2)]], ['A: 6 of 10', [W(6), pixel('slim', 6)]], ['A: 9 of 10', [W(9), pixel('slim', 9)]], ['A: burst', [W(10), pixelBurst('slim')]]])
      + row([['', [W(6), now(6)]], ['B: your size, 2 of 10', [W(2), pixel('big', 2)]], ['B: 6 of 10', [W(6), pixel('big', 6)]], ['B: 9 of 10', [W(9), pixel('big', 9)]], ['B: burst', [W(10), pixelBurst('big')]]])
    : row([['Today', [W(6), now(6)]], ['2 of 10', [W(2), smooth(bars || 'gel', 2)]], ['6 of 10', [W(6), smooth(bars || 'gel', 6)]], ['9 of 10', [W(9), smooth(bars || 'gel', 9)]], ['Burst', [W(10), smooth(bars || 'gel', 10, true)]]]);
  return `<!doctype html><html lang="en" data-kb-mode="${mode}"${bars ? ` data-kb-bars="${bars}"` : ''}><meta charset="utf-8"><title>${key}</title><link rel="stylesheet" href="${ui}/base.css"><link rel="stylesheet" href="${ui}/tokens.css"><link rel="stylesheet" href="${ui}/postbit/postbit.css"><link rel="stylesheet" href="${dw}/${href}"><style>html{--kb-post-bg:var(--kb-row-2,var(--kb-bg))}.kb-postbit *:not(.kb-group-bar){background:none!important}html,body{margin:0;min-height:0;background:var(--kb-row-2,var(--kb-bg))!important;color:var(--kb-fg);font:var(--kb-size-body,13px)/1.4 var(--kb-font-body)}.row{display:flex}.cell{box-sizing:border-box;width:178px;padding:8px 14px 10px;border-right:1px solid var(--kb-rule)}.cap{display:block;opacity:.7;margin-bottom:4px;min-height:1.4em}.t{display:block;overflow:visible;flex:none}</style><body>${body}</body></html>`;
}
for (const t of THEMES) writeFileSync(join(HERE, `frame-${t[0]}.html`), frame(t));
writeFileSync(join(HERE, '01-styles.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Warn thermometer: a style for each bar style</title><style>body{margin:0;padding:20px 24px;background:#c9d6e6;color:#0d1b2e;font:14px/1.4 Verdana,"DejaVu Sans",sans-serif;width:892px}h2{font-size:14px;margin:14px 0 4px}iframe{display:block;width:892px;border:0}</style><body>${THEMES.map(([k, n, , b]) => `<h2>${n} (${b || 'gel'})</h2><iframe src="frame-${k}.html" height="${b === 'pixel' ? 300 : 134}"></iframe>`).join('')}</body></html>`);

/* ---- the nine pictures: each style empty, filled to the end, and burst. The filled one is laid over the empty one and cut at the fill's reach. ---- */
mkdirSync(join(HERE, 'art'), { recursive: true });
const file = (svg) => svg.replace('<svg class="t"', '<svg xmlns="http://www.w3.org/2000/svg"').replace('<defs></defs>', '').replace(/\bg\d+([rtbs])\b/g, '$1') + '\n';
const ART = {
  'gel-empty': smooth('gel', 0), 'gel-full': smooth('gel', 10, false, true), 'gel-burst': smooth('gel', 10, true),
  'flat-empty': smooth('flat', 0), 'flat-full': smooth('flat', 10, false, true), 'flat-burst': smooth('flat', 10, true),
  'pixel-empty': pixel('slim', 0), 'pixel-full': pixel('slim', 10), 'pixel-burst': pixelBurst('slim'),
};
for (const [name, svg] of Object.entries(ART)) writeFileSync(join(HERE, 'art', `warn-${name}.svg`), file(svg));

/* The technique the plan names: two pictures and one width, no picture for each number. */
const REACH = { gel: [24, 115], flat: [24, 115], pixel: [40, 100] };
const meter = (style, n) => `<span class="m ${style}" style="--share:${n / 10}"></span>`;
writeFileSync(join(HERE, '02-technique.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Two pictures and a width</title><style>body{margin:0;padding:16px;background:#e4ecf7;display:grid;grid-template-columns:repeat(3,160px);gap:8px;width:512px}.m{position:relative;display:block;width:144px;height:26px;background:var(--e) 0 0 no-repeat}.m::before{content:"";position:absolute;inset:0 auto 0 0;background:var(--f) 0 0 no-repeat}.b{height:36px}${Object.entries(REACH).map(([k, [a, b]]) => `.${k}{--e:url("art/warn-${k}-empty.svg");--f:url("art/warn-${k}-full.svg")}.${k}::before{width:calc(${a}px + ${b}px * var(--share))}`).join('')}</style><body>${[0, 1, 2, 5, 9, 10].map((n) => ['gel', 'flat', 'pixel'].map((k) => meter(k, n)).join('')).join('')}${['gel', 'flat', 'pixel'].map((k) => `<img class="b" style="height:auto" alt="" src="art/warn-${k}-burst.svg">`).join('')}</body></html>`);
