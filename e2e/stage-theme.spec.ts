import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';

/**
 * The film's stages (instances/divided-world/ui/deck, and ../hype) wear a theme as the site does (#2585): each property the House theme sets reads on the
 * stage what it reads on the site under the same theme. A story's page carries House's sheet in its own bundle (.storybook/preview.tsx), and under
 * another theme whatever that theme leaves unset kept House's value there: the coin, the banner's light, the buttons' discs. The site is the
 * reference, so the test holds no list of values, and a property only House sets is held to the engine's own.
 */

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake };
/** What this reads of the deck's stage (Deck.board.stories.tsx). */
interface Stage { readonly __kbDeck: { readonly look: (key: string, mode?: 'light' | 'dark') => Promise<void> } }

const HOUSE = [...new Set([...readFileSync('instances/divided-world/ui/theme.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/(--kb-[\w-]+)\s*:/gu)].map((m) => m[1]!))];
const THEMES = ['house', 'blue-steel', 'midnight', 'hot-rod', 'fan-site', 'minimal-green'] as const;
/** The mode asked; a theme of one mode fixes its own whatever is asked. */
const MODE = 'dark';

/**
 * What the root computes for each of House's properties, once the look asked for is on: its sheet is in and its mode is marked. The page starts in the
 * device's look, which is House too and marks no mode, so the theme's key alone would be read before the player's own dark is on.
 */
async function worn(page: Page, theme: string): Promise<Record<string, string>> {
  await page.waitForFunction((key) => {
    const link = document.querySelector<HTMLLinkElement>('link#kb-theme');
    return document.documentElement.getAttribute('data-kb-theme') === key && document.documentElement.hasAttribute('data-kb-mode') && link?.sheet != null && link.sheet.href === link.href;
  }, theme);
  return page.evaluate((names) => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(names.map((n) => [n, style.getPropertyValue(n)]));
  }, HOUSE);
}
/** The site as a player who has chosen the theme sees it. */
async function onSite(page: Page, theme: string): Promise<Record<string, string>> {
  await page.goto('/');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (p) => { await (globalThis as E2eWindow).__kbFake.setPreferences(p); }, { theme, mode: MODE } as const);
  await page.reload();
  return worn(page, theme);
}

test('the sheet read here is House\'s, and holds the pieces that showed', () => {
  expect(HOUSE.length).toBeGreaterThan(100);
  expect(HOUSE).toEqual(expect.arrayContaining(['--kb-logo-mark', '--kb-visit-ink']));
});

for (const theme of THEMES) {
  test(`the deck's stage wears ${theme} as the site does, on opening and after a take changes its look to it`, async ({ page }) => {
    const site = await onSite(page, theme);
    await page.goto(`/?fixture=boards&story=boards-deck--stage&look=${theme}&mode=${MODE}`);
    await page.waitForFunction(() => '__kbDeck' in window);
    expect(await worn(page, theme), 'on opening').toEqual(site);
    /* From another look to this one, as a take's cut does. */
    const other = theme === 'house' ? 'fan-site' : 'house';
    await page.evaluate((key) => (window as unknown as Stage).__kbDeck.look(key, 'dark'), other);
    await worn(page, other);
    await page.evaluate((key) => (window as unknown as Stage).__kbDeck.look(key, 'dark'), theme);
    expect(await worn(page, theme), 'after a change of look').toEqual(site);
  });
}

test('the hype stage wears another theme as the site does', async ({ page }) => {
  const site = await onSite(page, 'minimal-green');
  await page.goto('/?fixture=boards&story=boards-hype-stage--main&skin=minimal-green');
  expect(await worn(page, 'minimal-green')).toEqual(site);
});
