import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * A tip that is up goes when its effect finishes for everyone, and the live effect's tip follows after the usual wait (issue #2450): the Hot Box's smoke is cleared by the post's own author, on another screen, while its tip
 * shows, over a post that still wears Graffiti's wall. In the app, under the site's own content security policy (Playwright's default; nothing here bypasses it). The store's part, and an effect whose time runs out, are
 * engine/ui/cards/cue-pile.test.tsx's.
 */
const SMOKE = 'Part the smoke!';
const WALL = 'Tag the wall, or scrub it!';
const SAID = 'The post with smoke over its wall, long enough to hold a few words of each.';

const tip = (page: Page) => page.locator('.kb-cue-words');

test('the smoke cleared for everyone while its tip is up: the tip goes with it, and the wall\'s comes next', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const { thread, smoke } = await page.evaluate((said) => {
    const { __kbFake: fake, __kbDemo: { characters } } = globalThis as E2eWindow;
    const made = fake.seed.thread('general', characters.spritey, 'Smoked', 'The thread the post is in.');
    const target = fake.seed.post(made.thread, characters.pipewrench, said);
    const caster = fake.seed.character(fake.seed.account('smoke-caster', { seasoned: true }), 'Casty', 'face');
    const at = Date.now() - 86_400_000;
    const [, top] = ['graffiti', 'hot-box'].map((card, i) => fake.seed.card(caster, target, card, { layer: i + 1, live: true, config: {}, message: 'Here', id: `00000000-0000-4000-8000-000000000e0${i + 1}`, at, ends: new Date(at + 7 * 86_400_000).toISOString() }));
    return { thread: made.thread, smoke: top! };
  }, SAID);
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  const post = page.locator('article', { hasText: SAID }).last();
  await expect(post).toBeVisible({ timeout: 20_000 });
  await post.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(tip(page)).toHaveText([SMOKE], { timeout: 10_000 });

  await page.evaluate(async (play) => {
    const { __kbFake: fake, __kbDemo: { characters, me } } = globalThis as E2eWindow;
    fake.signInAs(me);
    const saved = await fake.saveEffect(play, characters.pipewrench, { clean: true });
    if (!saved.ok) throw new Error(JSON.stringify(saved));
  }, smoke);
  /* Gone at once (a slow machine may find the next one up already); then the one whose effect is still there. */
  await expect(tip(page)).not.toHaveText([SMOKE], { timeout: 1000 });
  await expect(tip(page)).toHaveText([WALL], { timeout: 5000 });
});
