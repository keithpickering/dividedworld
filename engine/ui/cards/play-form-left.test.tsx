/**
 * A play form left (Esc, or its close button) while its play's answer is still out (issue #2551): whatever that answer is, a form opened after it stays open with what the player typed, and its
 * card stays armed. A left play that landed is still on its target, paid for and out of the hand, and is said unless a trap caught it. One that did not land is said in a notice in the
 * toasts' column (issue #2573), which waits while another form is open. The page is the real Frame; the cards are the engine's own test cards.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules, type Reach } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { LOST_ANSWER, type Act, type Answer, type Id } from '../data/api.ts';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey, usePlayer, type Player } from '../player.tsx';
import { renderIn, testCutter, testInstance } from '../test-world.tsx';
import { usePlay, type PlayControls, type PlayTarget } from './play.tsx';
import { createPlays } from './plays.ts';
import type { CardUi } from './types.ts';

vi.setConfig({ testTimeout: 20_000 });

const card = (key: string, name: string, reach: Reach = 'post', extra: Partial<CardRules> = {}): CardRules => ({
  key, name, alignment: 'salty', rarity: 'common', stack: 3, reaches: [reach], playPrice: () => 25, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _config, now) => landsOn({ key, reaches: [reach], stack: 3 }, t, e, now), ...(reach === 'post' ? {} : { lasts: { unit: 'day', count: 1 } }), ...extra,
});
const rules: CardRules[] = [card('note', 'Note'), card('sparkle', 'Sparkle', 'character'), card('rumble', 'Rumble', 'board'), testCutter];
const instance: Instance = { ...testInstance, cards: rules, settings: { ...testInstance.settings, postEffects: 3 } };
const cards: CardUi[] = rules.map(({ key }) => ({ key, art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.` }));

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** The page with nothing open, its controls and its player in the test's hands, and a target for each kind of play. */
async function page() {
  const fake = createFake({ instance, now: () => Date.now() });
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(fake.seed.account('other'), 'Gloomba', 'heel');
  const { thread, act: theirs } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const mine = fake.seed.post(thread, pipe, 'my own post');
  const last = fake.seed.post(thread, gloomba, 'the last post');
  fake.seed.cards(me, Object.fromEntries(rules.map((r) => [r.key, 3])));
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  const board = (await fake.thread(thread))!.board;
  const plays = createPlays();
  const now = {} as { play: PlayControls; player: Player };
  /* Each render's account and how many notices it holds: one drawn for a single commit is drawn. */
  const renders: { readonly account: Id | null; readonly notices: number }[] = [];
  function Grab() { now.play = usePlay()!; now.player = usePlayer(); renders.push({ account: now.player.session.account, notices: now.play.notices.length }); return null; }
  renderIn(fake, <Frame><Grab /></Frame>, { path: `/t/${thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  await waitFor(() => expect(now.player.wallet?.balance).toBe(462));
  const on = async (id: Id, more: Partial<PlayTarget> = {}): Promise<PlayTarget> => ({ post: (await fake.act(id))!, title: 'a thread', author: 'Gloomba', to: `/t/${thread}`, plays, know: async () => {}, ...more });
  const targets = {
    theirs: await on(theirs), mine: await on(mine, { author: 'Pipewrench' }), last: await on(last),
    character: await on(theirs, { reach: { reach: 'character', target: gloomba, name: 'Gloomba' } }),
    board: { ...(await on(theirs)), post: null, reach: { reach: 'board', target: board, name: 'General' } } as PlayTarget,
  };
  return { fake, me, now, renders, plays, targets, thread, homes: { theirs, mine, last, character: gloomba, board }, user: userEvent.setup() };
}
type Page = Awaited<ReturnType<typeof page>>;
type Where = keyof Page['targets'];

const said = () => screen.getByRole('status', { name: 'Playing a card', hidden: true }).textContent;
const nameOf = (key: string) => rules.find((r) => r.key === key)!.name;

/** Arms a card and opens its form on a target, as its ghost mark does, and waits until it can be played. */
async function form(p: Page, key: string, where: Where, faceDown = false) {
  await act(async () => { p.now.play.arm(key); });
  await act(async () => { if (faceDown) p.now.play.choose(true); p.now.play.openForm(key, p.targets[where]); });
  return screen.findByRole('dialog', { name: nameOf(key) });
}

const NO: Answer<Act> = { ok: false, error: 'the server says no' };
const answers = {
  success: (real: Answer<Act>) => real,
  caught: (real: Answer<Act>) => (real.ok ? { ...real, value: { ...real.value, payload: { ...real.value.payload, caught: 'a-set' } } } : real),
  'lost after it landed': (real: Answer<Act>) => real,
  refusal: () => NO,
  'one that never came, for a play that is not there': (real: Answer<Act>) => real,
} as const;
type How = keyof typeof answers;
const lands = (how: How) => how !== 'refusal' && how !== 'one that never came, for a play that is not there';

/** Presses the form's play button with its answer held, and leaves the form with Esc or by its Close; the answer comes with `give`. */
async function playAndLeave(p: Page, dialog: HTMLElement, how: How, by: 'esc' | 'close' = 'esc') {
  const button = within(dialog).getByRole('button', { name: /^(?:Play|Set face down) as Pipewrench$/u });
  await waitFor(() => expect(button).toBeEnabled());
  const sent = vi.fn();
  let give!: () => void;
  const gate = new Promise<void>((resolve) => { give = resolve; });
  const verb = button.textContent!.startsWith('Set') ? 'setCard' : 'playCard';
  const real = p.fake[verb].bind(p.fake) as (...args: unknown[]) => Promise<Answer<Act>>;
  vi.spyOn(p.fake, verb).mockImplementationOnce((async (...args: unknown[]) => {
    sent();
    /* One that never came is asked for all the same, so the page has its id and the server has nothing. */
    if (how === 'one that never came, for a play that is not there') p.fake.seed.loseNextAnswer(false);
    if (how === 'lost after it landed') p.fake.seed.loseNextAnswer(true);
    const made = how === 'refusal' ? NO : await real(...args);
    if (how === 'success' || how === 'caught') expect(made.ok).toBe(true);
    await gate;
    const answer = answers[how](made);
    return answer;
  }) as never);
  await p.user.click(button);
  await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  if (by === 'esc') await p.user.keyboard('{Escape}'); else await p.user.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(dialog.isConnected).toBe(false));
  return async () => { await act(async () => { give(); await new Promise((r) => setTimeout(r, 60)); }); };
}

/** What is first played, where, and whether it is set face down. */
const kinds: readonly [string, string, Where, boolean][] = [
  ['a play on a post', 'note', 'theirs', false],
  ['a Set', 'note', 'mine', true],
  ['a card on a character', 'sparkle', 'character', false],
  ['a card on a board', 'rumble', 'board', false],
];
const cases = [
  ...kinds.flatMap(([kind, key, where, down]) => (Object.keys(answers) as How[]).filter((how) => how !== 'caught').map((how) => [kind, how, key, where, down] as const)),
  /* Only a cast that replies stays open when it is caught. */
  ['a cast that replies', 'caught', 'cutter', 'theirs', false] as const,
];

/** In a board card's form the thread it is written in is picked first. */
async function ready(p: Page, dialog: HTMLElement, key: string) {
  if (key === 'cutter') await p.user.type(within(dialog).getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
  if (key !== 'rumble') return;
  await p.user.type(within(dialog).getByRole('combobox', { name: 'Thread' }), 'a thread');
  await p.user.click(await within(dialog).findByRole('option', { name: /a thread/u }));
}

describe('a form opened after one that was left is not touched by the left play\'s answer', () => {
  test.each(cases)('%s, answered: %s', async (_kind, how, key, where, down) => {
    const p = await page();
    const first = await form(p, key, where, down);
    await ready(p, first, key);
    const answer = await playAndLeave(p, first, how);
    const next = await form(p, 'note', 'last');
    await p.user.type(within(next).getByRole('textbox', { name: /message/iu }), 'typed words');
    await answer();
    expect(next.isConnected).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Note' })).toBe(next);
    expect(within(next).getByRole('textbox', { name: /message/iu })).toHaveValue('typed words');
    expect(within(next).queryByRole('alert')).toBeNull();
    expect(within(next).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
    expect(p.now.play.armed).toBe('note');
    /* The first play's own outcome is as it was: on its target, paid for, out of the hand, and said. */
    /* With no answer the form draws nothing on its target. */
    const answered = how === 'success' || how === 'caught';
    expect(p.plays.get(p.homes[where]).plays).toHaveLength(answered ? 1 : 0);
    /* One that landed unheard is in the player's rows only as far as the live channel has brought it. */
    if (how !== 'lost after it landed') {
      expect(p.now.player.cards.find((c) => c.card === key)?.held).toBe(lands(how) ? 2 : 3);
      /* A Set costs only the card, and so does the cast that replies. */
      expect(p.now.player.wallet?.balance).toBe(lands(how) && !down && key !== 'cutter' ? 437 : 462);
    }
    if (how === 'success') expect(said()).toMatch(new RegExp(`^Played ${nameOf(key)} on `, 'u'));
    else expect(said()).not.toMatch(/^Played/u);
    /* And the form is one that plays. */
    await p.user.click(within(next).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(next.isConnected).toBe(false));
    expect(p.plays.get(p.homes.last).plays).toHaveLength(1);
    expect(p.now.play.armed).toBeNull();
  });

  test('a caught cast whose form is still open is said there, and no notice says it again once it is closed', async () => {
    const p = await page();
    const real = p.fake.playCard.bind(p.fake) as (...args: unknown[]) => Promise<Answer<Act>>;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((async (...args: unknown[]) => answers.caught(await real(...args))) as never);
    const dialog = await form(p, 'cutter', 'theirs');
    await ready(p, dialog, 'cutter');
    const button = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
    await waitFor(() => expect(button).toBeEnabled());
    await p.user.click(button);
    await waitFor(() => expect(within(dialog).getByRole('status', { name: 'What came of the play' })).toHaveTextContent('Your reply was not posted.'));
    await p.user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog.isConnected).toBe(false));
    expect(p.now.play.notices).toHaveLength(0);
  });

  test('left by its close button', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success', 'close');
    const next = await form(p, 'note', 'last');
    await answer();
    expect(next.isConnected).toBe(true);
    expect(p.now.play.armed).toBe('note');
  });

  test('a form still being read for when the answer comes opens all the same, with the choice made for it', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success');
    let read!: () => void;
    const gate = new Promise<void>((resolve) => { read = resolve; });
    const real = p.fake.actsById.bind(p.fake);
    vi.spyOn(p.fake, 'actsById').mockImplementationOnce(async (ids) => { await gate; return real(ids); });
    await act(async () => { p.now.play.choose(true); p.now.play.openForm('note', p.targets.mine); });
    await answer();
    expect(p.now.play.armed).toBe('note');
    await act(async () => { read(); });
    const next = await screen.findByRole('dialog', { name: 'Note' });
    expect(within(next).getByRole('button', { name: 'Set face down as Pipewrench' })).toBeInTheDocument();
  });
});

describe('with no form opened after it, the answer does what it did', () => {
  test('the played card is no longer armed, and the play is said', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success');
    expect(p.now.play.armed).toBe('note');
    await answer();
    expect(p.now.play.armed).toBeNull();
    expect(said()).toBe('Played Note on Gloomba\'s post #1.');
  });

  test('so too for a cast a trap caught, which is not said', async () => {
    const p = await page();
    const first = await form(p, 'cutter', 'theirs');
    await ready(p, first, 'cutter');
    const answer = await playAndLeave(p, first, 'caught');
    expect(p.now.play.armed).toBe('cutter');
    await answer();
    expect(p.now.play.armed).toBeNull();
    expect(said()).not.toMatch(/^Played/u);
  });

  test('so too after a form that was opened and left again', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success');
    const next = await form(p, 'note', 'last');
    await p.user.keyboard('{Escape}');
    await waitFor(() => expect(next.isConnected).toBe(false));
    await answer();
    expect(p.now.play.armed).toBeNull();
  });

  test('so too after a form that was opened, played and closed, with the card armed again since', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success');
    const next = await form(p, 'note', 'last');
    await p.user.click(within(next).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(next.isConnected).toBe(false));
    await act(async () => { p.now.play.arm('note'); });
    await answer();
    expect(p.now.play.armed).toBeNull();
  });

  test('another card armed since stays armed', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success');
    await act(async () => { p.now.play.arm('sparkle'); });
    await answer();
    expect(p.now.play.armed).toBe('sparkle');
    expect(said()).toBe('Played Note on Gloomba\'s post #1.');
  });
});

describe('a left play that did not land is said in a notice', () => {
  const notices = () => screen.queryAllByRole('article');
  const heard = () => screen.getByRole('status', { name: 'New alerts', hidden: true }).textContent;
  const lines = () => notices().map((n) => [n.querySelector('.kb-toast-line')!.textContent, n.querySelector('.kb-toast-detail')!.textContent]);
  const REFUSED = ["Your Note didn't go through", 'You still have the card. The server says no.'];

  test.each([
    ['a post', 'refusal', 'note', 'theirs', false, REFUSED],
    ['a Set', 'refusal', 'note', 'mine', true, REFUSED],
    ['a post', 'one that never came, for a play that is not there', 'note', 'theirs', false, ['No answer came back for your Note', "Playing it again is safe: it won't go through twice."]],
    ['a character', 'one that never came, for a play that is not there', 'sparkle', 'character', false, ['No answer came back for your Sparkle', "Playing it again is safe: it won't go through twice."]],
    ['a post, by a card that replies', 'caught', 'cutter', 'theirs', false, ['Your Cutter was caught by a trap', 'It did nothing, and it cost you the card. Your reply was not posted, but what you filled in is kept.']],
  ] as const)('on %s, answered: %s (%s)', async (_on, how, key, where, down, words) => {
    const p = await page();
    const first = await form(p, key, where, down);
    await ready(p, first, key);
    const answer = await playAndLeave(p, first, how);
    expect(notices()).toHaveLength(0);
    const focused = document.activeElement;
    await answer();
    expect(lines()).toEqual([words]);
    /* Another toast's dismissal leaves it, and changes nothing. The player's own read after the play is over by then. */
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    const held = p.now.play.notices;
    await act(async () => { p.now.play.dismissNotice('an alert'); });
    expect(p.now.play.notices).toBe(held);
    expect(heard()).toBe(`${words[0]}. ${words[1]}`);
    expect(document.activeElement).toBe(focused);
    await p.user.click(within(notices()[0]!).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(notices()).toHaveLength(0));
  });

  test.each([
    ['the client\'s own words for no answer', LOST_ANSWER, `${LOST_ANSWER.charAt(0).toUpperCase()}${LOST_ANSWER.slice(1)}.`],
    ['the server\'s words', 'the server had a problem', 'The server had a problem.'],
  ])('an uncertain answer with no id to ask after it by, with %s', async (_what, error, why) => {
    const p = await page();
    const dialog = await form(p, 'note', 'theirs');
    const button = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
    await waitFor(() => expect(button).toBeEnabled());
    let give!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((r) => { give = r as never; }) as never);
    await p.user.click(button);
    await p.user.keyboard('{Escape}');
    await act(async () => { give({ ok: false, error, uncertain: true }); await new Promise((r) => setTimeout(r, 60)); });
    expect(lines()).toEqual([['No answer came back for your Note', why]]);
  });

  test.each(['gone from the hand', 'none left'])('it does not say the card is still held once it is not (%s)', async (how) => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    /* Another card is still in the hand, and says nothing of this one. */
    p.fake.seed.cards(p.me, { sparkle: 3 });
    if (how === 'none left') vi.spyOn(p.fake, 'myCards').mockResolvedValue([{ card: 'note', held: 0 }, { card: 'sparkle', held: 3 }]);
    await answer();
    await waitFor(() => expect(lines()).toEqual([["Your Note didn't go through", 'The server says no.']]));
  });

  test('one that landed gets none', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'success');
    await answer();
    expect(said()).toMatch(/^Played Note/u);
    expect(notices()).toHaveLength(0);
  });

  test('one that landed with its answer lost says playing again is safe, and then that it went through', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'lost after it landed');
    await answer();
    expect(said()).not.toMatch(/^Played/u);
    expect(lines()).toEqual([['No answer came back for your Note', "Playing it again is safe: it won't go through twice."]]);
    await act(async () => { window.dispatchEvent(new Event('online')); await new Promise((r) => setTimeout(r, 60)); });
    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toHaveTextContent('Your Note went through');
  });

  test('a form still open says it itself, and one left after that says nothing more', async () => {
    const p = await page();
    const dialog = await form(p, 'note', 'theirs');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO as never);
    const button = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
    await waitFor(() => expect(button).toBeEnabled());
    /* The read that follows a refusal is held, so the form is left between the refusal and its end. */
    let read!: () => void;
    const gate = new Promise<void>((resolve) => { read = resolve; });
    const real = p.fake.postPlays.bind(p.fake);
    vi.spyOn(p.fake, 'postPlays').mockImplementationOnce(async (ids) => { await gate; return real(ids); });
    await p.user.click(button);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The server says no.');
    await p.user.keyboard('{Escape}');
    await waitFor(() => expect(dialog.isConnected).toBe(false));
    await act(async () => { read(); await new Promise((r) => setTimeout(r, 60)); });
    expect(notices()).toHaveLength(0);
  });

  test('a refusal that comes while the left form is still playing its close out is said', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const p = await page();
    const dialog = await form(p, 'note', 'theirs');
    const button = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
    await waitFor(() => expect(button).toBeEnabled());
    let give!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((r) => { give = r as never; }) as never);
    await p.user.click(button);
    await p.user.keyboard('{Escape}');
    /* The close is still on the page as the answer comes. */
    expect(dialog.closest('[data-kb-exiting]')).not.toBeNull();
    expect(dialog.isConnected).toBe(true);
    await act(async () => { give(NO); });
    await waitFor(() => expect(lines()).toEqual([REFUSED]));
  });

  test('it waits while a card\'s own screen is open on a post', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    await act(async () => { p.now.play.openCompose('note', p.targets.last); });
    await answer();
    expect(notices()).toHaveLength(0);
    await act(async () => { p.now.play.cancelCompose(); });
    expect(lines()).toEqual([REFUSED]);
  });

  test('with no notice, neither a change to the hand nor a dismissal that is another toast\'s makes the play controls new', async () => {
    const p = await page();
    const none = p.now.play.notices;
    const controls = p.now.play;
    p.fake.seed.cards(p.me, { note: 1 });
    await act(async () => { await p.now.player.refresh(); });
    await waitFor(() => expect(p.now.player.cards).toHaveLength(1));
    await act(async () => { p.now.play.dismissNotice('an alert'); });
    expect(p.now.play.notices).toBe(none);
    expect(p.now.play).toBe(controls);
  });

  test('two left plays have a notice each, and dismissing one leaves the other', async () => {
    const p = await page();
    const first = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    const second = await playAndLeave(p, await form(p, 'sparkle', 'character'), 'refusal');
    await first();
    await second();
    expect(lines().map(([line]) => line)).toEqual(["Your Note didn't go through", "Your Sparkle didn't go through"]);
    await p.user.click(within(notices()[0]!).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(lines().map(([line]) => line)).toEqual(["Your Sparkle didn't go through"]));
  });

  test('it waits while another form is open, then is drawn and read out', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    const next = await form(p, 'note', 'last');
    const box = within(next).getByRole('textbox', { name: /message/iu });
    await p.user.type(box, 'typed words');
    await answer();
    expect(document.querySelectorAll('.kb-toast')).toHaveLength(0);
    expect(heard()).toBe('');
    expect(box).toHaveFocus();
    expect(box).toHaveValue('typed words');
    await p.user.keyboard('{Escape}');
    await waitFor(() => expect(lines()).toEqual([REFUSED]));
    expect(heard()).toBe(`${REFUSED[0]}. ${REFUSED[1]}`);
  });

  test('another account is never told, nor is the first when it comes back', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    const other = p.fake.seed.account('other');
    await act(async () => { p.fake.signInAs(other); });
    await answer();
    expect(notices()).toHaveLength(0);
    await act(async () => { p.fake.signInAs(p.me); });
    expect(notices()).toHaveLength(0);
    expect(p.renders.some((r) => r.account === other)).toBe(true);
    expect(p.renders.filter((r) => r.notices > 0)).toEqual([]);
  });

  test('a notice standing when the account changes goes with it', async () => {
    const p = await page();
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    await answer();
    expect(notices()).toHaveLength(1);
    await act(async () => { p.fake.signInAs(p.fake.seed.account('other')); });
    expect(notices()).toHaveLength(0);
    expect(p.renders.some((r) => r.account !== p.me)).toBe(true);
    expect(p.renders.filter((r) => r.account !== p.me && r.notices > 0)).toEqual([]);
    await act(async () => { p.fake.signInAs(p.me); });
    expect(notices()).toHaveLength(0);
  });

  test('after a mask swap the player is still told', async () => {
    const p = await page();
    const second = p.fake.seed.character(p.me, 'Lugnut', 'heel');
    await act(async () => { await p.now.player.refresh(); });
    const answer = await playAndLeave(p, await form(p, 'note', 'theirs'), 'refusal');
    await act(async () => { p.now.player.setHudCharacter(second); });
    await answer();
    expect(lines()).toEqual([REFUSED]);
  });
});
