/**
 * The application's placement dialog (engine/ui/account/Application.tsx), which is taller than most windows: its button stays in view wherever the dialog is scrolled, the sentence that
 * names the class is in view as it opens, and a card reached with Tab is never left wholly under the button's foot (WCAG 2.4.11).
 */
import { expect, test } from '@playwright/test';
import { settled } from './settled.ts';

for (const [label, viewport, size] of [
  ['a desktop', { width: 1440, height: 900 }, 100], ['a phone', { width: 390, height: 664 }, 100], ['a short phone', { width: 375, height: 560 }, 100], ['a phone at 200% text', { width: 390, height: 600 }, 200],
] as const) {
  test(`the placement's button stays in view on ${label}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?fixture=boards&story=boards-00-application--form');
    await expect(page.getByRole('button', { name: 'Submit application' })).toBeVisible();
    await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
    const questions = page.getByRole('radiogroup');
    for (let i = 0; i < await questions.count(); i += 1) await questions.nth(i).getByRole('radio').nth(1).check();
    const dialog = page.getByRole('dialog', { name: 'Your placement' });
    await expect(dialog).toBeVisible();
    await settled(page, { loops: true });
    const keep = dialog.getByRole('button', { name: /^Keep /u });
    await expect(keep).toBeInViewport({ ratio: 1 });
    /* In view, and not behind the stuck title row, which a viewport check does not see. */
    const sentence = dialog.getByText('Your answers place your main character as');
    await expect(sentence).toBeInViewport({ ratio: 1 });
    const barFoot = await dialog.locator('.kb-glass-dialog-bar').evaluate((el) => el.getBoundingClientRect().bottom);
    expect(await sentence.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(barFoot);
    /* What has focus and is wholly behind the foot or the title row, or null. */
    const obscured = () => page.evaluate(() => {
      const f = document.activeElement!;
      const foot = document.querySelector('.kb-app-dialog > .kb-glass-dialog-foot');
      const bar = document.querySelector('.kb-app-dialog .kb-glass-dialog-bar')!;
      if (foot?.contains(f) || bar.contains(f)) return null;
      const r = f.getBoundingClientRect();
      return r.top >= (foot?.getBoundingClientRect().top ?? Infinity) || r.bottom <= bar.getBoundingClientRect().bottom ? f.outerHTML.slice(0, 120) : null;
    });
    expect(await obscured(), 'the focus it opens with').toBeNull();
    const overlay = page.locator('.kb-glass-overlay', { has: dialog });
    expect(await overlay.evaluate((el) => el.scrollHeight > el.clientHeight), 'the dialog scrolls here').toBe(true);
    for (const share of [0.5, 1]) {
      await overlay.evaluate((el, s) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * s; }, share);
      await expect(keep, `scrolled ${share * 100}%`).toBeInViewport({ ratio: 1 });
    }
    /* From the top, as it opens, round the whole dialog and back: what takes focus shows above the foot. */
    await overlay.evaluate((el) => { el.scrollTop = 0; });
    const under: string[] = [];
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press(key);
        const hidden = await obscured();
        if (hidden) under.push(`${key}: ${hidden}`);
      }
    }
    expect(under).toEqual([]);
    await keep.click();
    await expect(dialog).toHaveCount(0);
  });
}

/* The form is long and Submit is at its foot, so the shorter code's step would open where the form was left: part way down, its title under the bar. */
test('on a phone, the code\'s step opens at its top, with the keyboard in the code', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/?fixture=boards&story=boards-00-application--form');
  await page.getByRole('textbox', { name: /Email/u }).fill('fighter@example.test');
  await page.getByRole('textbox', { name: /Character Name/u }).fill('Gloomba');
  const questions = page.getByRole('radiogroup');
  for (let i = 0; i < await questions.count(); i += 1) await questions.nth(i).getByRole('radio').nth(1).check();
  await page.getByRole('dialog', { name: 'Your placement' }).getByRole('button', { name: /^Keep /u }).click();
  for (const box of ['she/her', /I hereby certify/u, /18 or older/u, /code of conduct/u]) await page.getByRole('checkbox', { name: box }).check();
  await page.getByRole('button', { name: 'Submit application' }).click();
  await expect(page.getByLabel('Code from the email')).toBeFocused({ timeout: 10_000 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('heading', { name: 'Register' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Your application has been received.')).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Code from the email')).toBeInViewport({ ratio: 1 });
});
