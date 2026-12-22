import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The core flows by keyboard alone. Already covered, and not repeated here:
 *   reply  - e2e/compose.spec.ts "replies with the keyboard only"
 *   Turn   - e2e/characters.spec.ts "asks for a Turn, sees it pending, and withdraws it, with the keyboard alone"
 * The gaps this file fills: read a thread from the index, react, and spin.
 */

/** Tab forward until `target` has focus, the way a player would reach it. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 300; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('reads a thread: from the index to a board, to a thread, and on to the next page, with keys only', async ({ page }) => {
  await page.goto('/');
  const board = page.getByRole('link', { name: /general/iu }).first();
  await tabTo(page, board);
  await page.keyboard.press('Enter');
  const thread = page.getByRole('link', { name: 'The long one', exact: true });
  await tabTo(page, thread);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
  await expect(page.locator('#post-1')).toBeVisible();
  const more = page.getByRole('link', { name: 'Continue to page 2' }).first();
  await tabTo(page, more);
  await page.keyboard.press('Enter');
  await expect(page.locator('#post-40')).toHaveCount(1);
  await expect(page).toHaveURL(/\?page=2$/u);
  /* A post's permalink is a link: the keyboard can reach it and it lands on that post. */
  const link = page.locator('#post-23').getByRole('link', { name: 'Permalink to post #23' });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\?page=2#post-23$/u);
});

test('reacts: opens the picker from the keyboard, moves with arrows, chooses with Enter, and focus comes back', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  const post = page.locator('#post-3'); // Spritey's reply to nobody: another player's character, so it has a React button
  const react = post.getByRole('button', { name: 'React' });
  await expect(react).toBeVisible();
  await tabTo(page, react);
  await page.keyboard.press('Enter');
  const picker = page.getByRole('dialog', { name: /^React to / });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('status')).toContainText('3 of 3 left');
  /* Focus is already on a kind; the arrows move it, Enter leaves the reaction. */
  const kinds = picker.locator('.kb-picker-kind');
  await expect(kinds.first()).toBeFocused();
  const first = await page.evaluate(() => document.activeElement?.getAttribute('data-kb-reaction'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  const moved = await page.evaluate(() => document.activeElement?.getAttribute('data-kb-reaction'));
  expect(moved).not.toBe(first);
  await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  await expect(react).toBeFocused();
  /* One reaction is spent: the picker says so when it is opened again, and Esc closes it. */
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: /^React to / }).getByRole('status')).toContainText('2 of 3 left');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /^React to / })).toBeHidden();
  await expect(react).toBeFocused();
});

test('plays a card by keyboard: the HUD\'s Hand, a card armed, the glass tile on a post, the form, and Esc puts the armed card back', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  const post = page.locator('#post-3');
  /* The post's row has no "Play card" (the owner: a game act is glass): the hand is the HUD's. */
  await expect(post.getByRole('button', { name: 'Play card' })).toHaveCount(0);
  const handButton = page.getByRole('button', { name: /^Hand, \d+ postcards?$/ });
  await tabTo(page, handButton);
  await page.keyboard.press('Enter');
  /* On the Main board the hand is a modal dialog (the hand-arc design, section 3), and focus goes to its first card, past the strip of chips that stands before the cards (the hand finder, docs/plans/2026-12-18-hand-finder-design.md, section 2). */
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  await expect(hand.getByRole('listitem').getByRole('button').first()).toBeFocused();
  const card = hand.getByRole('button', { name: /^Whoops!, Salty\b/ }).first();
  await tabTo(page, card);
  await page.keyboard.press('Enter');
  /* Arming closes the arc and leaves focus on the hand button. */
  await expect(hand).toBeHidden();
  await expect(handButton).toBeFocused();
  /* Armed: each post it can land on offers the ghost mark, a real button the keyboard reaches. */
  const here = post.getByRole('button', { name: /^Play Whoops! on post \d+$/u });
  await expect(here).toBeVisible();
  await tabTo(page, here);
  await page.keyboard.press('Enter');
  const form = page.getByRole('dialog', { name: 'Whoops!' });
  await expect(form).toBeVisible();
  /* Esc leaves the form, and focus returns to the ghost mark that opened it. */
  await page.keyboard.press('Escape');
  await expect(form).toBeHidden();
  await expect(here).toBeFocused();
  /* The card is still armed: Esc puts it back and the post's tile with it. */
  await expect(here).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(here).toBeHidden();
});

test('spins: opens the form from a post, types a title, sends with Enter, and lands on ORIGIN', async ({ page }) => {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  const post = page.locator('#post-1');
  const open = post.getByRole('button', { name: 'Spin thread' });
  await tabTo(page, open);
  await page.keyboard.press('Enter');
  const title = post.getByLabel('Thread title');
  await expect(title).toBeFocused();
  await page.keyboard.type('Spun by keyboard');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Spun by keyboard' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Origin' })).toBeFocused();
});

/*
 * On the Phone board's layout the sheet is put away once a card is armed (Hud.tsx), and the sheet held focus: a keyboard
 * player who armed a card must land on the hand button (now "Armed · X"), not on the page.
 */
test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('arming a card from the hand\'s sheet leaves focus on the hand button', async ({ page }) => {
    await page.goto('/b/general');
    await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
    const handButton = page.getByRole('button', { name: /^Hand, \d+ postcards?$/ });
    await tabTo(page, handButton);
    await page.keyboard.press('Enter');
    /* The hand is a dialog on the phone too (docs/plans/2026-11-13-phone-hand-design.md, section 4), and opening it focuses its first card. */
    const hand = page.getByRole('dialog', { name: 'Your hand' });
    const card = hand.getByRole('button', { name: /^Whoops!, Salty\b/ }).first();
    await expect(hand.getByRole('button', { name: /^Stick Around, Sweet\b/ }).first()).toBeFocused();
    await tabTo(page, card);
    await page.keyboard.press('Enter');
    await expect(hand).toBeHidden();
    await expect(page.getByRole('button', { name: /^Armed · Whoops!/ })).toBeFocused();
  });
});
