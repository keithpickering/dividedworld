import { useState } from 'react';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOST_ANSWER } from '../data/api.ts';
import { TEST_CODE, TEST_LINK } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LinkHandProvider } from './LinkHand.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { useSession } from './session.ts';
import { SignInScreen } from './SignIn.tsx';
import { sentence } from '../glass/sentence.ts';
import { readEntrants } from '../glass/entrants.ts';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function world(mode: 'open' | 'invite' | 'closed' = 'invite') {
  const fake = buildWorld({ registrationMode: mode });
  const known = fake.seed.account('known', { email: 'known@example.test' });
  return { fake, known };
}
const open = (w: ReturnType<typeof world>, mode: 'sign-in' | 'register', path = mode === 'register' ? '/register' : '/sign-in', registrationMode?: 'open' | 'invite' | 'closed') =>
  renderIn(w.fake, <SignInScreen mode={mode} />, { path, settings: registrationMode ? { registrationMode } : undefined });

/** Checks both boxes Register asks for: that the player is 18 or older, and that they agree to the code of conduct. */
const agree = async () => {
  await userEvent.click(await screen.findByRole('checkbox', { name: /18 or older/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
};

const ask = async (email: string) => {
  await userEvent.type(await screen.findByLabelText('Email address'), email);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
};

describe('Sign in', () => {
  test('reads the session from the player\'s provider, and asks the backend for it once', async () => {
    const w = world();
    const session = vi.spyOn(w.fake, 'session');
    open(w, 'sign-in');
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect(session).toHaveBeenCalledTimes(1);
  });


  test('says exactly the same words, and shows the same screen, for an address with an account and one without', async () => {
    const a = world();
    const first = open(a, 'sign-in');
    await ask('known@example.test');
    await screen.findByLabelText('Code from the email');
    const known = first.container.innerHTML;
    cleanup();
    localStorage.clear();
    const b = world();
    const second = open(b, 'sign-in');
    await ask('stranger@example.test');
    await screen.findByLabelText('Code from the email');
    expect(second.container.innerHTML.replace('stranger@example.test', 'known@example.test')).toBe(known);
    expect(known).not.toMatch(/no such account|not registered|does not exist/iu);
  });

  test('offers a way to reach a person, to a player who cannot sign in', async () => {
    open(world(), 'sign-in');
    expect(await screen.findByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
    cleanup();
    open(world(), 'register');
    expect(await screen.findByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
    cleanup();
    open(world('closed'), 'register');
    expect(await screen.findByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
  });

  test('says honestly how a new player gets in: one plain lead, and the aside says Register takes an invite', async () => {
    open(world(), 'sign-in');
    expect(await screen.findByText('No password. We email you a code and a link; either one signs you in.')).toBeInTheDocument();
    const aside = screen.getByRole('complementary', { name: 'Other ways in' });
    expect(within(aside).getByText('Registering takes an invite from someone who plays. The same email code signs you in after.')).toBeInTheDocument();
  });

  test('the other ways in are an aside with its headings: New here? and Stuck? on Sign in, Already playing? and Stuck? on Register', async () => {
    open(world(), 'sign-in');
    const aside = await screen.findByRole('complementary', { name: 'Other ways in' });
    expect(within(aside).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['New here?', 'Stuck?']);
    expect(within(aside).getByText('No code arrived, or the link has expired. The admins can help.')).toBeInTheDocument();
    expect(within(aside).getByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
    cleanup();
    open(world(), 'register');
    const other = await screen.findByRole('complementary', { name: 'Other ways in' });
    expect(within(other).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Already playing?', 'Stuck?']);
    expect(within(other).getByText('Sign in with the email you registered.')).toBeInTheDocument();
  });

  test('Sign in has one link to Register, a secondary button in the aside; Register has one to Sign in', async () => {
    open(world(), 'sign-in');
    const register = await screen.findAllByRole('link', { name: 'Register' });
    expect(register).toHaveLength(1);
    expect(register[0]).toHaveAttribute('data-kb-kind', 'secondary');
    expect(register[0]!.closest('aside')).not.toBeNull();
    cleanup();
    open(world(), 'register');
    const signIn = await screen.findAllByRole('link', { name: 'Sign in' });
    expect(signIn).toHaveLength(1);
    expect(signIn[0]).toHaveAttribute('data-kb-kind', 'secondary');
    expect(signIn[0]!.closest('aside')).not.toBeNull();
  });

  test('Register says its lead, the invite note under the filled invite, and the 18+ line as a regular check with its acknowledgement under it', async () => {
    open(world(), 'register', '/register?invite=ab12cd34');
    expect(await screen.findByText('No password. We email you a code and a link; either one makes your account.')).toBeInTheDocument();
    expect(screen.getByText('Registration is by invite for now. Your invite link filled this in.')).toBeInTheDocument();
    const box = screen.getByRole('checkbox', { name: 'I am 18 or older.' });
    expect(box.closest('label')).toHaveTextContent(/^I am 18 or older\.$/u);
    expect(screen.getByText('An acknowledgement, nothing legally binding.')).toBeInTheDocument();
  });

  test('the invite note says the link filled it in only when one did; open and closed Register have none', async () => {
    open(world(), 'register', '/register');
    expect(await screen.findByText('Registration is by invite for now. A player gives you a link; its code is filled in for you.')).toBeInTheDocument();
    expect(screen.queryByText(/Your invite link filled this in/u)).toBeNull();
    cleanup();
    open(world('open'), 'register', '/register', 'open');
    await screen.findByLabelText('Email address');
    expect(screen.queryByText(/Registration is by invite/u)).toBeNull();
    cleanup();
    open(world('closed'), 'register', '/register', 'closed');
    await screen.findByLabelText('Email address');
    expect(screen.queryByText(/Registration is by invite/u)).toBeNull();
  });

  test('a code signs a known address in, by keyboard alone', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    await userEvent.type(await screen.findByLabelText('Code from the email'), `${TEST_CODE}{Enter}`);
    await waitFor(async () => expect((await w.fake.session()).account).toBe(w.known));
  });

  test('a wrong code says so in the server\'s words, and the field is focused and selected for the next try', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    const field = (await screen.findByLabelText('Code from the email')) as HTMLInputElement;
    await userEvent.type(field, '000000{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('That code does not match, or it has expired: ask for a new one');
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);
  });

  test('asking again calls requestCode again and says so in its own line, in a region that is always there', async () => {
    const w = world();
    const spy = vi.spyOn(w.fake, 'requestCode');
    open(w, 'sign-in');
    await ask('known@example.test');
    const status = await screen.findByRole('status');
    expect(status).not.toHaveTextContent('Another code was asked for.');
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(spy).toHaveBeenLastCalledWith('known@example.test', null, null, null, expect.objectContaining({ website: '' }));
    await waitFor(() => expect(status).toHaveTextContent('Another code was asked for.'));
    expect(screen.getByRole('status')).toBe(status);
  });

  test('the code field is a numeric one-time code, and a pasted code with a space signs in', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    const field = await screen.findByLabelText('Code from the email');
    expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    expect(field).toHaveAttribute('inputmode', 'numeric');
    await userEvent.click(field);
    await userEvent.paste('123 456');
    await userEvent.keyboard('{Enter}');
    await waitFor(async () => expect((await w.fake.session()).account).toBe(w.known));
  });

  test('a code of seven to ten digits is sent as typed, never refused by the screen', async () => {
    const w = world();
    const spy = vi.spyOn(w.fake, 'verifyCode');
    open(w, 'sign-in');
    await ask('known@example.test');
    await userEvent.type(await screen.findByLabelText('Code from the email'), '12345678{Enter}');
    await waitFor(() => expect(spy).toHaveBeenCalledWith('known@example.test', '12345678'));
    expect(await screen.findByRole('alert')).toHaveTextContent('That code does not match, or it has expired: ask for a new one');
  });

  test('the send is a busy button while the server answers: aria-busy, its name kept, a second press asks once, and no Sending… line', async () => {
    const w = world();
    let release!: () => void;
    const real = w.fake.requestCode.bind(w.fake);
    const spy = vi.spyOn(w.fake, 'requestCode').mockImplementation((email, invite, next) => new Promise((resolve) => { release = () => resolve(real(email, invite, next)); }));
    open(w, 'sign-in');
    await ask('known@example.test');
    const send = screen.getByRole('button', { name: 'Send a code' });
    expect(send).toHaveAttribute('aria-busy', 'true');
    expect(send).toBeEnabled();
    expect(screen.getByRole('form', { name: 'Sign in' })).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(send);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Sending…')).toBeNull();
    release();
    await screen.findByLabelText('Code from the email');
  });

  test('the sign-in button is busy while the code is checked, keeps its name, and no Checking the code… line shows', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    const field = await screen.findByLabelText('Code from the email');
    let release!: () => void;
    const real = w.fake.verifyCode.bind(w.fake);
    const spy = vi.spyOn(w.fake, 'verifyCode').mockImplementation((email, code) => new Promise((resolve) => { release = () => resolve(real(email, code)); }));
    await userEvent.type(field, TEST_CODE);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const signIn = screen.getByRole('button', { name: 'Sign in' });
    expect(signIn).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(signIn);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Checking the code…')).toBeNull();
    release();
    await waitFor(async () => expect((await w.fake.session()).account).toBe(w.known));
  });

  test('a request that gets no answer ends the wait and says so', async () => {
    const w = world();
    w.fake.requestCode = () => Promise.reject(new Error('offline'));
    open(w, 'sign-in');
    await ask('known@example.test');
    expect(await screen.findByRole('alert')).toHaveTextContent(/no answer came back/iu);
    expect(screen.getByRole('button', { name: 'Send a code' })).toBeEnabled();
  });

  test('a verify that gets no answer ends the wait and says so', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    w.fake.verifyCode = () => Promise.reject(new Error('offline'));
    await userEvent.type(await screen.findByLabelText('Code from the email'), '123456{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/no answer came back/iu);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  test('a refusal is tied to the field it names', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('nonsense');
    const alert = await screen.findByRole('alert');
    const email = screen.getByLabelText('Email address');
    expect(alert.id).not.toBe('');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email.getAttribute('aria-describedby')).toBe(alert.id);
  });

  test('a code refusal is tied to the code field', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    const field = await screen.findByLabelText('Code from the email');
    await userEvent.type(field, '000000{Enter}');
    const alert = await screen.findByRole('alert');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field.getAttribute('aria-describedby')).toBe(alert.id);
  });

  test('a refusal of the invite is tied to the invite field beside its help line, both ids', async () => {
    const w = world();
    w.fake.requestCode = async () => ({ ok: false, error: 'is too long', field: 'invite' });
    open(w, 'register', '/register?invite=x');
    await agree();
    await ask('new@example.test');
    const alert = await screen.findByRole('alert');
    const invite = screen.getByLabelText('Invite');
    expect(invite).toHaveAttribute('aria-invalid', 'true');
    const ids = (invite.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids).toContain(alert.id);
    expect(ids).toContain('kb-invite-help');
  });

  test('registering asks for a code with the address less the spaces around it, even where the field hands the screen the spaces', async () => {
    const w = world();
    const asked = vi.spyOn(w.fake, 'requestCode');
    open(w, 'register');
    await agree();
    /* An email field normally strips them itself; a browser or a paste path that does not must still not reach the backend with them. */
    const field = await screen.findByLabelText('Email address');
    Object.defineProperty(field, 'value', { configurable: true, get: () => '  new@example.test  ' });
    fireEvent.input(field);
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    await screen.findByLabelText('Code from the email');
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked.mock.calls[0]![0]).toBe('new@example.test');
  });

  test('the missing acknowledgement is tied to its checkbox', async () => {
    open(world(), 'register');
    await ask('new@example.test');
    const alert = await screen.findByRole('alert');
    const box = screen.getByRole('checkbox', { name: /18 or older/u });
    expect(box).toHaveAttribute('aria-invalid', 'true');
    /* The alert and the acknowledgement's note both describe it. */
    expect((box.getAttribute('aria-describedby') ?? '').split(' ').sort()).toEqual([alert.id, 'kb-ack-note'].sort());
  });

  /* Every address the screen goes to is recorded. The test renders the screen at any path, so once it reaches the page it
     goes on to the index; that page is only a moment's address, and only the first step shows where the screen went. */
  const record = () => {
    const went: string[] = [];
    for (const how of ['pushState', 'replaceState'] as const) {
      const real = window.history[how].bind(window.history);
      vi.spyOn(window.history, how).mockImplementation((data, unused, url) => { went.push(String(url)); real(data, unused, url); });
    }
    return went;
  };

  test('after the code it returns to the page the player came from', async () => {
    const w = world();
    open(w, 'sign-in', '/sign-in?next=%2Fstandings');
    await ask('known@example.test');
    const went = record();
    await userEvent.type(await screen.findByLabelText('Code from the email'), `${TEST_CODE}{Enter}`);
    await waitFor(() => expect(went.length).toBeGreaterThan(0));
    expect(went[0]).toBe('/standings');
  });

  test('asking for a code passes the page the player came from, and nothing where there is none or it is not this site\'s', async () => {
    for (const [search, sent] of [['?next=%2Fboard%2Fgeneral%3Fpage%3D2', '/board/general?page=2'], ['', null], ['?next=%2F', null], ['?next=%2F%2Fevil.example', null]] as const) {
      const w = world();
      open(w, 'sign-in', `/sign-in${search}`);
      await ask('known@example.test');
      await screen.findByLabelText('Code from the email');
      expect(w.fake.lastNext(), search).toBe(sent);
      cleanup();
      localStorage.clear();
    }
  });

  test('after the code it returns only to a path on this site', async () => {
    const w = world();
    open(w, 'sign-in', '/sign-in?next=%2F%2Fevil.example%2Fx');
    await ask('known@example.test');
    /* It ends on the index either way, so only every step can show that it never went to the other site's path. */
    const went = record();
    await userEvent.type(await screen.findByLabelText('Code from the email'), `${TEST_CODE}{Enter}`);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(went.length).toBeGreaterThan(0);
    expect(went.filter((u) => u !== '/')).toEqual([]);
    expect(window.location.hostname).not.toBe('evil.example');
  });

  test('asking for a code with a malformed address shows the server\'s refusal', async () => {
    open(world(), 'sign-in');
    await ask('nonsense');
    expect(await screen.findByRole('alert')).toHaveTextContent(/^The address is not an email address\.$/);
  });

  test('a refusal that is a sentence of its own is shown as one, never run on from "The address"', async () => {
    const w = world();
    open(w, 'sign-in');
    w.fake.requestCode = async () => ({ ok: false, error: 'use an address you keep: this site does not take throwaway addresses', field: 'email' });
    await ask('tmp@throwaway.example');
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Use an address you keep: this site does not take throwaway addresses\.$/);
  });
});

describe('Register, the same for every address', () => {
  test('says exactly the same words for an address with an account and one without, through the code step', async () => {
    const run = async (email: string) => {
      const w = world();
      const r = open(w, 'register', '/register?invite=wrong');
      await agree();
      await ask(email);
      await userEvent.type(await screen.findByLabelText('Code from the email'), '000000{Enter}');
      await screen.findByRole('alert');
      const html = r.container.innerHTML;
      cleanup();
      localStorage.clear();
      return html;
    };
    expect(await run('stranger@example.test')).toBe(await run('known@example.test'));
  });
});

describe('coming back while a code is awaited', () => {
  const EMAIL = 'Email address';
  const CODE = 'Code from the email';
  /** Asks on one page, then closes it: what the browser keeps stays. */
  const askAndLeave = async (w: ReturnType<typeof world>, mode: 'sign-in' | 'register' = 'sign-in', address = 'known@example.test') => {
    open(w, mode);
    if (mode === 'register') await agree();
    await ask(address);
    await screen.findByLabelText(CODE);
    cleanup();
  };

  test.each(['sign-in', 'register'] as const)('%s opens again at the code, for the address asked for, and the code signs in', async (mode) => {
    const w = world();
    await askAndLeave(w, mode);
    const verify = vi.spyOn(w.fake, 'verifyCode');
    const view = open(w, mode);
    const field = await screen.findByLabelText(CODE);
    expect(screen.queryByLabelText(EMAIL)).toBeNull();
    expect(view.container.innerHTML).not.toContain('known@example.test');
    expect(view.container.querySelector('.kb-acct-notice')).toBeNull();
    await userEvent.type(field, TEST_CODE);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(verify).toHaveBeenCalledWith('known@example.test', TEST_CODE);
    await waitFor(() => expect(localStorage.getItem('kb-asked')).toBeNull());
  });

  test('Use another address shows an empty form, and the address is not come back to', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'sign-in');
    await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(EMAIL)).toHaveValue('');
    cleanup();
    open(w, 'sign-in');
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
  });

  test('Use another address on the page that asked keeps what was typed, to correct it, and is not come back to either', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    expect(await screen.findByText(/^If this address can sign in here, a code and a link to sign in are on their way to it\./u)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(EMAIL)).toHaveValue('known@example.test');
    cleanup();
    open(w, 'sign-in');
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
  });

  test('past the hour, and on the other of the two pages, the form asks for an address', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'register');
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
    cleanup();
    const later = w.fake.now() + 60 * 60_000 + 1;
    vi.spyOn(w.fake, 'now').mockReturnValue(later);
    open(w, 'sign-in');
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
  });

  test('a new code on Sign in is asked for at once; on Register, whose boxes are unchecked again, the form comes back for them, empty', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'sign-in');
    await screen.findByLabelText(CODE);
    const asked = vi.spyOn(w.fake, 'requestCode');
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByText('Another code was asked for.')).toBeInTheDocument();
    expect(asked.mock.calls[0]![0]).toBe('known@example.test');
    cleanup();
    localStorage.clear();
    await askAndLeave(w, 'register');
    open(w, 'register');
    await screen.findByLabelText(CODE);
    asked.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the box to say you are 18 or older; then ask for a code.');
    expect(screen.getByLabelText(EMAIL)).toHaveValue('');
    expect(asked).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the box to agree to the code of conduct; then ask for a code.');
  });

  test('going on to Register from Sign in come back to shows its form, empty', async () => {
    const w = world();
    await askAndLeave(w);
    /* The routes keep one screen across the two pages. */
    const Both = () => <SignInScreen mode={useLocation().path === '/register' ? 'register' : 'sign-in'} />;
    renderIn(w.fake, <Both />, { path: '/sign-in' });
    await screen.findByLabelText(CODE);
    await userEvent.click(screen.getByRole('link', { name: 'Register' }));
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
    expect(screen.queryByLabelText(CODE)).toBeNull();
    /* A page gone on to starts at its own top, not in its field. */
    expect(screen.getByLabelText(EMAIL)).not.toHaveFocus();
  });

  test('Use another address, pressed while a new code is being asked for, gives that ask up', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'sign-in');
    await screen.findByLabelText(CODE);
    let answer = () => {};
    const real = w.fake.requestCode.bind(w.fake);
    vi.spyOn(w.fake, 'requestCode').mockImplementationOnce(async (...args) => {
      await new Promise<void>((done) => { answer = done; });
      return real(...args);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(EMAIL)).not.toHaveAttribute('readonly');
    await act(async () => { answer(); await new Promise((done) => { setTimeout(done, 20); }); });
    expect(screen.queryByLabelText(CODE)).toBeNull();
    expect(localStorage.getItem('kb-asked')).toBeNull();
    /* And the next address is asked for as ever. */
    await ask('other@example.test');
    expect(await screen.findByLabelText(CODE)).toBeInTheDocument();
  });

  test('an ask given up says nothing when it answers late, or fails: the address asked for since stands', async () => {
    const w = world();
    for (const late of ['answers', 'fails'] as const) {
      localStorage.clear();
      await askAndLeave(w);
      open(w, 'sign-in');
      await screen.findByLabelText(CODE);
      let end = () => {};
      vi.spyOn(w.fake, 'requestCode').mockImplementationOnce(() => new Promise((done, fail) => {
        end = () => { if (late === 'answers') done({ ok: true, value: { message: 'The answer given up.' } }); else fail(new Error('lost')); };
      }));
      await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
      await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
      await ask('other@example.test');
      await screen.findByLabelText(CODE);
      await act(async () => { end(); await new Promise((done) => { setTimeout(done, 20); }); });
      expect(screen.queryByText('The answer given up.'), late).toBeNull();
      expect(screen.queryByRole('alert'), late).toBeNull();
      expect(localStorage.getItem('kb-asked'), late).toContain('other@example.test');
      cleanup();
    }
  });

  test('once another address is asked for, it is this visit\'s own: Use another address keeps it to correct, and its code stands on going on to Register', async () => {
    const w = world();
    await askAndLeave(w);
    const Both = () => <SignInScreen mode={useLocation().path === '/register' ? 'register' : 'sign-in'} />;
    renderIn(w.fake, <Both />, { path: '/sign-in' });
    await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }));
    await ask('other@example.test');
    await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(EMAIL)).toHaveValue('other@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    await screen.findByLabelText(CODE);
    await userEvent.click(screen.getByRole('link', { name: 'Register' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Register' })).toBeInTheDocument();
    expect(screen.getByLabelText(CODE)).toBeInTheDocument();
  });

  test('a refused code\'s words go with the code: the form Use another address opens says nothing of it', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'sign-in');
    await userEvent.type(await screen.findByLabelText(CODE), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(EMAIL)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('an emailed link that no longer works leaves the form, with its words, and not the code', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'sign-in', '/sign-in#token_hash=aaaaaaaaaaaaaaaaaaaa');
    expect(await screen.findByRole('alert')).toHaveTextContent('That link does not work, or it has expired: ask for a new code');
    expect(screen.getByLabelText(EMAIL)).toHaveValue('');
    expect(screen.queryByLabelText(CODE)).toBeNull();
  });

  test('a form with no code awaited does not take the keyboard as it opens', async () => {
    const w = world();
    const Later = () => {
      const session = useSession();
      const [on, setOn] = useState(false);
      return on ? <SignInScreen mode="sign-in" /> : <button type="button" disabled={session === null} onClick={() => setOn(true)}>Go</button>;
    };
    renderIn(w.fake, <Later />, { path: '/sign-in' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Go' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(await screen.findByLabelText(EMAIL)).not.toHaveFocus();
  });

  test('the keyboard is put in the code field on coming back, and in the address field on going back to the form', async () => {
    const w = world();
    await askAndLeave(w, 'register');
    open(w, 'register');
    expect(await screen.findByLabelText(CODE)).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByLabelText(EMAIL)).toHaveFocus();
    cleanup();
    open(w, 'register');
    await screen.findByLabelText(CODE);
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(screen.getByLabelText(EMAIL)).toHaveFocus();
  });

  test('an address whose login is barred is not come back to once its screen is left', async () => {
    const w = world();
    vi.spyOn(w.fake, 'verifyCode').mockResolvedValue({ ok: true, value: { account: false, barred: { until: null } } } as never);
    open(w, 'sign-in');
    await ask('known@example.test');
    await userEvent.type(await screen.findByLabelText(CODE), TEST_CODE);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }));
    cleanup();
    open(w, 'sign-in');
    expect(await screen.findByLabelText(EMAIL)).toHaveValue('');
  });

  test('an emailed link is used as before: its panel stands, not the code', async () => {
    const w = world();
    await askAndLeave(w);
    open(w, 'sign-in', `/sign-in#token_hash=${TEST_LINK}`);
    await screen.findByRole('status');
    expect(screen.queryByLabelText(CODE)).toBeNull();
  });
});

describe('Register', () => {
  test('asks for an invite while the instance is invite-only, prefilled from the link, and for the 18+ acknowledgement', async () => {
    const w = world();
    open(w, 'register', '/register?invite=abc123');
    expect(await screen.findByLabelText('Invite')).toHaveValue('abc123');
    const box = screen.getByRole('checkbox', { name: /18 or older/u });
    expect(box).not.toBeChecked();
    await userEvent.type(screen.getByLabelText('Email address'), 'new@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/18 or older/u);
    expect(screen.queryByLabelText('Code from the email')).toBeNull();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the box to agree to the code of conduct; then ask for a code.');
    expect(screen.queryByLabelText('Code from the email')).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: /agree to the code of conduct/u }));
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    expect(await screen.findByLabelText('Code from the email')).toBeInTheDocument();
  });

  test('the code of conduct is a box of its own, linked to /conduct, and its refusal is tied to it', async () => {
    const w = world();
    const requested = vi.spyOn(w.fake, 'requestCode');
    open(w, 'register', '/register?invite=abc123');
    const box = await screen.findByRole('checkbox', { name: "I've read and agree to the code of conduct." });
    expect(box).not.toBeChecked();
    const link = screen.getByRole('link', { name: 'code of conduct' });
    expect(link).toHaveAttribute('href', '/conduct');
    expect(box.closest('label')).toContainElement(link);
    /* With the 18+ box checked and this one not, the account cannot be asked for. */
    await userEvent.click(screen.getByRole('checkbox', { name: /18 or older/u }));
    await ask('new@example.test');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Check the box to agree to the code of conduct; then ask for a code.');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box.getAttribute('aria-describedby')).toBe(alert.id);
    expect(requested).not.toHaveBeenCalled();
    /* With it checked, it can. */
    await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
    expect(await screen.findByLabelText('Code from the email')).toBeInTheDocument();
    expect(requested).toHaveBeenCalledTimes(1);
  });

  test('registering sends the version of the code the box agreed to; signing in sends none', async () => {
    const w = world();
    const requested = vi.spyOn(w.fake, 'requestCode');
    open(w, 'register', '/register?invite=abc123');
    await agree();
    await ask('new@example.test');
    await screen.findByLabelText('Code from the email');
    expect(requested).toHaveBeenCalledTimes(1);
    expect(requested.mock.calls[0]![3]).toBeGreaterThanOrEqual(1);
    cleanup();
    const w2 = world();
    const signing = vi.spyOn(w2.fake, 'requestCode');
    open(w2, 'sign-in');
    await ask('someone@example.test');
    await screen.findByLabelText('Code from the email');
    expect(signing.mock.calls[0]![3] ?? null).toBeNull();
  });

  test('Sign in asks for no agreement: the code of conduct box is Register\'s alone', async () => {
    open(world(), 'sign-in', '/sign-in');
    await screen.findByLabelText('Email address');
    expect(screen.queryByRole('checkbox', { name: /code of conduct/u })).toBeNull();
  });

  test('has no invite field while registration is open', async () => {
    open(world('open'), 'register', '/register', 'open');
    await screen.findByLabelText('Email address');
    expect(screen.queryByLabelText('Invite')).toBeNull();
  });

  test('a valid invite opens an account on the first code; the screen then leaves for the index', async () => {
    const w = world();
    const code = (await (async () => { w.fake.signInAs(w.known); const r = await w.fake.createInvite(); w.fake.signInAs(null); return r; })());
    if (!code.ok) throw new Error('seed');
    open(w, 'register', `/register?invite=${code.value.code}`);
    await agree();
    await ask('new@example.test');
    await userEvent.type(await screen.findByLabelText('Code from the email'), `${TEST_CODE}{Enter}`);
    await waitFor(async () => expect((await w.fake.session()).account).not.toBeNull());
    expect(window.location.pathname).toBe('/');
  });

  test('an invite that opens nothing is said plainly, and the way on is another invite after the code', async () => {
    const w = world();
    open(w, 'register', '/register?invite=wrong');
    await agree();
    await ask('new@example.test');
    expect(await screen.findByText("that invite opens nothing, so no new login is made with it")).toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText('Code from the email'), `${TEST_CODE}{Enter}`);
    expect(await screen.findByText(/that invite opens nothing; open the account with another invite/u)).toBeInTheDocument();
    expect(screen.getByLabelText('Invite')).toBeInTheDocument();
  });

  test('registration closed is said plainly and once, with the way on: the account opens once an admin opens registration', async () => {
    const w = world('closed');
    open(w, 'register', '/register', 'closed');
    expect(await screen.findByText('No password. We email you a code and a link. Registration is closed, so your account opens once an admin opens it.')).toBeInTheDocument();
    expect(screen.getAllByText(/Registration is closed/u)).toHaveLength(1);
  });

  test('New here? says how registration works in each mode: invite, open and closed', async () => {
    open(world('invite'), 'sign-in', '/sign-in', 'invite');
    expect(await within(await screen.findByRole('complementary', { name: 'Other ways in' })).findByText('Registering takes an invite from someone who plays. The same email code signs you in after.')).toBeInTheDocument();
    cleanup();
    open(world('open'), 'sign-in', '/sign-in', 'open');
    expect(await within(await screen.findByRole('complementary', { name: 'Other ways in' })).findByText('Anyone can register. The same email code signs you in after.')).toBeInTheDocument();
    cleanup();
    open(world('closed'), 'sign-in', '/sign-in', 'closed');
    expect(await within(await screen.findByRole('complementary', { name: 'Other ways in' })).findByText('Registration is closed right now. You can still leave your email; when an admin opens registration, your next sign-in opens your account.')).toBeInTheDocument();
  });

  test('the register lead says the closed words only while registration is closed', async () => {
    open(world('closed'), 'register', '/register', 'closed');
    expect(await screen.findByText('No password. We email you a code and a link. Registration is closed, so your account opens once an admin opens it.')).toBeInTheDocument();
    cleanup();
    open(world('open'), 'register', '/register', 'open');
    expect(await screen.findByText('No password. We email you a code and a link; either one makes your account.')).toBeInTheDocument();
  });

  test('a session with no account (the emailed link landed) is offered an invite to open it', async () => {
    const w = world();
    const made = await (async () => { w.fake.signInAs(w.known); const r = await w.fake.createInvite(); w.fake.signInAs(null); return r; })();
    if (!made.ok) throw new Error('seed');
    await w.fake.requestCode('linked@example.test', null, null);
    await w.fake.verifyCode('linked@example.test', TEST_CODE);
    expect((await w.fake.session()).account).toBeNull();
    const opening = vi.spyOn(w.fake, 'openAccount');
    open(w, 'sign-in');
    await userEvent.type(await screen.findByLabelText('Invite'), `${made.value.code}{Enter}`);
    await waitFor(async () => expect((await w.fake.session()).account).not.toBeNull());
    /* This path shows no code of conduct, so it agrees to none: only the invite is sent, and the Accept gate asks the player. */
    expect(opening.mock.calls[0]).toEqual([made.value.code]);
  });
});

describe('A barred login that gives the right code', () => {
  test('is told plainly it is barred, while signed out, with the way to reach a person; the screen asked for a code the same as for any address', async () => {
    const w = world();
    w.fake.seed.bar(w.known, Date.parse('2099-11-12T23:30:00Z'));
    open(w, 'sign-in');
    await ask('known@example.test');
    await userEvent.type(await screen.findByLabelText('Code from the email'), `${TEST_CODE}{Enter}`);
    expect(await screen.findByRole('heading', { name: 'This account is suspended' })).toBeInTheDocument();
    expect(screen.getByText('This account is suspended until November 12, 2099 at 23:30 UTC. An admin may have emailed you the details. To appeal, reply to that email, or reach a person through Contact.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
    expect(screen.queryByText(/try again/iu)).toBeNull();
    expect((await w.fake.session()).signedIn).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Use another address' }));
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
  });
});

describe('The emailed link', () => {
  const FRAGMENT = `#token_hash=${TEST_LINK}`;
  /* The address the last code was asked for is the one the fake's link signs in, as the email's would. */
  const linked = async (address = 'known@example.test') => {
    const w = world();
    await w.fake.requestCode(address, null, null);
    return w;
  };
  const went = () => {
    const urls: string[] = [];
    for (const how of ['pushState', 'replaceState'] as const) {
      const real = window.history[how].bind(window.history);
      vi.spyOn(window.history, how).mockImplementation((data, unused, url) => { urls.push(String(url)); real(data, unused, url); });
    }
    return urls;
  };

  test('a barred login pressing its link lands on the barred answer, signed out, never "try again"', async () => {
    const w = await linked();
    w.fake.seed.bar(w.known, Date.parse('2099-11-12T23:30:00Z'));
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'This account is suspended' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reach a person' })).toHaveAttribute('href', '/contact');
    expect(screen.queryByText(/try again|link does not work/iu)).toBeNull();
    expect((await w.fake.session()).signedIn).toBe(false);
  });

  test('shows the panel and no email field, has asked nothing yet, and leaves no fragment in the address', async () => {
    const w = await linked();
    const verify = vi.spyOn(w.fake, 'verifyLink');
    open(w, 'sign-in', `/sign-in?next=%2Fstandings${FRAGMENT}`);
    expect(await screen.findByText('This link signs you in. It works once.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use a code instead' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Email address')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Other ways in' })).toBeInTheDocument();
    expect(verify).not.toHaveBeenCalled();
    await waitFor(() => expect(window.location.hash).toBe(''));
    expect(window.location.pathname).toBe('/sign-in');
    expect(window.location.search).toBe('?next=%2Fstandings');
    expect(window.location.href).not.toContain(TEST_LINK);
  });

  test('the fragment is stripped by replacing the entry, and no pushed address ever held the token', async () => {
    const w = await linked();
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    open(w, 'sign-in', `/sign-in?next=%2Fstandings${FRAGMENT}`);
    await screen.findByText('This link signs you in. It works once.');
    await waitFor(() => expect(replace).toHaveBeenCalled());
    expect(replace.mock.calls.some(([, , url]) => !String(url).includes(TEST_LINK))).toBe(true);
    expect(push.mock.calls.filter(([, , url]) => String(url).includes(TEST_LINK))).toEqual([]);
  });

  test('when the address cannot be read, the signed-in states still say a sentence and take focus', async () => {
    const w = await linked();
    vi.spyOn(w.fake, 'signInAddress').mockRejectedValue(new Error('offline'));
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    const done = await screen.findByText('You are signed in.');
    await waitFor(() => expect(document.activeElement).toBe(done));
  });

  test('moves focus to the panel\'s first sentence when it stands, and again when the state changes', async () => {
    open(await linked(), 'sign-in', `/sign-in${FRAGMENT}`);
    const lead = await screen.findByText('This link signs you in. It works once.');
    await waitFor(() => expect(document.activeElement).toBe(lead));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const done = await screen.findByText('You are signed in as known@example.test.');
    await waitFor(() => expect(document.activeElement).toBe(done));
  });

  test('the press signs in, names the address, and Continue goes on to the page the player came from', async () => {
    const w = await linked();
    open(w, 'sign-in', `/sign-in?next=%2Fstandings${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You are signed in as known@example.test.');
    expect((await w.fake.session()).account).not.toBeNull();
    const urls = went();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(urls.length).toBeGreaterThan(0));
    expect(urls[0]).toBe('/standings');
  });

  test('Continue goes to the index where the link\'s next is another site\'s', async () => {
    const w = await linked();
    open(w, 'sign-in', `/sign-in?next=%2F%2Fevil.example%2Fx${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    await screen.findByText('You are signed in as known@example.test.');
    const urls = went();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(urls.length).toBeGreaterThan(0));
    expect(urls).toEqual(['/']);
  });

  test('Not you? Sign out signs out and shows the form', async () => {
    const w = await linked();
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Not you? Sign out' }));
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect((await w.fake.session()).signedIn).toBe(false);
    expect(screen.queryByText(/You are signed in as/u)).toBeNull();
  });

  test('a sign-out that fails says so, keeps the panel and moves nobody on; a second press signs out', async () => {
    const w = await linked();
    open(w, 'sign-in', `/sign-in?next=%2Fstandings${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    await screen.findByText('You are signed in as known@example.test.');
    const urls = went();
    const failing = vi.spyOn(w.fake, 'signOut').mockRejectedValueOnce(new Error('no answer'));
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Signing out did not work. You are still signed in as known@example.test.');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    expect(urls).toEqual([]);
    expect((await w.fake.session()).signedIn).toBe(true);
    failing.mockRestore();
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect((await w.fake.session()).signedIn).toBe(false);
  });

  test('a link the server refuses shows the form with its sentence in the alert', async () => {
    const w = await linked();
    open(w, 'sign-in', '/sign-in#token_hash=aaaaaaaaaaaaaaaaaaaa');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That link does not work, or it has expired: ask for a new code');
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).not.toHaveAttribute('aria-invalid');
  });

  test('a lost answer says so, and the button reads Try again', async () => {
    const w = await linked();
    vi.spyOn(w.fake, 'verifyLink').mockRejectedValueOnce(new Error('network'));
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(sentence(LOST_ANSWER, []));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
  });

  test('Use a code instead sets the link aside and shows the form', async () => {
    const w = await linked();
    const verify = vi.spyOn(w.fake, 'verifyLink');
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Use a code instead' }));
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect(verify).not.toHaveBeenCalled();
  });

  describe('opened while signed in as another address', () => {
    const other = async () => {
      const w = await linked('other@example.test');
      w.fake.seed.account('other', { email: 'other@example.test' });
      w.fake.signInAs(w.known);
      return w;
    };

    test('names that address, and Stay signed in goes on as that account without asking the link', async () => {
      const w = await other();
      const verify = vi.spyOn(w.fake, 'verifyLink');
      open(w, 'sign-in', `/sign-in?next=%2Fstandings${FRAGMENT}`);
      expect(await screen.findByText('This browser is signed in as known@example.test. Using the link signs that account out.')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('This browser is signed in as known@example.test.');
      expect(window.location.pathname).toBe('/sign-in');
      const urls = went();
      await userEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
      await waitFor(() => expect(urls.length).toBeGreaterThan(0));
      expect(urls[0]).toBe('/standings');
      expect(verify).not.toHaveBeenCalled();
    });

    test('a hash the server refuses is seen: the sentence shows in the alert, nothing navigates, and Stay signed in then goes on', async () => {
      const w = await other();
      open(w, 'sign-in', '/sign-in?next=%2Fstandings#token_hash=aaaaaaaaaaaaaaaaaaaa');
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in with the link' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('That link does not work, or it has expired: ask for a new code');
      expect(screen.getByLabelText('Email address')).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 50));
      expect(window.location.pathname).toBe('/sign-in');
      expect(screen.getByRole('alert')).toBeInTheDocument();
      const urls = went();
      await userEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
      await waitFor(() => expect(urls.length).toBeGreaterThan(0));
      expect(urls[0]).toBe('/standings');
    });

    test('a signed-out refusal offers no Stay signed in', async () => {
      const w = await linked();
      open(w, 'sign-in', '/sign-in#token_hash=aaaaaaaaaaaaaaaaaaaa');
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      await screen.findByRole('alert');
      expect(screen.queryByRole('button', { name: 'Stay signed in' })).toBeNull();
    });

    test('Sign in with the link replaces the session and names the new address', async () => {
      const w = await other();
      open(w, 'sign-in', `/sign-in${FRAGMENT}`);
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in with the link' }));
      expect(await screen.findByText('You are signed in as other@example.test.')).toBeInTheDocument();
      expect(w.fake.emailOf((await w.fake.session()).account!)).toBe('other@example.test');
    });
  });

  test('a login with no open account shows the way on with its reason', async () => {
    const w = await linked('new@example.test');
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/that invite opens nothing; open the account with another invite/u)).toBeInTheDocument();
    expect(screen.getByLabelText('Invite')).toBeInTheDocument();
    expect(screen.queryByText(/You are signed in as/u)).toBeNull();
  });

  test('on Register its words are true for a new player and a returning one', async () => {
    const w = await linked();
    open(w, 'register', `/register${FRAGMENT}`);
    expect(await screen.findByText('This link signs you in, and finishes signing you up if you are new. It works once.')).toBeInTheDocument();
    /* The words are true for a returning player whose invite sent the link here, so they claim no sign-up. */
    expect(screen.queryByRole('button', { name: 'Finish signing up' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
  });

  test.each(['#top', '#token_hash=', '#token_hash=short'])('a fragment of %s shows the ordinary form', async (fragment) => {
    open(await linked(), 'sign-in', `/sign-in${fragment}`);
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
  });

  /* No provider is rendered here: the link lives in the screen's own state, so a screen that is gone holds nothing for the next. */
  test('a screen with no provider holds nothing: a later visit with no fragment shows the ordinary form', async () => {
    const w = await linked();
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    expect(await screen.findByText('This link signs you in. It works once.')).toBeInTheDocument();
    cleanup();
    open(w, 'sign-in', '/sign-in');
    expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
    expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
  });

  test('the same after a press that signed in: the next visit is the ordinary form', async () => {
    const w = await linked();
    open(w, 'sign-in', `/sign-in${FRAGMENT}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
    cleanup();
    open(w, 'sign-in', '/sign-in');
    expect(screen.queryByText(/You are signed in as/u)).toBeNull();
    expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
  });

  /* A provider above the screen (the app's) keeps the link and the press across the screen starting afresh, which a key change stands in for. */
  describe('under a link hand provider', () => {
    function Remountable({ mode = 'sign-in' }: { readonly mode?: 'sign-in' | 'register' }) {
      const [n, setN] = useState(0);
      return <><button type="button" onClick={() => setN((v) => v + 1)}>Start afresh</button><SignInScreen key={n} mode={mode} /></>;
    }
    /* The routes render the same screen at the same position for both paths, so a move between them does not remount it. */
    function Moves() {
      const navigate = useNavigate();
      const { path } = useLocation();
      return <><button type="button" onClick={() => navigate('/register')}>Go to register</button><SignInScreen mode={path === '/register' ? 'register' : 'sign-in'} /></>;
    }
    const openHeld = (w: ReturnType<typeof world>, path: string) => renderIn(w.fake, <LinkHandProvider><Remountable /></LinkHandProvider>, { path });

    test('a screen started afresh after the press still says the press signed in', async () => {
      const w = await linked();
      openHeld(w, `/sign-in${FRAGMENT}`);
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Start afresh' }));
      expect(await screen.findByText('You are signed in as known@example.test.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    });

    test('after Continue, a screen started afresh shows no panel', async () => {
      const w = await linked();
      openHeld(w, `/sign-in${FRAGMENT}`);
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
      await userEvent.click(screen.getByRole('button', { name: 'Start afresh' }));
      await waitFor(() => expect(screen.queryByText(/You are signed in as/u)).toBeNull());
      expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    });

    test('a move of the address to the other screen sets the link aside, under the provider too', async () => {
      const w = await linked();
      const verify = vi.spyOn(w.fake, 'verifyLink');
      renderIn(w.fake, <LinkHandProvider><Moves /></LinkHandProvider>, { path: `/sign-in${FRAGMENT}` });
      await screen.findByText('This link signs you in. It works once.');
      await userEvent.click(screen.getByRole('button', { name: 'Go to register' }));
      expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
      expect(screen.queryByText(/This link/u)).toBeNull();
      expect(verify).not.toHaveBeenCalled();
    });

    test('a refused link leaves the form, and a screen started afresh shows no panel', async () => {
      const w = await linked();
      openHeld(w, '/sign-in#token_hash=aaaaaaaaaaaaaaaaaaaa');
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('That link does not work');
      await userEvent.click(screen.getByRole('button', { name: 'Start afresh' }));
      expect(await screen.findByLabelText('Email address')).toBeInTheDocument();
      expect(screen.queryByText('This link signs you in. It works once.')).toBeNull();
    });

    test('a link that opens no account shows the way on, and a screen started afresh brings no panel back', async () => {
      const w = world('closed');
      await w.fake.requestCode('new@example.test', null, null);
      renderIn(w.fake, <LinkHandProvider><Remountable mode="register" /></LinkHandProvider>, { path: `/register${FRAGMENT}`, settings: { registrationMode: 'closed' } });
      await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      await waitFor(() => expect(screen.queryByText('This link signs you in, and finishes signing you up if you are new. It works once.')).toBeNull());
      await userEvent.click(screen.getByRole('button', { name: 'Start afresh' }));
      await waitFor(() => expect(screen.queryByText('This link signs you in, and finishes signing you up if you are new. It works once.')).toBeNull());
      expect(screen.queryByText('This link signs you in, and finishes signing you up if you are new. It works once.')).toBeNull();
      expect(screen.queryByLabelText('Email address')).toBeNull();
    });

    test('a link not yet pressed is still in hand after starting afresh', async () => {
      const w = await linked();
      openHeld(w, `/sign-in${FRAGMENT}`);
      await screen.findByText('This link signs you in. It works once.');
      await userEvent.click(screen.getByRole('button', { name: 'Start afresh' }));
      expect(await screen.findByText('This link signs you in. It works once.')).toBeInTheDocument();
    });
  });
});

/* The entrance's marks (the glass entrances plan, Task 7), read as the entrance reads them. */
describe('Sign in, as an entrance reads it', () => {
  test('the live region that says "Another code was asked for" is empty at first and is not an entrant, so it neither fades in nor ticks', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    const status = await screen.findByRole('status');
    const found = readEntrants(document.body, 5000);
    expect(found.some((f) => f.el === status)).toBe(false);
    expect(found.some((f) => f.el.contains(status))).toBe(false);
  });
});

describe('the hidden website field and the time on the page', () => {
  test('one input named kb_xq7 sits in an aria-hidden element, out of the tab order, autocomplete off, and Tab never reaches it', async () => {
    const view = open(world(), 'sign-in');
    await screen.findByLabelText('Email address');
    const field = view.container.querySelector<HTMLInputElement>('input[name="kb_xq7"]');
    expect(field).not.toBeNull();
    expect(field!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(field!.getAttribute('tabindex')).toBe('-1');
    expect(field!.getAttribute('autocomplete')).toBe('off');
    expect(field!.labels?.length ?? 0).toBe(0);
    await userEvent.click(screen.getByLabelText('Email address'));
    for (let i = 0; i < 8; i++) { await userEvent.tab(); expect(document.activeElement).not.toBe(field); }
  });

  test('asking for a code passes door: whole-number shownFor and an empty website when untouched', async () => {
    const w = world();
    open(w, 'sign-in');
    await ask('known@example.test');
    await screen.findByLabelText('Code from the email');
    expect(Number.isInteger(w.fake.lastDoor!.shownFor) && w.fake.lastDoor!.shownFor >= 0).toBe(true);
    expect(w.fake.lastDoor!.website).toBe('');
  });

  test('what a bot typed into the field is passed as website', async () => {
    const w = world();
    const view = open(w, 'sign-in');
    await screen.findByLabelText('Email address');
    fireEvent.change(view.container.querySelector<HTMLInputElement>('input[name="kb_xq7"]')!, { target: { value: 'http://spam.test' } });
    await ask('known@example.test');
    await screen.findByLabelText('Code from the email');
    expect(w.fake.lastDoor!.website).toBe('http://spam.test');
  });

  test('five seconds on the page before the send says shownFor of at least 5000', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const w = world();
      open(w, 'sign-in');
      await screen.findByLabelText('Email address');
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      const user = userEvent.setup({ advanceTimers: (ms) => { vi.advanceTimersByTime(ms); } });
      await user.type(screen.getByLabelText('Email address'), 'known@example.test');
      await user.click(screen.getByRole('button', { name: 'Send a code' }));
      await screen.findByLabelText('Code from the email');
      expect(w.fake.lastDoor!.shownFor).toBeGreaterThanOrEqual(5000);
    } finally { vi.useRealTimers(); }
  });

  test('password managers are told to leave the field alone', async () => {
    const view = open(world(), 'sign-in');
    await screen.findByLabelText('Email address');
    const field = view.container.querySelector<HTMLInputElement>('input[name="kb_xq7"]')!;
    expect(field.getAttribute('data-1p-ignore')).toBe('');
    expect(field.getAttribute('data-lpignore')).toBe('true');
    expect(field.getAttribute('data-bwignore')).toBe('true');
    expect(field.getAttribute('data-form-type')).toBe('other');
    expect(field.getAttribute('autocomplete')).toBe('off');
  });

  /** The clock stands still but for what a test moves, so a press lands at a known age of the form. */
  const stilled = async (body: (press: (address: string) => Promise<void>, pass: (ms: number) => Promise<void>) => Promise<void>) => {
    vi.useFakeTimers();
    try {
      const pass = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
      await body(async (address) => {
        fireEvent.change(screen.getByLabelText('Email address'), { target: { value: address } });
        fireEvent.click(screen.getByRole('button', { name: 'Send a code' }));
        await pass(0);
      }, pass);
    } finally { vi.useRealTimers(); }
  };

  test.each(['known@example.test', 'stranger@example.test'])('where anyone may register, a code asked for at once waits out what is left of the two seconds, busy, and is then sent once (%s)', async (address) => {
    await stilled(async (press, pass) => {
      const w = world('open');
      open(w, 'sign-in', '/sign-in', 'open');
      await pass(500);
      const asked = vi.spyOn(w.fake, 'requestCode');
      await press(address);
      expect(screen.getByRole('button', { name: 'Send a code' })).toHaveAttribute('aria-busy', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Send a code' }));
      await pass(1499);
      expect(asked).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('Code from the email')).toBeNull();
      await pass(1);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(w.fake.lastDoor!.shownFor).toBe(2000);
      expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
    });
  });

  test('a form open for two seconds sends at once', async () => {
    await stilled(async (press, pass) => {
      const w = world('open');
      open(w, 'sign-in', '/sign-in', 'open');
      await pass(2000);
      await press('known@example.test');
      expect(w.fake.lastDoor!.shownFor).toBe(2000);
      expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
    });
  });

  test('where registering takes an invite, a sign-in asked for at once is sent at once: the door drops no such ask', async () => {
    await stilled(async (press, pass) => {
      const w = world();
      open(w, 'sign-in');
      await pass(500);
      await press('known@example.test');
      expect(w.fake.lastDoor!.shownFor).toBe(500);
    });
  });

  test('a registration with an invite waits as an open one does', async () => {
    await stilled(async (press, pass) => {
      const w = world();
      open(w, 'register', '/register?invite=abc');
      await pass(500);
      for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
      const asked = vi.spyOn(w.fake, 'requestCode');
      await press('new@example.test');
      expect(screen.getByLabelText('Invite')).toHaveAttribute('readonly');
      expect(asked).not.toHaveBeenCalled();
      await pass(1500);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(w.fake.lastDoor!.shownFor).toBe(2000);
    });
  });

  test('the address cannot be changed while a code is being asked for, so the code is checked against the address it went to', async () => {
    await stilled(async (press, pass) => {
      const w = world('open');
      open(w, 'sign-in', '/sign-in', 'open');
      await pass(500);
      expect(screen.getByLabelText('Email address')).not.toHaveAttribute('readonly');
      await press('known@example.test');
      expect(screen.getByLabelText('Email address')).toHaveAttribute('readonly');
      await pass(1500);
      fireEvent.click(screen.getByRole('button', { name: 'Use another address' }));
      expect(screen.getByLabelText('Email address')).not.toHaveAttribute('readonly');
    });
  });

  test('going on to Register during a sign-in\'s wait sends nothing, and Register shows its own form', async () => {
    await stilled(async (press, pass) => {
      const w = world('open');
      function Door() {
        const path = useLocation().path;
        return <SignInScreen mode={path === '/register' ? 'register' : 'sign-in'} />;
      }
      renderIn(w.fake, <Door />, { path: '/sign-in', settings: { registrationMode: 'open' } });
      await pass(500);
      const asked = vi.spyOn(w.fake, 'requestCode');
      await press('known@example.test');
      fireEvent.click(screen.getByRole('link', { name: 'Register' }));
      await pass(5000);
      expect(screen.getByRole('heading', { level: 1, name: 'Register' })).toBeInTheDocument();
      expect(asked).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Send a code' })).not.toHaveAttribute('aria-busy');
    });
  });

  test('where registration is closed, an ask is sent at once', async () => {
    await stilled(async (press, pass) => {
      const w = world('closed');
      open(w, 'sign-in', '/sign-in', 'closed');
      await pass(500);
      await press('known@example.test');
      expect(w.fake.lastDoor!.shownFor).toBe(500);
    });
  });

  test('a waited ask is still sent where React runs each effect twice', async () => {
    configure({ reactStrictMode: true });
    try {
      await stilled(async (press, pass) => {
        const w = world('open');
        open(w, 'sign-in', '/sign-in', 'open');
        await pass(500);
        await press('known@example.test');
        await pass(1500);
        expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
      });
    } finally { configure({ reactStrictMode: false }); }
  });

  test('leaving the page during the wait sends nothing', async () => {
    await stilled(async (press, pass) => {
      const w = world('open');
      const view = open(w, 'sign-in', '/sign-in', 'open');
      await pass(500);
      const asked = vi.spyOn(w.fake, 'requestCode');
      await press('known@example.test');
      view.unmount();
      await pass(5000);
      expect(asked).not.toHaveBeenCalled();
    });
  });

  test('a device clock set back while the form is open still drops no one: the form waits the two seconds and says so', async () => {
    await stilled(async (press, pass) => {
      const w = world('open');
      open(w, 'sign-in', '/sign-in', 'open');
      await pass(500);
      vi.setSystemTime(Date.now() - 60_000);
      await press('known@example.test');
      await pass(2000);
      expect(w.fake.lastDoor!.shownFor).toBe(2000);
    });
  });

  test('a clock that runs backward gives shownFor 0, and a fractional clock gives a whole number', async () => {
    const w = world();
    const times = [10_000.4];
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => times[0]!);
    open(w, 'sign-in');
    await screen.findByLabelText('Email address');
    times[0] = 5_000;
    await ask('known@example.test');
    await screen.findByLabelText('Code from the email');
    expect(w.fake.lastDoor!.shownFor).toBe(0);
    spy.mockRestore();
    cleanup();
    localStorage.clear();
    const w2 = world();
    const t2 = [1000];
    vi.spyOn(Date, 'now').mockImplementation(() => t2[0]!);
    open(w2, 'sign-in');
    await screen.findByLabelText('Email address');
    t2[0] = 1000 + 2500.7;
    await ask('known@example.test');
    await screen.findByLabelText('Code from the email');
    expect(w2.fake.lastDoor!.shownFor).toBe(2500);
  });
});
