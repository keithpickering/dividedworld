/**
 * What a play form held when it was left and its play then failed (issue #2584) is back in the next form of that card on that target, for the same account and mask, until its play lands or the
 * player clears it. The page is the real Frame; the cards are the engine's own test cards. What fits is asked of `asItFits` in left-form.test.tsx.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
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
import type { CardUi, ConfigFormProps } from './types.ts';

vi.setConfig({ testTimeout: 20_000 });

const card = (key: string, name: string, reach: Reach = 'post', extra: Partial<CardRules> = {}): CardRules => ({
  key, name, alignment: 'salty', rarity: 'common', stack: 3, reaches: [reach], playPrice: () => 25, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _config, now) => landsOn({ key, reaches: [reach], stack: 3 }, t, e, now), ...(reach === 'post' ? {} : { lasts: { unit: 'day', count: 1 } }), ...extra,
});
const rules: CardRules[] = [card('note', 'Note'), card('ink', 'Ink'), card('box', 'Box', 'post', { wraps: true, stack: 1 }), card('sparkle', 'Sparkle', 'character'), card('rumble', 'Rumble', 'board'), testCutter];
const instance: Instance = { ...testInstance, cards: rules, gear: [{ key: 'hat', name: 'Top Hat', line: 'Tall.', rarity: 'common' }], settings: { ...testInstance.settings, postEffects: 3 } };

/** A card's settings as the instance's are: a color it opens with, and a phrase it holds itself and hands on trimmed (as THIS does). */
function InkForm({ config, onChange }: ConfigFormProps) {
  const [phrase, setPhrase] = useState(typeof config?.phrase === 'string' ? config.phrase : '');
  const color = typeof config?.color === 'string' ? config.color : 'pink';
  useEffect(() => { if (config?.color === undefined) onChange({ color: 'pink' }); }, []);
  return (
    <>
      <label>Phrase<input value={phrase} onChange={(e) => { setPhrase(e.target.value); onChange({ color, phrase: e.target.value.trim() }); }} /></label>
      <button type="button" aria-pressed={color === 'blue'} onClick={() => onChange({ ...config, color: 'blue' })}>Blue</button>
    </>
  );
}
const BoxForm = ({ wrap }: ConfigFormProps) => (wrap ? <><button type="button" onClick={() => wrap.onGift({ kind: 'gear', gear: 'hat' })}>Hat</button><p data-testid="gift">{wrap.gift?.kind === 'gear' ? wrap.gift.gear : 'none'}</p></> : null);
const cards: CardUi[] = rules.map(({ key }) => ({
  key, art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`,
  ...(key === 'ink' ? { ConfigForm: InkForm } : key === 'box' ? { ConfigForm: BoxForm } : {}),
}));

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function page() {
  const fake = createFake({ instance, now: () => Date.now() });
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const lug = fake.seed.character(me, 'Lugnut', 'heel');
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
  const settings = { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy };
  const draw = async () => {
    renderIn(fake, <Frame><Grab /></Frame>, { path: `/t/${thread}`, instance, cards, settings });
    await waitFor(() => expect(now.player.wallet?.balance).toBe(462));
  };
  await draw();
  const on = async (id: Id, more: Partial<PlayTarget> = {}): Promise<PlayTarget> => ({ post: (await fake.act(id))!, title: 'a thread', author: 'Gloomba', to: `/t/${thread}`, plays, know: async () => {}, ...more });
  const targets = {
    theirs: await on(theirs), mine: await on(mine, { author: 'Pipewrench' }), last: await on(last),
    character: await on(theirs, { reach: { reach: 'character', target: gloomba, name: 'Gloomba' } }),
    board: { ...(await on(theirs)), post: null, reach: { reach: 'board', target: board, name: 'General' } } as PlayTarget,
  };
  const p = { fake, me, pipe, lug, gloomba, now, plays, targets, thread, theirs, mine, user: userEvent.setup(), reload: async () => {
    cleanup();
    /* The page's own memory is gone with it: the store of plays, and what was sent from it. */
    p.plays = createPlays();
    for (const t of Object.values(p.targets)) Object.assign(t, { plays: p.plays });
    await draw();
  } };
  return p;
}
type Page = Awaited<ReturnType<typeof page>>;

async function open(p: Page, key: string, where: keyof Page['targets'], faceDown = false) {
  await act(async () => { p.now.play.arm(key); });
  await act(async () => { if (faceDown) p.now.play.choose(true); p.now.play.openForm(key, p.targets[where]); });
  return within(await screen.findByRole('dialog', { name: rules.find((r) => r.key === key)!.name }));
}
type Form = Awaited<ReturnType<typeof open>>;

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const shut = async (p: Page) => { await p.user.keyboard('{Escape}'); await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); };
const NO: Answer<Act> = { ok: false, error: 'the server says no' };
type End = 'refused' | 'caught' | 'caught, its answer lost' | 'unanswered' | 'landed' | 'landed later';

/** The play is made and its answer lost, and the read of the post finds it caught (issue #2588). */
function caughtUnheard(p: Page) {
  const read = p.fake.postPlays.bind(p.fake);
  vi.spyOn(p.fake, 'postPlays').mockImplementation(async (posts) => {
    const got = await read(posts);
    return { ...got, plays: got.plays.map((a) => (a.kind === 'card' ? { ...a, payload: { ...a.payload, caught: 'a-set' } } : a)) };
  });
}

/** Presses Play with the answer held, leaves the form, does `between`, and then gives the answer. What it returns lands a play that was never answered and not found. */
async function playAndLeave(p: Page, form: Form, end: End, between?: () => Promise<void>) {
  const button = form.getByRole('button', { name: /^(?:Play|Set face down|Set again)/u, description: '' });
  await waitFor(() => expect(button).toBeEnabled());
  const verb = button.textContent!.startsWith('Set') ? 'setCard' : 'playCard';
  const real = p.fake[verb].bind(p.fake) as (...args: unknown[]) => Promise<Answer<Act>>;
  let sent: readonly unknown[] = [];
  let give!: (a: Answer<Act> | Error) => void;
  vi.spyOn(p.fake, verb).mockImplementationOnce(((...args: unknown[]) => { sent = args; return new Promise((yes, no) => { give = (a) => (a instanceof Error ? no(a) : yes(a)); }); }) as never);
  await p.user.click(button);
  await shut(p);
  await between?.();
  const lost = end === 'caught, its answer lost';
  if (lost) caughtUnheard(p);
  const made = end === 'landed' || end === 'caught' || lost ? await real(...sent) : NO;
  if (made !== NO) expect(made.ok).toBe(true);
  await act(async () => { give(end === 'caught' && made.ok ? { ...made, value: { ...made.value, payload: { ...made.value.payload, caught: 'a-set' } } } : end.startsWith('un') || end === 'landed later' || lost ? new Error('lost') : made); });
  await settle();
  return async () => { const late = await real(...sent); if (!late.ok) throw new Error(late.error); await act(async () => { p.plays.add([late.value]); }); };
}

const message = (form: Form) => form.getByRole('textbox', { name: 'Your message' });
const back = (form: Form) => form.queryByRole('status', { name: 'What is back' })?.textContent ?? null;
const detail = () => screen.queryAllByRole('article').map((n) => n.querySelector('.kb-toast-detail')!.textContent);
const played = () => screen.getByRole('status', { name: 'Playing a card', hidden: true }).textContent;
const drafts = () => Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:'));
const BACK = 'What you filled in last time is back.';
const MAY = `${BACK} Look on Gloomba's post #1 first: that play may have landed.`;
const KEPT = 'What you filled in is kept. Look on Gloomba\'s post #1 first: that play may have landed.';
const CAUGHT = 'It did nothing, and it cost you the card. Your reply was not posted, but what you filled in is kept.';

const press = (p: Page, form: Form) => p.user.click(form.getByRole('button', { name: /^Play (?:as|again anyway)/u }));
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
/** The next play lands, or never reaches the server, with its answer lost; the post cannot be read for it where `unread`. */
function loseNext(p: Page, lands: boolean, unread: boolean) {
  const real = p.fake.playCard.bind(p.fake);
  vi.spyOn(p.fake, 'playCard').mockImplementationOnce(async (...args) => { if (lands) expect((await real(...args)).ok).toBe(true); throw new Error('lost'); });
  if (unread) vi.spyOn(p.fake, 'postPlays').mockRejectedValueOnce(new Error('lost'));
}

describe('what a left form held is back in the next one', () => {
  test('refused: the message, in one line with its Clear, read out with the form, and the notice says it is kept', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    expect(back(first)).toBeNull();
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no. What you filled in is kept.']);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(BACK);
    expect(screen.getByRole('dialog', { name: 'Note' })).toHaveAccessibleDescription(BACK);
  });

  test.each<End>(['caught', 'caught, its answer lost'])('%s: the reply', async (end) => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    await playAndLeave(p, first, end);
    expect(detail()).toEqual([end === 'caught' ? CAUGHT : KEPT]);
    expect(played()).not.toMatch(/Played/u);
    const next = await open(p, 'cutter', 'theirs');
    expect(next.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Excuse me.');
    expect(back(next)).toBe(end === 'caught' ? BACK : MAY);
  });

  test.each<End>(['caught', 'caught, its answer lost'])('a reply that was back is played again and %s: it is still kept', async (end) => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    await playAndLeave(p, first, 'refused');
    await playAndLeave(p, await open(p, 'cutter', 'theirs'), end);
    expect(detail().at(-1)).toBe(end === 'caught' ? CAUGHT : KEPT);
    const next = await open(p, 'cutter', 'theirs');
    expect(next.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Excuse me.');
    expect(back(next)).toBe(end === 'caught' ? BACK : MAY);
  });

  test('caught, its answer lost, and the form still open: it closes on the notice that says to look, and what was back is still kept', async () => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'cutter', 'theirs');
    const real = p.fake.playCard.bind(p.fake);
    caughtUnheard(p);
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(async (...args) => { await real(...args); throw new Error('lost'); });
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(detail().at(-1)).toBe(KEPT);
    expect(played()).not.toMatch(/Played/u);
    expect(drafts()).toHaveLength(1);
  });

  test('never answered: the words, with the advice to look first in the notice and in the form', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'unanswered');
    expect(detail()).toEqual(["Your play was not on Gloomba's post #1 when it was checked. What you filled in is kept, but look there before you play it again."]);
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(`${BACK} Look on Gloomba's post #1 first: that play may have landed.`);
  });

  test('the card\'s own settings, whatever its form holds itself', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await p.user.click(first.getByRole('button', { name: 'Blue' }));
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'ink', 'theirs');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
    expect(next.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'true');
    /* And they are what is played. */
    const sent = vi.spyOn(p.fake, 'playCard');
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]![3]).toEqual({ color: 'blue', phrase: 'the first' });
  });

  test('a Set\'s conditions, set face down again, though another mask of the player\'s is in the HUD by then', async () => {
    const p = await page();
    const first = await open(p, 'note', 'mine', true);
    await p.user.click(first.getByRole('button', { name: /^Only when/u }));
    await p.user.type(first.getByRole('textbox', { name: /They say/u }), 'nice try');
    await playAndLeave(p, first, 'refused');
    await act(async () => { p.now.player.setHudCharacter(p.lug); p.now.play.arm(null); });
    const next = await open(p, 'note', 'mine');
    expect(next.getByRole('button', { name: 'Set face down as Pipewrench' })).toBeInTheDocument();
    expect(p.now.play.faceDown).toBe(true);
    await p.user.click(next.getByRole('button', { name: /^Only when/u }));
    expect(next.getByRole('textbox', { name: /They say/u })).toHaveValue('nice try');
  });

  test('a board card\'s thread and message, less a thread that has left the board', async () => {
    const p = await page();
    const first = await open(p, 'rumble', 'board');
    await p.user.type(first.getByRole('combobox', { name: 'Thread' }), 'a thread');
    await p.user.click(await first.findByRole('option', { name: /a thread/u }));
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'rumble', 'board');
    await settle();
    expect(next.getByRole('combobox', { name: 'Thread' })).toHaveValue('a thread');
    expect(next.getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
    await shut(p);
    vi.spyOn(p.fake, 'thread').mockResolvedValue(null);
    const last = await open(p, 'rumble', 'board');
    await settle();
    expect(last.getByRole('combobox', { name: 'Thread' })).toHaveValue('');
    expect(last.getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled();
    expect(message(last)).toHaveValue('nice try');
  });

  test.each([[1, 'hat'], [0, 'none']])('a gear, while a copy is free (%i free), whatever other gear is', async (free, shown) => {
    const p = await page();
    const wardrobe = vi.spyOn(p.fake, 'wardrobe').mockResolvedValue({ ok: true, value: [{ gear: 'hat', held: 1, wornBy: [] }] } as never);
    const first = await open(p, 'box', 'theirs');
    await settle();
    await p.user.click(first.getByRole('button', { name: 'Hat' }));
    await playAndLeave(p, first, 'refused');
    wardrobe.mockResolvedValue({ ok: true, value: [{ gear: 'hat', held: free, wornBy: [] }, { gear: 'cap', held: 1, wornBy: [] }] } as never);
    const next = await open(p, 'box', 'theirs');
    await settle();
    expect(next.getByTestId('gift')).toHaveTextContent(shown);
    expect(back(next)).toBe(shown === 'none' ? null : BACK);
  });

  test('a character named that is no longer on the board is left out', async () => {
    const p = await page();
    const first = await open(p, 'note', 'mine', true);
    await p.user.click(first.getByRole('button', { name: /^Only when/u }));
    await p.user.click(first.getByRole('radio', { name: 'Only these' }).closest('label')!);
    for (const name of ['Gloomba', 'Lugnut']) {
      await p.user.type(first.getByRole('combobox', { name: /character/iu }), name);
      await p.user.click(await first.findByRole('option', { name }));
    }
    await playAndLeave(p, first, 'refused');
    const real = p.fake.characters.bind(p.fake);
    vi.spyOn(p.fake, 'characters').mockImplementation(async (ids) => (await real(ids)).filter((c) => c.id !== p.gloomba));
    const next = await open(p, 'note', 'mine');
    await settle();
    await p.user.click(next.getByRole('button', { name: /^Only when/u }));
    expect(next.getByRole('button', { name: /Lugnut/u })).toBeInTheDocument();
    expect(next.queryByRole('button', { name: /Gloomba/u })).toBeNull();
  });

  test('after a reload, and not on another target, for another card, for another mask or for another account', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'refused');
    await p.reload();
    const empty = async (key: string, where: keyof Page['targets']) => { const f = await open(p, key, where); expect(message(f)).toHaveValue(''); expect(back(f)).toBeNull(); await shut(p); };
    await empty('note', 'last');
    await empty('ink', 'theirs');
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    await empty('note', 'theirs');
    await act(async () => { p.now.player.setHudCharacter(p.pipe); });
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('nice try');
    await shut(p);
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    expect(drafts()).toEqual([]);
  });

  test('nothing is kept for an account that is no longer signed in when the answer comes', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    let give!: (a: Answer<Act>) => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((r) => { give = r; }));
    await p.user.click(first.getByRole('button', { name: 'Play as Pipewrench' }));
    await act(async () => { p.fake.signInAs(p.fake.seed.account('third')); });
    await act(async () => { give(NO); });
    await settle();
    expect(drafts()).toEqual([]);
  });
});

describe('nothing is kept', () => {
  test.each(['note', 'ink'])('of a form with nothing filled in, whatever settings it opened with (%s)', async (key) => {
    const p = await page();
    await playAndLeave(p, await open(p, key, 'theirs'), 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(back(await open(p, key, 'theirs'))).toBeNull();
    expect(drafts()).toEqual([]);
  });

  test('of a play that landed, or of a form left before Play', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    await playAndLeave(p, first, 'landed');
    const next = await open(p, 'note', 'theirs');
    expect(message(next)).toHaveValue('');
    await p.user.type(message(next), 'never played');
    await shut(p);
    expect(message(await open(p, 'note', 'theirs'))).toHaveValue('');
    expect(drafts()).toEqual([]);
  });

  test('where the device keeps nothing, and the notice does not say it is', async () => {
    const p = await page();
    const first = await open(p, 'note', 'theirs');
    await p.user.type(message(first), 'nice try');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await playAndLeave(p, first, 'refused');
    set.mockRestore();
    expect(detail()).toEqual(['You still have the card. The server says no.']);
  });
});

describe('its ways out', () => {
  async function left(end: End = 'refused') {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    return { p, later: await playAndLeave(p, first, end) };
  }

  test('Clear empties the form, takes focus to it, and the notice no longer says it is kept', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(message(next)).toHaveValue('');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveFocus();
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    /* It is a form as any other from here: what is typed and left before Play is not kept. */
    await p.user.type(message(next), 'other words');
    await shut(p);
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('left again before Play it stays, as the player changed it; emptied by hand it goes', async () => {
    const { p } = await left();
    await p.user.type(message(await open(p, 'ink', 'theirs')), ' again');
    await shut(p);
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try again');
    await p.user.clear(message(next));
    expect(back(next)).toBe(BACK);
    await p.user.clear(next.getByRole('textbox', { name: 'Phrase' }));
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    await shut(p);
    expect(detail()).toEqual(['You still have the card. The server says no.']);
  });

  test('once emptied by hand it is over: what is typed after is this form\'s own, not said to be back, and not kept if the form is left before Play', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    await p.user.clear(message(next));
    await p.user.clear(next.getByRole('textbox', { name: 'Phrase' }));
    await p.user.type(message(next), 'other words');
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    await p.user.clear(message(next));
    /* The color it opened with is still no choice of the player's. */
    await playAndLeave(p, next, 'refused');
    expect(drafts()).toEqual([]);
  });

  test('Clear on a form that asks how to play it takes focus to a field it emptied, not to that choice', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'mine', true);
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, 'refused');
    const next = await open(p, 'ink', 'mine');
    expect(next.getByRole('radio', { name: 'Set face down' })).toBeChecked();
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(next.getByRole('radio', { name: 'Set face down' })).toBeChecked();
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveFocus();
  });

  test('let go in another tab, it is not written again by a change here', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    localStorage.removeItem(drafts()[0]!);
    await p.user.type(message(next), ' again');
    expect(message(next)).toHaveValue('nice try again');
    expect(drafts()).toEqual([]);
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('nor by playing it here', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    localStorage.removeItem(drafts()[0]!);
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    expect(await next.findByText(/the server says no/iu)).toBeVisible();
    expect(message(next)).toHaveValue('nice try');
    expect(drafts()).toEqual([]);
  });

  test.each([false, true])('its play lands (the form left before the answer: %s)', async (leave) => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    if (leave) await playAndLeave(p, next, 'landed');
    else { await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' })); await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); }
    expect(drafts()).toEqual([]);
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('its play lands with its answer lost: it is kept, and is in the next form until a play of it is answered', async () => {
    const { p } = await left();
    loseNext(p, true, false);
    await press(p, await open(p, 'ink', 'theirs'));
    await gone();
    expect(detail().at(-1)).toBe(KEPT);
    expect(played()).not.toMatch(/^Played/u);
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(MAY);
    await press(p, next);
    await gone();
    expect(played()).toMatch(/^Played Ink/u);
    expect(drafts()).toEqual([]);
  });

  test.each(['Clear', 'by hand'])('nor is it a trap: it can be let go in the form (%s)', async (how) => {
    const { p } = await left('unanswered');
    const next = await open(p, 'ink', 'theirs');
    if (how === 'Clear') await p.user.click(next.getByRole('button', { name: 'Clear' })); else { await p.user.clear(message(next)); await p.user.clear(next.getByRole('textbox', { name: 'Phrase' })); }
    expect(back(next)).toBeNull();
    expect(drafts()).toEqual([]);
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('a form with nothing in it, its play there and its answer lost: the notice says to look, and not that anything is kept', async () => {
    const p = await page();
    loseNext(p, true, false);
    await press(p, await open(p, 'note', 'theirs'));
    await gone();
    expect(detail()).toEqual(["Look on Gloomba's post #1 first: that play may have landed."]);
    expect(p.now.play.armed).toBeNull();
    expect(played()).not.toMatch(/^Played/u);
    expect(drafts()).toEqual([]);
  });

  test('Clear takes a refusal of what it empties with it', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    expect(await next.findByText('The server says no.')).toBeVisible();
    await p.user.click(next.getByRole('button', { name: 'Clear' }));
    expect(next.queryByText('The server says no.')).toBeNull();
  });

  /* Where the play that is there may be another of the player's, it says no more than that. */
  /* The final review's F1: what is kept after a refusal is never taken for the older play that landed. */
  test.each([['edited', ' and more'], ['as it was', '']])('the lost play turns up, the words are played again %s and refused: they are kept, and it says to look there first', async (_how, more) => {
    const { p, later } = await left('landed later');
    const next = await open(p, 'ink', 'theirs');
    await later();
    expect(back(next)).toBe(MAY);
    if (more) await p.user.type(message(next), more);
    await playAndLeave(p, next, 'refused');
    expect(detail().at(-1)).toMatch(/What you filled in is kept\.$/u);
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue(`nice try${more}`);
    expect(back(third)).toBe(MAY);
  });

  test('a form that was never answered while it was open, whose play lands before the next is refused: the later words are kept', async () => {
    const p = await page();
    const form = await open(p, 'ink', 'theirs');
    await p.user.type(message(form), 'nice try');
    const real = p.fake.playCard.bind(p.fake);
    let sent: Parameters<typeof real> | null = null;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(async (...args) => { sent = args; throw new Error('lost'); });
    await p.user.click(form.getByRole('button', { name: 'Play as Pipewrench' }));
    await form.findByText(/No answer came back/u);
    const late = await real(...sent!);
    if (!late.ok) throw new Error(late.error);
    await act(async () => { p.plays.add([late.value]); });
    await p.user.type(message(form), ' and more');
    await playAndLeave(p, form, 'refused');
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try and more');
  });

  test('words changed after a lost play are not dropped with it when it turns up: they are back, and it says to look first', async () => {
    const { p, later } = await left('landed later');
    const next = await open(p, 'ink', 'theirs');
    await p.user.type(message(next), ' and more');
    await shut(p);
    await later();
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try and more');
    expect(back(third)).toBe(MAY);
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try and more');
  });

  test('two plays never answered, with other words each: one turning up does not drop the other\'s, nor is it said to be that one', async () => {
    const { p, later } = await left('landed later');
    const next = await open(p, 'ink', 'theirs');
    await p.user.type(message(next), ' and more');
    await playAndLeave(p, next, 'unanswered');
    await later();
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try and more');
    expect(back(third)).toBe(MAY);
  });

  /* The final review's F2. */
  test('an empty form of the card there, refused after it, does not take the words away', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'a long message');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await playAndLeave(p, second, 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no. What you filled in is kept.', 'You still have the card. The server says no.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('a long message');
  });

  test('a later form\'s own words take their place, and the first notice no longer says they are kept', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'first words');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'second words');
    await playAndLeave(p, second, 'refused');
    expect(detail()).toEqual(['You still have the card. The server says no.', 'You still have the card. The server says no. What you filled in is kept.']);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('second words');
  });

  test('the same words typed again in a later form, and refused, still say to look for the first play', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    const later = await playAndLeave(p, first, 'landed later', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'nice try');
    await playAndLeave(p, second, 'refused');
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try');
    expect(back(third)).toMatch(/may have landed\.$/u);
    await later();
    expect(back(third)).toBe(MAY);
  });

  /** A play held at the server: `land` makes it there, `answer` gives its answer, `lose` loses it. */
  function holdNext(p: Page) {
    const real = p.fake.playCard.bind(p.fake);
    let sent!: Parameters<typeof real>;
    let give!: (a: Answer<Act>) => void;
    let fail!: (e: Error) => void;
    let made: Answer<Act>;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((...args) => { sent = args; return new Promise((yes, no) => { give = yes; fail = no; }); });
    return { lose: async () => { await act(async () => { fail(new Error('lost')); }); await settle(); }, land: async () => { made = await real(...sent); if (!made.ok) throw new Error(made.error); return made.value; }, answer: async () => { await act(async () => { give(made); }); await settle(); } };
  }

  test('it landed unheard, and what the player added is lost on its way: the first is not taken for the second', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    const one = holdNext(p);
    await press(p, first);
    await shut(p);
    await one.land();
    vi.spyOn(p.fake, 'postPlays').mockRejectedValueOnce(new Error('lost'));
    await one.lose();
    expect(detail()).toEqual(['Gloomba\'s post #1 could not be checked for it. What you filled in is kept, but look there before you play it again.']);
    const next = await open(p, 'ink', 'theirs');
    await p.user.type(message(next), ' and more');
    loseNext(p, false, false);
    await press(p, next);
    await gone();
    expect(played()).not.toMatch(/^Played/u);
    expect(detail().at(-1)).toBe(KEPT);
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try and more');
    expect(back(third)).toBe(MAY);
  });

  test('a form that said its play was lost, and was then closed, keeps nothing, but its play is not taken for the next form\'s', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    loseNext(p, true, true);
    await press(p, first);
    await first.findByText(/could not be checked for it/u);
    await shut(p);
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('');
    await p.user.type(message(next), 'other words');
    loseNext(p, false, false);
    await press(p, next);
    await gone();
    expect(played()).not.toMatch(/^Played/u);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('other words');
  });

  test('the same in one form that was never left', async () => {
    const p = await page();
    const form = await open(p, 'ink', 'theirs');
    await p.user.type(message(form), 'nice try');
    loseNext(p, true, true);
    await press(p, form);
    await form.findByText(/could not be checked for it/u);
    await p.user.type(message(form), ' and more');
    loseNext(p, false, false);
    await press(p, form);
    await gone();
    expect(detail()).toEqual([KEPT]);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try and more');
  });

  test.each([['answered by then', true], ['not answered yet', false]])('two forms played one after the other, the second lost: the first one\'s play, %s, is not taken for it', async (_how, heard) => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    const one = holdNext(p);
    await press(p, first);
    await shut(p);
    const second = await open(p, 'ink', 'theirs');
    await p.user.type(message(second), 'other words');
    let lose!: () => void;
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((_yes, no) => { lose = () => no(new Error('lost')); }));
    await press(p, second);
    await shut(p);
    await one.land();
    if (heard) await one.answer();
    await act(async () => { lose(); });
    await settle();
    if (!heard) await one.answer();
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('other words');
  });

  /** Plays the form, whose answer is lost, and then another that was open before that, which is left with its play held. */
  async function playedAfter(p: Page, first: Form) {
    let second!: Form;
    await playAndLeave(p, first, 'unanswered', async () => { second = await open(p, 'ink', 'theirs'); await p.user.type(message(second), 'other words'); });
    const two = holdNext(p);
    await press(p, second);
    await shut(p);
    return two;
  }

  test('a form opened when another form\'s play is there, and not heard of yet, has these words still', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    const two = await playedAfter(p, first);
    const landed = await two.land();
    await act(async () => { p.plays.add([landed]); });
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try');
    await shut(p);
    await two.answer();
    const last = await open(p, 'ink', 'theirs');
    expect(message(last)).toHaveValue('nice try');
    expect(back(last)).toBe(MAY);
  });

  test.each([['heard', 'heard'], ['seen, and heard once this one is closed', 'after'], ['seen, and then heard', 'then']])('another form\'s play lands while this one is open, %s: these words stay kept', async (_how, when) => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    const two = await playedAfter(p, first);
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try');
    const landed = await two.land();
    if (when !== 'heard') await act(async () => { p.plays.add([landed]); });
    if (when !== 'heard') expect(back(third)).toBe(MAY);
    if (when !== 'after') { await two.answer(); expect(back(third)).toMatch(/may have landed\.$/u); }
    await shut(p);
    if (when === 'after') await two.answer();
    const fourth = await open(p, 'ink', 'theirs');
    expect(message(fourth)).toHaveValue('nice try');
    expect(back(fourth)).toMatch(/may have landed\.$/u);
  });

  test('a form open before the first one\'s answer was given up on: that play, on the post by then, is not taken for this one', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    const real = p.fake.playCard.bind(p.fake);
    await playAndLeave(p, first, 'unanswered', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'other words');
    expect((await real('ink', p.pipe, p.theirs, {}, 'nice try')).ok).toBe(true);
    loseNext(p, false, false);
    await press(p, second);
    await gone();
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('other words');
  });

  test('a reply a trap caught, answered in one form, is not said to be another form\'s that was lost', async () => {
    const p = await page();
    const first = await open(p, 'cutter', 'theirs');
    await p.user.type(first.getByRole('textbox', { name: 'Your reply' }), 'Excuse me.');
    let second!: Form;
    const lose = await (async () => {
      let fail!: () => void;
      await playAndLeave(p, first, 'caught', async () => {
        second = await open(p, 'cutter', 'theirs');
        await p.user.type(second.getByRole('textbox', { name: 'Your reply' }), 'Another thing.');
        vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise((_yes, no) => { fail = () => no(new Error('lost')); }));
        await p.user.click(second.getByRole('button', { name: /^Play as/u }));
        await shut(p);
      });
      return fail;
    })();
    caughtUnheard(p);
    await act(async () => { lose(); });
    await settle();
    expect(detail().at(-1)).toBe(KEPT);
  });

  /* The second delta review's E1 to E3. */
  test.each(['left', 'open'])('an earlier play of the mask\'s that an admin ended is not taken for one that was lost, the form %s', async (how) => {
    const p = await page();
    const old = await p.fake.playCard('ink', p.pipe, p.theirs, {}, 'an old one');
    if (!old.ok) throw new Error(old.error);
    await act(async () => { p.plays.add([old.value, { ...old.value, id: 'end-1', kind: 'card_end', targetActId: old.value.id, payload: {} } as Act]); });
    expect(p.plays.get(p.theirs).plays.map((x) => x.reversed)).toEqual([true]);
    const form = await open(p, 'ink', 'theirs');
    await p.user.type(message(form), 'nice try');
    if (how === 'left') {
      await playAndLeave(p, form, 'unanswered');
      expect(detail().at(-1)).toMatch(/^Your play was not on Gloomba's post #1 when it was checked\. What you filled in is kept/u);
      expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try');
    } else {
      loseNext(p, false, false);
      await press(p, form);
      await form.findByText(/Your play is not on the post yet/u);
      expect(message(form)).toHaveValue('nice try');
    }
    expect(played()).not.toMatch(/^Played/u);
  });

  /** The first form's play never lands and is given up on once a second is open. The second's lands, with its answer and the read of the post lost, and the form is closed. `turnUp` puts that play on the post. */
  async function secondLandsUnheard() {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    await playAndLeave(p, first, 'unanswered', async () => { second = await open(p, 'ink', 'theirs'); await p.user.type(message(second), 'other words'); });
    loseNext(p, true, true);
    await press(p, second);
    await second.findByText(/could not be checked for it/u);
    await shut(p);
    const there = (await p.fake.postPlays([p.theirs])).plays;
    return { p, turnUp: () => act(async () => { p.plays.add(there); }) };
  }

  test.each([[false], [true]])('kept words are not dropped when another form\'s lost play turns up (after a reload: %s)', async (reload) => {
    const { p, turnUp } = await secondLandsUnheard();
    if (reload) { p.fake.seed.wallet(p.me, 462); await p.reload(); }
    await turnUp();
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(MAY);
  });

  test('nor while a form is open with them, and it is not said to be theirs', async () => {
    const { p, turnUp } = await secondLandsUnheard();
    const next = await open(p, 'ink', 'theirs');
    await turnUp();
    expect(back(next)).toBe(MAY);
    await shut(p);
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try');
  });

  /** A Set of the card that springs on "hello". */
  async function setOnHello(p: Page, key: string) {
    const form = await open(p, key, 'mine', true);
    await p.user.click(form.getByRole('button', { name: /^Only when/u }));
    await p.user.type(form.getByRole('textbox', { name: /They say/u }), 'hello');
    return form;
  }

  test.each([[false], [true]])('a card set there is not taken for another card\'s Set that says the same (after a reload: %s)', async (reload) => {
    const p = await page();
    const land = await playAndLeave(p, await setOnHello(p, 'note'), 'landed later');
    if (reload) await p.reload();
    await playAndLeave(p, await setOnHello(p, 'ink'), 'unanswered');
    await land();
    expect(back(await open(p, 'ink', 'mine'))).toMatch(/may have landed\.$/u);
    /* The post has the mask's one back, so a second is not offered; the words are kept all the same. */
    expect(drafts().filter((k) => k.includes(':ink:')).map((k) => JSON.parse(localStorage.getItem(k)!).when.says)).toEqual(['hello']);
  });

  test.each([['before', false], ['before', true], ['while', false]])('a refusal does not make a kept Set sure of its first play again, once another card\'s Set went out: it turns up %s the form is open (after a reload: %s)', async (when, reload) => {
    const p = await page();
    await playAndLeave(p, await setOnHello(p, 'note'), 'unanswered');
    const real = p.fake.setCard.bind(p.fake);
    let other!: Answer<Act>;
    await playAndLeave(p, await open(p, 'note', 'mine'), 'refused', async () => {
      const ink = await setOnHello(p, 'ink');
      vi.spyOn(p.fake, 'setCard').mockImplementationOnce((...args) => { void real(...args).then((a) => { other = a; }); return new Promise(() => {}); });
      await p.user.click(ink.getByRole('button', { name: /^Set face down as/u }));
      await shut(p);
    });
    if (!other.ok) throw new Error(other.error);
    const { value } = other;
    if (reload) await p.reload();
    const turnsUp = () => act(async () => { p.plays.add([value]); });
    if (when === 'before') await turnsUp();
    const next = await open(p, 'note', 'mine');
    if (when === 'while') await turnsUp();
    expect(back(next)).toMatch(/may have landed\.$/u);
    expect(drafts().some((k) => k.includes(':note:'))).toBe(true);
  });

  test('words lost in an open form, played again and refused, are not dropped for another form\'s play', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    loseNext(p, false, false);
    await press(p, first);
    await first.findByText(/Your play is not on the post yet/u);
    let two!: ReturnType<typeof holdNext>;
    await playAndLeave(p, first, 'refused', async () => {
      const second = await open(p, 'ink', 'theirs');
      await p.user.type(message(second), 'other words');
      two = holdNext(p);
      await press(p, second);
      await shut(p);
    });
    const landed = await two.land();
    await act(async () => { p.plays.add([landed]); });
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try');
    expect(back(next)).toBe(MAY);
  });

  test('nor the other way about: the first Set is not taken for the second, its answer lost', async () => {
    const p = await page();
    const press = async (form: Form) => { const b = form.getByRole('button', { name: /^Set face down as/u }); await waitFor(() => expect(b).toBeEnabled()); await p.user.click(b); };
    const note = await setOnHello(p, 'note');
    const real = p.fake.setCard.bind(p.fake);
    vi.spyOn(p.fake, 'setCard').mockImplementationOnce(async (...args) => { expect((await real(...args)).ok).toBe(true); throw new Error('lost'); });
    vi.spyOn(p.fake, 'postPlays').mockRejectedValueOnce(new Error('lost'));
    await press(note);
    await note.findByText(/could not be checked for it/u);
    await shut(p);
    const ink = await setOnHello(p, 'ink');
    vi.spyOn(p.fake, 'setCard').mockImplementationOnce(async () => { throw new Error('lost'); });
    await press(ink);
    await gone();
    expect(played()).not.toMatch(/^Played/u);
    expect(drafts()).toHaveLength(1);
  });

  /* D3 and D4: the same words in two forms. */
  test('the same words refused in a second form once the first one\'s play turned up: they are kept, as the notice says', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    const later = await playAndLeave(p, first, 'landed later', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'nice try');
    await later();
    await playAndLeave(p, second, 'refused');
    expect(detail().at(-1)).toMatch(/What you filled in is kept\.$/u);
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try');
    expect(back(third)).toBe(MAY);
  });

  test('the same words sent from a second form, and the page left before the answer: they say to look first', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'nice try');
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise(() => {}));
    await press(p, second);
    await p.reload();
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try');
    expect(back(third)).toBe(MAY);
  });

  test('the same words landing from a second form are kept no longer', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    let second!: Form;
    await playAndLeave(p, first, 'refused', async () => { second = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(second), 'nice try');
    await press(p, second);
    await gone();
    expect(detail()).toEqual(['You still have the card. The server says no.']);
    expect(drafts()).toEqual([]);
  });

  /* What was back is played again and left, then opened and changed before the answer. */
  test.each<End>(['refused', 'landed'])('a change made while it is being played again is kept, %s', async (end) => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), end, async () => {
      await p.user.type(message(await open(p, 'ink', 'theirs')), ' and more');
      await shut(p);
    });
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try and more');
    expect(back(third)).toBe(BACK);
  });

  test.each<[string, string, End]>([['changed, the first refused', ' and more', 'refused'], ['the same, the first refused', '', 'refused'], ['changed, the first unanswered', ' and more', 'unanswered']])('played twice more, %s: the last still says to look first after a reload', async (_how, more, end) => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), end, async () => {
      const next = await open(p, 'ink', 'theirs');
      if (more) await p.user.type(message(next), more);
      vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise(() => {}));
      await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
      await shut(p);
    });
    await p.reload();
    const last = await open(p, 'ink', 'theirs');
    expect(message(last)).toHaveValue(`nice try${more}`);
    expect(back(last)).toMatch(/may have landed\.$/u);
  });

  /* The first of the three was never answered. */
  test('a refusal of one press takes back only its own', async () => {
    const { p } = await left('unanswered');
    let later: string | null = null;
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'refused', async () => {
      const next = await open(p, 'ink', 'theirs');
      await p.user.type(message(next), ' and more');
      vi.spyOn(p.fake, 'playCard').mockImplementationOnce(() => new Promise(() => {}));
      await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
      await shut(p);
      later = localStorage.getItem(drafts()[0]!);
    });
    expect(JSON.parse(later!)).toMatchObject({ message: 'nice try and more', unheard: [expect.any(String), expect.any(String), expect.any(String)] });
    /* Only its own press is answered: the first, and the later one, may still have landed. */
    const [one, , three] = JSON.parse(later!).unheard;
    expect(JSON.parse(localStorage.getItem(drafts()[0]!)!)).toEqual({ ...JSON.parse(later!), unheard: [one, three] });
  });

  test('changed in another tab that did not know it was being played again, and never answered: it says to look first', async () => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'unanswered', async () => {
      const [key] = drafts();
      localStorage.setItem(key!, JSON.stringify({ ...JSON.parse(localStorage.getItem(key!)!), message: 'nice try, there', unheard: [] }));
    });
    const next = await open(p, 'ink', 'theirs');
    expect(message(next)).toHaveValue('nice try, there');
    expect(back(next)).toMatch(/may have landed\.$/u);
  });

  test('cleared while it is being played again, it does not come back with the refusal', async () => {
    const { p } = await left();
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'refused', async () => {
      await p.user.click((await open(p, 'ink', 'theirs')).getByRole('button', { name: 'Clear' }));
      await shut(p);
    });
    expect(detail().at(-1)).toBe('You still have the card. The server says no.');
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('a play of the same card there with words of its own does not take them', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'theirs');
    await p.user.type(message(first), 'nice try');
    /* The other form is open before the first one's answer fails to come, so it never held them. */
    let other!: Form;
    await playAndLeave(p, first, 'unanswered', async () => { other = await open(p, 'ink', 'theirs'); await p.user.type(message(other), 'other words'); });
    expect(message(other)).toHaveValue('other words');
    await p.user.click(other.getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('nice try');
  });

  test('a play that was never answered and turns up, before the form is open or while it is: the words stay, and it says to look first', async () => {
    const { p, later } = await left('landed later');
    const next = await open(p, 'ink', 'theirs');
    await later();
    expect(back(next)).toBe(MAY);
    await shut(p);
    const third = await open(p, 'ink', 'theirs');
    expect(message(third)).toHaveValue('nice try');
    expect(back(third)).toBe(MAY);
  });

  /** Plays what came back with the answer held, and closes the form. */
  async function out(p: Page) {
    const form = await open(p, 'ink', 'theirs');
    let land!: () => Promise<void>;
    const real = p.fake.playCard.bind(p.fake);
    vi.spyOn(p.fake, 'playCard').mockImplementationOnce((...args) => new Promise((yes) => { land = async () => { const made = await real(...args); if (made.ok) p.plays.add([made.value]); yes(made); }; }));
    await p.user.click(form.getByRole('button', { name: 'Play as Pipewrench' }));
    await shut(p);
    return async () => { await act(async () => { await land(); }); await settle(); };
  }

  test('played again and the page left before the answer, it says to look first, and it is gone once that play is there', async () => {
    const { p } = await left();
    const land = await out(p);
    await p.reload();
    expect(back(await open(p, 'ink', 'theirs'))).toMatch(/may have landed\.$/u);
    await shut(p);
    await land();
    expect(message(await open(p, 'ink', 'theirs'))).toHaveValue('');
  });

  test('a form opened with it while it is being played again says so, and once that play lands it is kept no longer', async () => {
    const { p } = await left();
    const land = await out(p);
    const next = await open(p, 'ink', 'theirs');
    expect(back(next)).toMatch(/may have landed\.$/u);
    await land();
    expect(back(next)).toBe(MAY);
    await p.user.type(message(next), ' again');
    expect(drafts()).toEqual([]);
  });

  test('a form opened with it while it is being played again, and changed once that play was refused: nothing of it is unanswered', async () => {
    const { p } = await left();
    let next!: Form;
    await playAndLeave(p, await open(p, 'ink', 'theirs'), 'refused', async () => { next = await open(p, 'ink', 'theirs'); });
    await p.user.type(message(next), ' again');
    await shut(p);
    const last = await open(p, 'ink', 'theirs');
    expect(message(last)).toHaveValue('nice try again');
    expect(back(last)).toBe(BACK);
  });

  test('played again in the open form and refused, it says no more than that it is back', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    vi.spyOn(p.fake, 'playCard').mockResolvedValueOnce(NO as never);
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await next.findByRole('alert');
    await settle();
    await shut(p);
    expect(back(await open(p, 'ink', 'theirs'))).toBe(BACK);
  });

  test('one mask\'s Set is not played now as another: its words are put aside, and are back for that mask', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'mine', true);
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, 'refused');
    await act(async () => { p.now.player.setHudCharacter(p.lug); });
    const next = await open(p, 'ink', 'mine');
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
    await p.user.click(next.getByRole('radio', { name: 'Play it now' }).closest('label')!);
    expect(next.getByRole('button', { name: 'Play as Lugnut' })).toBeInTheDocument();
    expect(next.getByRole('textbox', { name: 'Phrase' })).toHaveValue('');
    expect(back(next)).toBeNull();
    await shut(p);
    await act(async () => { p.now.play.choose(false); });
    expect((await open(p, 'ink', 'mine')).getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
  });

  test('another card set there since takes nothing of a Set that was never answered', async () => {
    const p = await page();
    const first = await open(p, 'ink', 'mine', true);
    await p.user.type(first.getByRole('textbox', { name: 'Phrase' }), 'the first');
    await playAndLeave(p, first, 'unanswered');
    const other = await open(p, 'note', 'mine', true);
    await p.user.click(other.getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await open(p, 'ink', 'mine')).getByRole('textbox', { name: 'Phrase' })).toHaveValue('the first');
  });

  test('played again in the open form with no answer, it says to look first from then on', async () => {
    const { p } = await left();
    const next = await open(p, 'ink', 'theirs');
    vi.spyOn(p.fake, 'playCard').mockRejectedValueOnce(new Error('lost'));
    await p.user.click(next.getByRole('button', { name: 'Play as Pipewrench' }));
    await next.findByRole('button', { name: 'Play again anyway' });
    expect(back(next)).toMatch(/may have landed\.$/u);
    await shut(p);
    expect(back(await open(p, 'ink', 'theirs'))).toMatch(/may have landed\.$/u);
  });
});
