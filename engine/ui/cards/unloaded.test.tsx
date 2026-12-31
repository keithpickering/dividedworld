/**
 * A card effect whose code cannot be loaded (issue #2772): only its post is told of it. An effect that covers the words leaves the post covered, with a plain message and Reload; one that covers
 * nothing is not drawn. The cards here are the engine's own test cards, never an instance's.
 */
import { lazy, useEffect, useLayoutEffect, useState } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { LoadedThread } from '../loaded.tsx';
import { reloadPage } from '../release.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { coveredAt, coversOfBody } from './obscure.ts';
import { stubViewport } from './cue-view-fake.ts';
import { CUE_DELAY_MS } from './cues.ts';
import type { CardUi, CoverProps, EffectProps } from './types.ts';
import { ComposeUnloaded } from './unloaded.tsx';

vi.mock('./Landing.tsx', () => ({ Landing: () => null }));
vi.mock('../release.ts', async (real) => ({ ...(await real<typeof import('../release.ts')>()), reloadPage: vi.fn() }));

const MESSAGE = "A card on this post didn't load. Reload the page to see the post.";
const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://x.test/assets/Effect-abc.js'));
const Gone = lazy<(p: EffectProps) => null>(gone);
const GoneCover = lazy<(p: CoverProps) => null>(gone);
const Works = ({ children }: EffectProps) => <div data-testid="works">{children}</div>;

let flip = () => {};
/** Draws what it wraps anew when `flip` is called. */
const Flips = ({ children }: EffectProps) => { const [n, set] = useState(0); flip = () => set(n + 1); return <div key={n}>{children}</div>; };
const Throws = (): never => { throw new Error('a bug'); };

/* What a test does to the card that covers the words and works until `breaks` is called: a bug that shows in a later draw. */
let breaks = () => {};
let says: EffectProps['obscure'] = () => {};
let letsGo: () => Promise<unknown> = async () => {};
const own = { at: () => true, version: 1 };
/** Such a card, which takes its cover back as it goes, `when` React runs that, or leaves it to the engine. */
const breaking = (when: 'effect' | 'layout effect' | 'never') => function Breaking({ children, obscure, release, plays }: EffectProps) {
  const [broken, set] = useState(false);
  breaks = () => set(true);
  says = obscure;
  letsGo = () => release(plays[0]!.id);
  useEffect(() => { obscure(own); return when === 'effect' ? () => obscure(null) : undefined; }, [obscure]);
  useLayoutEffect(() => (when === 'layout effect' ? () => obscure(null) : undefined), [obscure]);
  if (broken) throw new Error('a bug');
  return <div data-testid="breaking">{children}</div>;
};

const Coverer = ({ children, obscure }: EffectProps) => { useEffect(() => { obscure(own); }, [obscure]); return <div>{children}</div>; };

const flags: Readonly<Record<string, Partial<CardUi>>> = {
  covers: { Effect: Gone, coversWords: true, cue: { words: 'Do it', gesture: 'scrub' } },
  covers2: { Effect: Gone, coversWords: true },
  plain: { Effect: Gone },
  filler: { Effect: Gone, fillsRow: true },
  holder: { Effect: Gone, takeover: true },
  typer: { Effect: Gone, redraws: true },
  folder: { Effect: Gone, foldsRow: true },
  curtain: { Effect: Works, Cover: GoneCover, coversRow: true },
  opened: { Effect: Gone, Cover: ({ cover }) => <button type="button" onClick={cover.open}>open it</button>, coversRow: true },
  works: { Effect: Works },
  flips: { Effect: Flips },
  throws: { Effect: Throws, coversWords: true },
  breaks: { Effect: breaking('effect'), coversWords: true },
  breaksEarly: { Effect: breaking('layout effect'), coversWords: true },
  breaksHeld: { Effect: breaking('never'), coversWords: true },
  works2: { Effect: Coverer, coversWords: true },
  holds: { Effect: Gone, drawsReactions: true, cue: { words: 'Do it', gesture: 'scrub' } },
  cued: { Effect: Works, coversWords: true, cue: { words: 'Do it', gesture: 'scrub' } },
};
const rules = (key: string): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), lasts: { unit: 'day', count: 1 },
  canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now),
});
const instance: Instance = { ...testInstance, cards: [...testInstance.cards, ...Object.keys(flags).map(rules)] };
const art = { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' };
const cards: CardUi[] = Object.entries(flags).map(([key, own]) => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => key, ...own }));

/** The thread with `played` on its second post, once every load has answered. */
async function wearing(played: readonly string[], release = false) {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me', { admin: true });
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post one');
  const post = fake.seed.post(thread, pipe, 'post two [url=https://x.test/]a link[/url]');
  fake.seed.post(thread, spritey, 'post three');
  fake.seed.react(other, spritey, post, 'fire');
  fake.signInAs(me);
  const plays = played.map((card) => fake.seed.card(spritey, post, card));
  if (release) for (const p of plays) await fake.releaseEffect(p);
  renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, cards, instance, rowOrder: ['curtain', 'opened', 'filler'] });
  const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
  await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
  return { second, area: second.querySelector<HTMLElement>('[data-kb-content-area]')!, fake, thread, post, plays };
}
const words = (area: HTMLElement) => area.querySelector<HTMLElement>('[data-kb-words-box]')!;
/** The post's words are covered at every point, for a press, a selection, a copy and a quote, which all ask this. */
const covered = (area: HTMLElement) => { const covers = coversOfBody(words(area).firstElementChild!); return covers !== null && coveredAt(covers)(5, 5) && coveredAt(covers)(900, 900); };

beforeEach(() => {
  localStorage.clear();
  vi.mocked(reloadPage).mockClear();
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('an effect that covers the words and did not load', () => {
  test.each(['covers', 'filler', 'holder', 'typer'])('%s: the rest of the thread is drawn, and its post is covered, with the message and Reload in the content area', async (card) => {
    const { second, area } = await wearing([card]);
    expect(screen.getByRole('article', { name: /^Post 1 by Spritey$/u })).toHaveTextContent('post one');
    expect(screen.getByRole('article', { name: /^Post 3 by Spritey$/u })).toHaveTextContent('post three');
    const message = await within(second).findByText(MESSAGE);
    expect(message.closest('[data-kb-content-area]')).toBe(area);
    expect(message.closest('[data-kb-words-box]')).toBeNull();
    expect(words(area)).toHaveTextContent('post two');
    expect(covered(area)).toBe(true);
    await userEvent.click(within(area).getByRole('button', { name: 'Reload' }));
    expect(reloadPage).toHaveBeenCalledExactlyOnceWith(window);
  });

  test('it never reloads the page by itself', async () => {
    const { second } = await wearing(['covers']);
    await within(second).findByText(MESSAGE);
    expect(reloadPage).not.toHaveBeenCalled();
  });

  test('two on one post say it once', async () => {
    const { second } = await wearing(['covers', 'covers2']);
    await within(second).findByText(MESSAGE);
    expect(within(second).getAllByText(MESSAGE)).toHaveLength(1);
    expect(within(second).getAllByRole('button', { name: 'Reload' })).toHaveLength(1);
  });

  test('beside one that loaded, the other is still drawn', async () => {
    const { second } = await wearing(['works', 'covers']);
    await within(second).findByText(MESSAGE);
    expect(within(second).getByTestId('works')).toBeInTheDocument();
  });

  test('what the cover hides and the words box does not hold cannot be tabbed to, and what stands over a cover still can', async () => {
    const { second, area } = await wearing(['covers']);
    await within(second).findByText(MESSAGE);
    const late = document.createElement('p');
    late.innerHTML = '<a href="/x">a signature</a>';
    const lifted = document.createElement('div');
    lifted.innerHTML = '<div data-kb-over-ink>the reactions</div>';
    area.append(lifted, late);
    await waitFor(() => expect(late).toHaveAttribute('inert'));
    expect(lifted).not.toHaveAttribute('inert');
    expect(words(area).closest('[inert]')).toBeNull();
  });

  test('the Lens is told the card did not load and how that ends', async () => {
    const { second } = await wearing(['covers']);
    await within(second).findByText(MESSAGE);
    expect(within(second).getByRole('button', { name: /covers.*Didn't load/u })).toBeInTheDocument();
  });

  test('a reader already released from it has nothing left to go around: the words are drawn', async () => {
    const { second, area } = await wearing(['holder'], true);
    expect(within(second).queryByText(MESSAGE)).toBeNull();
    expect(covered(area)).toBe(false);
  });

  test('once an admin ends its play the cover goes, and what it made inert is given back', async () => {
    const { second, area, fake, plays } = await wearing(['covers']);
    await within(second).findByText(MESSAGE);
    const other = document.createElement('p');
    area.append(other);
    await waitFor(() => expect(other).toHaveAttribute('inert'));
    await act(async () => { expect((await fake.reverseCard(plays[0]!)).ok).toBe(true); });
    await waitFor(() => expect(within(second).queryByText(MESSAGE)).toBeNull());
    expect(other).not.toHaveAttribute('inert');
    expect(words(area)).not.toHaveAttribute('data-kb-unloaded');
    expect(covered(area)).toBe(false);
    other.remove();
  });

  test('a words box drawn anew under it is given the room for the message too', async () => {
    const { second, area } = await wearing(['flips', 'covers']);
    await within(second).findByText(MESSAGE);
    const before = words(area);
    expect(before).toHaveAttribute('data-kb-unloaded');
    act(() => { flip(); });
    expect(words(area)).not.toBe(before);
    await waitFor(() => expect(words(area)).toHaveAttribute('data-kb-unloaded'));
    expect(before).not.toHaveAttribute('data-kb-unloaded');
  });

  test('one whose code arrived and then threw is covered too, and does not say that it did not load', async () => {
    const { second, area } = await wearing(['throws']);
    expect(within(second).getByText('A card on this post stopped working. Reloading the page may fix it.')).toBeInTheDocument();
    expect(within(second).queryByText(MESSAGE)).toBeNull();
    expect(within(second).getByRole('button', { name: /throws.*Stopped working/u })).toBeInTheDocument();
    expect(covered(area)).toBe(true);
  });
});

describe('an effect that covers the words, was drawn, and then broke (issue #3002)', () => {
  const BROKE = 'A card on this post stopped working. Reloading the page may fix it.';

  /* A cover taken back in a layout effect goes and the engine's comes within one commit, which paints nothing between them, so only what the commit leaves is read of that one. */
  test.each([['breaks', true], ['breaksEarly', false], ['breaksHeld', true]] as const)('%s: the post stays covered through it, and says a card stopped working', async (card, throughout) => {
    const { second, area } = await wearing([card]);
    expect(within(second).getByTestId('breaking')).toBeInTheDocument();
    expect(covered(area)).toBe(true);
    const seen: boolean[] = [];
    const store = coversOfBody(words(area).firstElementChild!)!;
    const stop = store.subscribe(() => seen.push(coveredAt(store)(5, 5) && coveredAt(store)(900, 900)));
    await act(async () => { breaks(); });
    stop();
    expect(within(second).queryByTestId('breaking')).toBeNull();
    expect(within(second).getAllByText(BROKE)).toHaveLength(1);
    expect(covered(area)).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
    if (throughout) expect(seen).not.toContain(false);
    await userEvent.click(within(area).getByRole('button', { name: 'Reload' }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  test('what the broken card still had to say, a frame or an answer later, takes nothing off the post', async () => {
    const { second, area } = await wearing(['breaks']);
    await act(async () => { breaks(); });
    act(() => { says(own); says(null); });
    expect(covered(area)).toBe(true);
    expect(within(second).getByText(BROKE)).toBeInTheDocument();
  });

  test.each(['breaks', 'breaksHeld'])('%s: once an admin ends its play nothing of the cover is left', async (card) => {
    const { second, area, fake, plays } = await wearing([card]);
    await act(async () => { breaks(); });
    await act(async () => { expect((await fake.reverseCard(plays[0]!)).ok).toBe(true); });
    await waitFor(() => expect(within(second).queryByText(BROKE)).toBeNull());
    expect(coversOfBody(words(area).firstElementChild!)!.all()).toEqual([]);
  });

  test.each(['breaks', 'breaksHeld'])('%s: a reader released from it has the words, and nothing of the cover is left', async (card) => {
    const { second, area } = await wearing([card]);
    await act(async () => { breaks(); });
    await act(async () => { await letsGo(); });
    await waitFor(() => expect(within(second).queryByText(BROKE)).toBeNull());
    expect(coversOfBody(words(area).firstElementChild!)!.all()).toEqual([]);
  });

  test.each(['admin', 'reader'])('a cover the broken card says late goes too, once its play is over for the reader (ended by: %s)', async (by) => {
    const { second, area, fake, plays } = await wearing(['breaks']);
    await act(async () => { breaks(); });
    act(() => { says(own); });
    await act(async () => { if (by === 'admin') await fake.reverseCard(plays[0]!); else await letsGo(); });
    await waitFor(() => expect(within(second).queryByText(BROKE)).toBeNull());
    expect(coversOfBody(words(area).firstElementChild!)!.all()).toEqual([]);
  });

  test('beside another that broke, the post is covered until both plays have ended', async () => {
    const { second, area, fake, plays } = await wearing(['breaks', 'throws']);
    await act(async () => { breaks(); });
    expect(within(second).getAllByText(BROKE)).toHaveLength(1);
    for (const play of plays) {
      expect(covered(area)).toBe(true);
      expect(within(second).getByText(BROKE)).toBeInTheDocument();
      await act(async () => { await fake.reverseCard(play); });
    }
    await waitFor(() => expect(within(second).queryByText(BROKE)).toBeNull());
    expect(covered(area)).toBe(false);
  });

  test('beside another card, that one\'s cover is its own to take back', async () => {
    const { second, area, fake, plays } = await wearing(['breaks', 'works2']);
    const store = () => coversOfBody(words(area).firstElementChild!)!;
    expect(store().keyed().map(([key]) => key).sort()).toEqual(['breaks', 'works2']);
    await act(async () => { breaks(); });
    expect(within(second).getAllByText(BROKE)).toHaveLength(1);
    await act(async () => { await fake.reverseCard(plays[0]!); });
    await waitFor(() => expect(within(second).queryByText(BROKE)).toBeNull());
    expect(store().keyed().map(([key]) => key)).toEqual(['works2']);
  });
});

describe('an effect that covers none of the words and did not load', () => {
  test('it is not drawn, and the post is as it is without it', async () => {
    const { second, area } = await wearing(['plain']);
    expect(words(area)).toHaveTextContent('post two');
    expect(within(second).queryByText(MESSAGE)).toBeNull();
    expect(covered(area)).toBe(false);
  });

  test('a card that folds the row: the engine\'s own bar still folds it, and opens it', async () => {
    const { second, area } = await wearing(['folder']);
    expect(area.closest('[hidden]')).not.toBeNull();
    await userEvent.click(within(second).getByRole('button', { name: /show/iu }));
    expect(area.closest('[hidden]')).toBeNull();
    expect(within(second).queryByText(MESSAGE)).toBeNull();
  });

  test('a card that covers the row: its cover still stands, and its effect is missed by no one', async () => {
    const { second } = await wearing(['opened']);
    await userEvent.click(within(second).getByRole('button', { name: 'open it' }));
    expect(within(second).queryByText(MESSAGE)).toBeNull();
    expect(second).toHaveTextContent('post two');
  });
});

describe('a card that draws the reactions and did not load', () => {
  const LINE = "This post's reactions are loose inside it.";

  test('the row has its tiles back, and does not say they are loose', async () => {
    const { second } = await wearing(['holds']);
    expect(second.querySelector('.kb-reactions [data-kb-reaction="fire"]')).not.toBeNull();
    expect(within(second).queryByText(LINE)).toBeNull();
    expect(second).toHaveTextContent('post two');
  });
});

describe('the cue of a card that did not load', () => {
  /** The words of the cue on the page, once it would have shown. */
  const cueOf = async (card: string) => {
    const view = stubViewport();
    const { second } = await wearing([card]);
    act(() => { view.show(); });
    await act(async () => { await new Promise((r) => { setTimeout(r, CUE_DELAY_MS + 200); }); });
    return second.querySelector('.kb-cue-words')?.textContent ?? null;
  };

  test('a card that loaded shows its cue', async () => { expect(await cueOf('cued')).toBe('Do it'); });
  test.each(['holds', 'covers'])('%s shows none, since there is nothing to do it on', async (card) => { expect(await cueOf(card)).toBeNull(); });
});

describe('a card played on the post itself whose drawing did not load', () => {
  test('the post is as it was, the player is told, and Reload and Cancel are the ways out', async () => {
    const cancel = vi.fn();
    render(<ComposeUnloaded cancel={cancel}><p>post two</p></ComposeUnloaded>);
    expect(screen.getByText('post two')).toBeInTheDocument();
    /* Focus goes to it, so a keyboard is at its buttons and a screen reader reads it. */
    expect(screen.getByRole('group', { name: "This card didn't load. Reload the page to play it." })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reloadPage).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe('a cover over the row that did not load', () => {
  test('the row stays hidden and inert, with the message and Reload over it', async () => {
    const { second } = await wearing(['curtain']);
    const host = second.querySelector<HTMLElement>('.kb-row-cover')!;
    expect(within(host).getByText(MESSAGE)).toBeInTheDocument();
    expect(host.querySelector('.kb-row-cover-wait')).not.toBeNull();
    expect([...host.parentElement!.children].filter((el) => el !== host).every((el) => el.hasAttribute('inert'))).toBe(true);
    await userEvent.click(within(host).getByRole('button', { name: 'Reload' }));
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  test('a reader already released from it is not covered', async () => {
    const { second } = await wearing(['curtain'], true);
    await waitFor(() => expect(second.querySelector('.kb-row-cover')).toBeNull());
  });
});
