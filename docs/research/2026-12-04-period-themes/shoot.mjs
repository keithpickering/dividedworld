// node docs/research/2026-12-04-period-themes/shoot.mjs <key> <light|dark> <out dir> [port]
// Run from the repository's root against `npx vite build web --mode e2e --outDir <dir>` served by `npx vite preview web --outDir <dir> --port <port>`.
// Shoots the board (/b/general) and a thread in the demo world (the real App on the in-memory backend), with the theme chosen as a
// player's preference (sessionStorage kb-demo-preferences), so the app links that theme's sheet alone, as it does for a player.
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.cwd() + '/package.json')('@playwright/test');
const [key, mode, out, port = '4402'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'] });
for (const width of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, deviceScaleFactor: 1, colorScheme: mode, reducedMotion: 'reduce' });
  await ctx.addInitScript((key) => sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ theme: key })), key);
  const page = await ctx.newPage();
  const suffix = key === 'house' ? `-${mode}` : '';
  await page.goto(`http://localhost:${port}/b/general`);
  await page.locator('.kb-banner').waitFor();
  await page.waitForFunction((key) => document.documentElement.getAttribute('data-kb-theme') === key, key);
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${key}${suffix}-board-${width}.png`, fullPage: width !== 390 });
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?' }).first().click();
  await page.getByRole('article').first().waitFor();
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${key}${suffix}-thread-${width}.png`, fullPage: width !== 390 });
  await ctx.close();
}
await browser.close();
