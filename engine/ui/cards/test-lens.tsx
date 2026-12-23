/**
 * What the three pieces of the Lens's tests share (Lens.panel, Lens.visits and Lens.rows, each a `.test.tsx` beside this file): the test cards, the instance, the
 * world and the ways into a Lens. It holds no test.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { viewProblems } from './lens-words.ts';
import type { Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { createPlays } from './plays.ts';
import { PostMarks } from './Marks.tsx';
import { createTallies } from '../thread/tallies.ts';
import { createMine, REACTION_GRACE_MS } from '../reactions/mine.ts';
import { LensProvider } from './Lens.tsx';
import type { CardUi, EffectProps } from './types.ts';
import { LoadedThread } from '../loaded.tsx';

/* These tests close a Lens and open another in the same step and look at the one page that results, as under Off: at full motion the closed one stays, inert, until its exit ends (glass/layer.test.tsx). */
export function lensHooks() {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    localStorage.clear();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
  });
  afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
}

/** A phone (40em or less) is also a sheet's width; a tablet (up to 64em) is a sheet's width with a desktop's marks. */
export function width(phone: boolean, tablet = false) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: (phone && q.includes('max-width: 40em')) || ((phone || tablet) && q.includes('max-width: 64em')), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }) as unknown as MediaQueryList);
}

/* Six kinds, so a post can carry more marks than a strip draws; k1 stacks (three layers), the rest do not. */
export const KEYS = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'] as const;
export const instance = {
  ...testInstance,
  cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}`, ...(key === 'k1' ? { stack: 3 } : {}) })),
};
export const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
export const cardUi = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing. And more.', summary: 'Does a thing.', art, ...extra });

export const run = vi.fn();
/** An effect that says everything a view can: its State lines, a report, an Act control and a note for its first play. */
export function Said({ plays, show, children }: EffectProps) {
  const first = plays[0]!.id;
  useEffect(() => {
    show({
      progress: 0.5, state: '3 layers · top: yellow', ends: 'Ends when you scrub it off.', yours: false, report: 'The last save did not get through.',
      controls: [{ kind: 'press', label: 'Wash it', run }], notes: { [first]: 'Layer 1 of 3, on top' },
    });
  }, [first, show]);
  return <>{children}</>;
}
export const cards: CardUi[] = KEYS.map((k) => cardUi(k, k === 'k1' ? { Effect: Said } : {}));

export function world(settings?: Parameters<typeof buildWorld>[0]) {
  const fake = buildWorld(settings, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const third = fake.seed.account('third');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const gloomba = fake.seed.character(third, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const third_ = fake.seed.post(thread, spritey, 'post 3');
  fake.signInAs(me);
  const play = (kind: string, by: Id = spritey, on: Id = second, layer?: number) => {
    fake.clock.advance(60_000);
    return fake.seed.card(by, on, kind, { message: `${kind} by ${by}`, ...(layer ? { layer } : {}) });
  };
  /** A play whose time ran out an hour ago: ended, so a kind of only these starts with Who folded. */
  const ended = (kind: string, by: Id = spritey, on: Id = second) => {
    fake.clock.advance(60_000);
    return fake.seed.card(by, on, kind, { message: `${kind} by ${by}`, ends: new Date(fake.clock.now() - 3_600_000).toISOString() });
  };
  return { fake, me, other, thirdAccount: third, pipe, spritey, gloomba, thread, second, third: third_, play, ended };
}
export type World = ReturnType<typeof world>;
export const open = (w: { fake: Fake; thread: Id }, ui: readonly CardUi[] = cards) =>
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: ui });
export const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
export const markOf = async (seq: number, card: string) => within(await article(seq)).findByRole('button', { name: new RegExp(`^${card}, \\d plays?`, 'u') });
export const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
/* The Lens keeps its resolved view to itself (no hook or seam reaches it), so viewProblems runs on a view built from everything the dialog renders: heading, way out, and each row's notes. */
export const lensProblems = (dialog: HTMLElement) => {
  const notes = Object.fromEntries([...dialog.querySelectorAll<HTMLElement>('[data-kb-play]')].map((row) => [row.dataset.kbPlay!, [...row.querySelectorAll('.kb-lens-note')].map((n) => n.textContent ?? '').join(' ')]));
  return viewProblems({ progress: null, state: dialog.querySelector('.kb-lens-line')!.textContent!, ends: dialog.querySelector('.kb-lens-ends')?.textContent ?? 'never', yours: false, controls: [], notes }, { holds: false, covers: false });
};
export const tab = (name: string) => within(lens()).getByRole('tab', { name });
export const whoButton = () => within(lens()).getByRole('button', { name: /^\d+ plays? · / });
/** Opens Who where it starts folded (a kind whose plays have all ended), asserting that it did start folded: a fold over a live play must not pass for the start. */
export const openWho = async () => {
  expect(whoButton()).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(whoButton());
  expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
};
/** Asserts Who started open by itself (a kind with a play up now), pressing nothing. */
export const whoStartsOpen = () => expect(whoButton()).toHaveAttribute('aria-expanded', 'true');
/** Unfolds an ended play's compact row (an ended play is one button until it is pressed). Who starts folded where every play of the kind has ended (`live` false, and it is opened here), and starts open where a play is up now (`live` true, and also where Who is already open from an earlier unfold). */
export const unfold = async (id: Id, live = false) => { if (live) whoStartsOpen(); else await openWho(); await userEvent.click(lens().querySelector<HTMLElement>(`[data-kb-play="${id}"] button.kb-lens-compact`)!); };
/** Reads the kind's older plays, page after page, until the Lens has every one (the page holds a kind's plays in force and its newest and most-drawn). */
export const pageAll = async () => {
  const button = () => within(lens()).queryByRole('button', { name: /^(Show older plays|Couldn\u2019t load older plays)/u });
  for (let more = button(); more !== null; more = button()) {
    await userEvent.click(more);
    await waitFor(() => expect(button()?.getAttribute('aria-busy') ?? null).toBeNull());
  }
};
/* A tile's children as the stack it holds: each element by its first class, and any text beside them as 'text'. */
export const stackOf = (tile: HTMLElement) =>
  [...tile.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? 'text' : (n as Element).classList[0]));
export const rows = () => [...lens().querySelectorAll<HTMLElement>('[data-kb-play]')].map((r) => r.getAttribute('data-kb-play')!);
/**
 * A post's Lens off the thread page, where Go to post leads somewhere (a spun thread's ORIGIN box, the board index): the strip with a `to`, over a store of
 * one Card 2 play in force. On the thread page the Lens is drawn with `to={null}` (the reader is on the post's page), so Go to post is read here.
 */
export const offPage = (to: string | null) => {
  const w = world();
  const plays = createPlays();
  const payload = { card: 'k2', message: 'off the page' };
  plays.add([{ character: w.spritey, thread: w.thread, targetActId: w.second, seq: null, createdAt: '2026-10-01T00:00:00Z', editedAt: null, shownEditedAt: null, id: 'off-page', kind: 'card', payload, currentPayload: payload }]);
  plays.setBilling(w.second, ['off-page']);
  renderIn(w.fake, <LensProvider><PostMarks post={w.second} plays={plays} to={to} nameOf={() => 'Spritey'} faceOf={() => null} tallies={createTallies()} mine={createMine()} compare={false} onSpin={() => {}} /></LensProvider>, { path: '/', instance, cards });
  return w;
};
export const offPageLens = async (to: string | null = `/t/elsewhere?page=1#post-2`) => {
  offPage(to);
  await userEvent.click(await screen.findByRole('button', { name: /^Card 2, 1 play/u }));
};

/** Presses Tea in an open picker and lets the grace a pressed reaction waits out before it is sent pass on fake timers, so a test that asks what was sent does not sit through it. */
export const pressTea = async (picker: HTMLElement) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
  try {
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(within(picker).getByRole('button', { name: 'Tea, Calm' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(REACTION_GRACE_MS); });
  } finally {
    vi.useRealTimers();
  }
};
