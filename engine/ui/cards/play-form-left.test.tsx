/**
 * A play form left (Esc, or its close button) while its play's answer is still out (issue #2551): whatever that answer is, a form opened after it stays open with what the player typed, and its
 * card stays armed. A left play that landed is still on its target, paid for and out of the hand, and is said unless a trap caught it. The page is the real Frame; the cards are the engine's own test cards.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules, type Reach } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { Act, Answer, Id } from '../data/api.ts';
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
  function Grab() { now.play = usePlay()!; now.player = usePlayer(); return null; }
  renderIn(fake, <Frame><Grab /></Frame>, { path: `/t/${thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  await waitFor(() => expect(now.player.wallet?.balance).toBe(462));
  const on = async (id: Id, more: Partial<PlayTarget> = {}): Promise<PlayTarget> => ({ post: (await fake.act(id))!, title: 'a thread', author: 'Gloomba', to: `/t/${thread}`, plays, know: async () => {}, ...more });
  const targets = {
    theirs: await on(theirs), mine: await on(mine, { author: 'Pipewrench' }), last: await on(last),
    character: await on(theirs, { reach: { reach: 'character', target: gloomba, name: 'Gloomba' } }),
    board: { ...(await on(theirs)), post: null, reach: { reach: 'board', target: board, name: 'General' } } as PlayTarget,
  };
  return { fake, me, now, plays, targets, thread, homes: { theirs, mine, last, character: gloomba, board }, user: userEvent.setup() };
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
  'lost, and found on the target': () => new Error('lost'),
  refusal: () => NO,
  'one that never came, for a play that is not there': () => new Error('lost'),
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
    const made = lands(how) ? await real(...args) : NO;
    if (lands(how)) expect(made.ok).toBe(true);
    await gate;
    const answer = answers[how](made);
    if (answer instanceof Error) throw answer;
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
    expect(p.plays.get(p.homes[where]).plays).toHaveLength(lands(how) ? 1 : 0);
    expect(p.now.player.cards.find((c) => c.card === key)?.held).toBe(lands(how) ? 2 : 3);
    /* A Set costs only the card, and so does the cast that replies. */
    expect(p.now.player.wallet?.balance).toBe(lands(how) && !down && key !== 'cutter' ? 437 : 462);
    if (how === 'success' || how === 'lost, and found on the target') expect(said()).toMatch(new RegExp(`^Played ${nameOf(key)} on `, 'u'));
    else expect(said()).not.toMatch(/^Played/u);
    /* And the form is one that plays. */
    await p.user.click(within(next).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(next.isConnected).toBe(false));
    expect(p.plays.get(p.homes.last).plays).toHaveLength(1);
    expect(p.now.play.armed).toBeNull();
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
