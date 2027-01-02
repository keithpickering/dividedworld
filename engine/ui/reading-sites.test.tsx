/**
 * The parts of the glass's screens that read by themselves (docs/plans/2026-12-30-glass-loading-design.md, section 2.6), each drawn by
 * `Reading`: a wait says what it loads and is never a blank block, and a failed read offers Try again, which lands with focus on the part.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { pagePreferences } from './account/pagePreferences.ts';
import { SettingsScreen } from './account/Settings.tsx';
import { SignInScreen } from './account/SignIn.tsx';
import { NewCharacter } from './characters/NewCharacter.tsx';
import { Letter } from './pound/Letter.tsx';
import { buildWorld, renderIn, testInstance } from './test-world.tsx';
import { WelcomeScreen } from './welcome/Welcome.tsx';

/* The page holds the choices of the last account it read, and these worlds share account ids. */
afterEach(() => { cleanup(); vi.restoreAllMocks(); pagePreferences.clear(); });

const never = <T,>() => new Promise<T>(() => {});
const says = async (words: string) => {
  const status = await screen.findByText(words);
  expect(status).toHaveAttribute('role', 'status');
  const part = status.closest('.kb-reading')!;
  expect(part).toHaveAttribute('aria-busy', 'true');
  expect(part.querySelector('.kb-spinner')).not.toBeNull();
  return part;
};
const signedIn = () => {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  return fake;
};
/** A read that fails until Try again is pressed, then answers: other parts of the page may ask for the same one. */
function failing<T extends object, K extends keyof T>(fake: T, read: K) {
  const real = (fake[read] as (...args: unknown[]) => Promise<unknown>).bind(fake);
  const gate = { answering: false };
  vi.spyOn(fake, read as never).mockImplementation(((...args: unknown[]) => (gate.answering ? real(...args) : Promise.reject(new Error('down')))) as never);
  return gate;
}
/** Presses Try again with focus on it, then waits for `landed`. */
async function retried(gate: { answering: boolean }, landed: () => Promise<unknown>) {
  const again = await screen.findByRole('button', { name: 'Try again' });
  gate.answering = true;
  again.focus();
  fireEvent.click(again);
  await landed();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  await waitFor(() => expect(document.activeElement).toHaveClass('kb-reading'));
}

describe('Sign in and Register', () => {
  test('the session unknown is said', async () => {
    const fake = buildWorld();
    vi.spyOn(fake, 'session').mockReturnValue(never());
    renderIn(fake, <SignInScreen mode="sign-in" />, { path: '/sign-in' });
    await says('Loading the sign-in page.');
  });

  test('Register with no link, on its way on, is said', async () => {
    renderIn(buildWorld(), <SignInScreen mode="register" />, { path: '/register' });
    await says('Loading the next page.');
  });
});

describe('Settings', () => {
  test('the session unknown is said', async () => {
    const fake = buildWorld();
    vi.spyOn(fake, 'session').mockReturnValue(never());
    renderIn(fake, <SettingsScreen />, { path: '/settings' });
    await says('Loading your settings.');
  });

  test('unread preferences are said under the section\'s heading', async () => {
    const fake = signedIn();
    vi.spyOn(fake, 'preferences').mockReturnValue(never());
    renderIn(fake, <SettingsScreen />, { path: '/settings' });
    await says('Loading your settings.');
    expect(screen.getByRole('heading', { level: 2, name: 'Accessibility' })).toBeInTheDocument();
  });

  test('a failed read of the preferences offers Try again', async () => {
    const fake = signedIn();
    const gate = failing(fake, 'preferences');
    renderIn(fake, <SettingsScreen />, { path: '/settings' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Your settings could not be read right now\.$/u);
    await retried(gate, () => screen.findByRole('radiogroup', { name: 'Smoke' }));
  });

  test('the connected accounts and the invites without the page\'s document are said', async () => {
    const fake = signedIn();
    renderIn(fake, <SettingsScreen />, { path: '/settings?section=account', instance: { ...testInstance, providers: ['discord'] }, boot: await fake.boot() });
    await says('Loading your connected accounts.');
    await says('Loading your invites.');
  });
});

describe('the welcome', () => {
  test('the session unknown is said', async () => {
    const fake = buildWorld();
    vi.spyOn(fake, 'session').mockReturnValue(never());
    renderIn(fake, <WelcomeScreen />, { path: '/welcome' });
    await says('Loading the welcome page.');
  });

  test('a failed read of the preferences offers Try again', async () => {
    const fake = signedIn();
    const gate = failing(fake, 'preferences');
    renderIn(fake, <WelcomeScreen />, { path: '/welcome' });
    await retried(gate, () => screen.findByRole('radiogroup', { name: 'Motion' }));
  });
});

describe('a new character', () => {
  test('the wait is said', async () => {
    const fake = buildWorld();
    vi.spyOn(fake, 'session').mockReturnValue(never());
    renderIn(fake, <NewCharacter />, { path: '/characters/new' });
    await says('Loading your characters.');
  });
});

describe('the letter', () => {
  test('the read is said', async () => {
    const fake = signedIn();
    vi.spyOn(fake, 'poundPage').mockReturnValue(never());
    renderIn(fake, <Letter character="nobody" onClose={() => {}} />, { path: '/pound' });
    await says('Loading the letter form.');
  });

  test('Try again keeps focus through the retry, and the part takes it when it lands', async () => {
    const fake = signedIn();
    const real = fake.poundPage.bind(fake);
    let answer: () => void = () => {};
    vi.spyOn(fake, 'poundPage').mockRejectedValueOnce(new Error('down'))
      .mockImplementation((before) => new Promise((done) => { answer = () => done(real(before)); }));
    renderIn(fake, <Letter character="nobody" onClose={() => {}} />, { path: '/pound' });
    const dialog = await screen.findByRole('dialog');
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/^That did not load\. Check your connection\.$/u);
    again.focus();
    fireEvent.click(again);
    await says('Loading the letter form.');
    expect(again).toHaveFocus();
    answer();
    await screen.findByText('That character is not in the Pound.');
    await waitFor(() => expect(document.activeElement).toHaveClass('kb-reading'));
  });
});
