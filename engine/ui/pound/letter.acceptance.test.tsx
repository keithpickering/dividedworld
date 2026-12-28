/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 13): the letter's dialog. The test world's price of a letter is 50 hundredths.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Letter } from './Letter.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); });

const norm = (s: string | null | undefined) => (s ?? '').replace(/[‘’]/gu, "'").replace(/\s+/gu, ' ').trim();
const body = () => norm(document.body.textContent);

async function world(options: { readonly givenUp: boolean }) {
  const settings = { systemEnabled: true };
  const fake = buildWorld(settings);
  const giver = fake.seed.account('giver');
  const me = fake.seed.account('me');
  fake.seed.wallet(me, 500);
  const spritey = fake.seed.character(giver, 'Spritey', 'face');
  fake.signInAs(giver);
  if (options.givenUp) await fake.giveUp(spritey);
  fake.signInAs(me);
  const onClose = vi.fn();
  renderIn(fake, <Letter character={spritey} onClose={onClose} />, { path: '/pound', settings });
  return { fake, spritey, onClose };
}

const box = () => screen.findByRole('textbox', { name: /^Your letter/u });
const send = () => screen.getByRole('button', { name: 'Send the letter' });
async function pickHeel() {
  const radio = screen.queryByRole('radio', { name: /Heel/u });
  if (radio) return userEvent.click(radio);
  const select = screen.queryByRole('combobox');
  if (select) return userEvent.selectOptions(select, 'Heel');
  return userEvent.click(screen.getByRole('button', { name: /^Heel/u }));
}
/** Presses Send and holds that something new is said, nothing is paid and the form stays. */
async function sendsNothing(w: Awaited<ReturnType<typeof world>>) {
  const before = document.body.textContent;
  await userEvent.click(send());
  await waitFor(() => expect(document.body.textContent).not.toBe(before));
  expect((await w.fake.wallet()).balance).toBe(500);
  expect((await w.fake.poundPage(null)).masks[0]?.file).toBeNull();
  expect(send()).toBeInTheDocument();
}

describe('the letter form', () => {
  test('is a dialog for the character, with a class to pick, the box, the price and what a letter costs, and passes axe', async () => {
    await world({ givenUp: true });
    const dialog = await screen.findByRole('dialog', { name: 'A letter for Spritey' });
    expect(await box()).toBeInTheDocument();
    expect(body()).toContain('Heel');
    expect(body()).toContain('0.50');
    expect(body()).toContain('No other player sees who wrote it.');
    expect(body()).toContain("You pay whether or not you're chosen.");
    expect(send()).toBeInTheDocument();
    expect(describeViolations(await axeViolations(dialog))).toBe('');
  });

  test('Cancel calls onClose and sends nothing', async () => {
    const w = await world({ givenUp: true });
    await userEvent.type(await box(), 'I would look after it.');
    await pickHeel();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(w.onClose).toHaveBeenCalled();
    expect((await w.fake.wallet()).balance).toBe(500);
    expect((await w.fake.poundPage(null)).masks[0]?.file).toBeNull();
  });

  test('with no class picked, Send only says what is missing', async () => {
    const w = await world({ givenUp: true });
    await userEvent.type(await box(), 'I would look after it.');
    await sendsNothing(w);
  });

  test('with a blank letter, Send only says what is missing', async () => {
    const w = await world({ givenUp: true });
    await box();
    await pickHeel();
    await userEvent.type(await box(), '   ');
    await sendsNothing(w);
  });

  test('sent, it says when the file closes', async () => {
    const w = await world({ givenUp: true });
    await userEvent.type(await box(), 'I would look after it.');
    await pickHeel();
    await userEvent.click(send());
    await waitFor(async () => expect((await w.fake.wallet()).balance).toBe(450));
    await waitFor(() => expect(body()).toMatch(/clos\w*[\s\S]{0,60}?\d/iu));
  });

  test('a character that is not in the Pound gets those words and no form', async () => {
    await world({ givenUp: false });
    await waitFor(() => expect(body()).toContain('is not in the Pound'));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send the letter' })).toBeNull();
  });
});
