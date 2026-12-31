/**
 * Acceptance (the one-account plan, Task 6): the sign-in form's hidden field and the time the form has been open. Under Vitest with jsdom, for the real screen, in the
 * engine's own test world.
 *
 * Not decided by the Spec, so not asserted: where the hidden field sits in the form, its class, how it is hidden from the eye (account.css), where `door` stands among
 * `requestCode`'s arguments (the test finds it by its shape, and reads `fake.lastDoor` for what the fake kept), the `shownFor` of a second ask, and whether `shownFor`
 * is measured from the first render of the screen or of its form (the cases wait for the form before they advance the clock).
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { SignInScreen } from './SignIn.tsx';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

type Door = { readonly shownFor: number; readonly website: string };

function open(mode: 'sign-in' | 'register' = 'sign-in') {
  const fake = buildWorld({ registrationMode: 'invite' });
  fake.seed.account('known', { email: 'known@example.test' });
  const view = renderIn(fake, <SignInScreen mode={mode} />, { path: mode === 'register' ? '/register' : '/sign-in' });
  return { fake, view };
}
/** The hidden field, once the form is on the screen. */
const hidden = async (container: HTMLElement): Promise<HTMLInputElement> => {
  await screen.findByLabelText('Email address');
  const field = container.querySelector<HTMLInputElement>('input[name="kb_xq7"]');
  if (field === null) throw new Error('the form has no input named kb_xq7');
  return field;
};
/** The `door` a call to requestCode carried, found by its shape wherever it stands among the arguments. */
const doorOf = (args: readonly unknown[]): Door | undefined => args.find((a): a is Door => typeof a === 'object' && a !== null && 'shownFor' in a && 'website' in a);
const send = async (user: ReturnType<typeof userEvent.setup>, address = 'known@example.test') => {
  await user.type(await screen.findByLabelText('Email address'), address);
  await user.click(screen.getByRole('button', { name: 'Send a code' }));
};
const agree = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('checkbox', { name: /18 or older/u }));
  await user.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
};

describe('the hidden field', () => {
  test.each(['sign-in', 'register'] as const)('%s has one input named kb_xq7, inside an element that is aria-hidden, out of the tab order, with autocomplete off', async (mode) => {
    const { view } = open(mode);
    const field = await hidden(view.container);
    expect(view.container.querySelectorAll('input[name="kb_xq7"]')).toHaveLength(1);
    expect(field.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(field.getAttribute('tabindex')).toBe('-1');
    expect(field.getAttribute('autocomplete')).toBe('off');
    expect(field.value).toBe('');
  });

  test('no label a screen reader reaches: the field has no label, no name of its own, and is not in the accessibility tree', async () => {
    const { view } = open();
    const field = await hidden(view.container);
    expect(field.labels?.length ?? 0).toBe(0);
    expect(field.hasAttribute('aria-label')).toBe(false);
    expect(field.hasAttribute('aria-labelledby')).toBe(false);
    expect(screen.queryByLabelText(/website/iu)).toBeNull();
    expect(screen.getAllByRole('textbox').includes(field)).toBe(false);
    expect(screen.queryByRole('textbox', { name: /website/iu })).toBeNull();
  });

  test('Tab never lands on it, however many times it is pressed', async () => {
    const { view } = open();
    const field = await hidden(view.container);
    const user = userEvent.setup();
    document.body.focus();
    for (let i = 0; i < 20; i++) {
      await user.tab();
      expect(document.activeElement).not.toBe(field);
    }
    for (let i = 0; i < 20; i++) {
      await user.tab({ shift: true });
      expect(document.activeElement).not.toBe(field);
    }
  });
});

describe('asking for a code passes the door', () => {
  test('shownFor is a whole number of milliseconds, 0 or more, and website is the empty string when nothing was typed in the field', async () => {
    const { fake, view } = open();
    await hidden(view.container);
    expect(fake.lastDoor).toBeUndefined();
    const asked = vi.spyOn(fake, 'requestCode');
    await send(userEvent.setup());
    await screen.findByLabelText('Code from the email');
    expect(asked).toHaveBeenCalledTimes(1);
    const door = doorOf(asked.mock.calls[0]!);
    expect(door).toBeDefined();
    expect(Number.isInteger(door!.shownFor)).toBe(true);
    expect(door!.shownFor).toBeGreaterThanOrEqual(0);
    expect(door!.website).toBe('');
    expect(fake.lastDoor).toEqual(door);
  });

  test('the field\'s value is what website carries', async () => {
    const { fake, view } = open();
    const field = await hidden(view.container);
    fireEvent.change(field, { target: { value: 'http://spam.example' } });
    const asked = vi.spyOn(fake, 'requestCode');
    await send(userEvent.setup());
    await screen.findByLabelText('Code from the email');
    expect(doorOf(asked.mock.calls[0]!)!.website).toBe('http://spam.example');
    expect(fake.lastDoor?.website).toBe('http://spam.example');
  });

  test('Register passes the door too', async () => {
    const { fake, view } = open('register');
    const field = await hidden(view.container);
    fireEvent.change(field, { target: { value: 'x' } });
    const asked = vi.spyOn(fake, 'requestCode');
    const user = userEvent.setup();
    await agree(user);
    await send(user, 'newcomer@example.test');
    await screen.findByLabelText('Code from the email');
    const door = doorOf(asked.mock.calls[0]!);
    expect(door).toBeDefined();
    expect(door!.website).toBe('x');
    expect(Number.isInteger(door!.shownFor) && door!.shownFor >= 0).toBe(true);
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
