import { expect, test, type Page } from '@playwright/test';

/**
 * The haze under a layer that covers the page (#1495, the owner's answer of 2026-12-08; engine/ui/glass/smoke-hold.ts): while the pack opening is up the
 * drifting layers are paused, which holds each one's frame where it was, and when the opening is gone they drift on from there with no jump. The machine is the
 * board story of the packs, the root marked for Smooth the way Settings marks it.
 */
test.use({ bypassCSP: true, reducedMotion: 'no-preference' });

type Layer = { id: string; state: string; x: number; rate: number };

/** Each drifting layer's (named once, as it is first seen: a window that mounts later brings layers of its own) play state, how far it has slid, and the most it can slide in a second (its travel over its run, doubled for the ease). */
const layers = (page: Page): Promise<Layer[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el, n) => {
  el.dataset.holdId ??= `${n}-${Math.random()}`;
  const cs = getComputedStyle(el);
  const travel = parseFloat(el.style.getPropertyValue('--kb-field-travel'));
  const seconds = parseFloat(el.style.getPropertyValue('--kb-field-seconds'));
  return { id: el.dataset.holdId, state: cs.animationPlayState, x: new DOMMatrix(cs.transform).m41, rate: (2 * travel) / seconds };
}));

/** Resolves once every layer's animation is paused and no longer pending, and a frame has been drawn since: a CSS animation told to pause holds its time at the next frame. */
const settled = (page: Page): Promise<void> => page.evaluate(async () => {
  await Promise.all([...document.querySelectorAll('.kb-smoke-layer')].flatMap((el) => el.getAnimations()).map((a) => a.ready));
  await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
});

test('the pack opening holds the haze where it was, and it drifts on from there with no jump', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto('/?fixture=boards&story=boards-booster-packs--machine');
  await page.evaluate(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', 'smooth'); });
  await expect.poll(async () => (await layers(page)).length).toBeGreaterThan(0);
  expect((await layers(page)).every((l) => l.state === 'running'), 'the haze drifts at rest').toBe(true);

  const slot = page.getByRole('button', { name: /^Buy Booster, 3\.00 orbs/ });
  await slot.click();
  await page.getByRole('button', { name: 'Buy Booster · 3.00' }).click();
  await expect(page.getByRole('dialog', { name: 'Opening a Booster' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
  /* A pause takes hold on the next frame, not when the attribute lands: a layer's animation is held once it is ready (not pending), and only then is where it stands read. */
  await settled(page);
  const held = await layers(page);
  expect(held.length).toBeGreaterThan(0);
  expect(held.map((l) => l.state), 'every layer is paused under the opening').toEqual(held.map(() => 'paused'));
  await page.waitForTimeout(700);
  const still = (await layers(page)).filter((l) => held.some((h) => h.id === l.id));
  expect(still.length, 'the layers seen at the start are still there').toBe(held.length);
  expect(still.map((l) => l.x), 'no layer slid while held').toEqual(held.map((l) => l.x));

  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-opening-layer')).toHaveCount(0, { timeout: 5000 });
  const all = await layers(page);
  expect(all.map((l) => l.state), 'the haze drifts again once the opening is gone').toEqual(all.map(() => 'running'));
  const again = all.filter((l) => held.some((h) => h.id === l.id));
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-smoke-held', '');
  /* No jump: since the hold, each layer has moved by no more than it can in the time between the two reads (the exit's seconds at most). */
  again.forEach((l) => expect(Math.abs(l.x - held.find((h) => h.id === l.id)!.x), `layer ${l.id} between the hold and the resume`).toBeLessThanOrEqual(l.rate * 1.5));
  /* And it does drift: given a second more, some layer has moved. */
  await page.waitForTimeout(1500);
  const later = await layers(page);
  expect(later.some((l) => { const was = again.find((a) => a.id === l.id); return was !== undefined && l.x !== was.x; }), 'a layer drifts after the resume').toBe(true);
});
