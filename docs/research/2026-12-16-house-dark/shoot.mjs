// node docs/research/2026-12-16-house-dark/shoot.mjs <out dir> [port]
// Run from the repository's root against `npx vite build web --mode e2e --outDir <dir>` served by
// `npx vite preview web --outDir <dir> --port <port>`. Shoots the index, a board and a thread in the demo world (the real App on the
// in-memory backend) in the House theme, once for each entry in options.mjs (dark unless the entry says light), the draft's tokens laid over the theme's.
// The thread is shot with the HUD hidden, so the posts show; the index and the board keep it.
import { createRequire } from 'node:module';
import { OPTIONS, css } from './options.mjs';
// The app's CSP refuses an inline style tag, so the draft is a constructed sheet adopted by the document.
const lay = (page, text) => page.evaluate((text) => { const sheet = new CSSStyleSheet(); sheet.replaceSync(text); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; }, text);
const { chromium } = createRequire(process.cwd() + '/package.json')('@playwright/test');
const [out, port = '4402'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'] });
for (const option of OPTIONS) {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1040 }, deviceScaleFactor: 1, colorScheme: option.mode ?? 'dark', reducedMotion: 'reduce' });
    await ctx.addInitScript(() => sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ theme: 'house' })));
    const page = await ctx.newPage();
    const settle = async () => { await lay(page, css(option.tokens)); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700); };
    const shot = (name) => page.screenshot({ path: `${out}/${option.key}-${name}-${width}.jpg`, type: 'jpeg', quality: 88 });
    await page.goto(`http://localhost:${port}/`);
    await page.locator('.kb-banner').waitFor();
    await settle(); await shot('index');
    await page.goto(`http://localhost:${port}/b/general`);
    await page.locator('.kb-banner').waitFor();
    await settle(); await shot('board');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?' }).first().click();
    await page.getByRole('article').first().waitFor();
    await settle();
    await lay(page, '.kb-hud,[class*="kb-hud"]{display:none!important}');
    await shot('thread');
    await ctx.close();
  }
}
await browser.close();
