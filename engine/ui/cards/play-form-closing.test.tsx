/**
 * What the play form shows from the press of Play to its last frame (issue #2544): while a play is out, and as the form closes after it, the form keeps what it showed at the press, though the
 * play is already on the target (its own answer, a live broadcast or a read brings it) and the wallet has already paid. A form that goes on (a refusal, a caught cast, an answer that never
 * came for a play that is not there) reads the target afresh. Most cases draw the form on its own over a store the test holds, with a host that keeps it mounted after `onPlayed`, so what a
 * closing form would show stands still to be read; the last draws the whole Frame at full motion and reads every frame of a real close. The cards are the engine's own test cards.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PresenceContext } from 'motion/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules, type Reach } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { Act, Answer, Id } from '../data/api.ts';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedThread } from '../loaded.tsx';
import { hudKey, usePlayer } from '../player.tsx';
import { renderIn, testCutter, testInstance } from '../test-world.tsx';
import { usePlay, type PlayControls, type PlayTarget } from './play.tsx';
import { leftKey, readLeft, writeLeft, type LeftForm } from './left-form.ts';
import { PlayForm } from './PlayForm.tsx';
import { createPlays } from './plays.ts';
import { noConditions } from './SetConditions.tsx';
import type { CardUi } from './types.ts';

vi.mock('./Landing.tsx', () => ({ Landing: () => null }));
/* The version a post is at reaches the form from the page's tails, which only a drawn post reads: here the test says it. */
const version = vi.hoisted(() => { const heard = new Set<() => void>(); return { now: null as string | null, heard, put(v: string | null) { this.now = v; for (const l of heard) l(); } }; });
vi.mock('./tails.ts', async (real) => {
  const { useSyncExternalStore } = await import('react');
  return { ...(await real<object>()), usePostVersion: () => useSyncExternalStore((l) => { version.heard.add(l); return () => { version.heard.delete(l); }; }, () => version.now) };
});
vi.setConfig({ testTimeout: 20_000 });

const DAY = 86_400_000;
const card = (key: string, name: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name, alignment: 'salty', rarity: 'common', playPrice: () => 0, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _config, now) => landsOn({ key, ...(extra.reaches ? { reaches: extra.reaches } : {}), ...(extra.stack ? { stack: extra.stack } : {}) }, t, e, now), ...extra,
});
const reaching = (key: string, name: string, reach: Reach, extra: Partial<CardRules> = {}) => card(key, name, { reaches: [reach], lasts: { unit: 'day', count: 1 }, ...extra });
const rules: CardRules[] = [
  /* One to a post, and dearer by 0.10 for each play the post carries: its own landing changes the rule's answer, the price and the wallet. */
  card('tap', 'Tap', { playPrice: (_settings, _target, _config, effects) => 25 + 10 * (effects?.length ?? 0) }),
  card('note', 'Note', { stack: 3 }),
  /* It draws, and is cleared for the version of the post its saved state names. */
  card('ink', 'Ink', { stack: 3, drawsEffect: { cleared: (state) => ({ version: (state as { version: string }).version }) } }),
  card('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'day', count: 1 }, rewind: { upTo: 'rare' } }),
  reaching('sparkle', 'Sparkle', 'character'),
  reaching('rumble', 'Rumble', 'board'),
  reaching('vibes', 'Vibes', 'thread', { reaches: ['thread', 'board', 'character'], play: 'use', gimmick: { kind: 'price', flavors: ['salty'], add: 5 } }),
  reaching('needle', 'Needle', 'character', { play: 'use', gimmick: { kind: 'pierce', upTo: 'uncommon' } }),
  testCutter,
];
const instance: Instance = { ...testInstance, cards: rules, settings: { ...testInstance.settings, postEffects: 1, economy: { 'test.price': 100 } } };
const cards: CardUi[] = rules.map(({ key }) => ({ key, art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.` }));

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  version.put(null);
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/* On the wall clock, so a play beyond a post is live against the time the server writes; `ahead` is what `edited` puts it on by. */
let ahead = 0;
function world() {
  ahead = 0;
  const fake = createFake({ instance, now: () => Date.now() + ahead });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread, act: theirs } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const mine = fake.seed.post(thread, pipe, 'my own post');
  fake.seed.cards(me, Object.fromEntries(rules.map((r) => [r.key, 3])));
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  return { fake, me, other, pipe, gloomba, thread, theirs, mine };
}
type World = ReturnType<typeof world>;

/** The author edits the post an hour on, past the grace an edit has, so a rewind has a moment to go back to and the form a new length to say. */
async function edited(w: World) { ahead += 3_600_000; w.fake.signInAs(w.other); expect((await w.fake.edit(w.theirs, w.gloomba, 'now it is longer than it was')).ok).toBe(true); w.fake.signInAs(w.me); }

/** The form alone, on a post or, with `more`, beyond one. `onPlayed` is the host being told to close; this one leaves the form where it is. */
async function open(w: World, key: string, on: Id, more: Partial<PlayTarget> = {}, faceDown = false, plays = createPlays(), keep: (held: LeftForm | null) => void = () => {}) {
  const post = (await w.fake.act(on))!;
  plays.add((await w.fake.postPlays([on])).plays);
  const onPlayed = vi.fn();
  const onClose = vi.fn();
  const board = (await w.fake.thread(w.thread))!.board;
  const target: PlayTarget = { post, board, title: 'a thread', author: 'Gloomba', to: `/t/${w.thread}`, plays, know: async () => {}, ...more };
  let leave!: () => void;
  /* `leave` is the player leaving: the form is drawn still, as while it animates out, and is told it is going. */
  const Host = () => {
    const [here, setHere] = useState(true);
    /* What was kept is the mask's, read as the form opens: like the page, it opens once the mask is known. */
    const [known, setKnown] = useState(false);
    const hud = usePlayer().hudCharacter !== null;
    /* Once: a test that signs in as another to edit the post does not take the form down. */
    if (hud && !known) setKnown(true);
    leave = () => act(() => setHere(false));
    return (
      <PresenceContext.Provider value={here ? null : { id: 'form', isPresent: false, register: () => () => {}, onExitComplete: () => {} }}>
        {known && <PlayForm card={key} target={target} faceDown={faceDown} onClose={onClose} onPlayed={onPlayed} onUntold={(_failure, key) => keep(readLeft(key))} />}
      </PresenceContext.Provider>
    );
  };
  renderIn(w.fake, <Host />, { path: `/t/${w.thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
  const dialog = await screen.findByRole('dialog', { name: rules.find((r) => r.key === key)!.name });
  const button = await within(dialog).findByRole('button', { name: /^(?:Play|Set face down) as Pipewrench$/u });
  await waitFor(() => { if (more.reach?.reach !== 'board' && key !== 'clock' && key !== 'cutter') expect(button).toBeEnabled(); });
  return { dialog, button, plays, onPlayed, onClose, leave: () => leave(), board, user: userEvent.setup() };
}

/** What the form draws, as a reader sees it: its words, its field values, and which of its controls can be pressed: one is `off` where it is disabled, or busy (Play while its play is out). */
const drawn = (dialog: HTMLElement) => ({
  words: dialog.textContent,
  controls: [...dialog.querySelectorAll<HTMLInputElement>('button, input, textarea, select')].map((el) => `${el.textContent || el.id.replace(/^.*-/u, '')}${el.value ? `=${el.value}` : ''}${el.checked ? ' on' : ''}${el.disabled || el.getAttribute('aria-busy') === 'true' ? ' off' : ''}`),
});
/** Every different thing the form draws from now until `stop`. */
function watch(dialog: HTMLElement) {
  const seen: ReturnType<typeof drawn>[] = [];
  const look = () => { const now = drawn(dialog); if (JSON.stringify(now) !== JSON.stringify(seen.at(-1))) seen.push(now); };
  const observer = new MutationObserver(look);
  observer.observe(dialog, { subtree: true, childList: true, characterData: true, attributes: true });
  return () => { look(); observer.disconnect(); return seen; };
}
/** The form drew one thing from the press on: what it showed then, with its play button off. */
function expectStill(seen: ReturnType<typeof drawn>[], pressed: ReturnType<typeof drawn>) {
  expect([...new Set(seen.map((s) => s.words))]).toEqual([pressed.words]);
  const off = pressed.controls.map((c) => (/^(?:Play|Set face down) as Pipewrench$/u.test(c) ? `${c} off` : c));
  expect(seen.at(-1)!.controls).toEqual(off);
  /* It goes off once, at the press, and never comes back on. */
  expect(seen.map((s) => s.controls).filter((c) => JSON.stringify(c) !== JSON.stringify(off) && JSON.stringify(c) !== JSON.stringify(pressed.controls))).toEqual([]);
  expect(seen.length).toBeLessThanOrEqual(2);
}

/** Holds the next play's answer until it is given; the play itself is made at once, as a broadcast that beats the answer would find it. */
function hold(w: World, how: 'playCard' | 'setCard' = 'playCard') {
  let give!: (answer?: Answer<Act> | Error) => void;
  const given = new Promise<Answer<Act> | Error | undefined>((resolve) => { give = resolve; });
  const sent = vi.spyOn(w.fake, how).mockImplementationOnce(async () => { const answer = await given; if (answer instanceof Error) throw answer; return answer!; });
  return { give, sent };
}

describe('a play that goes through: the form shows to its last frame what it showed at the press', () => {
  test('a cast on a post, whose rule, price and wallet the play has changed', async () => {
    const w = world();
    const { dialog, button, plays, onPlayed, user } = await open(w, 'tap', w.theirs);
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    await waitFor(() => expect(onPlayed).toHaveBeenCalledTimes(1));
    expect(plays.get(w.theirs).plays.map((p) => p.card)).toEqual(['tap']);
    await act(async () => {});
    expect(pressed.words).toContain('4.62 → 4.37 solid');
    expectStill(stop(), pressed);
  });

  test('a Set on one\'s own post', async () => {
    const w = world();
    const { dialog, button, plays, onPlayed, user } = await open(w, 'tap', w.mine, {}, true);
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    await waitFor(() => expect(onPlayed).toHaveBeenCalledTimes(1));
    expect(plays.get(w.mine).plays.map((p) => p.faceDown)).toEqual([true]);
    await act(async () => {});
    expectStill(stop(), pressed);
  });

  test('a card on a character', async () => {
    const w = world();
    const { dialog, button, plays, onPlayed, user } = await open(w, 'sparkle', w.theirs, { reach: { reach: 'character', target: w.gloomba, name: 'Gloomba' } });
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    await waitFor(() => expect(onPlayed).toHaveBeenCalledTimes(1));
    expect(plays.get(w.gloomba).plays.map((p) => p.card)).toEqual(['sparkle']);
    await act(async () => {});
    expectStill(stop(), pressed);
  });

  test('a rewind: its moments are not read again for its own landing', async () => {
    const w = world();
    await edited(w);
    const { dialog, button, onPlayed, user } = await open(w, 'clock', w.theirs);
    await user.click((await within(dialog).findByRole('radio', { name: /^As first posted/u })).closest('label')!);
    await waitFor(() => expect(button).toBeEnabled());
    const points = vi.spyOn(w.fake, 'rewindPoints');
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    await waitFor(() => expect(onPlayed).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expectStill(stop(), pressed);
    expect(points).not.toHaveBeenCalled();
  });

  test('a play whose answer was lost after it landed: the form stays, reads nothing, and says playing again is safe', async () => {
    const w = world();
    const { dialog, button, onPlayed, onClose, user } = await open(w, 'tap', w.theirs);
    const read = vi.spyOn(w.fake, 'postPlays');
    w.fake.seed.loseNextAnswer(true);
    await user.click(button);
    await waitFor(() => expect(dialog).toHaveTextContent("Playing it again is safe: it won't go through twice."));
    expect(read).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onPlayed).not.toHaveBeenCalled();
    expect(button).toBeEnabled();
  });

  test('a play with no answer, pressed again and found to have landed: only what the press takes down goes, and the rest is still to its last frame', async () => {
    const w = world();
    const { dialog, button, onPlayed, user } = await open(w, 'tap', w.theirs);
    w.fake.seed.loseNextAnswer(true);
    await user.click(button);
    await waitFor(() => expect(dialog).toHaveTextContent("Playing it again is safe: it won't go through twice."));
    const real = w.fake.settle.bind(w.fake);
    let give!: () => void;
    const gate = new Promise<void>((r) => { give = r; });
    vi.spyOn(w.fake, 'settle').mockImplementationOnce(async (press) => { await gate; return real(press); });
    await user.click(button);
    const pressed = drawn(dialog);
    expect(pressed.words).toContain('4.62 → 4.37 solid');
    expect(pressed.words).not.toContain('No answer came back');
    const stop = watch(dialog);
    await act(async () => { give(); await new Promise((r) => setTimeout(r, 200)); });
    expect(onPlayed).toHaveBeenCalledTimes(1);
    expect(stop()).toEqual([pressed]);
  });

  test('the same, for a form already left: it is still as it goes, and asks for no second close', async () => {
    const w = world();
    const { dialog, button, onPlayed, onClose, leave, user } = await open(w, 'tap', w.theirs);
    const real = w.fake.playCard.bind(w.fake);
    let lose!: () => void;
    vi.spyOn(w.fake, 'playCard').mockImplementationOnce((...args) => { w.fake.seed.loseNextAnswer(true); const made = real(...args); return new Promise<void>((go) => { lose = go; }).then(() => made); });
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    leave();
    await act(async () => { lose(); await new Promise((r) => setTimeout(r, 200)); });
    expect(onClose).not.toHaveBeenCalled();
    expect(onPlayed).not.toHaveBeenCalled();
    expectStill(stop(), pressed);
  });

  test('a form already left writes no more to what is kept once its play is known lost: a change made in one opened since stays (#2584)', async () => {
    const w = world();
    const key = leftKey(w.me, w.pipe, 'note', w.theirs);
    const kept = { message: 'nice try', reply: '', config: null, gift: null, when: noConditions, thread: null, faceDown: false, unheard: [] };
    expect(writeLeft(key, kept as never)).toBe(true);
    const { dialog, button, leave, user } = await open(w, 'note', w.theirs);
    expect(within(dialog).getByDisplayValue('nice try')).toBeVisible();
    let lose!: () => void;
    vi.spyOn(w.fake, 'playCard').mockImplementationOnce(() => new Promise((_, no) => { lose = () => no(new Error('lost')); }));
    await user.click(button);
    leave();
    writeLeft(key, { ...readLeft(key)!, message: 'nice try and more' });
    await act(async () => { lose(); await new Promise((r) => setTimeout(r, 200)); });
    expect(readLeft(key)!.message).toBe('nice try and more');
  });

  test('a form that opened where nothing kept still fits lets that go once: what it holds itself is kept when its play is known lost as it goes (#2584)', async () => {
    const w = world();
    const key = leftKey(w.me, w.pipe, 'note', w.theirs);
    /* A present that can no longer be given, and nothing else. */
    expect(writeLeft(key, { message: '', reply: '', gift: { kind: 'card', card: 'gone', config: {}, how: 'spring' }, when: noConditions, thread: null, faceDown: false, unheard: [] })).toBe(true);
    const kept: string[] = [];
    const { dialog, button, leave, user } = await open(w, 'note', w.theirs, {}, false, createPlays(), (left) => { if (left) kept.push(left.message); });
    expect(readLeft(key)).toBeNull();
    await user.type(within(dialog).getByRole('textbox', { name: 'Your message' }), 'brand new words');
    let lose!: () => void;
    vi.spyOn(w.fake, 'playCard').mockImplementationOnce(() => new Promise((_, no) => { lose = () => no(new Error('lost')); }));
    await user.click(button);
    leave();
    await act(async () => { lose(); await new Promise((r) => setTimeout(r, 200)); });
    expect(kept).toEqual(['brand new words']);
    expect(readLeft(key)?.message).toBe('brand new words');
  });

  test('a second press while it closes sends nothing', async () => {
    const w = world();
    const sent = vi.spyOn(w.fake, 'playCard');
    const { dialog, button, onPlayed, user } = await open(w, 'note', w.theirs);
    await user.click(button);
    await waitFor(() => expect(onPlayed).toHaveBeenCalledTimes(1));
    await act(async () => {});
    await user.click(within(dialog).getByRole('button', { name: 'Play as Pipewrench' }));
    expect(sent).toHaveBeenCalledTimes(1);
  });
});

describe('while the play\'s answer is out the form holds still, and a refusal has it read afresh', () => {
  /* What the page can learn meanwhile: each case's change, and the words it puts in the form once the form reads again. */
  const cases: readonly [string, (w: World, at: { plays: PlayTarget['plays']; board: Id }) => Promise<void>, string][] = [
    ['the same card on the post (a live broadcast that beats the answer)', async (w, { plays }) => { const id = w.fake.seed.card(w.gloomba, w.theirs, 'tap', { message: '' }); plays.add([(await w.fake.act(id))!], { arrived: true }); }, 'This post already carries that card.'],
    ['a price added in the thread', async (w, { plays }) => { const id = w.fake.seed.reach(w.gloomba, 'thread', w.thread, 'vibes', { ends: Date.now() + DAY }); plays.add([(await w.fake.act(id))!]); }, 'Vibes adds 0.05 in this thread.'],
    ['a price added on the board', async (w, { plays, board }) => { const id = w.fake.seed.reach(w.gloomba, 'board', board, 'vibes', { ends: Date.now() + DAY }); plays.add([(await w.fake.act(id))!]); }, 'Vibes adds 0.05 on this board.'],
    ['a price added on the author', async (w, { plays }) => { const id = w.fake.seed.reach(w.gloomba, 'character', w.gloomba, 'vibes', { post: w.theirs, ends: Date.now() + DAY }); plays.add([(await w.fake.act(id))!]); }, 'Vibes adds 0.05 on this character.'],
    ['a pierce on the caster', async (w, { plays }) => { const id = w.fake.seed.reach(w.pipe, 'character', w.pipe, 'needle', { post: w.mine, ends: Date.now() + DAY }); plays.add([(await w.fake.act(id))!]); }, 'This Move uses up your Needle.'],
    ['an edit of the post', edited, '28 characters long'],
  ];
  test.each(cases)('%s', async (_name, change, words) => {
    const w = world();
    const { dialog, button, plays, onPlayed, board, user } = await open(w, 'tap', w.theirs);
    const { give, sent } = hold(w);
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    await waitFor(() => expect(sent).toHaveBeenCalled());
    await act(async () => { await change(w, { plays, board }); await new Promise((r) => setTimeout(r, 20)); });
    expectStill(stop(), pressed);
    expect(dialog).not.toHaveTextContent(words);
    await act(async () => { give({ ok: false, error: 'the server says no' }); });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The server says no.');
    await waitFor(() => expect(dialog).toHaveTextContent(words));
    expect(onPlayed).not.toHaveBeenCalled();
  });

  test('the refusal is said at once, not after the read that follows it, and the form already reads the post by then', async () => {
    const w = world();
    const { dialog, button, plays, user } = await open(w, 'tap', w.theirs);
    const { give, sent } = hold(w);
    vi.spyOn(w.fake, 'postPlays').mockReturnValue(new Promise(() => {}));
    await user.click(button);
    await waitFor(() => expect(sent).toHaveBeenCalled());
    const id = w.fake.seed.card(w.gloomba, w.theirs, 'tap', { message: '' });
    const first = (await w.fake.act(id))!;
    await act(async () => { plays.add([first]); });
    await act(async () => { give({ ok: false, error: 'this post already carries that card' }); });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This post already carries that card.');
    expect(within(dialog).getByRole('status', { name: 'Cost' })).toHaveTextContent('This post already carries that card.');
  });

  test('a new version of the post, for which a drawing cleared before is back and the post is full', async () => {
    const w = world();
    const old = w.fake.seed.card(w.gloomba, w.theirs, 'ink', { message: '' });
    version.put('v1');
    const plays = createPlays();
    plays.setStates({ [old]: { state: { version: 'v1' } } as never });
    const { dialog, button, user } = await open(w, 'ink', w.theirs, {}, false, plays);
    const { give, sent } = hold(w);
    const pressed = drawn(dialog);
    const stop = watch(dialog);
    await user.click(button);
    await waitFor(() => expect(sent).toHaveBeenCalled());
    await act(async () => { version.put('v2'); });
    expectStill(stop(), pressed);
    await act(async () => { give({ ok: false, error: 'the server says no' }); });
    await waitFor(() => expect(within(dialog).getByRole('status', { name: 'Cost' })).not.toBeEmptyDOMElement());
  });

  test('a rewind reads its moments again', async () => {
    const w = world();
    await edited(w);
    const { dialog, button, plays, user } = await open(w, 'clock', w.theirs);
    await user.click((await within(dialog).findByRole('radio', { name: /^As first posted/u })).closest('label')!);
    await waitFor(() => expect(button).toBeEnabled());
    const { give, sent } = hold(w);
    await user.click(button);
    await waitFor(() => expect(sent).toHaveBeenCalled());
    /* The newest thing on a post is no moment to go back to: a card landing makes the edit before it one. */
    const id = w.fake.seed.card(w.gloomba, w.theirs, 'note', { message: '' });
    const note = (await w.fake.act(id))!;
    await act(async () => { plays.add([note]); await new Promise((r) => setTimeout(r, 20)); });
    expect(within(dialog).queryByRole('radio', { name: /^Edit of /u })).toBeNull();
    await act(async () => { give({ ok: false, error: 'no' }); });
    expect(await within(dialog).findByRole('radio', { name: /^Edit of /u })).toBeInTheDocument();
  });

  test('an answer that never came, for a play that is not on the post: the form lets go and can be played again', async () => {
    const w = world();
    const { dialog, button, user } = await open(w, 'tap', w.theirs);
    w.fake.seed.loseNextAnswer(false);
    await user.click(button);
    await waitFor(() => expect(dialog).toHaveTextContent('No answer came back for your Tap.'));
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleName('Play as Pipewrench');
  });

  test('a caught cast, whose form stays: it reads the wallet and the post again, and can be left', async () => {
    const w = world();
    const { dialog, button, onPlayed, user } = await open(w, 'cutter', w.theirs);
    await user.type(within(dialog).getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    const real = w.fake.playCard.bind(w.fake);
    vi.spyOn(w.fake, 'playCard').mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      w.fake.seed.wallet(w.me, 300);
      return answer.ok ? { ok: true, value: { ...answer.value, payload: { ...answer.value.payload, caught: 'a-set' } } } : answer;
    });
    await user.click(button);
    await waitFor(() => expect(within(dialog).getByRole('status', { name: 'What came of the play' })).toHaveTextContent('Your reply was not posted.'));
    await waitFor(() => expect(dialog).toHaveTextContent('3.00 → 3.00 solid'));
    expect(onPlayed).not.toHaveBeenCalled();
  });
});

test('in the page, every frame of the close shows what the press showed', async () => {
  document.documentElement.setAttribute('data-kb-motion', 'full');
  const w = world();
  renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 2 /u });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u }));
  await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Tap, /u }));
  await user.click(within(document.getElementById('post-1')!).getByRole('button', { name: 'Play Tap on post 1' }));
  const dialog = await screen.findByRole('dialog', { name: 'Tap' });
  const button = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
  await waitFor(() => expect(button).toBeEnabled());
  const pressed = drawn(dialog);
  const stop = watch(dialog);
  await user.click(button);
  await waitFor(() => expect(dialog.isConnected).toBe(false), { timeout: 3000 });
  expect((await w.fake.postPlays([w.theirs])).plays).toHaveLength(1);
  expectStill(stop(), pressed);
});

test('a card on a board, played in the thread the player has open: every frame of the close shows what the press showed', async () => {
  document.documentElement.setAttribute('data-kb-motion', 'full');
  const w = world();
  const board = (await w.fake.thread(w.thread))!.board;
  const plays = createPlays();
  let openForm!: PlayControls['openForm'];
  function Grab() { openForm = usePlay()!.openForm; return null; }
  renderIn(w.fake, <Frame><Grab /><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 2 /u });
  await act(async () => { openForm('rumble', { post: null, reach: { reach: 'board', target: board, name: 'General' }, title: 'General', author: '', to: '/b/general', plays, know: async () => {} }); });
  const dialog = await screen.findByRole('dialog', { name: 'Rumble' });
  const button = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
  await waitFor(() => { expect(button).toBeEnabled(); expect(within(dialog).getByRole('combobox', { name: 'Thread' })).toHaveValue('a thread'); });
  const pressed = drawn(dialog);
  const stop = watch(dialog);
  await userEvent.setup().click(button);
  await waitFor(() => expect(dialog.isConnected).toBe(false), { timeout: 3000 });
  expect(plays.get(board).plays.map((p) => p.card)).toEqual(['rumble']);
  expectStill(stop(), pressed);
});

test('a form opened while the last one is still leaving is a new form, which can be played', async () => {
  document.documentElement.setAttribute('data-kb-motion', 'full');
  const w = world();
  const plays = createPlays();
  const first = (await w.fake.act(w.theirs))!;
  const second = (await w.fake.act(w.mine))!;
  const target = (post: Act): PlayTarget => ({ post, title: 'a thread', author: 'Gloomba', to: `/t/${w.thread}`, plays, know: async () => {} });
  let openForm!: PlayControls['openForm'];
  function Grab() { openForm = usePlay()!.openForm; return null; }
  renderIn(w.fake, <Frame><Grab /></Frame>, { instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
  await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u });
  await act(async () => { openForm('note', target(first)); });
  const leaving = await screen.findByRole('dialog', { name: 'Note' });
  await waitFor(() => expect(within(leaving).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled());
  const user = userEvent.setup();
  await user.click(within(leaving).getByRole('button', { name: 'Play as Pipewrench' }));
  await waitFor(() => expect(screen.getByRole('status', { name: 'Playing a card', hidden: true })).toHaveTextContent('Played Note'));
  expect(leaving.isConnected).toBe(true);
  await act(async () => { openForm('note', target(second)); });
  await waitFor(() => {
    const next = screen.getAllByRole('dialog', { name: 'Note', hidden: true }).at(-1)!;
    expect(next).toHaveTextContent('post #2');
    expect(within(next).getByRole('button', { name: 'Play as Pipewrench', hidden: true })).toBeEnabled();
  }, { timeout: 3000 });
});
