/**
 * Draws the forum intro post's still pictures: the section headings, the dividers, the buttons, the rating and the two portraits.
 *
 *   node docs/research/2026-12-27-intro-post/draw.mjs [--only <name>[,<name>]]
 *
 * They are written to `instances/divided-world/ui/public/intro/`, which the site serves at https://dw.gripe/intro/. A forum shows an [img] at its own size,
 * so each is drawn at the size it is read at: 640 wide for a heading. Each is drawn at twice that and brought down, so its slants are smooth. Each
 * but the video's still has a transparent ground, and every word stands on a dark plate of its own, so a light forum and a dark one both hold them.
 *
 * The look is the Effects Deck's: two slanted slabs, Anton, the coin and its middle line (instances/divided-world/ui/deck/end.css and label.css).
 * It uses the Chromium the environment provides, and ImageMagick's `convert`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const UI = path.resolve('instances/divided-world/ui'), OUT = `${UI}/public/intro`;
const data = (file, type) => `data:${type};base64,${readFileSync(`${UI}/${file}`).toString('base64')}`;
const coin = data('icon/coin.svg', 'image/svg+xml');

const CSS = `
@font-face { font-family: Anton; src: url(${data('fonts/Anton-Regular.woff2', 'font/woff2')}); }
@font-face { font-family: Barlow; font-weight: 800; src: url(${data('fonts/BarlowCondensed-ExtraBold.woff2', 'font/woff2')}); }
${readFileSync(`${UI}/polaroid/polaroid.css`, 'utf8')}
* { box-sizing: border-box; margin: 0; }
body { background: transparent; --cyan: #19e3ff; --pale: #c9f8ff; --violet: #8c24fa; --ground: #07050d; }
#it { position: relative; overflow: hidden; }
.slab { position: absolute; transform: skewX(-10deg); }
.words { position: absolute; display: flex; align-items: center; font: 400 34px/1 Anton; color: #fff; text-transform: uppercase; white-space: nowrap; transform: skewX(-10deg); }

/* A heading: the coin's line runs across the post, and the title stands on it on two slabs. */
.head .line { position: absolute; left: 20px; right: 0; top: 33px; height: 8px; background: linear-gradient(var(--ground) 2px, var(--pale) 2px 4px, var(--cyan) 4px 6px, var(--ground) 6px); }
.head .plate { position: absolute; left: 14px; top: 6px; height: 56px; padding: 0 30px 0 74px; }
.head .plate .words { position: relative; height: 56px; }
.head .back { inset: -4px -7px 4px 7px; background: linear-gradient(100deg, var(--cyan), #6a3cff 55%, var(--violet)); }
.head .front { inset: 0; background: linear-gradient(100deg, #1d2b58, #130d2c 34%, #1a0a38); }
.head img { position: absolute; left: 0; top: 0; width: 68px; height: 68px; }

.rule .line { position: absolute; inset-inline: 0; top: 18px; height: 8px; background: linear-gradient(var(--ground) 2px, var(--pale) 2px 4px, var(--cyan) 4px 6px, var(--ground) 6px); -webkit-mask: linear-gradient(90deg, transparent, #000 25% 75%, transparent); }
.rule img { position: absolute; left: 298px; top: 0; width: 44px; height: 44px; }

.button .back { inset: 3px 6px 9px 12px; background: var(--back); }
.button .front { inset: 9px 12px 3px 6px; background: var(--front); }
.button .words { inset: 9px 12px 3px 6px; justify-content: center; gap: 12px; color: var(--ink); font-size: var(--size); }
.button svg { height: .74em; fill: currentColor; }

.video > img { position: absolute; inset: 0; width: 640px; height: 360px; }
.play { position: absolute; left: 246px; top: 126px; width: 148px; height: 108px; }
.play .back { inset: -5px -10px 5px 10px; background: var(--cyan); }
.play .front { inset: 0; background: var(--ground); }
.play svg { position: absolute; left: 52px; top: 27px; height: 54px; fill: #fff; }

/* A games rating's label, as a joke: the layout is the one everybody knows, and the letter, the words and the rater are the post's own. */
.rating { background: #17131a; color: #fff; font: 800 34px/1 Barlow; text-transform: uppercase; }
.rating::before { content: ''; position: absolute; inset: 3px; border: 2px solid #fff; }
.rating > * { position: absolute; }
.rating .top { top: 8px; font-size: 36px; letter-spacing: -.3px; }
.rating .low { bottom: 11px; font-size: 21px; letter-spacing: .1px; }
.rating .left { left: 14px; }
/* The name starts where the words under it do, so the two read as one sentence. */
.rating .name { left: 168px; }
.rating .right { right: 14px; }
.rating .lower { text-transform: none; }
.rating .letter { left: 14px; top: 44px; width: 134px; height: 138px; background: #fff; }
.rating .letter svg { position: absolute; left: 9px; top: 10px; width: 116px; height: 118px; fill: #17131a; }
.rating .says { left: 155px; right: 14px; top: 44px; height: 138px; padding: 9px 13px; background: #fff; color: #17131a; font-size: 29px; line-height: 1.02; text-transform: none; }

/* FanGaME's picture in a frame of its own: courses of brick with a bolt at each corner and his name on a ribbon, drawn here pixel by pixel. It is over the picture, whose corners are under the plates. */
.frame canvas { position: absolute; z-index: 1; inset: 0; image-rendering: pixelated; }
.frame img { position: absolute; left: 32px; top: 32px; width: 256px; height: 256px; }
`;

const head = (text) => ({ w: 640, h: 70, html: `<div class="line"></div><div class="plate"><div class="slab back"></div><div class="slab front"></div><div class="words">${text}</div></div><img src="${coin}">`, cls: 'head' });
const PLAY = '<svg viewBox="0 0 20 24"><path d="M1 1 L20 12 L1 23 Z"/></svg>';
const button = (text, w, h, size, tone) => ({
  w, h, size, cls: 'button', html: `<div class="slab back"></div><div class="slab front"></div><div class="words">${text}</div>`,
  vars: tone === 'main' ? { '--back': '#07050d', '--front': '#19e3ff', '--ink': '#07050d' }
    : { '--back': 'linear-gradient(100deg, #19e3ff, #6a3cff 55%, #8c24fa)', '--front': 'linear-gradient(100deg, #1d2b58, #130d2c 34%, #1a0a38)', '--ink': '#fff' },
});
const DRAW_FRAME = () => {
  const c = document.querySelector('canvas'), g = c.getContext('2d'), N = 80, B = 8;
  c.width = N; c.height = N + 4;
  const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  px(0, 0, N, N, '#1a0a0a');
  /* Bricks 8 by 4 with a one-pixel joint, every other course set half a brick along. */
  for (let row = 0; row * 4 < N; row++) for (let col = -1; col * 8 < N; col++) {
    const x = col * 8 + (row % 2) * 4 + 1, y = row * 4 + 1;
    px(x, y, 7, 3, '#b4441c'); px(x, y, 7, 1, '#f08a4b'); px(x + 6, y + 1, 1, 2, '#7a2410');
  }
  px(0, 0, N, 1, '#1a0a0a'); px(0, N - 1, N, 1, '#1a0a0a'); px(0, 0, 1, N, '#1a0a0a'); px(N - 1, 0, 1, N, '#1a0a0a');
  /* A gold lip round the picture. */
  px(B - 2, B - 2, N - 2 * B + 4, N - 2 * B + 4, '#1a0a0a');
  px(B - 1, B - 1, N - 2 * B + 2, N - 2 * B + 2, '#ffd23f');
  px(B, N - B, N - 2 * B + 1, 1, '#b07a10'); px(N - B, B, 1, N - 2 * B + 1, '#b07a10');
  g.clearRect(B, B, N - 2 * B, N - 2 * B);
  /* A bolted gold plate at each corner. */
  for (const [x, y] of [[0, 0], [N - 10, 0], [0, N - 10], [N - 10, N - 10]]) {
    px(x, y, 10, 10, '#1a0a0a'); px(x + 1, y + 1, 8, 8, '#ffd23f'); px(x + 1, y + 1, 8, 1, '#fff3b0'); px(x + 1, y + 1, 1, 8, '#fff3b0');
    px(x + 1, y + 8, 8, 1, '#b07a10'); px(x + 8, y + 1, 1, 8, '#b07a10');
    px(x + 3, y + 3, 4, 4, '#1a0a0a'); px(x + 4, y + 4, 2, 2, '#fff3b0');
  }
  /* His name on a ribbon over the bottom edge: a swallowtail behind it at each side, folded under, and the letters pixel by pixel so their capitals stay his. */
  const INK = '#0b1030', L = 19, R = N - L, TOP = 67, H = 13;
  for (const side of [0, 1]) {
    const at = (x, y, w, h, color) => px(side ? N - x - w : x, y, w, h, color);
    for (let y = 0; y < H; y++) {
      const bite = Math.max(0, 4 - Math.abs(y - 6)), edge = y === 0 || y === H - 1;
      at(11 + bite, TOP + 4 + y, L + 5 - 11 - bite, 1, edge ? INK : '#1c3aa8'); at(11 + bite, TOP + 4 + y, bite && !edge ? 2 : 1, 1, INK);
    }
    at(L, TOP + H, 5, 3, INK);
    for (let y = 0; y < 3; y++) at(L + 1 + y, TOP + H + y, 4 - y, 1, '#0f1f66');
  }
  px(L, TOP, R - L, H, INK); px(L + 1, TOP + 1, R - L - 2, H - 2, '#2f5bea'); px(L + 1, TOP + 1, R - L - 2, 1, '#8fb4ff'); px(L + 1, TOP + H - 2, R - L - 2, 1, '#1c3aa8');
  const LETTERS = {
    F: ['####', '#...', '#...', '###.', '#...', '#...', '#...'], a: ['....', '....', '.##.', '...#', '.###', '#..#', '.###'], n: ['....', '....', '###.', '#..#', '#..#', '#..#', '#..#'],
    G: ['.###', '#...', '#...', '#.##', '#..#', '#..#', '.###'], M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'], E: ['####', '#...', '#...', '###.', '#...', '#...', '####'],
  };
  const name = [...'FanGaME'].map((l) => LETTERS[l]), wide = name.reduce((w, l) => w + l[0].length + 1, -1);
  for (const [dx, dy, color] of [[1, 1, INK], [0, 0, '#ffffff']]) {
    let x = Math.round((N - wide) / 2) + dx;
    for (const l of name) { l.forEach((row, y) => [...row].forEach((dot, i) => { if (dot === '#') px(x + i, TOP + 3 + y + dy, 1, 1, color); })); x += l[0].length + 1; }
  }
};

const ART = {
  'heading-introduction': head('Introduction'),
  'heading-gameplay': head('Gameplay'),
  'heading-aura': head('Aura, Reactions &amp; Classes'),
  'heading-cards': head('Cards'),
  'heading-staff': head('The Staff'),
  'heading-addendum': head('Addendum'),
  'heading-links': head('Other Links'),
  divider: { w: 640, h: 44, cls: 'rule', html: `<div class="line"></div><img src="${coin}">` },
  'button-join': button('Join now', 260, 68, '34px', 'main'),
  'button-watch': button(`${PLAY}Watch the video`, 330, 68, '34px', 'dark'),
  'button-guide': button('Strategy Guide', 212, 50, '22px', 'dark'),
  'button-cards': button('Card Guide', 172, 50, '22px', 'dark'),
  'button-deck': button(`${PLAY}Effects Deck`, 212, 50, '22px', 'dark'),
  'button-github': button('GitHub', 140, 50, '22px', 'dark'),
  'gabe-island': {
    w: 360, h: 412, cls: 'photo',
    html: `<div style="position:absolute;left:24px;top:22px;width:310px"><div class="dw-polaroid"><div class="dw-polaroid-lift"></div><div class="dw-polaroid-paper"><div class="dw-polaroid-face"></div><div class="dw-polaroid-window"><img style="display:block;width:100%;height:100%" src="${data('polaroid/gabe-beach@3x.png', 'image/png')}"></div></div><span class="dw-polaroid-pin"></span></div></div>`,
  },
  rating: {
    w: 416, h: 220, cls: 'rating',
    html: `<b class="top name">Mario</b><b class="top right">18+</b><div class="letter"><svg viewBox="0 0 116 118"><path transform="rotate(-13 58 59)" d="M8 12 H42 L58 62 L74 12 H108 V106 H79 V52 L65 100 H51 L37 52 V106 H8 Z"/></svg></div>
      <div class="says"><span>would be disappointed if you played this under 18</span></div><b class="low left"><span class="lower">FanGaME</span> content rating</b><b class="low right lower">dw.gripe</b>`,
  },
  fangame: { w: 320, h: 336, cls: 'frame', html: `<canvas style="width:320px;height:336px"></canvas><img src="${data('avatars/fangame-square.webp', 'image/webp')}">`, draw: DRAW_FRAME },
  /* The video's still: a frame of the teaser the owner chose, with a play button at its middle, where a video has one. */
  video: {
    w: 640, h: 360, cls: 'video',
    html: `<img src="data:image/jpeg;base64,${readFileSync(new URL('./teaser-frame.jpg', import.meta.url)).toString('base64')}"><div class="play"><div class="slab back"></div><div class="slab front"></div>${PLAY}</div>`,
  },
};

const at = process.argv.indexOf('--only'), names = at < 0 ? Object.keys(ART) : process.argv[at + 1].split(',');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 800, height: 600 } });
for (const name of names) {
  const a = ART[name];
  if (!a) throw new Error(`there is no picture "${name}": they are ${Object.keys(ART).join(', ')}`);
  const vars = Object.entries(a.vars ?? {}).map(([k, v]) => `${k}:${v}`).join(';');
  await page.setContent(`<style>${CSS}</style><div id="it" class="${a.cls}" style="width:${a.w}px;height:${a.h}px;${vars};--size:${a.size ?? '34px'}">${a.html}</div>`);
  if (a.draw) await page.evaluate(a.draw);
  await page.evaluate(() => Promise.all([document.fonts.load('34px Anton'), document.fonts.load('800 34px Barlow'), ...[...document.images].map((i) => i.decode())]));
  const big = `${OUT}/${name}@2x.png`, fits = await page.evaluate(() => { const r = document.querySelector('#it').getBoundingClientRect(), w = document.querySelector('.words'); if (!w) return true; const g = document.createRange(); g.selectNodeContents(w); const t = g.getBoundingClientRect(); return t.left >= r.left + 10 && t.right <= r.right - 10; });
  if (!fits) throw new Error(`${name}: its words do not fit it`);
  await page.locator('#it').screenshot({ path: big, omitBackground: true });
  execFileSync('convert', [big, '-filter', 'Lanczos', '-resize', '50%', '-strip', '-define', 'png:compression-level=9', `${OUT}/${name}.png`]);
  rmSync(big);
}
await browser.close();
console.log(`${names.length} pictures in ${path.relative('.', OUT)}`);
