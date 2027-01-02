/** The screens that sign someone in or out, against a player held still: what each does while its landing waits, and with no player at all. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LinkPanel } from './LinkPanel.tsx';
import { OpenAccount } from './OpenAccount.tsx';
import { SignInScreen } from './SignIn.tsx';

const player = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));
vi.mock('../player.tsx', async (original) => ({ ...(await original<object>()), usePlayerIfAny: () => player.value }));

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(10); });
const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS); });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = async (name: string | RegExp) => { fireEvent.click(button(name)); await settle(); };
const held = () => ({ arriving: false, heard: null, holdArrival: () => () => {}, dropArrival: vi.fn() });

beforeEach(() => { player.value = held(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

/* The link's answer names an account and the session does not move, as while the arrival is still out. */
async function pressedLink() {
  const fake = buildWorld();
  vi.spyOn(fake, 'verifyLink').mockResolvedValue({ ok: true, value: { account: true } });
  const onAside = vi.fn();
  renderIn(fake, <LinkPanel tokenHash="t" registering={false} onAside={onAside} onRefused={() => {}} onBarred={() => {}} />);
  await settle();
  await press('Sign in');
  return onAside;
}

describe('the link\'s notice', () => {
  test('Continue waits for the landing, and sets the link aside where none comes', async () => {
    const onAside = await pressedLink();
    await press('Continue');
    expect(onAside).not.toHaveBeenCalled();
    await wait();
    expect(onAside).toHaveBeenCalledTimes(1);
  });
  test('signs out with no player to tell', async () => {
    player.value = null;
    const onAside = await pressedLink();
    await press('Not you? Sign out');
    expect(onAside).toHaveBeenCalledTimes(1);
  });
});

describe('opening the account', () => {
  async function form(opened: boolean) {
    const fake = buildWorld();
    const open = vi.spyOn(fake, 'openAccount').mockResolvedValue({ ok: true, value: { opened } });
    const out = vi.spyOn(fake, 'signOut');
    renderIn(fake, <OpenAccount />);
    await settle();
    await press('Open the account');
    return { open, out };
  }
  test('is busy while the landing waits, and a second submit asks nothing', async () => {
    const { open } = await form(true);
    expect(button('Open the account')).toHaveAttribute('aria-busy', 'true');
    fireEvent.submit(screen.getByRole('form'));
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
  });
  test('waits for no landing where nothing was opened', async () => {
    await form(false);
    expect(button('Open the account')).not.toHaveAttribute('aria-busy', 'true');
  });
  test('signs out with no player to tell, saying no failure', async () => {
    player.value = null;
    const { out } = await form(false);
    await press('Sign out');
    expect(out).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the code\'s form', () => {
  test('is busy while the landing waits, and a second submit asks nothing', async () => {
    const fake = buildWorld();
    const verify = vi.spyOn(fake, 'verifyCode').mockResolvedValue({ ok: true, value: { account: true } });
    renderIn(fake, <SignInScreen mode="sign-in" />, { path: '/sign-in' });
    await settle();
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'a@example.test' } });
    await press('Send a code');
    const code = screen.getByLabelText('Code from the email');
    fireEvent.change(code, { target: { value: '123456' } });
    await press('Sign in');
    expect(button('Sign in')).toHaveAttribute('aria-busy', 'true');
    fireEvent.submit(code.closest('form')!);
    await settle();
    expect(verify).toHaveBeenCalledTimes(1);
    /* Nor is another code sent while the board is on its way. */
    const sends = vi.spyOn(fake, 'requestCode');
    await press('Send a new code');
    expect(sends).not.toHaveBeenCalled();
    expect(button('Send a new code')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Send a new code')).not.toHaveAttribute('disabled');
    await press('Use another address');
    expect(button('Send a code'), 'a press that would do nothing looks it').toHaveAttribute('aria-busy', 'true');
    /* Enter in the field submits past the busy button. */
    fireEvent.submit(screen.getByLabelText('Email address').closest('form')!);
    await settle();
    expect(sends).not.toHaveBeenCalled();
  });
});
