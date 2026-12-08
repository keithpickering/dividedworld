/**
 * Writes the House logo boards. Round one (house-logo.html): six directions for the House theme's wordmark, each on three mastheads (a sky-blue
 * masthead, a pale sky masthead, and cool grays in dark), beside today's Courier and the italic build the owner vetoed;
 * then the whole board under each palette, with a logo and a palette to pick. Round two (house-logo-coin.html): logo C
 * with the favicon's coin in place of the globe, on the two palettes the owner kept.
 *
 *   node docs/research/2026-12-05-house-logo/gen.mjs
 *
 * One self-contained HTML file. The display faces are OFL fonts embedded from fonts/ (Archivo Black, Michroma, Russo
 * One, PT Sans, Exo 2) so the board draws the same on every machine; the board's own words are Verdana and Courier New
 * as the theme sets them. A reference for the look, not code to copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const font = (family, file, weight = 400, style = 'normal') =>
  `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${fs.readFileSync(path.join(here, 'fonts', file)).toString('base64')}) format("woff2");font-weight:${weight};font-style:${style}}`;
const FONTS = [
  font('Archivo Black', 'archivo-black-latin-400-normal.woff2'),
  font('Michroma', 'michroma-latin-400-normal.woff2'),
  font('Russo One', 'russo-one-latin-400-normal.woff2'),
  font('PT Sans', 'pt-sans-latin-400-normal.woff2'),
  font('PT Sans', 'pt-sans-latin-700-normal.woff2', 700),
  font('PT Sans', 'pt-sans-latin-700-italic.woff2', 700, 'italic'),
  font('Exo 2', 'exo-2-latin-800-italic.woff2', 800, 'italic'),
].join('\n');

/* The split globe: a day half and a night half, cracked down the middle, with a gloss. Flat colors only. */
const globe = `<svg class="globe" viewBox="0 0 44 44" aria-hidden="true">
<circle cx="22" cy="22" r="19" style="fill:var(--gb-day)"/>
<path d="M22 3L19.5 9.5 24 14 19 20.5 24.5 26 20 32.5 23 37.5 22 41A19 19 0 0 0 22 3Z" style="fill:var(--gb-night)"/>
<path d="M3.5 22H40.5M22 3C14 9 14 35 22 41M22 3C30 9 30 35 22 41" style="fill:none;stroke:var(--gb-line);stroke-width:1.2"/>
<ellipse cx="12" cy="12.5" rx="4.6" ry="2.4" transform="rotate(-38 12 12.5)" style="fill:var(--gb-gloss)"/>
<path d="M22 3L19.5 9.5 24 14 19 20.5 24.5 26 20 32.5 23 37.5 22 41" style="fill:none;stroke:var(--gb-crack);stroke-width:1.6;stroke-linejoin:bevel"/>
<circle cx="22" cy="22" r="19" style="fill:none;stroke:var(--lo-edge);stroke-width:1.8"/></svg>`;
const swoosh = `<svg class="swoosh" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true"><path d="M4 58C70 6 236 -6 296 26 230 2 84 14 4 58Z" style="fill:var(--lo-swoosh)"/></svg>`;

/*
 * Round two: the coin from the favicon and the card back (docs/plans/2026-11-02-favicon-design.md), drawn as the globe is:
 * flat fills, a gloss, a dark edge, a drop under it. The board above and the glass below, split by a seam that is the
 * bar of a division sign, each half holding a dot in the other's color. `own` keeps the coin's own white, violet and
 * cyan; otherwise the masthead's palette paints it; `lines` lays the globe's meridians over it.
 */
const coin = ({ own = false, lines = false } = {}) => {
  const c = (n) => `var(--cn${own ? 'o' : ''}-${n})`;
  return `<svg class="globe coin" viewBox="0 0 44 44" aria-hidden="true">
<path d="M3 21A19 19 0 0 1 41 21Z" style="fill:${c('top')}"/>
<path d="M3 23A19 19 0 0 0 41 23Z" style="fill:${c('bot')}"/>
<path d="M33.5 7.5A17.5 17.5 0 0 1 39.6 21H33A13 13 0 0 0 33.5 7.5Z" style="fill:${c('shade')}"/>
<path d="M6.6 26.5A16 16 0 0 0 16 38.6 18 18 0 0 1 9.4 26.5Z" style="fill:${c('glow')}"/>
${lines ? `<path d="M22 3C14 9 14 35 22 41M22 3C30 9 30 35 22 41M7 12.5H37M7 31.5H37" style="fill:none;stroke:${c('line')};stroke-width:1.1"/>` : ''}
<rect x="2" y="20" width="40" height="2" style="fill:${c('seam-hi')}"/>
<rect x="2" y="22" width="40" height="2" style="fill:${c('seam')}"/>
<circle cx="22" cy="12.5" r="4.3" style="fill:${c('dot-top')}"/>
<ellipse cx="20.6" cy="11" rx="1.5" ry="1" style="fill:${c('dot-top-hi')}"/>
<circle cx="22" cy="32" r="4.3" style="fill:${c('dot-bot')}"/>
<ellipse cx="20.6" cy="30.5" rx="1.5" ry="1" style="fill:#ffffff"/>
<ellipse cx="11.5" cy="11.5" rx="4" ry="2" transform="rotate(-38 11.5 11.5)" style="fill:#ffffff"/>
<circle cx="22" cy="22" r="19" style="fill:none;stroke:var(--lo-edge-coin,var(--lo-edge));stroke-width:2"/></svg>`;
};
const wordmark = `<span class="stack"><span class="nm"><span class="w">Divided</span><span class="w">World</span></span><span class="tg">dw.gripe &middot; message board</span></span>`;
const COIN = [
  ['globe', 'C. The split globe (round one)', 'As drawn in round one, to compare.', `${globe}${wordmark}`, 'globe'],
  ['coin-sky', 'C1. The coin, in the masthead\'s colors', 'The favicon\'s coin redrawn flat: a white top, the night half in the palette\'s navy, a two-step sky seam for the bar, a dot in each half in the other\'s color, a gloss on the top and a lit rim along the foot. It belongs to the board\'s palette rather than the glass\'s.', `${coin()}${wordmark}`, 'globe'],
  ['coin-own', 'C2. The coin, in its own colors', 'The same drawing in the favicon\'s own white, violet and cyan, so the masthead, the tab and the card back show one mark in one set of colors. The violet is the only color in the masthead that is not the palette\'s, and it is the glass\'s, which the HUD already brings under the board.', `${coin({ own: true })}${wordmark}`, 'globe'],
  ['coin-lines', 'C3. The coin with the globe\'s lines', 'C1 with the globe\'s meridians and two parallels laid over it, so the coin is also a world: Divided World, literally, a world cut by the bar of a division sign. The busiest of the three; at 16px the lines would drop out and leave C1.', `${coin({ lines: true })}${wordmark}`, 'globe'],
  ['ext', 'E. Extended with a rule (round one)', 'Kept for comparison, as the other pick.', null, 'ext'],
];

/* Each logo: its key, its name, a note, and its markup. Every logo's colors come from the palette's --lo-* tokens. */
const LOGOS = [
  ['today', 'Today: Courier', 'What main draws now, after the veto: letterspaced Courier New caps with a hard two-step shadow. Typewriter, the board\'s heading face. Honest, but it is the same mark the other skins had before period themes.', `<span class="w">Divided</span> <span class="w">World</span>`],
  ['vetoed', 'The vetoed build', 'Verdana bold italic, wide-set, second word lighter, on a flat band. Why it read as a card brand: a bold italic sans set wide in one flat color is exactly how VISA and its kin letter themselves. The prototype\'s depth (a gradient fill, the swoosh) is what kept it from that, and the build dropped both.', `<span class="w">Divided</span><span class="w">World</span>`],
  ['proto', 'A. The prototype, drawn as drawn', 'Factory\'s own sketch, built faithfully: a humanist bold italic (PT Sans, in the place of Trebuchet), tight, filled with a gloss gradient that has a hard midline like the gel pills, a 1px edge, and the swoosh over the name. The depth is the point; it never goes flat.', `${swoosh}<span class="w">Divided</span><span class="w">World</span>`],
  ['gel', 'B. Gel letters', 'Upright heavy caps (Archivo Black) cut from the same gel as the buttons: light top, hard midline, darker foot, a dark stroke and a soft drop. Photoshop 7\'s gradient overlay + stroke + drop shadow, the most common logo recipe of 2003. Ties the mark to the pills.', `<span class="w">Divided</span><span class="w">World</span>`],
  ['globe', 'C. Split globe and wordmark', 'An emblem and a wordmark, as every forum package shipped: a little world cracked into day and night halves, then the name in a sturdy sans, the second word regular, the address set small under it. Upright, so it never leans toward a card brand.', `${globe}<span class="stack"><span class="nm"><span class="w">Divided</span><span class="w">World</span></span><span class="tg">dw.gripe &middot; message board</span></span>`],
  ['plate', 'D. Stacked plate', 'DIVIDED big in a squared heavy face (Russo One), WORLD tracked out beneath to the same width in an extended face (Michroma). The clan-site and gaming-portal masthead: stencil-hard, outer glow, two lines locked into one block.', `<span class="stack"><span class="w big">Divided</span><span class="w wide"><i>W</i><i>O</i><i>R</i><i>L</i><i>D</i></span></span>`],
  ['ext', 'E. Extended with a rule', 'One line of wide extended caps (Michroma), a gloss bar run through the gap between the words, and a pixel tab reading FORUMS (Silkscreen, already the badges\' face). The Eurostile and Bank Gothic look of 2002 to 2004 software splash screens.', `<span class="w">Divided</span><span class="bar"></span><span class="w">World</span><span class="tab">FORUMS</span>`],
  ['wet', 'F. Italic, repaired', 'Keeps the vetoed build\'s lean and fixes what made it a card: a heavier, rounder italic (Exo 2) set tight, a two-color fill with a stroke, and the 2006 wet-floor reflection under it. The last years of the period rather than the first.', `<span class="w">Divided</span><span class="w">World</span>`],
];

/*
 * Palettes. Each sets the board's tokens and the logo's. sky: a saturated sky masthead with white lettering (the IPB
 * and phpBB default shape). pale: the same board under a pale sky masthead with navy lettering. slate: dark, cool grays
 * with the sky kept as an accent. mono and monodark: today's House, for comparison.
 */
const PAL = {
  sky: { name: 'Sky (blue masthead)', dark: false, v: {
    page: '#e4ebf4', fg: '#0d1b2e', muted: '#3d4f66', link: '#123e7a', frame: '#2c5590', grid: '#9bb1cd', row1: '#f7fafd', row2: '#ecf2f9', row3: '#dce6f2',
    banner: 'repeating-linear-gradient(0deg,rgb(255 255 255/.09) 0 1px,transparent 1px 3px),radial-gradient(130% 190% at 0 0,#a8d2fa,#5d9ee6 45%,#2f6bbd 80%,#255aa3)',
    sub: '#e8f2fe', 'nav-bg': 'linear-gradient(#4a77b5,#2f5994 50%,#264d84 51%,#1d3f70)', 'nav-fg': '#fff',
    cap: 'repeating-linear-gradient(0deg,rgb(255 255 255/.08) 0 1px,transparent 1px 3px),linear-gradient(#7db2ea,#4d88cf 50%,#3a74bd 51%,#2b5fa3)', 'cap-fg': '#fff', 'cap-sh': '#173b6b',
    th: 'linear-gradient(#ffffff,#e4edf8 50%,#d5e2f2 51%,#c7d8ee)', 'th-fg': '#0d1b2e',
    gel: 'linear-gradient(#ffffff,#d6e7f9 48%,#a7c9ee 52%,#dcebfa)', 'gel-fg': '#0d2547', 'gel-edge': '#2c5590', 'gel-sh': '#fff', disc: 'radial-gradient(circle at 35% 30%,#7fb8f2,#1b4d8f 70%)',
    input: '#fff', 'input-edge': '#5d7da6',
    'lo-1': '#ffffff', 'lo-2': '#d3e8ff', 'lo-hi': '#ffffff', 'lo-mid': '#e9f3ff', 'lo-lo': '#b9d6f6', 'lo-edge': '#173f73', 'lo-drop': 'rgb(10 30 60/.45)', 'lo-swoosh': '#dff0ff', 'lo-glow': '#2a6fc4',
    'gb-day': '#bfe0ff', 'gb-night': '#1b3f73', 'gb-line': '#6f9fd3', 'gb-gloss': '#ffffff', 'gb-crack': '#ffffff',

    'cn-top': '#f6faff', 'cn-shade': '#cfdff2', 'cn-bot': '#1d4f92', 'cn-glow': '#3f7fd0', 'cn-seam-hi': '#e4f6ff', 'cn-seam': '#59b8ff', 'cn-dot-top': '#0f2c55', 'cn-dot-top-hi': '#6d93c4', 'cn-dot-bot': '#f6faff', 'cn-line': '#9cbde3',
    'cno-top': '#ffffff', 'cno-shade': '#dcd8e6', 'cno-bot': '#4a189a', 'cno-glow': '#8c24fa', 'cno-seam-hi': '#c9f8ff', 'cno-seam': '#19e3ff', 'cno-dot-top': '#07050d', 'cno-dot-top-hi': '#6a6478', 'cno-dot-bot': '#f1ecff', 'cno-line': '#000',
    'tab-bg': '#173f73', 'tab-fg': '#fff', mono: '"Courier New",Courier,"Liberation Mono",monospace',
  } },
  pale: { name: 'Sky (pale masthead)', dark: false, v: {} },
  slate: { name: 'Cool slate (dark)', dark: true, v: {
    page: '#111418', fg: '#e3e8ef', muted: '#9ba7b6', link: '#a8cff7', frame: '#05070a', grid: '#3a434f', row1: '#1d2229', row2: '#181c22', row3: '#242a32',
    banner: 'repeating-linear-gradient(0deg,rgb(255 255 255/.04) 0 1px,transparent 1px 3px),radial-gradient(130% 190% at 0 0,#46546a,#252d39 55%,#13171d)',
    sub: '#9ba7b6', 'nav-bg': 'linear-gradient(#36414f,#262e39 50%,#1f262f 51%,#171c23)', 'nav-fg': '#e3e8ef',
    cap: 'repeating-linear-gradient(0deg,rgb(255 255 255/.05) 0 1px,transparent 1px 3px),linear-gradient(#53637a,#38455a 50%,#2c3747 51%,#202935)', 'cap-fg': '#fff', 'cap-sh': '#000',
    th: 'linear-gradient(#323a45,#2a313a 50%,#232931 51%,#1e232a)', 'th-fg': '#e3e8ef',
    gel: 'linear-gradient(#5d6a7b,#435061 48%,#2f3946 52%,#465363)', 'gel-fg': '#fff', 'gel-edge': '#000', 'gel-sh': '#000', disc: 'radial-gradient(circle at 35% 30%,#8cc4fb,#16365f 70%)',
    input: '#0c0f13', 'input-edge': '#4a5563',
    'lo-1': '#eef4fb', 'lo-2': '#8ec4f6', 'lo-hi': '#ffffff', 'lo-mid': '#dde7f2', 'lo-lo': '#93a8bf', 'lo-edge': '#000000', 'lo-drop': 'rgb(0 0 0/.7)', 'lo-swoosh': '#6aa7e6', 'lo-glow': '#3d7fcf',
    'gb-day': '#9fd0ff', 'gb-night': '#0f1a2a', 'gb-line': '#4e78a6', 'gb-gloss': '#e8f4ff', 'gb-crack': '#e8f4ff',

    'cn-top': '#e8eef5', 'cn-shade': '#b7c4d3', 'cn-bot': '#163a66', 'cn-glow': '#3d7fcf', 'cn-seam-hi': '#d8f1ff', 'cn-seam': '#5fb6f5', 'cn-dot-top': '#0b1726', 'cn-dot-top-hi': '#5d7189', 'cn-dot-bot': '#e8eef5', 'cn-line': '#7d9cc0',
    'cno-top': '#ffffff', 'cno-shade': '#dcd8e6', 'cno-bot': '#4a189a', 'cno-glow': '#8c24fa', 'cno-seam-hi': '#c9f8ff', 'cno-seam': '#19e3ff', 'cno-dot-top': '#07050d', 'cno-dot-top-hi': '#6a6478', 'cno-dot-bot': '#f1ecff', 'cno-line': '#000',
    'tab-bg': '#8ec4f6', 'tab-fg': '#0b1726', mono: '"Courier New",Courier,"Liberation Mono",monospace',
  } },
  mono: { name: 'Today: House light (grays)', dark: false, v: {
    page: '#d9d9d9', fg: '#000', muted: '#454545', link: '#000', frame: '#4a4a4a', grid: '#8a8a8a', row1: '#f7f7f7', row2: '#ebebeb', row3: '#dedede',
    banner: 'repeating-linear-gradient(0deg,#d2d2d2 0 1px,transparent 1px 3px),linear-gradient(#ffffff,#cfcfcf)',
    sub: '#454545', 'nav-bg': 'linear-gradient(#5e5e5e,#3a3a3a)', 'nav-fg': '#fff',
    cap: 'repeating-linear-gradient(0deg,#1f1f1f 0 1px,transparent 1px 3px),linear-gradient(#6a6a6a,#474747 50%,#383838 51%,#2b2b2b)', 'cap-fg': '#fff', 'cap-sh': '#000',
    th: 'linear-gradient(#ffffff,#e2e2e2 50%,#d4d4d4 51%,#c6c6c6)', 'th-fg': '#000',
    gel: 'linear-gradient(#fcfcfc,#d8d8d8 48%,#b4b4b4 52%,#e6e6e6)', 'gel-fg': '#111', 'gel-edge': '#3a3a3a', 'gel-sh': '#fff', disc: 'radial-gradient(circle at 35% 30%,#707070,#1a1a1a 70%)',
    input: '#fff', 'input-edge': '#7a7a7a',
    'lo-1': '#111111', 'lo-2': '#555555', 'lo-hi': '#8a8a8a', 'lo-mid': '#3a3a3a', 'lo-lo': '#111111', 'lo-edge': '#ffffff', 'lo-drop': 'rgb(0 0 0/.35)', 'lo-swoosh': '#8a8a8a', 'lo-glow': '#ffffff',
    'gb-day': '#f2f2f2', 'gb-night': '#2a2a2a', 'gb-line': '#8a8a8a', 'gb-gloss': '#ffffff', 'gb-crack': '#111111',
    'tab-bg': '#111', 'tab-fg': '#fff', mono: '"Courier New",Courier,"Liberation Mono",monospace',
  } },
  monodark: { name: 'Today: House dark (grays)', dark: true, v: {} },
};
PAL.pale.v = { ...PAL.sky.v,
  banner: 'repeating-linear-gradient(0deg,rgb(120 160 210/.16) 0 1px,transparent 1px 3px),radial-gradient(130% 190% at 0 0,#ffffff,#e3effb 50%,#c4dbf3)',
  sub: '#2d4a70',
  'lo-1': '#123e7a', 'lo-2': '#3a7cc8', 'lo-hi': '#5a9be0', 'lo-mid': '#2059a3', 'lo-lo': '#0b2a55', 'lo-edge': '#ffffff', 'lo-drop': 'rgb(20 50 100/.4)', 'lo-swoosh': '#7fb3ea', 'lo-glow': '#ffffff',
  'gb-day': '#cfe8ff', 'gb-night': '#163a6b', 'gb-line': '#6f9fd3', 'gb-gloss': '#ffffff', 'gb-crack': '#0b2a55', 'lo-edge-globe': '#123e7a',
};
PAL.monodark.v = { ...PAL.mono.v,
  page: '#141414', fg: '#e8e8e8', muted: '#b0b0b0', link: '#fff', frame: '#000', grid: '#4a4a4a', row1: '#262626', row2: '#1f1f1f', row3: '#2e2e2e',
  banner: 'repeating-linear-gradient(0deg,#3c3c3c 0 1px,transparent 1px 3px),linear-gradient(#323232,#121212)', sub: '#b0b0b0',
  th: 'linear-gradient(#3e3e3e,#333 50%,#2a2a2a 51%,#232323)', 'th-fg': '#e8e8e8',
  gel: 'linear-gradient(#7a7a7a,#555 48%,#3a3a3a 52%,#505050)', 'gel-fg': '#fff', 'gel-edge': '#000', 'gel-sh': '#000', input: '#0e0e0e', 'input-edge': '#555',
  'lo-1': '#f2f2f2', 'lo-2': '#b5b5b5', 'lo-hi': '#ffffff', 'lo-mid': '#d6d6d6', 'lo-lo': '#8f8f8f', 'lo-edge': '#000000', 'lo-drop': 'rgb(0 0 0/.7)', 'lo-swoosh': '#777',
  'gb-day': '#e6e6e6', 'gb-night': '#111', 'gb-gloss': '#fff', 'gb-crack': '#fff', 'tab-bg': '#e6e6e6', 'tab-fg': '#111',
};
const vars = (k) => Object.entries(PAL[k].v).map(([n, x]) => `--${n}:${x.replace(/"/g, "'")}`).join(';');

const css = `
${FONTS}
*{box-sizing:border-box}
body{margin:0;background:#0d0f13;color:#d8dde5;font:13px/1.5 Verdana,Geneva,"DejaVu Sans",sans-serif;padding:24px 16px 80px}
.wrap{max-width:1380px;margin:0 auto}
h1{font:bold 22px/1.2 Verdana,"DejaVu Sans",sans-serif;margin:0 0 8px;color:#fff}
h2{font:bold 17px Verdana,"DejaVu Sans",sans-serif;margin:44px 0 6px;color:#fff}
p.lead{max-width:88ch;color:#aab3c0;margin:0 0 10px}
.cols{display:grid;grid-template-columns:240px repeat(3,1fr);gap:10px;align-items:stretch;margin-top:14px}
.colh{font:10px Verdana,"DejaVu Sans",sans-serif;text-transform:uppercase;letter-spacing:.12em;color:#8a94a3;align-self:end}
.row{display:contents}
.row .about{padding:6px 10px 6px 0;border-top:1px solid #2a2f37}
.row .about b{display:block;color:#fff;font-size:13px;margin-bottom:3px}
.row .about span{color:#9aa4b2;font-size:11px;line-height:1.45}
.row.ref .about b{color:#f0c674}
.cell{border-top:1px solid #2a2f37;padding-top:8px}

/* The masthead, as the board draws it. */
.bd{color:var(--fg);background:var(--page);font-size:12px}
.mast{position:relative;height:92px;background:var(--banner);border:1px solid var(--frame);border-bottom:0;overflow:hidden;display:flex;align-items:center;padding:0 16px}
.mast .sub{position:absolute;left:16px;bottom:5px;font-size:10px;color:var(--sub)}
.mast.has-tag .sub{display:none}
.strip{height:22px;background:var(--nav-bg);border:1px solid var(--frame);display:flex;gap:14px;align-items:center;padding:0 12px;font-size:10.5px}
.strip a{color:var(--nav-fg);text-decoration:underline}
.logo{position:relative;display:inline-flex;align-items:center;white-space:nowrap;text-decoration:none;line-height:1;margin-top:-6px}
.logo .w{display:inline-block}

/* today */
.lg-today .w+.w{margin-left:.6em}
.lg-today{font:bold 31px/1 var(--mono);letter-spacing:.09em;text-transform:uppercase;color:var(--lo-1);text-shadow:1px 1px 0 var(--lo-edge),2px 2px 0 var(--lo-drop)}
/* vetoed */
.lg-vetoed{font:italic bold 30px/1 Verdana,"DejaVu Sans",sans-serif;letter-spacing:.09em;text-transform:uppercase;color:var(--lo-1)}
.lg-vetoed .w+.w{color:var(--lo-2);font-weight:normal;margin-left:.3em}
/* A. prototype */
.lg-proto{font:italic 700 36px/1 "PT Sans",sans-serif;letter-spacing:-.015em;padding:6px 12px 2px 6px}
.lg-proto .w{background:linear-gradient(var(--lo-hi),var(--lo-mid) 52%,var(--lo-lo) 54%,var(--lo-1));-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(1px 0 0 var(--lo-edge)) drop-shadow(-1px 0 0 var(--lo-edge)) drop-shadow(0 1px 0 var(--lo-edge)) drop-shadow(0 -1px 0 var(--lo-edge)) drop-shadow(1px 2px 1.5px var(--lo-drop));padding:0 .06em}
.lg-proto .w+.w{margin-left:.18em;font-weight:400;font-style:italic}
.lg-proto .swoosh{position:absolute;left:-8px;top:-16px;width:calc(100% + 18px);height:40px;filter:drop-shadow(0 1px 0 var(--lo-edge))}
/* B. gel */
.lg-gel{font:400 33px/1 "Archivo Black",sans-serif;text-transform:uppercase;letter-spacing:.01em}
.lg-gel .w{background:linear-gradient(var(--lo-hi) 0%,var(--lo-mid) 48%,var(--lo-lo) 52%,var(--lo-mid) 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(1px 0 0 var(--lo-edge)) drop-shadow(-1px 0 0 var(--lo-edge)) drop-shadow(0 1px 0 var(--lo-edge)) drop-shadow(0 -1px 0 var(--lo-edge)) drop-shadow(2px 3px 2px var(--lo-drop));padding:2px .04em}
.lg-gel .w+.w{margin-left:.3em}
/* C. globe */
.lg-globe{gap:10px}
.lg-globe .globe{width:50px;height:50px;flex:none;filter:drop-shadow(1px 2px 1.5px var(--lo-drop))}
.mast[data-p="pale"] .lg-globe .globe circle:last-child{stroke:var(--lo-edge-globe)!important}
.lg-globe .stack{display:flex;flex-direction:column;gap:5px}
.lg-globe .nm{font:700 31px/1 "PT Sans",sans-serif;letter-spacing:-.01em;color:var(--lo-1);text-shadow:0 1px 0 var(--lo-edge),1px 2px 2px var(--lo-drop)}
.mast[data-p="sky"] .lg-globe .nm,.mast[data-p="slate"] .lg-globe .nm,.mast[data-p="monodark"] .lg-globe .nm{text-shadow:0 -1px 0 var(--lo-edge),0 1px 0 var(--lo-edge),1px 2px 2px var(--lo-drop)}
.lg-globe .nm .w+.w{margin-left:.22em;font-weight:400;color:var(--lo-2)}
.lg-globe .tg{font:bold 9px/1 Verdana,"DejaVu Sans",sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--sub);padding-left:2px}
.lg-globe+.sub{display:none}
/* D. plate */
.lg-plate .stack{display:inline-flex;flex-direction:column;align-items:stretch}
.lg-plate .big{font:400 36px/.9 "Russo One",sans-serif;text-transform:uppercase;letter-spacing:.02em;color:var(--lo-1);
  text-shadow:0 0 6px var(--lo-glow),1px 1px 0 var(--lo-edge),-1px -1px 0 var(--lo-edge),1px -1px 0 var(--lo-edge),-1px 1px 0 var(--lo-edge),2px 3px 2px var(--lo-drop)}
.lg-plate .wide i{font-style:normal}
.lg-plate .wide{font:400 12.5px/1 Michroma,sans-serif;text-transform:uppercase;color:var(--lo-2);margin-top:6px;display:flex;justify-content:space-between;padding:0 .15em;font-style:normal;text-shadow:0 1px 0 var(--lo-edge),1px 2px 2px var(--lo-drop)}
.mast:has(.lg-plate) .sub{display:none}
/* E. extended */
.lg-ext{font:400 22px/1 Michroma,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:var(--lo-1);gap:0;
  text-shadow:0 1px 0 var(--lo-edge),0 -1px 0 var(--lo-edge),1px 2px 2px var(--lo-drop)}
.lg-ext .bar{display:inline-block;width:30px;height:10px;margin:0 12px;border-radius:4px;background:linear-gradient(var(--lo-hi),var(--lo-mid) 48%,var(--lo-lo) 52%,var(--lo-mid));border:1px solid var(--lo-edge);box-shadow:1px 2px 2px var(--lo-drop)}
.lg-ext .w+.bar+.w{color:var(--lo-2)}
.lg-ext .tab{position:absolute;right:0;top:100%;margin-top:4px;font:400 8px/1 Silkscreen,"Courier New",monospace;letter-spacing:.14em;color:var(--tab-fg);background:var(--tab-bg);padding:3px 5px 2px;text-shadow:none;border-radius:2px}
/* F. wet floor */
.lg-wet{font:italic 800 34px/1 "Exo 2",sans-serif;letter-spacing:-.01em;margin-top:-20px;
  -webkit-box-reflect:below -4px linear-gradient(transparent 52%,rgb(255 255 255/.32))}
.lg-wet .w{color:var(--lo-1);-webkit-text-stroke:3px var(--lo-edge);paint-order:stroke fill;text-shadow:2px 2px 2px var(--lo-drop)}
.lg-wet .w+.w{color:var(--lo-2);margin-left:.2em}
.mast:has(.lg-wet) .sub{display:none}

/* The board, for the full page. */
.page{padding:14px 18px 26px;background:var(--page)}
.page .mast{height:96px}
.search{position:absolute;right:16px;top:14px;display:flex;flex-direction:column;align-items:flex-end;gap:6px;font-size:11px;color:var(--sub)}
.search div{display:flex;gap:6px;align-items:center}
.search input{width:200px;height:22px;border:1px solid var(--input-edge);background:var(--input);color:var(--fg);font:11px Verdana,"DejaVu Sans",sans-serif;padding:0 5px;box-shadow:inset 1px 1px 2px rgb(0 0 0/.2)}
.page .strip{height:auto;padding:7px 12px;font-size:12px;gap:18px}
.crumb{margin:16px 0 12px;font-size:12px}.crumb u,.bd a.l{color:var(--link)}
.ttl{font:bold 19px/1.2 var(--mono);margin:18px 0 4px}.desc{margin:0 0 12px;color:var(--muted)}
.btn{font:bold 11.5px Verdana,"DejaVu Sans",sans-serif;letter-spacing:.05em;display:inline-flex;align-items:center;gap:7px;border-radius:999px;border:1px solid var(--gel-edge);background:var(--gel);color:var(--gel-fg);
  padding:3px 14px 3px 3px;text-shadow:0 1px 0 var(--gel-sh);box-shadow:inset 0 1px 0 rgb(255 255 255/.55),inset 0 -1px 0 rgb(0 0 0/.25),1px 2px 3px rgb(0 0 0/.35)}
.btn i{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;background:var(--disc);border:1px solid #000;color:#fff}.btn i svg{width:11px;height:11px}
.tbl{margin-top:12px;border:1px solid var(--frame);border-radius:10px 10px 0 0;overflow:hidden;background:var(--grid)}
.cap{padding:7px 12px;color:var(--cap-fg);font:bold 12px var(--mono);letter-spacing:.04em;background:var(--cap);text-shadow:0 1px 0 var(--cap-sh);box-shadow:inset 0 1px 0 rgb(255 255 255/.35)}
.th,.tr{display:grid;grid-template-columns:48px 1fr 90px 90px 150px;gap:1px}
.th>span{background:var(--th);color:var(--th-fg);font:bold 11.5px var(--mono);padding:5px 8px}
.tr{margin-top:1px}.tr>span{padding:8px;background:var(--row1)}.tr.r1>span{background:var(--row2)}
.tr .n,.th .n{text-align:center}.tr .ic{display:grid;place-items:center}.tt{font-weight:bold;font-size:13.5px;color:var(--link);text-decoration:underline}
.tr small{display:block;color:var(--muted);font-size:11px;margin-top:4px}.tr small u{color:var(--link)}
.legend{margin-top:12px;border:1px solid var(--frame);border-radius:9px;background:var(--row3);padding:8px 12px;font-size:11px;display:flex;gap:22px}
.orbs{display:flex;gap:6px;margin-top:16px;justify-content:center}.orbs b{width:22px;height:22px;border-radius:50%;border:1px solid #000;box-shadow:inset -3px -4px 6px rgb(0 0 0/.35),inset 3px 3px 4px rgb(255 255 255/.5)}
.pick{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.pick button{font:11px Verdana,"DejaVu Sans",sans-serif;background:#1b1f26;color:#cfd6df;border:1px solid #39404b;border-radius:3px;padding:4px 9px;cursor:pointer}
.pick button[aria-pressed="true"]{background:#2f6bbd;color:#fff;border-color:#8ec4f6}
.pick .lab{font:10px Verdana,"DejaVu Sans",sans-serif;text-transform:uppercase;letter-spacing:.12em;color:#8a94a3;align-self:center;width:70px}
ul.notes{color:#aab3c0;max-width:96ch;padding-left:18px}ul.notes li{margin:4px 0}ul.notes b{color:#fff}
`;

const SILK = `@font-face{font-family:Silkscreen;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(here, '../../../instances/divided-world/ui/fonts/Silkscreen-Regular.woff2')).toString('base64')}) format("woff2")}`;

const logo = (k) => {
  const c = COIN.find((x) => x[0] === k && x[3]);
  const l = c ?? LOGOS.find((x) => x[0] === k);
  return `<a class="logo lg-${c ? c[4] : k}">${l[3]}</a>`;
};
const mast = (p, k, extra = '') => `<div class="bd" style="${vars(p)}"><div class="mast" data-p="${p}">${logo(k)}<span class="sub">dw.gripe</span>${extra}</div>
<div class="strip"><a>Index</a><a>General</a><a>Video Games</a><a>Help</a></div></div>`;

const COLS = ['sky', 'pale', 'slate'];
const grid = `<div class="cols"><span></span>${COLS.map((p) => `<span class="colh">${PAL[p].name}</span>`).join('')}
${LOGOS.map(([k, name, note]) => `<div class="row ${k === 'today' || k === 'vetoed' ? 'ref' : ''}"><div class="about"><b>${name}</b><span>${note}</span></div>${COLS.map((p) => `<div class="cell">${mast(p, k)}</div>`).join('')}</div>`).join('\n')}</div>`;

const glyph = `<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const folder = `<svg width="22" height="18" viewBox="0 0 22 18"><path d="M1.5 4.5h7l2 2h10v10h-19z" style="fill:var(--row3);stroke:var(--fg)" stroke-width="1.4"/><path d="M1.5 8.5h19v8h-19z" style="fill:var(--row1);stroke:var(--fg)" stroke-width="1.4"/></svg>`;
const threads = [['Rate my avatar', 'Mrs. Hooligan', 0, 0], ['The long one', 'Spritey', 169, 0], ['Who keeps reacting with a thumbs up?', 'Spritey', 3, 3]];
const fullBoard = (p, k) => `<div class="bd page" id="full" style="${vars(p)}">
<div class="mast" data-p="${p}">${logo(k)}<span class="sub">dw.gripe</span><div class="search"><span>localhost:4591</span><div><input value="Search" aria-label="Search"><span class="btn"><i>${glyph}</i>Search</span></div></div></div>
<div class="strip"><a>Index</a><a>General</a><a>Video Games</a><a>Movies &amp; TV</a><a>Arts &amp; Crafts</a><a>Help</a><a>Pointless Post Palace</a><a>Staff Announcements</a></div>
<p class="crumb"><u>Index</u> &rsaquo; General</p>
<h3 class="ttl">General</h3><p class="desc">Anything and everything. The staff are watching.</p>
<span class="btn"><i>${glyph}</i>Start a thread</span>
<div class="tbl"><div class="cap">General</div><div class="th"><span></span><span>Thread</span><span class="n">Replies</span><span class="n">Views</span><span>Last post</span></div>
${threads.map(([t, who, n, v], i) => `<div class="tr r${i % 2}"><span class="ic">${folder}</span><span><a class="tt">${t}</a><small><u>${who}</u> &middot; <u>first unread</u></small></span><span class="n">${n}</span><span class="n">${v}</span><span><small style="margin:0"><u>Mrs. Hooligan</u><br><u>Oct 5, 2026</u></small></span></div>`).join('')}</div>
<div class="legend"><span>${folder} New posts</span><span>${folder} No new posts</span></div>
<div class="orbs"><b style="background:#9b59b6"></b><b style="background:#3498db"></b><b style="background:#2ecc71"></b><b style="background:#f1c40f"></b><b style="background:#e67e22"></b><b style="background:#e74c3c"></b></div>
</div>`;

const PICK_P = ['sky', 'pale', 'slate', 'mono', 'monodark'];
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>House: the logo, and a sky palette</title><style>${SILK}${css}</style></head><body><div class="wrap">
<h1>House: the logo again, and a sky palette</h1>
<p class="lead">Six ways to letter the House masthead, each on three palettes, under today's Courier and the build that was vetoed. The palettes take the period's sky blue for light mode, as the IPB, phpBB and vBulletin defaults did, and cool slate grays with a sky accent for dark. The game's pieces (orbs, pips, the HUD) keep their own colors on every palette. Every mark here is CSS and inline SVG with OFL faces, so it draws the same on every machine.</p>
<h2>1. Six logos, three palettes</h2>
${grid}
<h2>2. The whole board</h2>
<p class="lead">Pick a logo and a palette. The two "Today" palettes are House as main draws it, to compare.</p>
<div class="pick" id="pl"><span class="lab">Logo</span>${LOGOS.map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === 'globe'}">${n}</button>`).join('')}</div>
<div class="pick" id="pp"><span class="lab">Palette</span>${PICK_P.map((p) => `<button data-p="${p}" aria-pressed="${p === 'sky'}">${PAL[p].name}</button>`).join('')}</div>
<div id="host">${fullBoard('sky', 'globe')}</div>
<h2>3. What this board is saying</h2>
<ul class="notes">
<li><b>Why the build looked like a card brand.</b> A bold italic sans, set wide, in one flat color on a plain band is the card-network recipe. The Factory sketch's wordmark escaped it through depth (a gloss-gradient fill, an edge, the swoosh), and the build kept only the italic. The engine's logo tokens today give a flat color, a shadow and an outline; they cannot draw a gradient fill, an emblem or a swoosh, which is why A to F cannot be built from tokens alone.</li>
<li><b>Prototype and build drifted because the face did.</b> The sketch named Trebuchet MS, which many phones and Linux machines lack, and the build fell back to Verdana. Two ways to stop that: bundle an OFL face for the logo (as Blue Steel, Midnight and Fan Site do), or let a theme give the logo as an inline SVG drawn from that face, which draws the mark identically everywhere, as a 2003 logo image did, while the name stays real text for assistive tech.</li>
<li><b>Sky in light mode.</b> Two shapes: the blue masthead (white lettering, the shape most period defaults had) and the pale masthead (navy lettering on near-white, the lighter-handed option). Both keep the gel pills, now sky gel, and the pinstripes.</li>
<li><b>Dark mode.</b> Cool slate grays, blue-shifted a few degrees, with the sky kept as an accent in links, the second word of the logo and the glyph discs. It reads as the same skin at night without turning the whole board blue.</li>
<li><b>What changes on record.</b> House is black, white and grays by a recorded decision (the board-look design, and decision 2 of the period-themes design: "House stays black, white and grays"). Taking the sky reverses that, and the glass's violet vignette, laid over the board's gutters, should be looked at against a blue page before it is settled.</li>
</ul>
<template id="boards">${PICK_P.map((p) => LOGOS.map(([k]) => `<template data-key="${p}:${k}">${fullBoard(p, k)}</template>`).join('')).join('')}</template>
<script>
let p='sky',k='globe';const host=document.getElementById('host');const t=document.getElementById('boards').content;
function draw(){host.innerHTML=t.querySelector('[data-key="'+p+':'+k+'"]').innerHTML;
document.querySelectorAll('#pl button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));
document.querySelectorAll('#pp button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===p));}
document.getElementById('pl').onclick=e=>{if(e.target.dataset.k){k=e.target.dataset.k;draw();}};
document.getElementById('pp').onclick=e=>{if(e.target.dataset.p){p=e.target.dataset.p;draw();}};
</script>
</div></body></html>`;

fs.writeFileSync(path.join(here, 'house-logo.html'), html);
console.log('wrote', path.join(here, 'house-logo.html'), (html.length / 1024).toFixed(0) + 'KB');

/* Round two: the coin. Two palettes, the owner's picks: the blue masthead and cool slate. */
const C_COLS = ['sky', 'slate'];
const sizes = (p) => `<div class="bd sizes" style="${vars(p)}">${[16, 32, 64].map((n) => `<span style="width:${n}px;height:${n}px">${coin()}</span>`).join('')}<span class="gap"></span>${[16, 32, 64].map((n) => `<span style="width:${n}px;height:${n}px">${coin({ own: true })}</span>`).join('')}</div>`;
const coinGrid = `<div class="cols c2"><span></span>${C_COLS.map((p) => `<span class="colh">${PAL[p].name}</span>`).join('')}
${COIN.map(([k, name, note]) => `<div class="row ${k === 'globe' || k === 'ext' ? 'ref' : ''}"><div class="about"><b>${name}</b><span>${note}</span></div>${C_COLS.map((p) => `<div class="cell">${mast(p, k)}</div>`).join('')}</div>`).join('\n')}</div>`;
const coinHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>House: the coin in the masthead</title><style>${SILK}${css}
.cols.c2{grid-template-columns:260px repeat(2,1fr)}.c2 .mast{height:96px}
.lg-globe .coin{width:54px;height:54px}
.sizes{display:flex;align-items:end;gap:14px;padding:14px 16px;background:var(--banner);border:1px solid var(--frame)}.sizes span{display:block}.sizes svg{width:100%;height:100%;display:block}.sizes .gap{width:30px}
</style></head><body><div class="wrap">
<h1>House: the coin in the masthead</h1>
<p class="lead">Logo C with its globe swapped for the coin the favicon and the card back carry, drawn in the globe's style: flat fills, a gloss, a dark edge and a drop. Three ways to color it, on the blue masthead and on cool slate, between round one's globe and E.</p>
<h2>1. Three coins, two palettes</h2>
${coinGrid}
<h2>2. Small</h2>
<p class="lead">C1 and then C2 at 16, 32 and 64px on each masthead, to see what survives at a tab's size (the favicon itself stays the owner's sprite).</p>
${C_COLS.map((p) => sizes(p)).join('<div style="height:8px"></div>')}
<h2>3. The whole board</h2>
<div class="pick" id="pl"><span class="lab">Logo</span>${COIN.map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === 'coin-sky'}">${n.split('. ')[0]}</button>`).join('')}</div>
<div class="pick" id="pp"><span class="lab">Palette</span>${C_COLS.map((p) => `<button data-p="${p}" aria-pressed="${p === 'sky'}">${PAL[p].name}</button>`).join('')}</div>
<div id="host">${fullBoard('sky', 'coin-sky')}</div>
<template id="boards">${C_COLS.map((p) => COIN.map(([k]) => `<template data-key="${p}:${k}">${fullBoard(p, k)}</template>`).join('')).join('')}</template>
<script>
let p='sky',k='coin-sky';const host=document.getElementById('host');const t=document.getElementById('boards').content;
function draw(){host.innerHTML=t.querySelector('[data-key="'+p+':'+k+'"]').innerHTML;
document.querySelectorAll('#pl button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));
document.querySelectorAll('#pp button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===p));}
document.getElementById('pl').onclick=e=>{if(e.target.dataset.k){k=e.target.dataset.k;draw();}};
document.getElementById('pp').onclick=e=>{if(e.target.dataset.p){p=e.target.dataset.p;draw();}};
</script></div></body></html>`;
fs.writeFileSync(path.join(here, 'house-logo-coin.html'), coinHtml);
console.log('wrote', path.join(here, 'house-logo-coin.html'), (coinHtml.length / 1024).toFixed(0) + 'KB');
