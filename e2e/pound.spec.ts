import { expect, test, type Page } from '@playwright/test';
import { START } from '../engine/ui/data/fake.ts';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';

/*
 * The Pound, walked through: a player gives a character up, another writes a letter for it, the first takes it back. The world sets no waits (`?waits=none`), as an instance may,
 * so the character can come back at once. A file is open once the letter is in, so the take-back waits for its ruling (the Pound design, section 5), which the fake's control
 * gives as the agency would.
 */
type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo };

const NAME = 'Mrs. Hooligan';

/** A walk inside the app, as a link is: a load would start the demo world over. */
const to = (page: Page, path: string) => page.evaluate((p) => { history.pushState(null, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
const signIn = (page: Page, who: 'me' | 'other') => page.evaluate((w) => {
  const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
  fake.signInAs(demo[w]);
}, who);
const card = (page: Page) => page.getByRole('tablist', { name: /^Roster, /u }).getByRole('tab', { name: new RegExp(`^${NAME.replace('.', '\\.')}`, 'u') });

test('a character is given up, written for by another player, and taken back', async ({ page }) => {
  await page.clock.install({ time: START });
  await page.goto('/characters?waits=none');
  await card(page).click();
  const panel = page.getByRole('tabpanel', { name: NAME });
  await panel.getByRole('button', { name: `Give up… ${NAME}` }).click();
  const giveUp = page.getByRole('dialog', { name: `Give up ${NAME}?` });
  await expect(giveUp).not.toContainText("You can't take it back for");
  await giveUp.getByRole('button', { name: 'Give it up' }).click();
  await expect(giveUp).toBeHidden();
  await card(page).click();
  await expect(panel.getByRole('button', { name: 'Take it back' })).toBeEnabled();

  await signIn(page, 'other');
  await page.evaluate(() => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
    fake.seed.wallet(demo.other, 100);
  });
  await to(page, '/pound');
  await page.getByRole('button', { name: `Write a letter for ${NAME}` }).click();
  const letter = page.getByRole('dialog', { name: `A letter for ${NAME}` });
  await letter.getByRole('radio').first().check({ force: true });
  await letter.getByRole('textbox', { name: 'Your letter' }).fill('I would treat her well.');
  await letter.getByRole('button', { name: 'Send the letter' }).click();
  await expect(letter).toContainText('Sent. The file closes');
  await letter.getByRole('button', { name: 'Close' }).last().click();

  await signIn(page, 'me');
  await to(page, '/characters');
  await card(page).click();
  await expect(panel).toContainText('Somebody wrote a letter for it, so a file is open.');
  await panel.getByRole('button', { name: 'Take it back if nobody is chosen' }).click();
  await expect(panel).toContainText('You get it back if nobody is chosen when the file closes');

  /* The ruling chooses nobody, so it comes back. */
  await page.evaluate(() => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
    fake.closeFile(demo.characters.hooligan, 'nobody');
  });
  await to(page, '/');
  await to(page, '/characters');
  await card(page).click();
  await expect(panel.getByRole('button', { name: `Give up… ${NAME}` })).toBeEnabled();
  await expect(panel).not.toContainText('In the Pound since');
});
