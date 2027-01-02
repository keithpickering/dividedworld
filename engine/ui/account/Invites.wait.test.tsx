/** Invites' buttons while a write or the clipboard is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Invites } from './Invites.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(button(name));
const MAKE = 'Make an invite';
const ONE = 'Reissue invite 1';
const TWO = 'Reissue invite 2';

/** Two unused invites under a cap of `cap`. */
async function open(cap = 5) {
  const settings = { invitesPerPlayer: cap };
  const fake = buildWorld(settings);
  fake.signInAs(fake.seed.account('me'));
  await fake.createInvite();
  await fake.createInvite();
  const boot = await fake.boot();
  renderIn(fake, <Invites invites={await fake.invites()} />, { path: '/settings?section=account', boot, settings });
  return fake;
}

describe('lit', () => {
  test('a Reissue: it is busy with focus, Make and the other Reissue held, and a held press calls nothing', async () => {
    const fake = await open();
    const reissue = hold(fake, 'reissueInvite');
    const make = vi.spyOn(fake, 'createInvite');
    await press(TWO);
    expect(attrs(button(TWO))).toEqual(BUSY);
    expect(attrs(button(ONE))).toEqual(HELD);
    expect(attrs(button(MAKE))).toEqual(HELD);
    expect(button(TWO)).toHaveFocus();
    await press(TWO);
    await press(ONE);
    await press(MAKE);
    expect(reissue.spy).toHaveBeenCalledTimes(1);
    expect(make).not.toHaveBeenCalled();
    await reissue.answer({ ok: false, error: 'No.' });
    for (const name of [MAKE, ONE, TWO]) expect([name, attrs(button(name))]).toEqual([name, REST]);
  });

  test('at the cap Make stays disabled while a Reissue is out', async () => {
    const fake = await open(2);
    expect(attrs(button(MAKE))).toEqual(DEAD);
    hold(fake, 'reissueInvite');
    await press(ONE);
    expect(attrs(button(MAKE))).toEqual(DEAD);
    expect(attrs(button(TWO))).toEqual(HELD);
  });

  test('Copy the link is busy with focus while the clipboard is out, writes once, and rests', async () => {
    await open();
    await press(ONE);
    await screen.findByRole('textbox', { name: 'Invite link' });
    let done!: () => void;
    const writeText = vi.fn(() => new Promise<void>((resolve) => { done = resolve; }));
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(button('Copy the link'));
    expect(attrs(button('Copy the link'))).toEqual(BUSY);
    expect(button('Copy the link')).toHaveFocus();
    expect(attrs(button(MAKE))).toEqual(REST);
    await user.click(button('Copy the link'));
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => { done(); });
    expect(attrs(button('Copy the link'))).toEqual(REST);
    expect(screen.getByRole('status')).toHaveTextContent('Copied.');
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('the others are disabled, as they were', async () => {
    const fake = await open();
    hold(fake, 'reissueInvite');
    await press(TWO);
    expect(attrs(button(TWO))).toEqual(BUSY);
    expect(attrs(button(ONE))).toEqual(DEAD);
    expect(attrs(button(MAKE))).toEqual(DEAD);
  });

  test('Copy the link waits on nothing: a second press writes again', async () => {
    await open();
    await press(ONE);
    await screen.findByRole('textbox', { name: 'Invite link' });
    const writeText = vi.fn(() => new Promise<void>(() => {}));
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(button('Copy the link'));
    expect(attrs(button('Copy the link'))).toEqual(REST);
    await user.click(button('Copy the link'));
    expect(writeText).toHaveBeenCalledTimes(2);
  });
});
