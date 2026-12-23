/**
 * The two veils on a rewound post, beyond the acceptance tests (rewind-veils.acceptance.test.tsx): the stand-in while it is being read and where it is already known, a veil an admin ends, one in force
 * beside one in the picture, the totals' line, the reports, a card on the author, and the ORIGIN box of a thread spun from the post. The cards are the engine's own test cards.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

/* A play that arrives live is drawn at once, as the store of landings says of a post with no host (landings.ts). */
vi.mock('../cards/Landing.tsx', () => ({ Landing: () => null }));

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), ...extra,
});
const instance = {
  ...testInstance,
  anonymous: { name: 'Nobody', tagline: '' },
  cards: [
    rules('mask', 'Mask', { lasts: { unit: 'minute', count: 10 }, veil: 'author' }),
    rules('longmask', 'Long Mask', { lasts: { unit: 'day', count: 1 }, veil: 'author' }),
    rules('blind', 'Blind', { lasts: { unit: 'minute', count: 10 }, veil: 'totals' }),
    rules('longblind', 'Long Blind', { lasts: { unit: 'day', count: 1 }, veil: 'totals' }),
    rules('count', 'Count', { lasts: { unit: 'day', count: 1 } }),
    rules('halo', 'Halo', { lasts: { unit: 'day', count: 1 }, reaches: ['character'] }),
    rules('clock', 'Clock', { lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
};
const KEYS = instance.cards.map((c) => c.key);
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const Words = ({ children }: EffectProps) => <>{children}</>;
const Halo = ({ children }: EffectProps) => <div data-kb-wrap="halo">{children}</div>;
const Count = (p: EffectProps) => <div data-testid="count" data-tally={p.tally === null ? 'withheld' : 'given'}>{p.children}</div>;
const cards: CardUi[] = KEYS.map((key) => ({
  key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`,
  Effect: key === 'count' ? Count : key === 'halo' ? Halo : Words, ...(key === 'count' ? { readsTally: true as const } : {}),
}));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); vi.useRealTimers(); vi.restoreAllMocks(); });

interface Options {
  /** The veils and cards played on the first post before the point, and after the point but before the rewind. */
  readonly before?: readonly string[];
  readonly between?: readonly string[];
  /** Cy's veil is played by Ana, the post's author, instead. */
  readonly byAuthor?: boolean;
  /** Minutes from the last edit to the rewind: by default the ten-minute veils are over. */
  readonly after?: number;
  /** The rewind is not played; `rewind` plays it. */
  readonly unplayed?: boolean;
  /** Ana's second post is under a Long Mask. */
  readonly maskedToo?: boolean;
}

async function world({ before = [], between = [], byAuthor = false, after = 20, unplayed = false, maskedToo = false }: Options) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const dee = fake.seed.account('dee');
  const eve = fake.seed.account('eve');
  const boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
  const deeFace = fake.seed.character(dee, 'Dee Face', 'face');
  fake.seed.character(eve, 'Eve Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  const second = fake.seed.post(thread, anaFace, 'Another post.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const lasting: Record<string, number> = { mask: 10, blind: 10 };
  fake.seed.cards(ana, { blind: 1 });
  fake.seed.cards(cy, { mask: 1, longmask: 2, blind: 1, longblind: 1 });
  /* When each card played here runs out, by the card. */
  const ends: Record<string, number> = {};
  const play = async (card: string, on = post) => {
    const rules = instance.cards.find((c) => c.key === card)!;
    ends[card] = fake.clock.now() + rules.lasts!.count * (rules.lasts!.unit === 'day' ? 24 * 60 : 1) * MINUTE;
    if (rules.veil === undefined) return fake.seed.card(cyFace, on, card, { message: '', ends: new Date(ends[card]!).toISOString() });
    fake.signInAs(byAuthor ? ana : cy);
    const answer = await fake.playCard(card, byAuthor ? anaFace : cyFace, on, {}, '');
    if (!answer.ok) throw new Error(`the ${card} was refused: ${answer.error}`);
    return answer.value.id;
  };
  const played: Record<string, string> = {};
  const playAll = async (names: readonly string[]) => { for (const card of names) played[card] = await play(card); };
  const edit = async (words: string) => { fake.signInAs(ana); expect((await fake.edit(post, anaFace, words)).ok).toBe(true); return (await fake.history(post)).at(-1)!.id; };
  if (maskedToo) await play('longmask', second);
  wait(1);
  await playAll(before);
  fake.seed.react(dee, deeFace, post, 'fire');
  wait(3);
  const point = await edit('The second words.');
  wait(1);
  await playAll(between);
  wait(1);
  await edit('The third words.');
  wait(after);
  let clockEnds = 0;
  const rewind = async () => {
    fake.signInAs(bo);
    const answer = await fake.playCard('clock', boFace, post, { to: point }, '');
    if (!answer.ok) throw new Error(`the rewind was refused: ${answer.error}`);
    clockEnds = fake.clock.now() + 30 * MINUTE;
  };
  if (!unplayed) await rewind();
  wait(1);
  return { fake, thread, post, second, ana, bo, cy, eve, boss, anaFace, boFace, cyFace, played, ends, rewind, clockEnds: () => clockEnds };
}
type World = Awaited<ReturnType<typeof world>>;
const at = (ms: number) => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/\s+/gu, ' ');
const hiddenLine = (ms: number) => `Reaction totals are hidden on this post until ${at(ms)}.`;

async function open(w: World, account: string, thread = w.thread) {
  w.fake.signInAs(account);
  const doc = (await w.fake.threadPage(thread, {}, 20, KEYS))!;
  return renderIn(w.fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards });
}
const post = (n: number) => screen.getByRole('article', { name: new RegExp(`^Post ${n} by `, 'u') });
const rewoundPost = async () => {
  await screen.findByRole('article', { name: /^Post 1 by /u });
  await waitFor(() => expect(post(1)).toHaveTextContent('The second words.'), { timeout: 5_000 });
  return post(1);
};
const fireTotals = (el: HTMLElement) => [...within(el).queryAllByRole('button', { name: /^Fire, \d/u }), ...within(el).queryAllByText(/^Fire, \d/u)];
const present = async (el: HTMLElement) => {
  await userEvent.click(within(el).getByRole('button', { name: /^Clock, /u }));
  await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'Return to present' }));
  await waitFor(() => expect(post(1)).toHaveTextContent('The third words.'));
};
const named = (name: string) => waitFor(() => expect(post(1)).toHaveAccessibleName(`Post 1 by ${name}`));

/** Holds back every read of characters that answers with the stand-in, until `release`. */
function holdStandIn(w: World) {
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  const read = w.fake.characters.bind(w.fake);
  w.fake.characters = async (ids) => { const got = await read(ids); if (got.some((c) => c.name === 'Nobody')) await gate; return got; };
  return release;
}

describe('the stand-in of a rewound post', () => {
  test('is nameless while it is being read, never the author, and then named', async () => {
    const w = await world({ before: ['mask'] });
    const release = holdStandIn(w);
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(rewound).toHaveAccessibleName('Post 1 by A character');
    expect(rewound).not.toHaveTextContent('Ana Face');
    await act(async () => { release(); });
    await named('Nobody');
    expect(post(1)).not.toHaveTextContent('Ana Face');
  });

  test('is the same under a rewind that lands while the reader is on the page', async () => {
    const w = await world({ before: ['mask'], unplayed: true });
    const release = holdStandIn(w);
    await open(w, w.eve);
    await named('Ana Face');
    await act(async () => { await w.rewind(); });
    w.fake.signInAs(w.eve);
    const rewound = await rewoundPost();
    expect(rewound).toHaveAccessibleName('Post 1 by A character');
    expect(rewound).not.toHaveTextContent('Ana Face');
    await act(async () => { release(); });
    await named('Nobody');
  });

  test('is named at once where another post of the page is veiled', async () => {
    const w = await world({ before: ['mask'], maskedToo: true });
    await open(w, w.eve);
    await rewoundPost();
    await named('Nobody');
    expect(post(2)).toHaveAccessibleName('Post 2 by Nobody');
  });

  /* An admin ends only a play whose time is not up: a veil standing when the admin comes to it, ten minutes long or a day. */
  test.each(['mask', 'longmask'])('gives the author back when an admin ends the %s while the rewind is up', async (veil) => {
    const w = await world({ before: [veil], after: 1 });
    await open(w, w.eve);
    await rewoundPost();
    await named('Nobody');
    w.fake.signInAs(w.boss);
    await act(async () => { expect(await w.fake.reverseCard(w.played[veil]!)).toMatchObject({ ok: true }); });
    await named('Ana Face');
  });

  test('stays after Return to present where another author veil is in force', async () => {
    const w = await world({ before: ['mask'], between: ['longmask'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await named('Nobody');
    await present(rewound);
    await named('Nobody');
    expect(post(1)).not.toHaveTextContent('Ana Face');
  });

  test('is the one a report never names: Report and History name the real author', async () => {
    const w = await world({ before: ['mask'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await named('Nobody');
    expect(within(rewound).getByRole('button', { name: 'Report' })).toBeInTheDocument();
    await userEvent.click(within(rewound).getByRole('button', { name: /History/u }));
    await userEvent.click((await within(rewound).findAllByRole('button', { name: /^Report to admins: post #1, /u })).at(-1)!);
    expect(await screen.findByRole('dialog', { name: 'Report to admins' })).toHaveTextContent('Post #1 by Ana Face, ');
  });

  test('takes no card on the author on its post, which the author’s other post keeps', async () => {
    const w = await world({ before: ['mask'] });
    w.fake.seed.reach(w.cyFace, 'character', w.anaFace, 'halo', { post: w.second, ends: w.fake.clock.now() + 24 * 60 * MINUTE });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await named('Nobody');
    await waitFor(() => expect(post(2).querySelector('[data-kb-wrap="halo"]')).not.toBeNull());
    expect(rewound.querySelector('[data-kb-wrap="halo"]')).toBeNull();
    await present(rewound);
    await waitFor(() => expect(post(1).querySelector('[data-kb-wrap="halo"]')).not.toBeNull());
  });
});

describe('the totals of a rewound post', () => {
  test('stay withheld after Return to present where another veil is in force', async () => {
    const w = await world({ before: ['blind'], between: ['longblind'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(fireTotals(rewound)).toHaveLength(0);
    await present(rewound);
    expect(fireTotals(post(1))).toHaveLength(0);
    expect(within(post(1)).getByText(hiddenLine(w.ends['longblind']!))).toBeInTheDocument();
  });

  test('are withheld by a veil in force the rewind hides, until its own end', async () => {
    const w = await world({ between: ['longblind'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(fireTotals(rewound)).toHaveLength(0);
    expect(within(rewound).getByText(hiddenLine(w.ends['longblind']!))).toBeInTheDocument();
  });

  test('are said to return at the rewind’s end where the veil ends before it', async () => {
    const w = await world({ before: ['blind'], after: 1 });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(await within(rewound).findByText(hiddenLine(w.clockEnds()))).toBeInTheDocument();
  });

  test('are said to return at the veil’s end where it ends after the rewind', async () => {
    const w = await world({ before: ['longblind'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(within(rewound).getByText(hiddenLine(w.ends['longblind']!))).toBeInTheDocument();
  });

  test.each([
    ['the author', 'ana', false, 'you and the caster'], ['the caster', 'cy', false, 'you and the author'], ['the author who cast it', 'ana', true, 'you'],
  ] as const)('are shown to %s, in words true under a rewind', async (_who, account, byAuthor, whom) => {
    const w = await world({ before: ['blind'], byAuthor });
    await open(w, w[account]);
    const rewound = await rewoundPost();
    await waitFor(() => expect(fireTotals(rewound).length).toBeGreaterThan(0));
    expect(within(rewound).getByText(`The rewind hides these from everyone but ${whom} until ${at(w.clockEnds())}.`)).toBeInTheDocument();
  });

  test.each([['the author', 'ana', 'you and the caster'], ['the caster', 'cy', 'you and the author']] as const)('are said to %s to be hidden by the rewind where the veil in force ends before it', async (_who, account, whom) => {
    const w = await world({ before: ['blind'], after: 1 });
    await open(w, w[account]);
    const rewound = await rewoundPost();
    expect(await within(rewound).findByText(`The rewind hides these from everyone but ${whom} until ${at(w.clockEnds())}.`)).toBeInTheDocument();
  });

  test('are said to the author to be seen by no other player where the veil in force ends after the rewind', async () => {
    const w = await world({ before: ['longblind'] });
    await open(w, w.ana);
    const rewound = await rewoundPost();
    expect(await within(rewound).findByText(`No other player but the caster can see these until ${at(w.ends['longblind']!)}.`)).toBeInTheDocument();
  });

  /* Two veils with a caster each: Cy's, up at the point and over since, and Gil's, in force now. Casting one is no leave to see past the other. */
  describe('where another player cast the veil in force', () => {
    async function two() {
      const w = await world({ before: ['count', 'blind'], unplayed: true });
      const gil = w.fake.seed.account('gil');
      const gilFace = w.fake.seed.character(gil, 'Gil Face', 'face');
      w.fake.seed.cards(gil, { longblind: 1 });
      let ends = 0;
      const veil = async () => {
        ends = w.fake.clock.now() + 24 * 60 * MINUTE;
        w.fake.signInAs(gil);
        expect(await w.fake.playCard('longblind', gilFace, w.post, {}, '')).toMatchObject({ ok: true });
      };
      return { ...w, gil, veil, veilEnds: () => ends };
    }

    test('a rewind gives nothing back to the ended veil’s caster, who had the page open', async () => {
      const w = await two();
      await open(w, w.cy);
      await waitFor(() => expect(fireTotals(post(1)).length).toBeGreaterThan(0));
      await act(async () => { await w.veil(); });
      w.fake.signInAs(w.cy);
      await waitFor(() => expect(fireTotals(post(1))).toHaveLength(0));
      await act(async () => { await w.rewind(); });
      w.fake.signInAs(w.cy);
      const rewound = await rewoundPost();
      expect(fireTotals(rewound)).toHaveLength(0);
      expect(within(rewound).getByText(hiddenLine(w.veilEnds()))).toBeInTheDocument();
      expect(within(rewound).getByTestId('count')).toHaveAttribute('data-tally', 'withheld');
    });

    test('nor to that caster on a load, who is told the totals are hidden', async () => {
      const w = await two();
      await w.veil();
      await w.rewind();
      await open(w, w.cy);
      const rewound = await rewoundPost();
      expect(fireTotals(rewound)).toHaveLength(0);
      expect(within(rewound).getByText(hiddenLine(w.veilEnds()))).toBeInTheDocument();
    });

    test('the caster of the veil in force sees them on the post as it is, and not under the rewind’s veil', async () => {
      const w = await two();
      await w.veil();
      await w.rewind();
      await open(w, w.gil);
      const rewound = await rewoundPost();
      expect(fireTotals(rewound)).toHaveLength(0);
      expect(within(rewound).getByText(hiddenLine(w.veilEnds()))).toBeInTheDocument();
      await present(rewound);
      await waitFor(() => expect(fireTotals(post(1)).length).toBeGreaterThan(0));
    });
  });

  test('come back on Return to present', async () => {
    const w = await world({ before: ['blind'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(fireTotals(rewound)).toHaveLength(0);
    await present(rewound);
    expect(fireTotals(post(1)).length).toBeGreaterThan(0);
    expect(post(1)).not.toHaveTextContent('hidden on this post');
  });

  test('come back at the rewind’s end, with no read', async () => {
    const w = await world({ before: ['blind'] });
    vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
    await open(w, w.eve);
    expect(fireTotals(await rewoundPost())).toHaveLength(0);
    await act(async () => { w.fake.clock.advance(31 * MINUTE); await vi.advanceTimersByTimeAsync(31 * MINUTE); });
    await waitFor(() => expect(post(1)).toHaveTextContent('The third words.'));
    expect(fireTotals(post(1)).length).toBeGreaterThan(0);
  });

  test('are not given to a card that reads them where the row withholds them', async () => {
    const w = await world({ before: ['count', 'blind'] });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await waitFor(() => expect(within(rewound).getByTestId('count')).toHaveAttribute('data-tally', 'withheld'));
    await present(rewound);
    await waitFor(() => expect(within(post(1)).getByTestId('count')).toHaveAttribute('data-tally', 'given'));
  });
});

describe('a moment shown over a rewound post', () => {
  test('of another post leaves it signed by the stand-in', async () => {
    const w = await world({ before: ['mask'] });
    w.fake.seed.card(w.cyFace, w.second, 'count', { message: '', ends: new Date(w.fake.clock.now() + 60 * MINUTE).toISOString() });
    await open(w, w.eve);
    await rewoundPost();
    await named('Nobody');
    await userEvent.click(within(post(2)).getByRole('button', { name: /^Count, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await screen.findAllByRole('button', { name: 'Back to now' });
    expect(post(1)).toHaveAccessibleName('Post 1 by Nobody');
  });

  test('draws the byline and the totals of the post as it is, and Back to now the rewind’s again', async () => {
    const w = await world({ before: ['mask', 'blind'] });
    w.fake.seed.card(w.cyFace, w.post, 'count', { message: '', ends: new Date(w.fake.clock.now() + 60 * MINUTE).toISOString() });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await named('Nobody');
    expect(fireTotals(rewound)).toHaveLength(0);
    await userEvent.click(within(rewound).getByRole('button', { name: /^Count, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await named('Ana Face');
    expect(fireTotals(post(1)).length).toBeGreaterThan(0);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Back to now' }))[0]!);
    await named('Nobody');
    expect(fireTotals(post(1))).toHaveLength(0);
  });
});

describe('the ORIGIN box of a thread spun from a rewound post', () => {
  const box = () => screen.getByRole('group', { name: 'Origin' });
  async function spun(w: World) {
    w.fake.signInAs(w.ana);
    const made = await w.fake.spin(w.post, w.anaFace, 'About it', 'b');
    if (!made.ok) throw new Error('the spin was refused');
    return made.value.thread.id;
  }

  test('names the stand-in, nameless until it is read, and keeps the totals withheld', async () => {
    const w = await world({ before: ['mask', 'blind'] });
    const thread = await spun(w);
    const release = holdStandIn(w);
    await open(w, w.eve, thread);
    await screen.findByRole('group', { name: 'Origin' });
    await waitFor(() => expect(box()).toHaveTextContent('The second words.'));
    expect(box()).toHaveTextContent('A character');
    expect(box()).not.toHaveTextContent('Ana Face');
    expect(fireTotals(box())).toHaveLength(0);
    await act(async () => { release(); });
    await waitFor(() => expect(box()).toHaveTextContent('Nobody'));
    expect(box()).not.toHaveTextContent('Ana Face');
  });

  test('names the author where no veil is in the picture', async () => {
    const w = await world({ before: ['count'] });
    const thread = await spun(w);
    await open(w, w.eve, thread);
    await screen.findByRole('group', { name: 'Origin' });
    await waitFor(() => expect(box()).toHaveTextContent('The second words.'));
    expect(box()).toHaveTextContent('Ana Face');
  });
});
