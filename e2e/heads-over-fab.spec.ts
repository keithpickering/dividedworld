import { expect, test, type Page } from '@playwright/test';

/**
 * Heads Will Roll and Feelin' Fab on one post (issue #2204), as a browser paints them: the foil is what shows, whichever was played last, and the words wear the ink made for it.
 * The story is `WithFab` in instances/divided-world/ui/heads-will-roll/HeadsWillRoll.board.stories.tsx. The order of the slots is Vitest's (Effect.test.tsx beside it); what is here is what the
 * cascade decides: the words' color, a link's and the shadow, and the lifted view (Stick Around), where each card keeps its own slot and the bands do not order them.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });

const SPACE = { ink: 'rgb(242, 245, 255)' };

async function open(page: Page, mode: 'light' | 'dark', bright: boolean) {
  await page.goto('/?fixture=boards&story=boards-31-heads-will-roll--with-fab');
  await expect(page.locator('[data-story-box] .dw-hwr-ground')).toHaveCount(6, { timeout: 20_000 });
  await expect(page.locator('[data-story-box] .dw-fab-foil')).toHaveCount(5);
  await page.evaluate(([m, b]) => {
    document.documentElement.setAttribute('data-kb-mode', m as string);
    if (b) document.documentElement.setAttribute('data-kb-effects', 'bright'); else document.documentElement.removeAttribute('data-kb-effects');
  }, [mode, bright] as const);
}

/** The words' color, a link's and the shadow in a box, and the backdrop on top at a clear corner of it, found with the pointer let through to nothing else. */
const read = (page: Page, name: string) => page.locator(`[data-story-box="${name}"]`).evaluate((box) => {
  const words = getComputedStyle(box.querySelector('.dw-hwr-words p')!);
  const a = box.querySelector('.dw-hwr-words a');
  const grounds = [...box.querySelectorAll<HTMLElement>('.dw-hwr-ground, .dw-fab-foil')];
  for (const g of grounds) g.style.pointerEvents = 'auto';
  const at = grounds.at(-1)!;
  at.scrollIntoView({ block: 'center' });
  const r = at.getBoundingClientRect();
  const top = document.elementsFromPoint(r.right - 6, r.bottom - 6).find((e) => e.closest('.dw-hwr-ground, .dw-fab-foil'));
  for (const g of grounds) g.style.removeProperty('pointer-events');
  return { top: top?.closest('.dw-fab-foil') ? 'foil' : top ? 'sky' : 'none', ink: words.color, shadow: words.textShadow, link: a ? getComputedStyle(a).color : null };
});

const token = (page: Page, name: string) => page.evaluate((n) => {
  const probe = document.createElement('i');
  probe.style.color = `var(${n})`;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}, name);

for (const [mode, bright] of [['light', false], ['dark', false], ['light', true]] as const) {
  test(`${mode}${bright ? ', Brighter effects' : ''}: the foil shows over space in either play order, in the body and lifted, and the words wear its ink`, async ({ page }) => {
    await open(page, mode, bright);
    const ink = await token(page, bright ? '--kb-bright-ink' : '--kb-fg');
    const link = await token(page, bright ? '--kb-bright-ink' : '--kb-link');
    const halo = await token(page, bright ? '--kb-bright-outline' : '--kb-bg');
    for (const name of ['body-after', 'body-before', 'lifted-after', 'lifted-before']) {
      await expect.poll(async () => { const { shadow, ...rest } = await read(page, name); return { ...rest, halo: shadow.includes(halo) }; }, { message: name }).toEqual({ top: 'foil', ink, link, halo: true });
    }
  });
}

test("an ORIGIN box and the post around it each answer for themselves: space keeps space's ink where only the other wears a foil", async ({ page }) => {
  await open(page, 'light', false);
  expect(await read(page, 'origin'), 'space in the box, a foil around it').toMatchObject({ top: 'sky', ink: SPACE.ink });
  const around = page.locator('[data-story-box="around"]');
  expect(await around.locator('.dw-hwr-words p').first().evaluate((p) => getComputedStyle(p).color), 'space around the box, a foil in it').toBe(SPACE.ink);
});
