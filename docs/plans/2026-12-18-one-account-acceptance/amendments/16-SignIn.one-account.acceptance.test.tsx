/**
 * Acceptance (the one-account plan, Task 6): the time the sign-in form has been open. Under Vitest with jsdom, for the real screen, in the
 * engine's own test world.
 *
 * Not decided by the Spec, so not asserted: where `door` stands among
 * `requestCode`'s arguments (the test finds it by its shape, and reads `fake.lastDoor` for what the fake kept), the `shownFor` of a second ask, and whether `shownFor`
 * is measured from the first render of the screen or of its form (the cases wait for the form before they advance the clock).
 */
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { SignInScreen } from './SignIn.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

type Door = { readonly shownFor: number };

function open() {
  const fake = buildWorld({ registrationMode: 'invite' });
  fake.seed.account('known', { email: 'known@example.test' });
  renderIn(fake, <SignInScreen mode="sign-in" />, { path: '/sign-in' });
  return { fake };
}
/** The `door` a call to requestCode carried, found by its shape wherever it stands among the arguments. */
const doorOf = (args: readonly unknown[]): Door | undefined => args.find((a): a is Door => typeof a === 'object' && a !== null && 'shownFor' in a);
const send = async (user: ReturnType<typeof userEvent.setup>, address = 'known@example.test') => {
  await user.type(await screen.findByLabelText('Email address'), address);
  await user.click(screen.getByRole('button', { name: 'Send a code' }));
};

describe('asking for a code passes the door', () => {
  test('shownFor is a whole number of milliseconds, 0 or more, and is all the door carries', async () => {
    const { fake } = open();
    await screen.findByLabelText('Email address');
    expect(fake.lastDoor).toBeUndefined();
    const asked = vi.spyOn(fake, 'requestCode');
    await send(userEvent.setup());
    await screen.findByLabelText('Code from the email');
    expect(asked).toHaveBeenCalledTimes(1);
    const door = doorOf(asked.mock.calls[0]!);
    expect(door).toBeDefined();
    expect(Number.isInteger(door!.shownFor)).toBe(true);
    expect(door!.shownFor).toBeGreaterThanOrEqual(0);
    expect(Object.keys(door!)).toEqual(['shownFor']);
    expect(fake.lastDoor).toEqual(door);
  });

  test('a form open for 5000 ms before it is sent says so: shownFor is at least 5000', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { fake } = open();
    await screen.findByLabelText('Email address');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    const asked = vi.spyOn(fake, 'requestCode');
    await send(userEvent.setup({ advanceTimers: (ms) => { vi.advanceTimersByTime(ms); } }));
    await screen.findByLabelText('Code from the email');
    expect(doorOf(asked.mock.calls[0]!)!.shownFor).toBeGreaterThanOrEqual(5000);
    expect(fake.lastDoor!.shownFor).toBeGreaterThanOrEqual(5000);
  });

  test('a form sent at once says less than a form left open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const quick = open();
    await screen.findByLabelText('Email address');
    const first = vi.spyOn(quick.fake, 'requestCode');
    await send(userEvent.setup({ advanceTimers: (ms) => { vi.advanceTimersByTime(ms); } }));
    await screen.findByLabelText('Code from the email');
    const sentAtOnce = doorOf(first.mock.calls[0]!)!.shownFor;
    cleanup();
    localStorage.clear();
    const slow = open();
    await screen.findByLabelText('Email address');
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    const second = vi.spyOn(slow.fake, 'requestCode');
    await send(userEvent.setup({ advanceTimers: (ms) => { vi.advanceTimersByTime(ms); } }));
    await screen.findByLabelText('Code from the email');
    expect(doorOf(second.mock.calls[0]!)!.shownFor).toBeGreaterThanOrEqual(30_000);
    expect(sentAtOnce).toBeLessThan(30_000);
  });
});
