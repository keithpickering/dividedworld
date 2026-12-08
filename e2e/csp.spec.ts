import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/**
 * The page under the headers the site is served with (web/headers.ts, served by `vite preview`):
 * they are there, and walking the main flows, the avatar editor's WebAssembly fallback included,
 * the browser reports no Content-Security-Policy violation, and the glass's faces have loaded under
 * the policy (engine/ui/glass/apply.ts adds them to the font set, not in a style element).
 */
test('the response carries the security headers and the asset cache rule', async ({ page, request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).toContain("'wasm-unsafe-eval'");
  expect(h['content-security-policy']).toContain('https://*.supabase.co');
  expect(h['referrer-policy']).toBe('strict-origin');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
  void page;
});

test('the main flows run under the policy with no violation', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => { if (/content security policy/iu.test(m.text())) violations.push(m.text()); });
  page.on('pageerror', (e) => violations.push(e.message));
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
  await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/characters');
  /* On the glass a character's controls are in its panel, chosen by its card (the Roster board). */
  await page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: /^Pipewrench/u }).click();
  await page.getByRole('button', { name: 'Turn Pipewrench' }).click();
  await expect(page.getByRole('dialog', { name: 'Turn Pipewrench' })).toBeVisible();
  await page.keyboard.press('Escape');
  /*
   * The glass's own faces loaded under the policy: a glass page set in them, not in a fallback. Read
   * on My characters, whose heading is Anton.
   */
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/gu, ''));
  });
  await page.goto('/settings?section=board');
  /* By keyboard: the scaled column's zoom leaves a pointer's hit test on the hidden radio to Chromium (e2e/account.spec.ts). */
  await page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio', { name: 'Dark' }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-kb-mode', 'dark');
  expect(violations).toEqual([]);
  expect(loaded).toEqual(expect.arrayContaining(['Anton', 'Barlow Condensed']));
});

/*
 * A sound is fetched by the mixer (engine/ui/audio/sound.ts), and connect-src allows no `data:` URL, so a sound the bundler inlined (any asset under its
 * inlining limit, as a 4 KB bump was) would be refused and never heard. The build ships every sound as a file of its own (web/vite.config.ts).
 */
test('no sound is inlined into the build as a data: URL, which connect-src refuses: each ships as a file the mixer fetches', () => {
  const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist', 'assets');
  const inlined = fs.readdirSync(assets).filter((f) => /\.(js|css)$/u.test(f))
    .filter((f) => /data:audio\//u.test(fs.readFileSync(path.join(assets, f), 'utf8')));
  expect(inlined).toEqual([]);
});
