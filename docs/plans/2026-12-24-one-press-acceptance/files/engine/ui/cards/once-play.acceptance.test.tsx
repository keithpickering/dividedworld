/**
 * Acceptance (docs/plans/2026-12-24-one-press-plan.md, Task 4): a card's form whose answer never came keeps what was filled in and says that
 * playing again is safe, the next press never plays twice, and the page settles it by itself when it is online again. The page is the real
 * Frame with a thread in it, on the fake backend.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, Answer } from '../data/api.ts';
import { Frame } from '../frame/Frame.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

vi.setConfig({ testTimeout: 30_000 });

type Instance = typeof testInstance;
type CardRules = Instance['cards'][number];
type CardUi = NonNullable<NonNullable<Parameters<typeof renderIn>[2]>['cards']>[number];

const card = (key: string, name: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name, alignment: 'salty', rarity: 'common', stack: 3, playPrice: () => 25, validateConfig: (c) => ({ ok: true, value: c ?? {} }),
  canApply: () => ({ ok: true, value: undefined }), ...extra,
});
const rules: CardRules[] = [card('note', 'Note'), card('poke', 'Poke', { play: 'use' })];
const instance: Instance = { ...testInstance, cards: rules, settings: { ...testInstance.settings, postEffects: 3 } };
const cards: CardUi[] = rules.map(({ key }) => ({ key, art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.` }));

const NO_ANSWER = (name: string) => new RegExp(`No answer came back for your ${name}\\.`, 'u');
const KEPT = 'What you filled in is kept.';
const SAFE = /Playing it again is safe: it won[’']t go through twice\./u;
const DID_LAND = 'That play did land, so playing this makes a second one.';
const USUAL = 'Play as Pipewrench';

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function page() {
  const fake = buildWorld({ postMaxLength: 1000 }, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const theirs = fake.seed.post(thread, gloomba, 'their post');
  const mine = fake.seed.post(thread, pipe, 'my own post');
  fake.seed.cards(me, { note: 3, poke: 3 });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  const doc = (await fake.threadPage(thread, { page: null, seq: null }, null, []))!;
  renderIn(fake, <Frame><ThreadScreen thread={thread} doc={doc} /></Frame>, { path: `/t/${thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 3 /u });
  await screen.findByRole('button', { name: /^Hand, 6 postcards/u });
  return { fake, me, other, pipe, thread, theirs, mine, user: userEvent.setup() };
}
type Page = Awaited<ReturnType<typeof page>>;

const article = (seq: number) => screen.getByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
/** Arms a card from the hand and opens its form on a post by the dashed mark. */
async function form(p: Page, name: 'Note' | 'Poke', seq: number) {
  const hand = screen.getByRole('button', { name: /^Hand, \d+ postcards?/u });
  await p.user.click(hand);
  await p.user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: new RegExp(`^${name}, `, 'u') }));
  await p.user.click(await within(article(seq)).findByRole('button', { name: new RegExp(`^(Play|Use|Set) ${name}.* post ${seq}$`, 'u') }));
  return screen.findByRole('dialog', { name });
}
const message = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: /message/iu });
/** The form's own play button, whatever it calls itself after a lost answer. */
const button = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: /^(Play|Use|Set face down|Set)\b/u });
async function press(p: Page, dialog: HTMLElement) {
  await waitFor(() => expect(button(dialog)).toBeEnabled());
  await p.user.click(button(dialog));
}
const held = async (p: Page, key: string) => (await p.fake.myCards()).find((c) => c.card === key)?.held ?? 0;
const plays = async (p: Page) => (await p.fake.postPlays([p.theirs])).plays.length;
const balance = async (p: Page) => (await p.fake.wallet()).balance;

/** A Note on Gloomba's post whose answer is lost, its form open with words in it. */
async function lost(went: boolean, words = 'typed words') {
  const p = await page();
  const dialog = await form(p, 'Note', 2);
  if (words !== '') await p.user.type(message(dialog), words);
  p.fake.seed.loseNextAnswer(went);
  await press(p, dialog);
  await waitFor(() => expect(dialog).toHaveTextContent(NO_ANSWER('Note')));
  return { p, dialog };
}

const online = () => act(async () => { window.dispatchEvent(new Event('online')); });
const gone = (dialog: HTMLElement) => waitFor(() => expect(dialog.isConnected).toBe(false));

describe('a play with no answer, its form open', () => {
  test.each([['had landed', true], ['had not landed', false]] as const)('the form stays with what was filled in and says so, when the play %s', async (_what, went) => {
    const { dialog } = await lost(went);
    expect(dialog.isConnected).toBe(true);
    expect(message(dialog)).toHaveValue('typed words');
    expect(dialog).toHaveTextContent(KEPT);
    expect(dialog).toHaveTextContent(SAFE);
    expect(button(dialog)).toHaveAccessibleName(USUAL);
  });

  test('the post is not given a play that did not land', async () => {
    const { p } = await lost(false);
    expect(await plays(p)).toBe(0);
    expect(within(article(2)).queryByRole('button', { name: /cards on this post\.$/u })).toBeNull();
  });

  test('with nothing filled in, it does not say anything is kept', async () => {
    const { dialog } = await lost(false, '');
    expect(dialog).toHaveTextContent(SAFE);
    expect(dialog).not.toHaveTextContent(KEPT);
  });

  test('a Use says the same', async () => {
    const p = await page();
    /* A Use goes on a post of the player's own character. */
    const dialog = await form(p, 'Poke', 3);
    p.fake.seed.loseNextAnswer(false);
    await press(p, dialog);
    await waitFor(() => expect(dialog).toHaveTextContent(NO_ANSWER('Poke')));
    expect(dialog).toHaveTextContent(SAFE);
    expect(button(dialog)).toHaveAccessibleName('Use as Pipewrench');
    await press(p, dialog);
    await gone(dialog);
    expect(await held(p, 'poke')).toBe(2);
  });

  test.each([['had landed', true], ['had not landed', false]] as const)('a Set says the same, and playing it again sets one, when the first %s', async (_what, went) => {
    const p = await page();
    const dialog = await form(p, 'Note', 3);
    await p.user.click(within(dialog).getByRole('radio', { name: 'Set face down' }).closest('label')!);
    p.fake.seed.loseNextAnswer(went);
    await press(p, dialog);
    await waitFor(() => expect(dialog).toHaveTextContent(NO_ANSWER('Note')));
    expect(dialog).toHaveTextContent(SAFE);
    expect(button(dialog)).toHaveAccessibleName('Set face down as Pipewrench');
    await press(p, dialog);
    await gone(dialog);
    expect(await held(p, 'note')).toBe(2);
  });
});

describe('pressing Play again with nothing changed', () => {
  test.each([['had landed', true], ['had not landed', false]] as const)('makes one play in all when the first %s', async (_what, went) => {
    const { p, dialog } = await lost(went);
    await press(p, dialog);
    await gone(dialog);
    expect(await plays(p)).toBe(1);
    expect(await held(p, 'note')).toBe(2);
    expect(await balance(p)).toBe(437);
  });
});

describe('pressing Play again after a change, where the first had landed', () => {
  test('plays nothing and says so, and the next press plays the new words', async () => {
    const { p, dialog } = await lost(true);
    await p.user.type(message(dialog), ' and more');
    await press(p, dialog);
    await waitFor(() => expect(dialog).toHaveTextContent(DID_LAND));
    expect(dialog.isConnected).toBe(true);
    expect(message(dialog)).toHaveValue('typed words and more');
    expect(button(dialog)).toHaveAccessibleName(USUAL);
    expect(await plays(p)).toBe(1);
    expect(await held(p, 'note')).toBe(2);
    await press(p, dialog);
    await gone(dialog);
    expect(await plays(p)).toBe(2);
    expect(await held(p, 'note')).toBe(1);
  });
});

describe('pressing Play again after a change, where the first had not landed', () => {
  test('makes the changed play, once', async () => {
    const { p, dialog } = await lost(false);
    await p.user.type(message(dialog), ' and more');
    expect(button(dialog)).toHaveAccessibleName(USUAL);
    await press(p, dialog);
    await gone(dialog);
    const made = (await p.fake.postPlays([p.theirs])).plays;
    expect(made.map((a) => a.payload.message)).toEqual(['typed words and more']);
    expect(await held(p, 'note')).toBe(2);
    expect(await balance(p)).toBe(437);
  });
});

/** A Note whose form is left (Esc) while its answer is out; `give` lets the lost answer arrive. */
async function leftThenLost(went: boolean, words = 'typed words') {
  const p = await page();
  const dialog = await form(p, 'Note', 2);
  if (words !== '') await p.user.type(message(dialog), words);
  p.fake.seed.loseNextAnswer(went);
  let give!: () => void;
  const gate = new Promise<void>((resolve) => { give = resolve; });
  const real = p.fake.playCard.bind(p.fake) as (...a: unknown[]) => Promise<Answer<Act>>;
  const sent = vi.spyOn(p.fake, 'playCard').mockImplementationOnce((async (...a: unknown[]) => { await gate; return real(...a); }) as never);
  await press(p, dialog);
  await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  await p.user.keyboard('{Escape}');
  await gone(dialog);
  await act(async () => { give(); });
  return { p, sent };
}
const notice = async (line: string | RegExp) => (await screen.findByText(line)).closest('article')!;
const UNHEARD = 'No answer came back for your Note';

describe('a form left before the answer was given up on', () => {
  test.each([['had landed', true], ['had not landed', false]] as const)('is said in a notice with the other sentences under it, when the play %s', async (_what, went) => {
    await leftThenLost(went);
    const said = await notice(UNHEARD);
    expect(said).toHaveTextContent(KEPT);
    expect(said).toHaveTextContent(SAFE);
  });

  test('with nothing filled in, the notice does not say anything is kept', async () => {
    await leftThenLost(false, '');
    const said = await notice(UNHEARD);
    expect(said).toHaveTextContent(SAFE);
    expect(said).not.toHaveTextContent(KEPT);
  });
});

describe('the online event, with a play unanswered', () => {
  test('one that landed is said to have gone through, in place of the first notice, and its words are gone', async () => {
    const { p, sent } = await leftThenLost(true);
    await notice(UNHEARD);
    await online();
    await notice(/^Your Note went through\.?$/u);
    expect(screen.queryByText(UNHEARD)).toBeNull();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await plays(p)).toBe(1);
    const again = await form(p, 'Note', 2);
    expect(message(again)).toHaveValue('');
  });

  test('one that did not land is said so, keeps the words, and is not played', async () => {
    const { p, sent } = await leftThenLost(false);
    await notice(UNHEARD);
    await online();
    const said = await notice(/^Your Note didn[’']t go through\.?$/u);
    expect(said).toHaveTextContent(KEPT);
    expect(screen.queryByText(UNHEARD)).toBeNull();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await plays(p)).toBe(0);
    expect(await held(p, 'note')).toBe(3);
    const again = await form(p, 'Note', 2);
    expect(message(again)).toHaveValue('typed words');
  });
});

describe('another account signed in on the device', () => {
  test.each([['had landed', true], ['had not landed', false]] as const)('is told nothing of a play that %s', async (_what, went) => {
    const { p } = await leftThenLost(went);
    expect(await notice(UNHEARD)).toHaveTextContent(SAFE);
    const settle = vi.spyOn(p.fake, 'settle');
    await act(async () => { p.fake.signInAs(p.other); });
    await online();
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(screen.queryByText(/your Note|Your Note/u)).toBeNull();
    expect(settle).not.toHaveBeenCalled();
  });
});
