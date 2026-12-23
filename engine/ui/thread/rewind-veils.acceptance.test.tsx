/**
 * Acceptance, Task 5: the two veils on a rewound post (docs/plans/2026-12-22-time-machine-moments-plan.md). A veil that was up at the point and has
 * ended since is shown as it was; a veil still in force holds as it does now. The cards are the engine's own test cards.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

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
    rules('paper', 'Paper'),
    rules('clock', 'Clock', { lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
};
type Veil = 'mask' | 'longmask' | 'blind' | 'longblind';
const KEYS = instance.cards.map((c) => c.key);
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const Words = ({ children }: EffectProps) => <>{children}</>;
const cards: CardUi[] = KEYS.map((key) => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: Words, ...(key === 'paper' ? { foldsRow: true as const } : {}) }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.useRealTimers(); vi.restoreAllMocks(); });

/**
 * Ana Face's two posts. Cy plays `veil` on the first, and Dee reacts to it. The point is an edit: after the veil landed, or with `before`, ahead of
 * it. Bo then rewinds the first post to the point, `after` minutes after the last edit (by default once the short veils have ended).
 */
async function world(veil: Veil, { before = false, after = 20, folded = false } = {}) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const dee = fake.seed.account('dee');
  const eve = fake.seed.account('eve');
  fake.seed.character(eve, 'Eve Face', 'face');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
  const deeFace = fake.seed.character(dee, 'Dee Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.post(thread, anaFace, 'Another post.');
  fake.seed.cards(bo, { clock: 1 });
  fake.seed.cards(cy, { [veil]: 1 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const land = async () => { fake.signInAs(cy); expect(await fake.playCard(veil, cyFace, post, {}, '')).toMatchObject({ ok: true }); };
  const edit = async (words: string) => { fake.signInAs(ana); expect((await fake.edit(post, anaFace, words)).ok).toBe(true); return (await fake.history(post)).at(-1)!.id; };
  wait(1);
  if (folded) fake.seed.card(boFace, post, 'paper', { message: '' });
  if (!before) await land();
  fake.seed.react(dee, deeFace, post, 'fire');
  wait(3);
  const point = await edit('The second words.');
  wait(1);
  if (before) await land();
  wait(1);
  await edit('The third words.');
  wait(after);
  fake.signInAs(bo);
  const played = await fake.playCard('clock', boFace, post, { to: point }, '');
  if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
  /* When the Clock's thirty minutes run out: the end of the rewind. */
  const ends = new Date(fake.clock.now() + 30 * MINUTE).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/\s+/gu, ' ');
  return { fake, thread, ana, bo, cy, dee, eve, anaFace, ends };
}
type World = Awaited<ReturnType<typeof world>>;

async function open(w: World, account: string) {
  w.fake.signInAs(account);
  const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
}
const post = (n: number) => screen.getByRole('article', { name: new RegExp(`^Post ${n} by `, 'u') });
const rewoundPost = async () => {
  await screen.findByRole('article', { name: /^Post 1 by /u });
  await waitFor(() => expect(post(1)).toHaveTextContent('The second words.'));
  return post(1);
};
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
/** Every place the post's fire total is said: a press for a reader who may react, words for its author. */
const fireTotals = (el: HTMLElement) => [...within(el).queryAllByRole('button', { name: /^Fire, \d/u }), ...within(el).queryAllByText(/^Fire, \d/u)];

async function namedNobody(el: HTMLElement) {
  await waitFor(() => expect(el).toHaveAccessibleName('Post 1 by Nobody'));
  expect(within(el).queryByRole('link', { name: 'Ana Face' })).toBeNull();
  expect(el).not.toHaveTextContent('Ana Face');
  await waitFor(() => expect(el).toHaveTextContent('Nobody'));
}
function namedAna(el: HTMLElement) {
  expect(el).toHaveAccessibleName('Post 1 by Ana Face');
  expect(within(el).getByRole('link', { name: 'Ana Face' })).toBeInTheDocument();
  expect(el).not.toHaveTextContent('Nobody');
}

describe('rewound to a moment when an author veil was up, the veil ended since', () => {
  test.each(['ana', 'cy', 'eve'] as const)('the post’s postbit and heading name the stand-in, for %s', async (who) => {
    const w = await world('mask');
    await open(w, w[who]);
    await namedNobody(await rewoundPost());
    expect(post(2)).toHaveAccessibleName('Post 2 by Ana Face');
    expect(within(post(2)).getByRole('link', { name: 'Ana Face' })).toBeInTheDocument();
  });

  test('the fold’s bar names the stand-in too', async () => {
    const w = await world('mask', { folded: true });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(await within(rewound).findByRole('button', { name: 'Show post #1 by Nobody' })).toBeInTheDocument();
    expect(within(rewound).queryByRole('button', { name: /post #1 by Ana Face/u })).toBeNull();
    expect(rewound).not.toHaveTextContent('Ana Face');
  });

  test('its author still has Edit', async () => {
    const w = await world('mask');
    await open(w, w.ana);
    const rewound = await rewoundPost();
    await namedNobody(rewound);
    expect(within(rewound).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  test('“Return to present” names the author again', async () => {
    const w = await world('mask');
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await namedNobody(rewound);
    await userEvent.click(within(rewound).getByRole('button', { name: /^Clock, /u }));
    await userEvent.click(await within(lens()).findByRole('button', { name: 'Return to present' }));
    await waitFor(() => expect(post(1)).toHaveTextContent('The third words.'));
    namedAna(post(1));
  });

  test('the end of the rewind names the author again', async () => {
    const w = await world('mask');
    vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
    await open(w, w.eve);
    await namedNobody(await rewoundPost());
    await act(async () => { w.fake.clock.advance(31 * MINUTE); await vi.advanceTimersByTimeAsync(31 * MINUTE); });
    await waitFor(() => expect(post(1)).toHaveTextContent('The third words.'));
    namedAna(post(1));
  });
});

describe('a post under an author veil still in force', () => {
  test.each([['before the veil landed', true], ['after it landed', false]] as const)('names the stand-in, rewound to %s [holds]', async (_what, before) => {
    const w = await world('longmask', { before });
    await open(w, w.eve);
    await namedNobody(await rewoundPost());
    expect(post(2)).toHaveAccessibleName('Post 2 by Ana Face');
  });
});

describe('rewound to a moment when a totals veil was up, the veil ended since', () => {
  test('a reader who is neither the author nor the caster sees no totals', async () => {
    const w = await world('blind');
    await open(w, w.eve);
    const rewound = await rewoundPost();
    await waitFor(() => expect(fireTotals(rewound)).toHaveLength(0));
    expect(within(rewound).getByRole('button', { name: 'React' })).toBeInTheDocument();
    expect(await within(rewound).findByText(`Reaction totals are hidden on this post until ${w.ends}.`)).toBeInTheDocument();
  });

  test.each([['the author', 'ana'], ['the veil’s caster', 'cy']] as const)('%s sees them, while another reader does not', async (_what, who) => {
    const w = await world('blind');
    await open(w, w.eve);
    const hidden = await rewoundPost();
    await waitFor(() => expect(fireTotals(hidden)).toHaveLength(0));
    cleanup();
    await open(w, w[who]);
    const seen = await rewoundPost();
    await waitFor(() => expect(fireTotals(seen).length).toBeGreaterThan(0));
  });
});

describe('a post rewound to a moment before a totals veil still in force', () => {
  test('keeps the totals withheld as they are now [holds]', async () => {
    const w = await world('longblind', { before: true });
    await open(w, w.eve);
    const rewound = await rewoundPost();
    expect(fireTotals(rewound)).toHaveLength(0);
    cleanup();
    await open(w, w.ana);
    const seen = await rewoundPost();
    await waitFor(() => expect(fireTotals(seen).length).toBeGreaterThan(0));
  });
});
