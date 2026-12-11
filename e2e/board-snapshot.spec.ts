import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { compareBoard, type BoardManifest, type Landmark } from './board-match.ts';
import { TOOLBAR_OUT, pressControls, routeBoardFonts, settledSnapshot, snapshotPage, standInFaces } from './board-snapshot.ts';

/**
 * The board snapshot's self-test: e2e/board-snapshot.ts read over pages built in place with
 * `setContent`, so it needs the browser but none of the boards and none of the app (the config
 * starts the web server for every spec, which these ignore). Each case plants the defect the
 * reader exists to catch: a name matched with the wrong case or past a decorative glyph, a name
 * holding regex specials, a landmark searched outside its `within` or at the wrong `nth`, a first
 * text taken from a subtree no one sees, a landmark that is not there, a font route that serves
 * the wrong type.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const manifest = (...landmarks: Landmark[]): BoardManifest => ({ board: 'x', size: { width: 800, height: 600 }, build: { moment: 'x' }, landmarks });
const lm = (id: string, extra: Partial<Landmark> = {}): Landmark => ({ id, role: 'button', name: id, ...extra });

test('a name is matched whole and without case, and an aria-hidden glyph is not part of it', async ({ page }) => {
  await page.setContent(`<button><span aria-hidden="true">+</span> New Thread</button><button>New Thread Extra</button>`);
  const { shots } = await snapshotPage(page, manifest(lm('a', { name: 'new thread' }), lm('b', { name: 'New' })), 'board');
  expect(shots[0]!.found).toBe(true);
  expect(shots[1]!.found).toBe(false);
});

test('a name with regex specials is matched as text', async ({ page }) => {
  await page.setContent(`<button>Whoops! (1)</button><button>Whoops!  1</button>`);
  const { shots } = await snapshotPage(page, manifest(lm('w', { name: 'Whoops! (1)' })), 'board');
  expect(shots[0]!.found).toBe(true);
  expect(shots[0]!.box!.width).toBeGreaterThan(0);
});

test('the build side searches buildName, the board side name', async ({ page }) => {
  await page.setContent(`<button>Alpha</button>`);
  const m = manifest(lm('a', { name: 'Beta', buildName: 'Alpha' }));
  expect((await snapshotPage(page, m, 'board')).shots[0]!.found).toBe(false);
  expect((await snapshotPage(page, m, 'build')).shots[0]!.found).toBe(true);
});

test('within scopes the search to the found landmark, and nth picks among matches', async ({ page }) => {
  await page.setContent(`<button>Go</button><nav aria-label="Side"><button>Go</button><button>Go</button></nav>`);
  const m = manifest(
    lm('side', { role: 'navigation', name: 'Side' }),
    lm('inside', { name: 'Go', within: 'side', nth: 1 }),
    lm('first', { name: 'Go' }),
    lm('lost', { name: 'Go', within: 'nowhere' }),
  );
  const { shots } = await snapshotPage(page, m, 'board');
  const side = shots[0]!.box!;
  expect(shots[1]!.found).toBe(true);
  expect(shots[1]!.box!.y).toBeGreaterThanOrEqual(side.y);
  expect(shots[1]!.box!.y + shots[1]!.box!.height).toBeLessThanOrEqual(side.y + side.height + 0.5);
  expect(shots[2]!.box!.y).toBeLessThan(side.y);
  expect(shots[3]!.found).toBe(false);
});

test('the build side picks buildNth among its matches where it is given, nth otherwise', async ({ page }) => {
  await page.setContent(`<article aria-label="One">1</article><article aria-label="Two">2</article>`);
  const m = manifest(lm('two', { role: 'article', name: '', nth: 1, buildName: 'Two', buildNth: 0 }));
  expect((await snapshotPage(page, m, 'build')).shots[0]!.found).toBe(true);
});

test('buildSelector finds the build\'s outer element of a text whose words sit in an inner span, the board side keeps getByText', async ({ page }) => {
  await page.setContent(`<span class="b" style="padding:10px;display:inline-block"><span class="l">All</span></span>`);
  const m = manifest(lm('all', { role: 'text', name: 'All', buildSelector: '.b' }));
  const build = (await snapshotPage(page, m, 'build')).shots[0]!;
  const board = (await snapshotPage(page, m, 'board')).shots[0]!;
  expect(build.found).toBe(true);
  expect(build.box!.width).toBeGreaterThan(board.box!.width + 15);
  const wrong = manifest(lm('all', { role: 'text', name: 'All', buildSelector: '.nowhere' }));
  expect((await snapshotPage(page, wrong, 'build')).shots[0]!.found).toBe(false);
});

test('the build is pressed in order before it is read, and a control that is not there fails by name', async ({ page }) => {
  await page.setContent(`<button onclick="document.querySelector('#b').hidden=false">Open</button>
    <button id="b" hidden onclick="this.textContent='Shut'">Close</button>`);
  await pressControls(page, [{ role: 'button', name: 'Open' }, { role: 'button', name: 'Close' }]);
  expect(await page.locator('#b').textContent()).toBe('Shut');
  await expect(pressControls(page, [{ role: 'button', name: 'Nowhere' }], 300)).rejects.toThrow(/button named "Nowhere"/);
});

test('the build side searches buildRole, the board side role: right passes, wrong fails', async ({ page }) => {
  await page.setContent(`<a href="#">Go</a>`);
  const m = (buildRole: string) => manifest(lm('g', { role: 'button', name: 'Go', buildRole }));
  expect((await snapshotPage(page, m('link'), 'build')).shots[0]!.found).toBe(true);
  expect((await snapshotPage(page, m('heading'), 'build')).shots[0]!.found).toBe(false);
  /* The board side ignores it: the board draws what the manifest's role says. */
  expect((await snapshotPage(page, m('link'), 'board')).shots[0]!.found).toBe(false);
});

test('a landmark is found as text on the side whose role is text, and as a role on the other', async ({ page }) => {
  await page.setContent(`<p>Hurt by bored reactions</p><fieldset><legend>Class</legend>cards</fieldset>`);
  const m = manifest(lm('row', { role: 'text', name: 'Hurt by bored reactions', buildRole: 'group', buildName: 'Class' }));
  expect((await snapshotPage(page, m, 'board')).shots[0]!.box!.height).toBeLessThan(30);
  /* The build side asks for the group named Class, not for the words "Class" (the legend), whose box is the legend's alone. */
  const build = (await snapshotPage(page, m, 'build')).shots[0]!;
  expect(build.found).toBe(true);
  expect(build.box!.height).toBeGreaterThan(30);
});

test('a press with nth -1 presses the last match, and a press with fill types its text', async ({ page }) => {
  await page.setContent(`<button onclick="this.dataset.hit='1'">Go</button><button onclick="this.dataset.hit='1'">Go</button><button onclick="this.dataset.hit='1'">Go</button>
    <input aria-label="Your message">`);
  await pressControls(page, [{ role: 'button', name: 'Go', nth: -1 }, { role: 'textbox', name: 'Your message', fill: 'ink everywhere' }]);
  expect(await page.locator('button').evaluateAll((all) => all.map((b) => (b as HTMLElement).dataset.hit ?? ''))).toEqual(['', '', '1']);
  expect(await page.locator('input').inputValue()).toBe('ink everywhere');
});

test('a press of scroll top returns the page to its top, as a reader arrives, after a fill scrolled it down', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 200 });
  await page.setContent(`<div style="height:900px">tall</div><input aria-label="Low">`);
  await pressControls(page, [{ role: 'textbox', name: 'Low', fill: 'x' }]);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(300);
  await pressControls(page, [{ scroll: 'top' }]);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('a page that renders after it loads is read once every landmark is found and still', async ({ page }) => {
  await page.setContent(`<div id="r"></div><script>
    setTimeout(() => { document.querySelector('#r').innerHTML = '<button style="margin-top:0">Late</button>'; }, 150);
    setTimeout(() => { document.querySelector('#r button').style.marginTop = '90px'; }, 180);
  </script>`);
  const m = manifest(lm('late', { name: 'Late' }));
  const { shots } = await settledSnapshot(page, m, 'build', 3000);
  expect(shots[0]!.found).toBe(true);
  expect(shots[0]!.box!.y).toBeGreaterThan(80);
});

test('a page whose face is still loading is read once the face has loaded, not in the fallback', async ({ page }) => {
  const anton = fs.readFileSync(path.join(here, '..', 'instances', 'divided-world', 'ui', 'fonts', 'Anton-Regular.woff2'));
  await page.route('http://slow-font.test/**', async (route) => {
    await new Promise((r) => setTimeout(r, 700));
    await route.fulfill({ status: 200, contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: anton });
  });
  /* The face starts loading once the page has loaded, and lands well after two reads a frame apart could agree. */
  await page.setContent(`<button style="font: 40px 'Slow', monospace">Wide words here</button><script>
    setTimeout(() => { const face = new FontFace('Slow', 'url(http://slow-font.test/a.woff2)'); document.fonts.add(face); face.load(); }, 0);
  </script>`);
  const { shots } = await settledSnapshot(page, manifest(lm('w', { name: 'Wide words here' })), 'build', 3000);
  await page.evaluate(() => document.fonts.ready);
  const loaded = (await snapshotPage(page, manifest(lm('w', { name: 'Wide words here' })), 'build')).shots[0]!;
  expect(shots[0]!.box!.width).toBe(loaded.box!.width);
});

test('a page whose landmark never comes is read when the wait runs out, with the landmark not found', async ({ page }) => {
  await page.setContent(`<button>Here</button>`);
  const started = Date.now();
  const { shots } = await settledSnapshot(page, manifest(lm('gone'), lm('Here')), 'build', 400);
  expect(shots[0]!.found).toBe(false);
  expect(shots[1]!.found).toBe(true);
  expect(Date.now() - started).toBeLessThan(3000);
});

test('a text landmark is found by its own words, whole, without case and across the markup\'s line breaks, where a board drew a part with no role', async ({ page }) => {
  await page.setContent(`<style>.c{font-size:20px;color:rgb(7,8,9)}</style>
    <section aria-label="HUD"><div class="c">NEXT SETTLEMENT</div><div>07:42:10</div><div>Next settlement soon</div>
      <span>
        <svg aria-hidden="true" width="9" height="9"></svg>
        Only you
        see this
      </span><span aria-hidden="true" class="c">+0.30 est.</span></section>
    <div>Next settlement</div>`);
  const m = manifest(
    lm('hud', { role: 'region', name: 'HUD' }),
    lm('clock', { role: 'text', name: 'Next settlement', within: 'hud' }),
    lm('outside', { role: 'text', name: 'Next settlement', nth: 1, within: 'hud' }),
    lm('part', { role: 'text', name: 'Next' }),
    lm('padded', { role: 'text', name: 'Only you see this', within: 'hud' }),
    /* A figure hidden from the screen reader, because a name already says it, is still the text on screen. */
    lm('figure', { role: 'text', name: '+0.30 est.', within: 'hud' }),
  );
  const { shots } = await snapshotPage(page, m, 'board');
  expect(shots[1]!.found).toBe(true);
  expect(shots[1]!.type).toMatchObject({ size: 20, color: 'rgb(7, 8, 9)' });
  expect(shots[1]!.box!.y).toBeLessThan(shots[0]!.box!.y + 30);
  expect(shots[2]!.found).toBe(false);
  expect(shots[3]!.found).toBe(false);
  expect(shots[4]!.found).toBe(true);
  expect(shots[5]!.type).toMatchObject({ size: 20, color: 'rgb(7, 8, 9)' });
});

test('the system faces the boards name are set in one stand-in on both sides, whatever each side names after them', async ({ browser }) => {
  /*
   * A board and the build both name Verdana and Courier New first; where the machine has neither,
   * each falls back by its own list (the board's to sans-serif, the theme's to DejaVu Sans), and
   * the same words set at different widths. Both sides set in the same stand-in measure the same.
   */
  const context = await browser.newContext();
  await standInFaces(context);
  const page = await context.newPage();
  /* A navigation, as the boards' and the build's pages are, so the context's init script runs. */
  await page.goto(`data:text/html,${encodeURIComponent(`<span id="a" style="font:12px Verdana, Geneva, sans-serif">Index General</span><br>
<span id="b" style="font:12px Verdana, Geneva, 'DejaVu Sans', sans-serif">Index General</span><br>
<span id="c" style="font:bold 12px 'Courier New', monospace">DIVIDED WORLD</span><br>
<span id="d" style="font:bold 12px 'Courier New', 'Liberation Mono', monospace">DIVIDED WORLD</span>`)}`);
  await page.evaluate(() => document.fonts.ready);
  const width = (id: string) => page.locator(`#${id}`).evaluate((e) => e.getBoundingClientRect().width);
  expect(await width('a')).toBe(await width('b'));
  expect(await width('c')).toBe(await width('d'));
  await context.close();
});

test('the browser sets text at its outlines\' own widths, never hinted to whole pixels', async ({ page }) => {
  /*
   * A build sets a board's words larger than the board draws them (a manifest's buildSize), so the two widths agree only where a
   * width scales with its size. A Chromium left to its own hinting (CI's, where nothing turns it off) rounds every glyph's advance
   * to a whole pixel at each size: one Bold "quote" was 36px at the board's 11.25px and 42px at the build's 12.5px, where its
   * outlines say 36.8 and 40.9, so the small Chrome buttons came out 5px apart on CI and 3px apart here. Set in one of the
   * instance's own faces, from its own file, so no machine's fonts are in it: twice the size is twice the width.
   */
  await page.setContent('<body></body>');
  const bytes = fs.readFileSync(path.join(here, '..', 'instances', 'divided-world', 'ui', 'fonts', 'BarlowCondensed-Medium.woff2')).toString('base64');
  const [small, large] = await page.evaluate(async (b64) => {
    const face = new FontFace('Hinting probe', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    document.fonts.add(await face.load());
    const width = (px: number) => {
      const span = document.createElement('span');
      span.style.cssText = `font: ${px}px 'Hinting probe'; white-space: nowrap`;
      span.textContent = 'quote spin thread history';
      document.body.append(span);
      return span.getBoundingClientRect().width;
    };
    return [width(11.25), width(22.5)];
  }, bytes);
  expect(Math.abs(large! - 2 * small!), `widths ${small} at 11.25px and ${large} at 22.5px`).toBeLessThan(0.1);
});

test('a missing landmark is reported as not found, with no box', async ({ page }) => {
  await page.setContent(`<button>Here</button>`);
  const { shots } = await snapshotPage(page, manifest(lm('gone')), 'board');
  expect(shots).toEqual([{ id: 'gone', found: false }]);
});

test('the first text skips an aria-hidden subtree and hidden spans ahead of the visible label', async ({ page }) => {
  await page.setContent(`<style>.a{font-size:30px;color:rgb(1,2,3)} .l{font-size:18px;color:rgb(4,5,6)}</style>
    <button><span aria-hidden="true"><b class="a">glyph</b></span><span class="a" style="display:none">none</span><span class="a" style="visibility:hidden">hidden</span><span class="l">Label</span></button>
    <button><span aria-hidden="true" class="a">only a glyph</span></button>`);
  const { shots } = await snapshotPage(page, manifest(lm('a', { name: 'Label' }), lm('b', { name: '' })), 'board');
  expect(shots[0]!.type).toMatchObject({ size: 18, color: 'rgb(4, 5, 6)' });
  expect(shots[1]!.found).toBe(true);
  expect(shots[1]!.type).toBeUndefined();
});

test('the first text skips a visually hidden heading, which a screen reader hears and no eye sees', async ({ page }) => {
  await page.setContent(`<style>.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;font-size:30px} .n{font-size:12px;color:rgb(4,5,6)}</style>
    <article aria-label="Post 1"><h2 class="sr">Post 1 by Spritey</h2><a class="n" href="#">Spritey</a></article>`);
  const { shots } = await snapshotPage(page, manifest(lm('p', { role: 'article', name: 'Post 1' })), 'board');
  expect(shots[0]!.type).toMatchObject({ size: 12, color: 'rgb(4, 5, 6)' });
});

test('a landmark with no text has no type, and type:false skips reading it', async ({ page }) => {
  await page.setContent(`<button aria-label="Icon"><span aria-hidden="true">x</span></button>`);
  const { shots } = await snapshotPage(page, manifest(lm('i', { name: 'Icon' }), lm('j', { name: 'Icon', type: false })), 'board');
  expect(shots[0]!.found).toBe(true);
  expect(shots[0]!.type).toBeUndefined();
  expect(shots[1]!.type).toBeUndefined();
});

test('the fonts route answers the stylesheet and the files, by their own types, and refuses the rest', async ({ page }) => {
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), 'glass-fonts-'));
  const root = path.join(outer, 'ui');
  fs.mkdirSync(root);
  /* Files that exist outside root: one above it, one in a sibling whose name starts with root's. */
  fs.writeFileSync(path.join(outer, 'outside.woff2'), 'outside');
  fs.mkdirSync(path.join(outer, 'ui-evil'));
  fs.writeFileSync(path.join(outer, 'ui-evil', 'sibling.woff2'), 'sibling');
  try {
    const woff2 = path.join(here, '..', 'node_modules', 'storybook', 'assets', 'browser', 'nunito-sans-bold-italic.woff2');
    fs.copyFileSync(woff2, path.join(root, 'Face One.woff2'));
    fs.writeFileSync(path.join(root, 'Face2.otf'), 'not a real font');
    fs.writeFileSync(path.join(root, 'glass.json'), JSON.stringify({ fonts: [
      { family: 'Test One', file: 'Face One.woff2', weight: 700, style: 'italic' },
      { family: 'Test Two', file: 'Face2.otf', weight: 400, style: 'normal' },
    ] }));
    await routeBoardFonts(page, root);
    await page.setContent('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Test"><p style="font-family:\'Test One\'">hello</p>');
    const result = await page.evaluate(async () => {
      const css = await (await fetch('https://fonts.googleapis.com/css2?family=Test')).text();
      const head = async (u: string) => { const r = await fetch(u); return { status: r.status, type: r.headers.get('content-type') }; };
      await document.fonts.load('italic 700 16px "Test One"');
      return {
        css,
        one: await head('http://glass-fonts.test/Face%20One.woff2'),
        two: await head('http://glass-fonts.test/Face2.otf'),
        missing: await head('http://glass-fonts.test/nope.woff2'),
        escape: await head('http://glass-fonts.test/..%2Foutside.woff2'),
        sibling: await head('http://glass-fonts.test/..%2Fui-evil%2Fsibling.woff2'),
        loaded: document.fonts.check('italic 700 16px "Test One"'),
      };
    });
    expect(result.css).toContain("format('woff2')");
    expect(result.css).toContain("format('opentype')");
    expect(result.one).toEqual({ status: 200, type: 'font/woff2' });
    expect(result.two).toEqual({ status: 200, type: 'font/otf' });
    expect(result.missing.status).toBe(404);
    expect(result.escape.status).toBe(404);
    expect(result.sibling.status).toBe(404);
    expect(result.loaded).toBe(true);
  } finally {
    fs.rmSync(outer, { recursive: true, force: true });
  }
});

/**
 * The toolbar taken out of the build (e2e/board-snapshot.ts, `TOOLBAR_OUT`), driven red on the defect it exists to catch: a build read with the toolbar
 * left in stands 48px lower than the comps, which draw the banner at the window's top, and the banner's position fails. The page is the frame's real
 * rules (frame.css, toolbar.css) around a banner and a nav, so the rule is held against the selector that sets the padding's variable
 * (`:root:has(.kb-tb)`, which a plain `:root` rule loses to).
 */
const frameCss = ['frame.css', 'toolbar.css'].map((f) => fs.readFileSync(path.join(here, '..', 'engine', 'ui', 'frame', f), 'utf8')).join('\n');
/* The window's chrome as Frame.tsx draws it: the title bar, then the toolbar. */
const bar = '<div class="kb-titlebar"></div><div class="kb-tb" role="toolbar" aria-label="Browser"></div>';
const frameWith = (toolbar: string) => `<style>body{margin:0}</style><div class="kb-frame">${toolbar}<header class="kb-banner" role="banner" aria-label="Site"><span>Divided World</span></header><nav aria-label="Boards"><a href="/">Index</a></nav></div>`;
const bannerAndNav = manifest(lm('banner', { role: 'banner', name: 'Site', type: false }), lm('nav', { role: 'navigation', name: 'Boards', type: false }));

async function frame(page: import('@playwright/test').Page, toolbar: string) {
  await page.setContent(frameWith(toolbar));
  await page.addStyleTag({ content: frameCss });
}

test('a snapshot of the build with the toolbar left in fails on the banner\'s position, and read with it out it matches the comps', async ({ page }) => {
  /* The comps' page: the same frame with no toolbar, so the banner stands where the board draws it. */
  await frame(page, '');
  const board = await snapshotPage(page, bannerAndNav, 'board');
  const top = board.shots[0]!.box!.y;
  await frame(page, bar);
  const left = await snapshotPage(page, bannerAndNav, 'build', { toolbar: 'in' });
  expect(left.shots[0]!.box!.y - top, 'the frame pads the page by the chrome\'s height (the title bar\'s 18px and the toolbar\'s 30px, --kb-toolbar-height at the default 1280px window)').toBe(48);
  expect(compareBoard(board, left, bannerAndNav).map((m) => m.message)).toEqual([
    expect.stringMatching(/^banner: y is [\d.]+ in the build, [\d.]+ on the board \(more than 8px apart\)$/u),
    expect.stringMatching(/^nav: y is /u),
  ]);
  const out = await snapshotPage(page, bannerAndNav, 'build');
  expect(out.shots[0]!.box!.y).toBe(top);
  expect(compareBoard(board, out, bannerAndNav)).toEqual([]);
  /* The rule is a real removal: neither bar is drawn. */
  expect(await page.locator('.kb-tb').isVisible()).toBe(false);
  expect(await page.locator('.kb-titlebar').isVisible()).toBe(false);
});

test('a plain :root rule would lose to the frame\'s own :root:has(.kb-tb), so the rule\'s variable is important', async ({ page }) => {
  await frame(page, '');
  const top = (await page.getByRole('banner', { name: 'Site' }).boundingBox())!.y;
  await frame(page, bar);
  /* The poison: the rule as first written, with no !important. */
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [sheet];
  }, TOOLBAR_OUT.replace(/ !important/gu, ''));
  expect((await page.getByRole('banner', { name: 'Site' }).boundingBox())!.y - top, 'the padding survives a rule that is not important').toBe(48);
  await page.evaluate(() => { document.adoptedStyleSheets = []; });
  await snapshotPage(page, bannerAndNav, 'build');
  expect((await page.getByRole('banner', { name: 'Site' }).boundingBox())!.y).toBe(top);
});
