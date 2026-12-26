import { expect, test, type Page } from '@playwright/test';
import { armCard } from './focus.ts';
import type { E2eWindow } from './glass-screens.ts';

/**
 * What a notice about the player's own press looks like (issue #2657), read from the page as it is drawn: cyan with a check where the press worked, pink with a cross
 * where it did not, and yellow with a question mark while no answer has come back. Each is a play whose form was closed before its answer was lost, so the page says it in
 * the toasts' column; the page then asks what came of it, and the notice changes where it stands.
 */
const NOTICE = '.kb-toasts .kb-toast';

/** Plays Stick Around on a post of another's, closes the form while the play is out and loses its answer; `went` is whether the server did it. */
async function leaveWithNoAnswer(page: Page, went: boolean) {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate((landed) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    fake.clock.advance(Math.max(0, Date.now() - fake.clock.now()));
    fake.seed.cards(w.__kbDemo.me, { 'stick-around': 2 });
    fake.seed.wallet(w.__kbDemo.me, 500);
    void fake.closeCue('stick-around');
    void fake.skipTips();
    const real = fake.playCard.bind(fake) as (...a: unknown[]) => Promise<unknown>;
    const gate = new Promise<void>((give) => { (w as unknown as { __answer: () => void }).__answer = give; });
    (fake as unknown as { playCard: unknown }).playCard = (...a: unknown[]) => {
      fake.seed.loseNextAnswer(landed);
      const answer = real(...a);
      return gate.then(() => answer);
    };
    history.pushState(null, '', `/t/${w.__kbDemo.thread}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, went);
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/u }).click();
  await armCard(page, /^Stick Around/u);
  await page.locator('article .kb-ghost-mark').first().click();
  const form = page.getByRole('dialog', { name: 'Stick Around' });
  await form.getByRole('button', { name: /^Play as/u }).click();
  await page.keyboard.press('Escape');
  await expect(form).toBeHidden();
  await page.evaluate(() => (globalThis as unknown as { __answer: () => void }).__answer());
  await expect(page.locator(NOTICE)).toContainText('No answer came back for your Stick Around');
}

/** The page asks what came of the press, as it does when the browser is back online; it asks at most once in five seconds, so it is told until the notice changes. */
async function askAgain(page: Page, line: string) {
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator(NOTICE)).toContainText(line, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
}

/** The one notice's ink on its edge and its icon, beside the glass's own inks, and the shape of its icon. */
const look = (page: Page) => page.locator(NOTICE).evaluate((el) => {
  const ink = (name: string) => {
    const probe = document.createElement('i');
    probe.style.color = `var(--kb-glass-${name})`;
    el.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  };
  const resolved = document.createElement('i');
  resolved.style.color = 'var(--kb-edge-hi)';
  el.append(resolved);
  const edge = getComputedStyle(resolved).color;
  resolved.remove();
  const icon = el.querySelector('.kb-toast-ico')!;
  return { edge, icon: getComputedStyle(icon).color, shape: icon.innerHTML, inks: { neon: ink('neon'), salty: ink('salty'), ready: ink('ready') } };
});

for (const [size, viewport] of [['a wide screen', { width: 1440, height: 900 }], ['a phone', { width: 390, height: 844 }]] as const) {
  test(`on ${size}, a play with no answer is yellow, then cyan once it is known to have gone through, or pink once it did not`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await leaveWithNoAnswer(page, true);
    const unknown = await look(page);
    expect(new Set(Object.values(unknown.inks)).size, 'the three inks differ, so each reading can tell them apart').toBe(3);
    expect([unknown.edge, unknown.icon]).toEqual([unknown.inks.ready, unknown.inks.ready]);
    await askAgain(page, 'Your Stick Around went through');
    const worked = await look(page);
    expect([worked.edge, worked.icon]).toEqual([worked.inks.neon, worked.inks.neon]);
    await leaveWithNoAnswer(page, false);
    await askAgain(page, "Your Stick Around didn't go through");
    const didNot = await look(page);
    expect([didNot.edge, didNot.icon]).toEqual([didNot.inks.salty, didNot.inks.salty]);
    /* Where the device picks the colors, the shapes are what is left, drawn in the text's own color so they read on any ground it picks. */
    expect(new Set([unknown.shape, worked.shape, didNot.shape]).size).toBe(3);
    await page.emulateMedia({ forcedColors: 'active' });
    const line = await page.locator(`${NOTICE} .kb-toast-line`).evaluate((el) => getComputedStyle(el).color);
    expect((await look(page)).icon).toBe(line);
  });
}
