/**
 * The welcome page at /welcome (the onboarding design, sections 2, 10 and 11; the plan's Task 7; boards
 * docs/research/2026-11-02-onboarding/01-welcome.html and 04-phone.html): Gabe's letter and its asides, Before you start (the Settings rows'
 * own controls, saved as they change), Go to the board or Make your first character, and Read the Strategy Guide first. It marks the welcome seen when it opens, so
 * it shows once whatever the player does next. The redirect that sends a new account here is held in web/src/App.test.tsx.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { buildWorld, renderIn, renderInWorld, testInstance } from '../test-world.tsx';
import { forgetBoard, rememberBoard, returnOf } from '../glass/back.ts';
import { pagePreferences } from '../account/pagePreferences.ts';
import { Welcome, WelcomeScreen } from './Welcome.tsx';
import { TEST_CODE } from '../data/fake.ts';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { fakeSound } from '../audio/test-sound.ts';
import { resetSound } from '../audio/sound.ts';
import { captions } from '../audio/captions.ts';
import type { SoundsUi } from '../audio/types.ts';

beforeEach(() => { localStorage.clear(); pagePreferences.clear(); });
afterEach(() => { resetSound(); captions.reset(); });

const instance: Instance = { ...testInstance, developer: { name: 'Gabe', tagline: 'Made this. Sorry.', avatar: 'gabe' } };
const signedIn = (fake: ReturnType<typeof import('../test-world.tsx').buildWorld>) => { fake.signInAs(fake.seed.account('me')); };
const page = (o: { readonly signed?: boolean } = {}) =>
  renderInWorld(<WelcomeScreen />, { path: '/welcome', instance, avatars: { gabe: 'gabe.png' }, ...(o.signed === false ? {} : { seed: signedIn }) });

describe('a letter with conditional passages', () => {
  test('shows none of it, whatever the switch is', async () => {
    for (const systemEnabled of [true, false]) {
      renderInWorld(<WelcomeScreen />, { path: '/welcome', instance, avatars: { gabe: 'gabe.png' }, seed: signedIn, settings: { systemEnabled }, letter: 'Hello.\n\n<!-- kayfabb:if system-on -->\nStaff are on.\n<!-- kayfabb:end -->\n\n<!-- kayfabb:if system-off -->\nStaff are off.\n<!-- kayfabb:end -->\n\nBye.' });
      const letter = await screen.findByRole('article');
      expect(within(letter).getByText('Hello.')).toBeInTheDocument();
      expect(within(letter).getByText('Bye.')).toBeInTheDocument();
      expect(within(letter).queryByText(/Staff are/u)).toBeNull();
      cleanup();
    }
  });
});

describe('the welcome page', () => {
  test('its rows are drawn from boot\'s preferences: the account\'s preferences are not read, and the welcome is marked seen once it is drawn', async () => {
    const fake = buildWorld(undefined, instance);
    signedIn(fake);
    const boot = await fake.boot();
    const prefs = vi.spyOn(fake, 'preferences');
    const seen = vi.spyOn(fake, 'seeWelcome');
    renderIn(fake, <WelcomeScreen />, { path: '/welcome', boot });
    const before = await screen.findByRole('region', { name: 'Before you start' });
    expect(await within(before).findAllByRole('radiogroup')).toHaveLength(6);
    expect(prefs).not.toHaveBeenCalled();
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
  });

  const ASIDES = { pic: { draw: <i data-testid="drawn" />, alt: 'A held picture.', width: { desktop: 100, phone: 50 } } };
  const asided = (letter: string) => renderInWorld(<WelcomeScreen />, { path: '/welcome', instance, seed: signedIn, letter, guide: { markdown: '## A\n\nWords.', hints: {}, asides: ASIDES } });

  test('is headed Welcome, with the letter and no byline: no picture, name or tagline of the persona\'s', async () => {
    page();
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    const letter = screen.getByRole('article');
    expect(within(letter).getByText('A letter.')).toBeInTheDocument();
    expect(within(letter).queryByText('Gabe')).toBeNull();
    expect(within(letter).queryByText('Made this. Sorry.')).toBeNull();
    expect(letter.querySelector('img')).toBeNull();
  });

  test('draws an aside the letter names from the instance\'s guide asides, with the guide\'s aside class, inside the letter\'s own prose', async () => {
    asided('Before.\n\n<!-- kayfabb:aside pic -->\n\nAfter.');
    const picture = await screen.findByRole('img', { name: 'A held picture.' });
    expect(picture).toHaveClass('kb-guide-aside');
    expect(picture.closest('.kb-welcome-prose')).not.toBeNull();
    expect(within(picture).getByTestId('drawn')).toBeInTheDocument();
  });

  test('an aside name the instance does not hold, a prototype\'s key too, draws nothing', async () => {
    asided('Before.\n\n<!-- kayfabb:aside other -->\n\n<!-- kayfabb:aside constructor -->\n\nAfter.');
    await screen.findByText('After.');
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.querySelector('.kb-guide-aside')).toBeNull();
  });

  test('a letter without a heading has no headline and the post carries no name from one', async () => {
    page();
    const letter = await screen.findByRole('article');
    expect(within(letter).queryByRole('heading', { level: 2 })).toBeNull();
    expect(letter).not.toHaveAttribute('aria-labelledby');
  });

  test('the row labels sit one level under Before you start', async () => {
    page();
    const before = await screen.findByRole('region', { name: 'Before you start' });
    await within(before).findAllByRole('radiogroup');
    expect(within(before).getByRole('heading', { level: 3, name: 'Before you start' })).toBeInTheDocument();
    expect(within(before).getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Theme', 'Motion', 'Text size', 'Brighter effects', 'Game sounds', 'Interface sounds']);
  });

  test('Before you start holds theme, motion, text size, Brighter effects and the two sound rows, as Settings draws them, and no other row', async () => {
    page();
    const before = await screen.findByRole('region', { name: 'Before you start' });
    await within(before).findAllByRole('radiogroup');
    expect(within(before).getAllByRole('radiogroup').map((g) => within(g).getByRole('heading').textContent)).toEqual(['Theme', 'Motion', 'Text size', 'Brighter effects', 'Game sounds', 'Interface sounds']);
    expect(within(before).getByRole('radiogroup', { name: 'Motion' })).toBeInTheDocument();
    expect(within(before).getByText(/Off stops every animation/u)).toBeInTheDocument();
  });

  test('choosing a motion changes the account\'s preferences, and says it is saved', async () => {
    const { fake } = page();
    const before = await screen.findByRole('region', { name: 'Before you start' });
    await userEvent.click((await within(await within(before).findByRole('radiogroup', { name: 'Motion' })).findByRole('radio', { name: 'Off' })).closest('label')!);
    await waitFor(async () => expect((await fake.preferences()).motion).toBe('reduce'));
    expect(within(within(before).getByRole('radiogroup', { name: 'Motion' })).getByRole('radio', { name: 'Off' })).toBeChecked();
    expect(await screen.findByText('Saved to your account.')).toBeInTheDocument();
  });

  test('choosing Brighter effects On changes the account\'s preferences, with its sentence', async () => {
    const { fake } = page();
    const before = await screen.findByRole('region', { name: 'Before you start' });
    const group = await within(before).findByRole('radiogroup', { name: 'Brighter effects' });
    expect(within(before).getByText(/Let card effects on posts use their full colors, even below the usual contrast standard\. Some posts may be harder to read\./u)).toBeInTheDocument();
    await userEvent.click(within(group).getByRole('radio', { name: 'On' }).closest('label')!);
    await waitFor(async () => expect((await fake.preferences()).effects).toBe('bright'));
  });

  test('the sound rows say what they are, offer Off and On, and a volume shows only while on', async () => {
    fakeSound();
    page();
    const before = await screen.findByRole('region', { name: 'Before you start' });
    const game = await within(before).findByRole('radiogroup', { name: 'Game sounds' });
    expect(within(game).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['Off', 'On']);
    expect(within(before).getByText('Sounds that cards and other game effects make on the board. An iPhone set to silent keeps them silent.')).toBeInTheDocument();
    expect(within(before).getByText('Sounds the board itself makes, apart from the game. This forum has none yet.')).toBeInTheDocument();
    expect(within(before).queryByRole('slider')).toBeNull();
    await userEvent.click(within(game).getByRole('radio', { name: 'On' }).closest('label')!);
    expect(await within(before).findByRole('slider', { name: 'Game volume' })).toHaveValue('80');
    expect(within(before).queryByRole('slider', { name: 'Interface volume' })).toBeNull();
  });

  test('choosing a sound On saves it; a volume saves on release and not on input, then plays the preview where one is named', async () => {
    const { fetched } = fakeSound();
    const sounds: SoundsUi = { slots: [{ key: 'boo', src: '/boo.mp3', bus: 'game', caption: 'The audience boos', captionKind: 'important' as const }, { key: 'click', src: '/click.mp3', bus: 'interface', caption: 'A click', captionKind: 'important' as const }], preview: { game: 'boo' } };
    const fake = buildWorld(undefined, instance);
    signedIn(fake);
    renderIn(fake, <WelcomeScreen />, { path: '/welcome', instance, avatars: { gabe: 'gabe.png' }, sounds });
    const before = await screen.findByRole('region', { name: 'Before you start' });
    expect(within(before).queryByText(/This forum has none yet/u)).toBeNull();
    await userEvent.click(within(await within(before).findByRole('radiogroup', { name: 'Game sounds' })).getByRole('radio', { name: 'On' }).closest('label')!);
    await waitFor(async () => expect((await fake.preferences()).gameSound).toBe('on'));
    const slider = await within(before).findByRole('slider', { name: 'Game volume' });
    fireEvent.input(slider, { target: { value: '45' } });
    expect(within(before).getByText('45%')).toBeInTheDocument();
    expect((await fake.preferences()).gameVolume).toBe(80);
    /* The preview is warmed (fetched) once its bus is on, but nothing plays on input: no caption is said until the release. */
    expect(captions.lines()).toEqual([]);
    fireEvent.change(slider, { target: { value: '45' } });
    await waitFor(async () => expect((await fake.preferences()).gameVolume).toBe(45));
    await waitFor(() => expect(captions.lines()).not.toEqual([]));
    expect(fetched).toHaveBeenCalledWith('/boo.mp3');
    /* The interface bus names no preview here: releasing its volume plays nothing more. */
    await userEvent.click(within(within(before).getByRole('radiogroup', { name: 'Interface sounds' })).getByRole('radio', { name: 'On' }).closest('label')!);
    await waitFor(async () => expect((await fake.preferences()).interfaceSound).toBe('on'));
    fetched.mockClear();
    fireEvent.change(await within(before).findByRole('slider', { name: 'Interface volume' }), { target: { value: '20' } });
    await waitFor(async () => expect((await fake.preferences()).interfaceVolume).toBe(20));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(fetched).not.toHaveBeenCalled();
  });

  test('choosing a text size and a theme changes the account\'s preferences too', async () => {
    const { fake } = page();
    const before = await screen.findByRole('region', { name: 'Before you start' });
    await userEvent.click((await within(before).findByRole('radio', { name: '150%' })).closest('label')!);
    await userEvent.click(within(before).getByRole('radio', { name: /^Sepia/u }).closest('label')!);
    await waitFor(async () => expect(await fake.preferences()).toMatchObject({ textSize: 150, theme: 'sepia' }));
    /* The tiles alone: no preview, and the Mode row stays in Settings. */
    expect(before.querySelector('.kb-tp-big')).toBeNull();
    expect(within(before).queryByRole('radiogroup', { name: 'Mode' })).toBeNull();
  });

  test('marks the welcome seen when it opens, once, so it shows once whatever comes next', async () => {
    const { fake } = page();
    await screen.findByRole('heading', { level: 1, name: 'Welcome' });
    await waitFor(async () => expect((await fake.preferences()).welcomedAt).not.toBeNull());
    const first = (await fake.preferences()).welcomedAt;
    await fake.seeWelcome();
    expect((await fake.preferences()).welcomedAt).toBe(first);
  });

  test('Make your first character is a link to New character, and Read the Strategy Guide first to the guide', async () => {
    page();
    expect(await screen.findByRole('link', { name: 'Make your first character' })).toHaveAttribute('href', '/characters/new');
    expect(screen.getByRole('link', { name: 'Read the Strategy Guide first' })).toHaveAttribute('href', '/guide');
  });

  test('pressing the button opens New character', async () => {
    page();
    await userEvent.click(await screen.findByRole('link', { name: 'Make your first character' }));
    expect(window.location.pathname).toBe('/characters/new');
  });

  test('the side column says what happens next, plainly, and promises no gift the game has not built', async () => {
    page();
    const next = await screen.findByRole('complementary');
    expect(await within(next).findByText(/Your first character/u)).toBeInTheDocument();
    expect(within(next).getByText(/Change anything later/u)).toBeInTheDocument();
    expect(within(next).getByText('These settings live in Settings › Accessibility, and the Strategy Guide has the rest.')).toBeInTheDocument();
    expect(next.textContent ?? '').not.toMatch(/gift/iu);
  });

  /** A signed-in world whose account has made a character, retired where asked. */
  async function withCharacter(retired = false) {
    const fake = buildWorld(undefined, instance);
    fake.signInAs(fake.seed.account('me'));
    const made = await fake.createCharacter('Gloomba', 'heel');
    if (!made.ok) throw new Error(made.error);
    if (retired) fake.seed.retire(made.value.id);
    renderIn(fake, <WelcomeScreen />, { path: '/welcome', instance });
    return fake;
  }

  test('with a character, the button goes to the board and the side column says the character is made', async () => {
    await withCharacter();
    expect(await screen.findByRole('link', { name: 'Go to the board' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: 'Make your first character' })).toBeNull();
    const next = screen.getByRole('complementary');
    expect(within(next).getByText('You\'re in. One letter, a few settings, then the board.')).toBeInTheDocument();
    expect(within(next).getByText('Your main character')).toBeInTheDocument();
    expect(next).toHaveTextContent('Ready to post.');
    expect(within(next).queryByText('Your first character')).toBeNull();
    expect(within(next).getByText('A short tour')).toBeInTheDocument();
    expect(within(next).getByText('Change anything later')).toBeInTheDocument();
  });

  test('sent from a thread, the button goes back to the post in view and tells the thread what it had shown, so what came since waits behind its bar', async () => {
    document.body.innerHTML = '<div data-kb-thread="abc" data-kb-known="14"><article id="post-12" data-kb-seq="12"></article></div>';
    rememberBoard('/t/abc?page=2');
    document.body.innerHTML = '';
    try {
      await withCharacter();
      const go = await screen.findByRole('link', { name: 'Go to the board' });
      expect(go).toHaveAttribute('href', '/t/abc?page=2');
      await userEvent.click(go);
      await waitFor(() => expect(window.location.pathname).toBe('/t/abc'));
      expect(returnOf((window.history.state as { state: unknown }).state)).toEqual({ shown: 12, known: 14 });
    } finally { forgetBoard(); }
  });

  test('a character that cannot post, being retired, is not called ready: New character is the way on', async () => {
    await withCharacter(true);
    expect(await screen.findByRole('link', { name: 'Make your first character' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to the board' })).toBeNull();
    expect(screen.queryByText('Ready to post.')).toBeNull();
    expect(screen.getByText('You\'re in. One letter, a few settings, then your first character.')).toBeInTheDocument();
  });

  /** Signed in to the account an application opened after its name was taken. */
  const nameTaken = async () => {
    const fake = buildWorld({ registrationMode: 'open' }, instance);
    await fake.requestCode('new@example.test', null, null, 3, undefined, { name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he });
    fake.seed.character(fake.seed.account('rival'), 'Gloomba', 'face');
    await fake.verifyCode('new@example.test', TEST_CODE);
    return fake;
  };

  test('with a name that was taken, the button and the column\'s first item offer another', async () => {
    renderIn(await nameTaken(), <WelcomeScreen />, { path: '/welcome' });
    expect(await screen.findByRole('link', { name: 'Choose another name' })).toHaveAttribute('href', '/characters/new');
    expect(screen.queryByRole('link', { name: 'Make your first character' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Go to the board' })).toBeNull();
    const first = within(screen.getByRole('complementary')).getAllByRole('listitem')[0]!;
    expect(first).toHaveTextContent('Your main characterIts name was taken. Choose another, and it can post.');
    expect(screen.queryByText('Your first character')).toBeNull();
  });

  test('the page is told the welcome is seen, and what is chosen on it meanwhile stays', async () => {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    fake.signInAs(me);
    const boot = await fake.boot();
    let answer!: () => void;
    const see = fake.seeWelcome.bind(fake);
    vi.spyOn(fake, 'seeWelcome').mockImplementation(() => new Promise((r) => { answer = () => { void see().then(r); }; }));
    renderIn(fake, <WelcomeScreen />, { path: '/welcome', boot });
    await waitFor(() => expect(pagePreferences.get(me)?.welcomedAt).toBeNull());
    const seen = { ...pagePreferences.get(me)!, textSize: 150 as const };
    act(() => { pagePreferences.set(me, seen); });
    await act(async () => { answer(); });
    expect(pagePreferences.get(me)?.welcomedAt).toEqual(expect.any(String));
    expect(pagePreferences.get(me)?.textSize).toBe(150);
  });

  test('a second account signed in under the open welcome has it marked seen too, and the first one\'s answer is not given to it', async () => {
    const fake = buildWorld(undefined, instance);
    const [one, two] = [fake.seed.account('one'), fake.seed.account('two')];
    fake.signInAs(one);
    let answer!: () => void;
    const see = fake.seeWelcome.bind(fake);
    const held = vi.spyOn(fake, 'seeWelcome').mockImplementationOnce(async () => {
      const a = await see();
      return new Promise((r) => { answer = () => { r(a); }; });
    }).mockImplementationOnce(() => new Promise(() => {}));
    renderIn(fake, <WelcomeScreen />, { path: '/welcome' });
    await waitFor(() => expect(held).toHaveBeenCalledTimes(1));
    act(() => fake.signInAs(two));
    await waitFor(() => expect(held).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(pagePreferences.get(two)?.welcomedAt).toBeNull());
    await act(async () => { answer(); });
    expect(pagePreferences.get(two)?.welcomedAt).toBeNull();
  });

  test('until the application is read, neither way on is offered and nothing is said of the character', async () => {
    const fake = await nameTaken();
    let land!: (a: null) => void;
    const read = vi.spyOn(fake, 'myApplication').mockImplementation(() => new Promise((r) => { land = r; }));
    renderIn(fake, <WelcomeScreen />, { path: '/welcome' });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.getByRole('link', { name: 'Read the Strategy Guide first' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Make your first character' })).toBeNull();
    expect(screen.queryByText(/Your (first|main) character/u)).toBeNull();
    await act(async () => { land(null); });
    expect(screen.getByRole('link', { name: 'Make your first character' })).toBeInTheDocument();
  });

  test('an application that cannot be read leaves the page as it is for a player who never applied', async () => {
    const fake = await nameTaken();
    const read = vi.spyOn(fake, 'myApplication').mockRejectedValue(new Error('down'));
    renderIn(fake, <WelcomeScreen />, { path: '/welcome' });
    expect(await screen.findByRole('link', { name: 'Make your first character' })).toBeInTheDocument();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('link', { name: 'Make your first character' })).toBeInTheDocument();
    expect(screen.getByText('Your first character')).toBeInTheDocument();
  });

  test('until the roster is read, neither way on is offered and neither column claim is made; a roster that failed to load claims neither', async () => {
    for (const read of [() => new Promise<never>(() => {}), () => Promise.reject(new Error('down'))]) {
      const fake = buildWorld(undefined, instance);
      fake.signInAs(fake.seed.account('me'));
      const roster = vi.spyOn(fake, 'myCharacters').mockImplementation(read);
      renderIn(fake, <WelcomeScreen />, { path: '/welcome', instance });
      await screen.findByRole('region', { name: 'Before you start' });
      await waitFor(() => expect(roster).toHaveBeenCalled());
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(screen.queryByRole('link', { name: 'Make your first character' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Go to the board' })).toBeNull();
      expect(screen.queryByText(/You're in\./u)).toBeNull();
      expect(screen.queryByText(/Your (first|main) character/u)).toBeNull();
      expect(screen.getByRole('link', { name: 'Read the Strategy Guide first' })).toBeInTheDocument();
      cleanup();
    }
  });

  test('signed out, it is hidden and asks for a sign-in, and marks nothing', async () => {
    page({ signed: false });
    expect(await screen.findByRole('link', { name: /sign in/iu })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Welcome' })).toBeNull();
  });

  test('Welcome without a screen around it draws the same page', async () => {
    renderInWorld(<Welcome />, { path: '/welcome', instance, seed: signedIn });
    expect(await screen.findByRole('link', { name: 'Make your first character' })).toBeInTheDocument();
  });

  /** A signed-in world whose backend the test tampers with before the page renders. */
  function tamper(setup: (fake: ReturnType<typeof buildWorld>) => void) {
    const fake = buildWorld(undefined, instance);
    fake.signInAs(fake.seed.account('me'));
    setup(fake);
    renderIn(fake, <WelcomeScreen />, { path: '/welcome', instance, avatars: { gabe: 'gabe.png' } });
    return fake;
  }

  test('a save the account refuses says so in an alert, and puts the choice back', async () => {
    const fake = tamper((f) => { vi.spyOn(f, 'setPreferences').mockResolvedValue({ ok: false, error: 'The account would not take that.' }); });
    const before = await screen.findByRole('region', { name: 'Before you start' });
    await userEvent.click((await within(await within(before).findByRole('radiogroup', { name: 'Motion' })).findByRole('radio', { name: 'Off' })).closest('label')!);
    expect(await within(before).findByRole('alert')).toHaveTextContent('The account would not take that.');
    await waitFor(() => expect(within(within(before).getByRole('radiogroup', { name: 'Motion' })).getByRole('radio', { name: 'Follow my device' })).toBeChecked());
    expect(within(within(before).getByRole('radiogroup', { name: 'Motion' })).getByRole('radio', { name: 'Off' })).not.toBeChecked();
    expect(screen.queryByText('Saved to your account.')).toBeNull();
    expect((await fake.preferences()).motion).toBe('system');
  });

  test('while the preferences are being read the section is busy and holds no control; a read that fails says so and stops being busy', async () => {
    /*
     * Every read of the preferences waits behind one gate, whoever asks and whenever: the page starts its read once the session is known, which
     * may be after the section is first drawn busy, and the test never reads them itself (a read of its own could take the held answer and wait forever).
     */
    let open: () => void = () => undefined;
    const gate = new Promise<void>((r) => { open = r; });
    let read: ReturnType<typeof vi.spyOn> | null = null;
    tamper((f) => {
      const real = f.preferences.bind(f);
      read = vi.spyOn(f, 'preferences').mockImplementation(() => gate.then(real));
    });
    const before = await screen.findByRole('region', { name: 'Before you start' });
    expect(before.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(within(before).queryAllByRole('radio')).toHaveLength(0);
    /* The page has asked, and is still busy and holds no control while its read waits. */
    await waitFor(() => expect(read!).toHaveBeenCalled());
    expect(before.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(within(before).queryAllByRole('radio')).toHaveLength(0);
    open();
    await within(await within(before).findByRole('radiogroup', { name: 'Motion' })).findByRole('radio', { name: 'Off' });
    expect(before.querySelector('[aria-busy="true"]')).toBeNull();
  });

  test('a read of the preferences that fails is said in an alert, and the section is no longer busy', async () => {
    tamper((f) => { vi.spyOn(f, 'preferences').mockRejectedValue(new Error('down')); });
    const before = await screen.findByRole('region', { name: 'Before you start' });
    expect(await within(before).findByRole('alert')).toHaveTextContent(/could not be read/u);
    expect(before.querySelector('[aria-busy="true"]')).toBeNull();
  });

  test('Saved to your account waits for the last save in line, not the first', async () => {
    let releaseFirst: () => void = () => undefined;
    let releaseSecond: () => void = () => undefined;
    let firstAnswered = false;
    let secondStarted = false;
    tamper((f) => {
      const real = f.setPreferences.bind(f);
      vi.spyOn(f, 'setPreferences')
        .mockImplementationOnce(async (patch) => { await new Promise<void>((r) => { releaseFirst = r; }); const r = await real(patch); firstAnswered = true; return r; })
        .mockImplementationOnce(async (patch) => { secondStarted = true; await new Promise<void>((r) => { releaseSecond = r; }); return real(patch); });
    });
    const before = await screen.findByRole('region', { name: 'Before you start' });
    /* Two choices made while the first save is still out. */
    await userEvent.click((await within(await within(before).findByRole('radiogroup', { name: 'Motion' })).findByRole('radio', { name: 'Off' })).closest('label')!);
    await userEvent.click(within(before).getByRole('radio', { name: 'Smooth' }).closest('label')!);
    releaseFirst();
    await waitFor(() => { expect(firstAnswered).toBe(true); expect(secondStarted).toBe(true); });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('Saved to your account.')).toBeNull();
    releaseSecond();
    expect(await screen.findByText('Saved to your account.')).toBeInTheDocument();
  });
});

describe('the glass\'s parts (the glass screens plan, Task 6)', () => {
  test('the title is the page head\'s lockup', async () => {
    page();
    expect((await screen.findByRole('heading', { level: 1, name: 'Welcome' })).closest('.kb-page-head')).not.toBeNull();
  });

  test('a letter with a heading is named by it', async () => {
    renderInWorld(<WelcomeScreen />, { path: '/welcome', instance, avatars: { gabe: 'gabe.png' }, seed: signedIn, letter: '## Hi there\n\nWords.' });
    const letter = await screen.findByRole('article', { name: 'Hi there' });
    expect(letter.getAttribute('aria-labelledby')).toBe(within(letter).getByRole('heading', { level: 2 }).id);
  });

  test('the letter\'s post is a Pane cut as a dialog, and no retired cut piece', async () => {
    page();
    const letter = await screen.findByRole('article');
    expect(letter).toHaveClass('kb-glass-pane', 'kb-welcome-post');
    expect(letter).toHaveAttribute('data-kb-pane', 'pane');
    expect(letter).toHaveAttribute('data-kb-cut', 'dialog');
    expect(letter).not.toHaveClass('kb-glass-cut-dialog');
  });
});
