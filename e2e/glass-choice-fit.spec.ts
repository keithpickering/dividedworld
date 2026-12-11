import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';
import type { Fake } from '../engine/ui/data/fake.ts';

/**
 * Every face of a `Choice` lies inside its fieldset at 390px and 200% text, on the welcome page and on each section of Settings (the quality review of the glass screens' Task 4).
 * A face's words are not broken at the usual size (account.css), but at the largest text size they wrap, as the board's segments did, so a long label is no wider than the row it is in.
 */
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake };

async function at200(page: Page, path: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ textSize: 200 }); });
  await page.reload();
  await settled(page);
}

/**
 * Each option of each Choice whose box stands past its fieldset's right edge, by its words, read twice: as it is drawn, and with every face's label made much longer (an
 * instance's longer name). The option's own box is judged, not the skewed face's bounding box: a face is skewed, so its bounding box stands a few pixels past its own box by
 * the skew alone. A label that does not wrap at this size pushes its option past the fieldset, which is what is read.
 */
const outside = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  let seen = 0;
  const judge = (when: string) => {
    for (const set of document.querySelectorAll('fieldset.kb-glass-choice')) {
      const box = set.getBoundingClientRect();
      for (const option of set.querySelectorAll('.kb-glass-choice-option > label')) {
        seen += 1;
        const r = option.getBoundingClientRect();
        if (r.right > box.right + 0.5) out.push(`${when}, ${set.querySelector('legend')?.textContent}: ${option.textContent} (right edge ${r.right.toFixed(1)} past ${box.right.toFixed(1)})`);
      }
    }
  };
  judge('as drawn');
  for (const label of document.querySelectorAll('fieldset.kb-glass-choice .kb-glass-label')) label.textContent += ' and a good many more words than any one face holds';
  judge('with longer names');
  return { out, seen };
});

for (const path of ['/welcome', '/settings', '/settings?section=sound', '/settings?section=board', '/settings?section=notifications', '/settings?section=account']) {
  test(`${path} at 390px and 200% text: every Choice face is inside its fieldset`, async ({ page }) => {
    await at200(page, path);
    const { out, seen } = await outside(page);
    /* The sections that hold no Choice (the account's, the notifications') are judged on there being none outside, and the others on at least one face read. */
    if (path === '/welcome' || path === '/settings' || path === '/settings?section=sound' || path === '/settings?section=board') expect(seen).toBeGreaterThan(0);
    expect(out).toEqual([]);
  });
}
