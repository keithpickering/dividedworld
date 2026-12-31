/*
 * Draws the sheet of every alert icon, today beside proposed, inside the real glass (the Alerts story, so its tokens, fonts and styles are the ones a player gets).
 *
 *   npx storybook dev -p 6006 --ci --no-open
 *   NODE_PATH=$(npm root -g) node docs/research/2026-12-30-alert-icons/sheet.cjs <unpacked @phosphor-icons/core 2.1.1> <out.png>
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [, , PHOSPHOR, OUT] = process.argv;
const ROOT = path.resolve(__dirname, '../../..');

const line = (w, name) => { const f = `${PHOSPHOR}/assets/${w}/${name}${w === 'regular' ? '' : `-${w}`}.svg`; return fs.readFileSync(f, 'utf8').match(/ d="([^"]+)"/)[1]; };
const ph = (name, w = 'bold') => `<path d="${line(w, name)}" fill="currentColor" stroke="none"/>`;
const strokes = (d) => `<g fill="none" stroke="currentColor" stroke-width="24" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
const SLASH = strokes('<path d="M48 40 208 216"/>');
const STRAP = '<circle cx="128" cy="128" r="56"/><path d="M74 92H28a12 12 0 0 0-12 12v48a12 12 0 0 0 12 12H74M182 92h46a12 12 0 0 1 12 12v48a12 12 0 0 1-12 12H182"/>';
const OWN = {
  'trap-card': strokes('<rect x="52" y="28" width="152" height="200" rx="12"/>') + '<path fill="currentColor" stroke="none" d="M144 64 88 140H122L112 192 168 116H134Z"/>',
  'title-belt': strokes(STRAP) + '<path fill="currentColor" stroke="none" d="M128 96l9.5 20.5 22.5 2.7-16.6 15.3 4.4 22.2L128 145.7l-19.8 11 4.4-22.2L96 119.2l22.5-2.7Z"/>',
  'title-belt-slash': strokes(STRAP) + SLASH,
  'trophy-slash': ph('trophy') + SLASH,
};
const glyph = (name, w) => `<svg class="ico" viewBox="0 0 256 256">${OWN[name] ?? ph(name, w)}</svg>`;
const mark = (card, over) => { const svg = fs.readFileSync(`${ROOT}/instances/divided-world/ui/cards/${card}/mark.svg`).toString('base64'); return `<span class="ico tile"${over ? ' data-over' : ''}><img src="data:image/svg+xml;base64,${svg}"></span>`; };

/* Today's drawings, from AlertIcon.tsx as it stands. */
const src = fs.readFileSync(`${ROOT}/engine/ui/alerts/AlertIcon.tsx`, 'utf8');
const today = (kind) => {
  const m = src.match(new RegExp(`^  ${kind}: (.+),$`, 'm'))[1].replace(/^<>|<\/>$/g, '');
  return `<svg class="ico" viewBox="0 0 32 32" stroke="currentColor">${m.replace(/strokeWidth/g, 'stroke-width').replace(/strokeLinecap/g, 'stroke-linecap').replace(/strokeLinejoin/g, 'stroke-linejoin')}</svg>`;
};
const TODAY_INK = { cardOnYours: 'salty', trapStruck: 'salty', trapSprang: 'salty', ruling: 'salty', settlement: 'ready', gift: 'ready', tradeTaken: 'ready', tradeExpired: 'ready', tradeClosed: 'ready', hint: 'ready', update: 'pale', conduct: 'pale', seasonNews: 'pale' };

/* [what the row says, today's kind, proposed drawing, proposed ink] */
const ROWS = [
  ['People'],
  ['4 new posts in a thread you follow', 'followed', 'chats', 'neon'],
  ['Your post was quoted', 'quote', 'quotes', 'neon'],
  ['Gloomba replied to your post', 'quote', 'arrow-bend-up-left', 'neon'],
  ['You were mentioned', 'mention', 'at', 'neon'],
  ["Someone put words in your mouth", 'framed', 'user-sound', 'neon'],
  ['Cards and traps'],
  ["Feelin' Fab was played on your post", 'cardOnYours', { card: 'feelin-fab' }, 'neon'],
  ['Whoops! was played on your post', 'cardOnYours', { card: 'whoops' }, 'salty'],
  ['Heads Will Roll was played on your post', 'cardOnYours', { card: 'heads-will-roll' }, 'neon'],
  ['Glitter Bomb and 2 more were played', 'cardOnYours', 'cards-three', 'neon'],
  ['Someone drew on the wall on your post', 'cardOnYours', 'paint-brush', 'neon'],
  ['An admin ended your 4D Chess', 'cardEnded', { card: '4d-chess', over: true }, 'pale'],
  ['A face-down card struck your post', 'trapStruck', 'lightning', 'salty'],
  ['Your card got past a face-down card', 'trapStruck', 'arrow-arc-right', 'ready'],
  ['Your face-down card sprang', 'trapSprang', 'trap-card', 'ready'],
  ['Rulings'],
  ['You got 3 warn points', 'ruling', 'warning', 'salty'],
  ['You were banned until Nov 5', 'ruling', 'prohibit', 'salty'],
  ['Someone took the fall for your post', 'ruling', 'shield-check', 'ready'],
  ['Your report was judged', 'ruling', 'flag', 'neon'],
  ['Your report was judged: it backfired', 'ruling', 'flag', 'salty'],
  ['Your appeal was overturned or reduced', 'ruling', 'scales', 'ready'],
  ['Your appeal was upheld or increased', 'ruling', 'scales', 'salty'],
  ['A report, appeal, letter or card came back', 'ruling', 'arrow-u-up-left', 'neon'],
  ['You were put in a punishment group', 'ruling', 'identification-badge', 'salty'],
  ['Your thread was moved', 'ruling', 'signpost', 'neon'],
  ['An admin closed your poll', 'ruling', 'lock-simple', 'neon'],
  ['Any other ruling', 'ruling', 'gavel', 'neon'],
  ['The Pound'],
  ['Your letter was chosen', 'ruling', 'user-plus', 'ready'],
  ["Your letter wasn't chosen", 'ruling', 'envelope-simple', 'neon'],
  ['Your character is back', 'ruling', 'user-check', 'ready'],
  ["Your character didn't come back", 'ruling', 'user-minus', 'salty'],
  ['Your old character was adopted', 'ruling', 'user-switch', 'neon'],
  ['Trophies, gear, trades and pay'],
  ['You were given a trophy', 'trophy', 'trophy', 'ready'],
  ['An admin took back a trophy', 'ruling', 'trophy-slash', 'salty'],
  ['You hold the belt again', 'beltBack', 'title-belt', 'ready'],
  ['You lost the belt', 'beltLost', 'title-belt-slash', 'salty'],
  ['An admin gave you gear', 'ruling', 't-shirt', 'ready'],
  ['A gift was given to your drive', 'gift', 'gift', 'ready'],
  ['Your trade offer was taken', 'tradeTaken', 'handshake', 'ready'],
  ['Your trade offer expired', 'tradeExpired', 'hourglass-medium', 'neon'],
  ['An admin closed your trade offer', 'tradeClosed', 'lock-simple', 'neon'],
  ['A settlement is in', 'settlement', 'coins', 'ready'],
  ['A pattern in the reactions', 'hint', 'lightbulb', 'ready'],
  ['News and real moderation'],
  ['New update from the developer', 'update', 'newspaper', 'pale'],
  ['Season news', 'seasonNews', 'megaphone', 'pale'],
  ['An admin hid your post', 'conduct', 'eye-slash', 'pale'],
  ['An admin brought back your post', 'conduct', 'eye', 'pale'],
  ['An admin approved your edit', 'conduct', 'seal-check', 'pale'],
];
const draw = (what, w) => (typeof what === 'string' ? glyph(what, w) : mark(what.card, what.over));
const cell = (html, ink, size) => `<span class="cell" style="--s:${size}px;color:var(--kb-glass-${ink})">${html}</span>`;
const row = ([say, kind, what, ink]) => {
  const old = today(kind), was = TODAY_INK[kind] ?? 'neon', now = draw(what);
  return `<div class="row"><b>${say}</b>${cell(old, was, 32)}${cell(old, was, 40)}${cell(old, was, 72)}<i></i>${cell(now, ink, 32)}${cell(now, ink, 40)}${cell(now, ink, 72)}</div>`;
};
const HEAD = '<div class="row head"><b></b><span class="cell">32</span><span class="cell">40</span><span class="cell big">today</span><i></i><span class="cell">32</span><span class="cell">40</span><span class="cell big">proposed</span></div>';
const part = (rows) => HEAD + rows.map((r) => (r.length === 1 ? `<h3>${r[0]}</h3>` : row(r))).join('');
const cut = ROWS.findIndex((r) => r[0] === 'The Pound');
const toast = (icon, ink, say, detail, phone) => `<article class="kb-glass-pane kb-toast" data-kb-over data-kb-solid data-kb-pane="pane" data-kb-cut="panel" style="--kb-toast-ink:var(--kb-glass-${ink});${phone ? 'grid-template-columns:32px minmax(0,1fr) auto;gap:var(--kb-glass-space-s);padding:var(--kb-glass-space-s);width:358px' : 'width:470px'};box-sizing:border-box;--s:${phone ? 32 : 40}px"><i class="kb-glass-pane-face"></i><i class="kb-glass-pane-edge"></i><span class="cell" style="align-self:start;color:var(--kb-glass-${ink})">${icon}</span><p class="kb-toast-said"><b class="kb-toast-line">${say}</b><span class="kb-toast-detail">${detail}</span></p><div class="kb-toast-side"><time>now</time></div></article>`;
const TOASTS = [
  ["Feelin' Fab was played on your post #43", 'In who keeps splatting my posts.', 'cardOnYours', { card: 'feelin-fab' }, 'neon'],
  ['Whoops! was played on your post #43', 'In who keeps splatting my posts.', 'cardOnYours', { card: 'whoops' }, 'salty'],
  ['Pipewrench got 3 warn points', 'Hall Monitor filed rule 4.', 'ruling', 'warning', 'salty'],
];
const toasts = (now, phone) => TOASTS.map(([say, detail, kind, what, ink]) => toast(now ? draw(what) : today(kind), now ? ink : TODAY_INK[kind], say, detail, phone)).join('');
const askRow = (name, list) => `<div class="ask"><b>${name}</b>${list.map(([html, ink, words]) => `<span class="opt">${cell(html, ink, 32)}${cell(html, ink, 40)}${cell(html, ink, 72)}<em>${words}</em></span>`).join('')}</div>`;
const some = ['quotes', 'warning', 'gift', 'newspaper'];
const weight = (w) => some.map((n) => cell(glyph(n, w), 'neon', 40)).join('');

const HTML = `<style>${fs.readFileSync(`${ROOT}/engine/ui/alerts/toasts.css`, 'utf8')}</style><style>
.sheet{width:1500px;padding:28px;color:var(--kb-glass-text);font-family:var(--kb-glass-font-body);font-size:20px;background:var(--kb-glass-ground)}
.sheet h2,.sheet h3{font-family:var(--kb-glass-font-body)}.sheet h2{font-size:30px;margin:26px 0 10px}.sheet h3{margin:14px 0 2px;font-size:20px;letter-spacing:.06em;text-transform:uppercase;color:var(--kb-glass-ready-text)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:44px;align-items:start}
.row{display:grid;grid-template-columns:1fr 34px 42px 74px 14px 34px 42px 74px;gap:8px;align-items:center;min-height:78px;border-bottom:1px solid var(--kb-glass-edge-lo)}
.row b{font-weight:600;line-height:1.1}.head{min-height:0;border:0;color:var(--kb-glass-text-2);font-size:18px}.head .big{font-weight:800}.row>i{border-left:1px solid var(--kb-glass-edge-hi);height:100%;margin-left:6px}
.cell{display:inline-grid;place-items:center;vertical-align:middle}.ico{width:var(--s);height:var(--s);display:block;box-sizing:border-box}
.tile{position:relative;display:grid;place-items:center;border:2px solid currentColor;background:var(--kb-glass-field)}.tile img{width:72%;height:72%}
.tile[data-over] img{filter:grayscale(1);opacity:.6}.tile[data-over]::after{content:'';position:absolute;inset:0;background:linear-gradient(to top right,transparent calc(50% - 1.5px),currentColor calc(50% - 1.5px) calc(50% + 1.5px),transparent calc(50% + 1.5px))}
.toasts{display:flex;gap:30px;align-items:start}.toasts>div{display:grid;gap:12px}.toasts .kb-toast{position:relative}
.ask{display:flex;gap:34px;align-items:center;margin:12px 0}.ask>b{width:210px}.opt{display:flex;gap:12px;align-items:center}.opt em{font-style:normal;color:var(--kb-glass-text-2)}
</style><div class="sheet"><h2>Alert icons, today and proposed. 32px is a phone, 40px a wide screen, and the third is enlarged.</h2>
<div class="cols"><div>${part(ROWS.slice(0, cut))}</div><div>${part(ROWS.slice(cut))}</div></div>
<h2>In a toast: today, proposed, and proposed on a phone</h2><div class="toasts"><div>${toasts(false)}</div><div>${toasts(true)}</div><div>${toasts(true, true)}</div></div>
<h2>The choices</h2>
${askRow('A card on yours', [[mark('feelin-fab'), 'neon', "A: the card's own mark"], [glyph('cards'), 'neon', 'B: one card icon, colored by flavor']])}
<div class="ask"><b>Weight</b><span class="opt">${weight('bold')}<em>A: Bold, as the board's buttons</em></span><span class="opt">${weight('regular')}<em>B: Regular, near today's</em></span></div>
${askRow('Warn points', [[glyph('warning'), 'salty', 'A: warning sign'], [glyph('thermometer-simple'), 'salty', 'B: thermometer, as on the board']])}
</div>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1556, height: 1000 }, deviceScaleFactor: 2 });
  await page.goto('http://localhost:6006/iframe.html?id=boards-02-alerts--rulings&viewMode=story');
  await page.locator('.kb-alerts-row').first().waitFor({ timeout: 60000 });
  await page.evaluate(async (html) => {
    /* The glass's tokens stand on its root: the sheet is put in the same place in the tree, and everything around it is taken away. */
    const at = document.querySelector('.kb-alerts');
    const own = document.createElement('div');
    own.id = 'sheet';
    own.innerHTML = html;
    const css = getComputedStyle(at);
    for (const sheet of document.styleSheets) for (const r of sheet.cssRules) for (const p of r.style ?? []) if (p.startsWith('--kb-')) own.style.setProperty(p, css.getPropertyValue(p));
    for (const p of [...own.style]) if (/^--kb-(toast|edge|border|pane|control|cut)/u.test(p)) own.style.removeProperty(p);
    document.body.replaceChildren(own);
    await Promise.all([600, 800].map((w) => document.fonts.load(`${w} 20px "Barlow Condensed"`)));
  }, HTML);
  await page.waitForTimeout(800);
  await page.locator('.sheet').screenshot({ path: OUT });
  await browser.close();
})();
