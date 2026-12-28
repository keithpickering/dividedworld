import { expect, test, type Page } from '@playwright/test';
import { move } from '../engine/ui/glass/moves.ts';

/**
 * A press made while a glass screen is entering lands on what was under the pointer at rest (the glass entrances plan, Task 4, "Ending early").
 * A part still waiting for its beat is clipped away, and a clipped part does not answer a pointer: the press goes to what lies behind it, and the
 * click that follows would go there too. The entrance ends in that pointerdown and its click is carried to the part that was pressed (enter.ts
 * `keepPress`). The entrance is held at its first frame (every animation of the glass's moves paused as it is made), so the card the button sits
 * in is wholly clipped when the pointer goes down, as a press in the first half second of a real entrance finds it.
 */
test.use({ deviceScaleFactor: 1 });

async function hold(page: Page) {
  await page.addInitScript(() => {
    const real = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes: Keyframe[], options?: KeyframeAnimationOptions) {
      const a = real.call(this, keyframes, options);
      /* The glass's moves are filled backwards (moves.ts); motion's own animations are not held. */
      if (options?.fill === 'backwards') a.pause();
      return a;
    } as typeof Element.prototype.animate;
  });
}

/** The first Turn button in a roster card the entrance is holding clipped, scrolled into view where it needs it, and where its box is. */
async function target(page: Page) {
  const button = (await page.evaluateHandle(() => {
    const cards = [...document.querySelectorAll('.kb-glass-screen .kb-glass-pane')].filter((p) => p.getAnimations().some((a) => a.playState === 'paused'));
    return cards.flatMap((p) => [...p.querySelectorAll<HTMLButtonElement>('button:not([disabled])')]).find((b) => b.textContent?.startsWith('Turn')) ?? null;
  })).asElement();
  expect(button, 'a Turn button in a card the entrance is holding').not.toBeNull();
  await button!.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await button!.boundingBox())!;
  return { button: button!, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function held(page: Page) {
  /* The pane is held clipped, wholly: the entrance has not begun to show it. */
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.kb-glass-screen .kb-roster-card')].some((c) => c.getAnimations().some((a) => a.playState === 'paused')))).toBe(true);
}

test('on a desktop, a click on a roster card\'s Turn button, still clipped by its entrance, opens the Turn dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await hold(page);
  await page.goto('/characters');
  await held(page);
  const { button, x, y } = await target(page);
  /* What the pointer finds there is not the pane: it is clipped away. */
  expect(await button.evaluate((el, [px, py]) => document.elementFromPoint(px!, py!)?.closest('.kb-glass-pane') !== el.closest('.kb-glass-pane'), [x, y])).toBe(true);
  await page.mouse.click(x, y);
  await expect(page.getByRole('dialog', { name: /^Turn / })).toBeVisible();
  /* The entrance ended in that press: nothing is left held. */
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('.kb-glass-screen .kb-roster-card').length > 0 && [...document.querySelectorAll('.kb-glass-screen .kb-roster-card')].every((c) => c.getAnimations().length === 0))).toBe(true);
});

test.describe('on a phone', () => {
  /* A phone's 844px and the 72px of the strip of the Characters pages under the bar (the Pound plan, Task 14): the card's buttons begin inside the window, so the entrance holds them. */
  test.use({ viewport: { width: 390, height: 916 }, isMobile: true, hasTouch: true });
  test('a tap on a roster card\'s Turn button, still clipped by its entrance, opens the Turn dialog', async ({ page }) => {
    await hold(page);
    await page.goto('/characters');
    await held(page);
    const { button, x, y } = await target(page);
    expect(await button.evaluate((el, [px, py]) => document.elementFromPoint(px!, py!)?.closest('.kb-glass-pane') !== el.closest('.kb-glass-pane'), [x, y])).toBe(true);
    /* Chrome adjusts a touch toward a pressable part near it, so a tap can find a clipped button where a click cannot (this passes without the carry too); the desktop's click is the one that fails without it. */
    await page.touchscreen.tap(x, y);
    await expect(page.getByRole('dialog', { name: /^Turn / })).toBeVisible();
  });
});

test('cross is drawn at the turn the element sets, and at none by default: a var() in a keyframe resolves in the browser', async ({ page }) => {
  await page.goto('/characters');
  const { keyframes } = move('cross', 400, { ease: 'linear' });
  const matrices = await page.evaluate((frames) => {
    const at = (turn: string | null) => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;top:0;left:0;width:100px;height:4px;opacity:0';
      if (turn) el.style.setProperty('--kb-move-turn', turn);
      document.body.append(el);
      const a = el.animate(frames, { duration: 400, easing: 'linear' });
      a.pause();
      a.currentTime = 200;
      const got = [getComputedStyle(el).transform, getComputedStyle(el).opacity];
      a.cancel();
      el.remove();
      return got;
    };
    return { plain: at(null), turned: at('-64deg') };
  }, keyframes as Keyframe[]);
  /* matrix(a, b, c, d, tx, ty): a rotation has b of its sine; at half way scaleX is 1. */
  const b = (m: string) => Number(m.replace(/^matrix\(/u, '').split(',')[1]);
  expect(b(matrices.plain[0]!)).toBe(0);
  expect(b(matrices.turned[0]!)).toBeCloseTo(Math.sin((-64 * Math.PI) / 180), 3);
  /* Its last frame names no opacity, so it ends at the element's own. */
  expect(matrices.plain[1]).toBe('1');
});
