/* The mockup's shots: the Storybook front door (npm run storybook) with the note's four bullets swapped for the draft sprites, staggered. Run: node shot.cjs */
const { chromium } = require('playwright');
const fs = require('fs');
const dir = __dirname + '/';
const uri = (n) => 'data:image/png;base64,' + fs.readFileSync(dir + n + '.png').toString('base64');
const names = ['masks', 'megaphone', 'cards', 'fangame'];
const heads = ['Put on a mask', 'Play to the crowd', 'Cash in on the reaction', 'Butter up the Boss'];
(async () => {
  const b = await chromium.launch();
  for (const [story, w, tag] of [['boards-00-front-door--front-door', 1440, '1440'], ['boards-00-front-door--front-door', 390, '390']]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 });
    await p.goto('http://localhost:6006/iframe.html?id=' + story + '&viewMode=story', { waitUntil: 'networkidle' });
    await p.waitForSelector('.kb-front-door-note', { timeout: 60000 });
    await p.addStyleTag({ content: `
      .kb-front-door-prose ul { padding: 0; display: grid; gap: 1.4em; margin-block: 1.6em; }
      .kb-front-door-prose li.kb-prose-icon-item { display: flex; align-items: center; gap: 1.5em; padding: 0; margin: 0; }
      .kb-front-door-prose li.kb-prose-icon-item:nth-child(even) { flex-direction: row-reverse; text-align: right; }
      .kb-front-door-prose li > .mock-sprite { flex: none; image-rendering: pixelated; height: auto; }
      .kb-front-door-prose li > .kb-prose-icon:first-child { display: none; }
      .kb-front-door-prose li > .mock-words { flex: 1; }
      .mock-head { margin: 0 0 0.25em; font-size: 1.5em; line-height: 1.1; text-transform: uppercase; letter-spacing: 0.02em; color: var(--kb-glass-accent, inherit); }
    ` });
    await p.evaluate(({ srcs, scale, heads }) => {
      document.querySelectorAll('.kb-front-door-prose li.kb-prose-icon-item').forEach((li, i) => {
        const words = document.createElement('span'); words.className = 'mock-words';
        [...li.childNodes].slice(1).forEach((n) => words.appendChild(n));
        const img = document.createElement('img'); const h = document.createElement('h3'); h.className = 'mock-head kb-glass-display-face'; h.textContent = heads[i]; words.prepend(h); img.className = 'mock-sprite'; img.src = srcs[i]; img.alt = ''; img.onload = () => { img.style.width = img.naturalWidth * scale + 'px'; };
        li.append(img, words);
      });
    }, { heads, srcs: names.map(uri), scale: w < 600 ? 1.5 : 2 });
    await p.evaluate(() => { const note = document.querySelector('.kb-front-door-note'); document.querySelectorAll('body *').forEach((e) => { const pos = getComputedStyle(e).position; if ((pos === 'fixed' || pos === 'sticky') && !e.contains(note) && !note.contains(e)) e.style.display = 'none'; }); });
    await p.waitForTimeout(500);
    await (await p.$('.kb-front-door-note')).screenshot({ path: dir + 'note-' + tag + '.png' });
    await p.close();
  }
  await b.close();
})();
