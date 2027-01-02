import { expect, test, type Page } from '@playwright/test';
import { PAGES, open, type E2eWindow } from './glass-screens.ts';
import { settled } from './settled.ts';
import { stackedPairs } from './stacked-gaps-page.ts';

/**
 * Two controls that stand one above the other on the glass keep room between them (issue #3183): a row of buttons under another row, and a button
 * under a field. Each is read where the browser lays it out, at a phone's and a desktop's width, at the usual text size and the largest.
 */
test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });

/** Less room than this and two edges read as one line. */
const LEAST = 4;
const WIDTHS = [['a phone', { width: 390, height: 844 }], ['a desktop', { width: 1440, height: 900 }]] as const;
const TEXT_SIZES = [100, 200] as const;

const touching = (page: Page, within: string) => page.evaluate(stackedPairs, { least: LEAST, within });

async function setTextSize(page: Page, textSize: (typeof TEXT_SIZES)[number]) {
  await page.goto('/characters');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async (t) => { await (globalThis as E2eWindow).__kbFake.setPreferences({ textSize: t }); }, textSize);
}

/** The size came across the load, so the 200% runs never read the usual size again. */
const expectTextSize = async (page: Page, size: (typeof TEXT_SIZES)[number]) =>
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-kb-text-size'))).toBe(size === 100 ? null : String(size));

async function makeAnInvite(page: Page) {
  await open(page, PAGES.find((s) => s.name === 'Settings › Account, with the invites')!);
  await page.getByRole('button', { name: 'Make an invite' }).click();
  await expect(page.getByRole('textbox', { name: 'Invite link' })).toBeVisible();
  await settled(page);
}

/**
 * Two buttons in two rows, the second row right after the first or after the form the first one ends, put in a glass page. The room between them is
 * answered, and what the same page gives two buttons side by side.
 */
const rowsApart = (page: Page, form: boolean) => page.evaluate((inForm) => {
  const row = () => {
    const el = document.createElement('div');
    el.className = 'kb-button-row';
    for (let i = 0; i < 2; i += 1) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'kb-glass-button';
      b.textContent = 'A button';
      el.append(b);
    }
    return el;
  };
  const box = document.createElement('div');
  const first = row();
  const second = row();
  if (inForm) { const f = document.createElement('form'); f.append(first); box.append(f, second); } else box.append(first, second);
  document.querySelector('.kb-glass-screen')!.append(box);
  const apart = second.getBoundingClientRect().top - first.getBoundingClientRect().bottom;
  const usual = parseFloat(getComputedStyle(first).columnGap) * ((first as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1);
  box.remove();
  return { apart: Math.round(apart * 10) / 10, usual: Math.round(usual * 10) / 10 };
}, form);

for (const [label, viewport] of WIDTHS) {
  for (const size of TEXT_SIZES) {
    test.describe(`on ${label}, text ${size}%`, () => {
      test.use({ viewport });

      test('a new invite\'s link and the button that copies it stand apart', async ({ page }) => {
        await setTextSize(page, size);
        await makeAnInvite(page);
        await expectTextSize(page, size);
        expect(await touching(page, '.kb-invites')).toEqual([]);
      });

      test('a row of buttons stands under another, or under a form one ends, by the gap within a row', async ({ page }) => {
        await setTextSize(page, size);
        await open(page, PAGES.find((s) => s.name === 'Settings')!);
        await expectTextSize(page, size);
        for (const form of [false, true]) {
          const { apart, usual } = await rowsApart(page, form);
          expect(usual).toBeGreaterThan(LEAST);
          expect(apart, form ? 'after a form' : 'after a row').toBe(usual);
        }
      });
    });
  }
}

/* The reading finds what it is for: the same panel with its room taken away is named, with the field and the button. */
test('a button that touches the field over it is named', async ({ page }) => {
  await makeAnInvite(page);
  await page.evaluate(() => { document.querySelector<HTMLElement>('.kb-invite-new > .kb-button-row')!.style.marginTop = '0'; });
  expect(await touching(page, '.kb-invites')).toEqual([{ upper: 'Invite link', lower: 'Copy the link', gap: 0 }]);
});
