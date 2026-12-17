/*
 * Photographs the picker mockups: the end-to-end build's React board story (npx vite web --mode e2e) with the picker open, one of
 * the option stylesheets beside this file laid over it, and stand-in kinds cloned into a quadrant where a state has cards' reactions.
 * Usage: node mock.cjs <origin> <out dir> [one option]. Nothing here is product code.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const STATES = {
  none: [],
  one: [['excitedPositive', '🎉']],
  spread: [['excitedPositive', '🎉'], ['boredNegative', '💀'], ['calmPositive', '🤝']],
  stacked: [['excitedPositive', '🎉'], ['excitedPositive', '👀'], ['excitedPositive', '🫠']],
};
const OPTIONS = ['today', 'a-stretch', 'b-hug', 'c-dock'];
const SCREENS = { popover: { width: 900, height: 1500 }, sheet: { width: 390, height: 900 } };

(async () => {
  const [,, origin = 'http://localhost:5199', out = __dirname, only = ''] = process.argv;
  const b = await chromium.launch();
  for (const [screen, viewport] of Object.entries(SCREENS)) for (const option of OPTIONS) for (const [state, guests] of Object.entries(STATES)) {
    if (only && option !== only) continue;
    const p = await b.newPage({ viewport, deviceScaleFactor: 2 });
    await p.goto(`${origin}/?fixture=boards&story=boards-03-react--board`, { waitUntil: 'networkidle' });
    await p.locator('button', { hasText: '+ React' }).click();
    await p.waitForSelector('.kb-picker-kind');
    await p.waitForTimeout(700);
    if (option !== 'today') await p.addStyleTag({ content: fs.readFileSync(path.join(__dirname, `${option}.css`), 'utf8') });
    await p.evaluate(({ guests, option }) => {
      document.documentElement.dataset.mock = option;
      for (const quad of document.querySelectorAll('.kb-picker-quad')) {
        const q = quad.dataset.kbQuadrant, kinds = quad.querySelector('.kb-picker-kinds');
        const right = q === 'excitedPositive' || q === 'calmPositive', low = q === 'boredNegative' || q === 'calmPositive';
        const mine = guests.filter(([at]) => at === q);
        quad.dataset.mockGuests = String(mine.length);
        const made = mine.map(([, emoji]) => {
          const g = kinds.lastElementChild.cloneNode(true);
          g.removeAttribute('data-kb-own'); g.removeAttribute('aria-disabled'); g.className = 'kb-picker-kind kb-glass-lit'; g.dataset.mockGuest = '';
          g.querySelector('span').textContent = emoji;
          return g;
        });
        const house = [...kinds.children];
        if (option === 'a-stretch') {
          /* The house 2x2 keeps the outer two columns; cards' kinds take columns of their own on the inner side, two to a column, and one alone in its column is as tall as the quadrant's two rows. */
          const cols = 2 + Math.ceil(made.length / 2);
          kinds.style.setProperty('--mock-cols', String(cols));
          house.forEach((el, i) => { el.style.gridColumn = String(right ? cols - 1 + (i % 2) : 1 + (i % 2)); el.style.gridRow = String(1 + Math.floor(i / 2)); });
          made.forEach((el, j) => {
            const c = Math.floor(j / 2), alone = j === made.length - 1 && j % 2 === 0;
            el.style.gridColumn = String(right ? cols - 2 - c : 3 + c);
            el.style.gridRow = alone ? '1 / span 2' : String(1 + (j % 2));
            kinds.append(el);
          });
        } else if (option === 'c-dock') {
          const dock = document.createElement('div'); dock.className = 'mock-dock';
          const tiles = document.createElement('div'); tiles.className = 'mock-dock-tiles';
          dock.append(quad.querySelector('.kb-picker-label'), tiles); tiles.append(...made);
          quad.append(dock);
        } else if (option === 'b-hug') {
          /* The cards' kinds leave the grid for a strip of their own under it, each in its quadrant's colors with the quadrant's name beside it. */
          let strip = document.querySelector('.mock-strip');
          if (!strip && guests.length) {
            strip = document.createElement('div'); strip.className = 'mock-strip';
            strip.innerHTML = '<div class="mock-strip-title">Only on this post</div><div class="mock-strip-kinds"></div>';
            document.querySelector('.kb-picker-field').after(strip);
          }
          const look = getComputedStyle(quad), name = quad.querySelector('.kb-picker-label').textContent;
          for (const el of made) {
            const item = document.createElement('div'); item.className = 'mock-strip-item';
            item.style.setProperty('--kb-picker-fill', look.getPropertyValue('--kb-picker-fill')); item.style.setProperty('--kb-picker-large', look.getPropertyValue('--kb-picker-large'));
            const word = document.createElement('span'); word.className = 'kb-glass-display'; word.textContent = name;
            item.append(el, word); strip.querySelector('.mock-strip-kinds').append(item);
          }
        } else kinds.append(...made);
      }
    }, { guests, option });
    await p.mouse.move(2, 2);
    await p.waitForTimeout(300);
    const box = await p.locator('.kb-picker').boundingBox();
    const pad = 16, clip = { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(viewport.width, box.width + 2 * pad), height: box.height + 2 * pad };
    await p.screenshot({ path: path.join(out, `${screen}-${option}-${state}.png`), clip, fullPage: true });
    console.log(screen, option, state, Math.round(box.width), Math.round(box.height));
    await p.close();
  }
  await b.close();
})();
