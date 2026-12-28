/**
 * Acceptance, Task 3: full-screen cards come back in a rewind (docs/plans/2026-12-23-rewind-tape-plan.md). `hold` and `grip` are test takeovers that keep the
 * last props they were handed; `clock` is the rewind.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

const MINUTE = 60_000;
const DAY = 24 * 60;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
type Panel = (at: { readonly over: HTMLElement; readonly line: HTMLElement | null } | null) => void;
interface Piece { readonly kind: string; readonly over: HTMLElement; readonly line: HTMLElement | null; readonly shut: boolean }
const panelOf = (p: EffectProps) => (p as unknown as { readonly panel?: Panel }).panel;
const broughtOf = (p: EffectProps) => (p as unknown as { readonly brought?: readonly Piece[] }).brought;

const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), lasts: { unit: 'minute', count: 10 }, ...extra,
});
const KEYS = ['hold', 'grip', 'chips', 'mask', 'clock'];
const instance = {
  ...testInstance,
  cards: [
    rules('hold', 'Hold', { validateState: (s) => ({ ok: true, value: s }) }), rules('grip', 'Grip'), rules('chips', 'Chips'), rules('mask', 'Mask'),
    rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
};

let latest: Record<string, EffectProps> = {};
let drawn: { key: string; moment: boolean; still: boolean }[] = [];
let brought: readonly Piece[] | undefined;
/* Whether a takeover draws the post's marks. */
let marked = false;
const Takeover = (key: string) => function Effect(p: EffectProps) {
  latest[key] = p;
  drawn.push({ key, moment: p.moment !== null, still: p.still });
  return <div data-kb-wrap={key} data-moment={p.moment === null ? 'live' : String(p.moment.at)}>{marked ? p.marks : null}{p.children}</div>;
};
const Wrap = (key: string) => function Effect(p: EffectProps) {
  latest[key] = p;
  if (key === 'clock' && p.moment === null) brought = broughtOf(p);
  return <div data-kb-wrap={key} data-moment={p.moment === null ? 'live' : String(p.moment.at)}>{p.children}</div>;
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, Effect: CardUi['Effect'], extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect, ...extra });
const cards: CardUi[] = [
  ui('hold', Takeover('hold'), { takeover: true }), ui('grip', Takeover('grip'), { takeover: true }), ui('chips', Wrap('chips')), ui('mask', Wrap('mask')),
  ui('clock', Wrap('clock')),
];

beforeEach(() => {
  latest = {}; drawn = []; brought = undefined; marked = false;
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/**
 * Ana's post. The cards in `before` are played by Dee before the point, up for `upFor` minutes (ten: worn off by the time Bo rewinds); those in `between`
 * between the point and the rewind; those in `after` after it. With `rewound` false there is no rewind.
 */
async function world(before: readonly string[], { after = [] as string[], between = [] as string[], upFor = 10, rewound = true } = {}) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const dee = fake.seed.account('dee');
  const boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const deeFace = fake.seed.character(dee, 'Dee Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(deeFace, post, card, { message: '', ends: new Date(fake.clock.now() + upFor * MINUTE).toISOString() });
  const edit = async (words: string) => { fake.signInAs(ana); expect((await fake.edit(post, anaFace, words)).ok).toBe(true); return (await fake.history(post)).at(-1)!; };
  wait(1);
  const old = Object.fromEntries(before.map((c) => [c, play(c)]));
  wait(3);
  const point = await edit('The second words.');
  wait(1);
  await edit('The third words.');
  between.forEach(play);
  wait(12);
  const rewind = async () => {
    fake.signInAs(bo);
    const played = await fake.playCard('clock', boFace, post, { to: point.id }, '');
    if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
    return played.value.id;
  };
  const clock = rewound ? await rewind() : '';
  wait(1);
  after.forEach(play);
  return { fake, thread, post, ana, bo, cy, dee, boss, anaFace, old, clock, rewind, point: Date.parse(point.createdAt) };
}
type World = Awaited<ReturnType<typeof world>>;

async function open(w: World, account: string = w.cy) {
  w.fake.signInAs(account);
  const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
  return screen.findByRole('article', { name: /^Post 1 /u });
}
const boxes = (el: HTMLElement, key: string) => [...el.querySelectorAll<HTMLElement>(`[data-kb-wrap="${key}"]`)];
/** Waits for this takeover to be drawn once, from the rewind's picture. */
const pictured = (post: HTMLElement, key: string) => waitFor(() => {
  expect(boxes(post, key), `the ${key} drawn under the rewind`).toHaveLength(1);
  expect(latest[key]!.moment, `the ${key} is drawn from the picture`).not.toBeNull();
});
const released = (key: string) => [...latest[key]!.released];
const release = async (key: string, play: string) => {
  let answer!: Awaited<ReturnType<EffectProps['release']>>;
  await act(async () => { answer = await latest[key]!.release(play); });
  return answer;
};
const present = async (post: HTMLElement) => {
  await userEvent.click(within(post).getByRole('button', { name: /^Clock, /u }));
  await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'Return to present' }));
};

describe('a takeover in a rewind’s picture', () => {
  test('is drawn once from the picture, at the picture’s time, outside every other effect, worn off since or still up', async () => {
    for (const upFor of [10, DAY]) {
      const w = await world(['hold', 'chips'], { after: ['mask'], upFor });
      const post = await open(w);
      await pictured(post, 'hold');
      expect(latest.hold!.moment!.at).toBe(w.point);
      expect(latest.hold!.moment!.at).toBe(latest.chips!.moment!.at);
      const outer = boxes(post, 'hold')[0]!;
      await waitFor(() => expect(boxes(post, 'mask')).toHaveLength(1));
      for (const inside of ['chips', 'mask', 'clock']) expect(outer.contains(boxes(post, inside)[0]!), `${inside} inside the takeover`).toBe(true);
      cleanup();
      latest = {};
    }
  });

  test('[holds] one played between the point and the rewind is not drawn', async () => {
    const w = await world(['chips'], { between: ['hold'], upFor: DAY });
    const post = await open(w);
    await waitFor(() => expect(boxes(post, 'chips')).toHaveLength(1));
    expect(boxes(post, 'hold')).toHaveLength(0);
  });

  test('is told who the reader is, as on a live post, and is given the post’s marks', async () => {
    const readers = [['cy', false, false], ['ana', true, false], ['dee', false, true], ['bo', false, false]] as const;
    marked = true;
    for (const [name, author, caster] of readers) {
      const w = await world(['hold']);
      const post = await open(w, w[name]);
      await pictured(post, 'hold');
      expect(latest.hold!.reader, name).toEqual({ author, caster });
      expect(within(boxes(post, 'hold')[0]!).getByRole('button', { name: /^Clock, /u })).toBeInTheDocument();
      cleanup();
      latest = {};
    }
  });

  test('its save refuses, as in any moment', async () => {
    const w = await world(['hold']);
    const saved = vi.spyOn(w.fake, 'saveEffect');
    const post = await open(w, w.ana);
    await pictured(post, 'hold');
    let answer!: Awaited<ReturnType<EffectProps['save']>>;
    await act(async () => { answer = await latest.hold!.save(w.old.hold!, { done: true }); });
    expect(answer.ok).toBe(false);
    expect(saved).not.toHaveBeenCalled();
  });

  test('a release is kept by the page until every takeover is released, and only then is the rewind’s play released', async () => {
    const w = await world(['hold', 'grip']);
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    const post = await open(w);
    await pictured(post, 'hold');
    await pictured(post, 'grip');
    expect((await release('hold', w.old.hold!)).ok).toBe(true);
    await waitFor(() => expect(released('hold')).toContain(w.old.hold));
    expect(asked).not.toHaveBeenCalled();
    expect((await release('grip', w.old.grip!)).ok).toBe(true);
    await waitFor(() => expect(released('grip')).toContain(w.old.grip));
    expect(released('hold')).toContain(w.old.hold);
    expect(asked.mock.calls).toEqual([[w.clock]]);
  });

  test('where the release of the rewind’s play is refused, the answer is the refusal and the takeover is not released', async () => {
    const w = await world(['hold']);
    const asked = vi.spyOn(w.fake, 'releaseEffect').mockResolvedValueOnce({ ok: false, error: 'not today' });
    const post = await open(w);
    await pictured(post, 'hold');
    expect(await release('hold', w.old.hold!)).toEqual({ ok: false, error: 'not today' });
    expect(released('hold')).toEqual([]);
    expect(asked.mock.calls).toEqual([[w.clock]]);
  });

  test('a page opened after the rewind’s play was released holds none of the picture’s takeovers', async () => {
    const w = await world(['hold', 'grip']);
    w.fake.signInAs(w.cy);
    expect((await w.fake.releaseEffect(w.clock)).ok).toBe(true);
    const post = await open(w);
    await pictured(post, 'hold');
    await pictured(post, 'grip');
    await waitFor(() => expect(released('hold')).toContain(w.old.hold));
    expect(released('grip')).toContain(w.old.grip);
  });

  test('with the present shown it is the live post’s takeover again, with its own releases', async () => {
    const w = await world(['hold', 'grip'], { upFor: DAY });
    w.fake.signInAs(w.cy);
    expect((await w.fake.releaseEffect(w.old.grip!)).ok).toBe(true);
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    const post = await open(w);
    await pictured(post, 'hold');
    await pictured(post, 'grip');
    expect(released('grip')).toEqual([]);
    await present(post);
    await waitFor(() => expect(latest.hold!.moment).toBeNull());
    await waitFor(() => expect(released('grip')).toContain(w.old.grip));
    expect(released('hold')).toEqual([]);
    expect((await release('hold', w.old.hold!)).ok).toBe(true);
    expect(asked.mock.calls).toEqual([[w.old.hold]]);
  });

  test('once the rewind has ended it is the live post’s takeover again', async () => {
    const w = await world(['hold'], { upFor: DAY });
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    const post = await open(w, w.boss);
    await pictured(post, 'hold');
    await act(async () => { w.fake.signInAs(w.boss); expect((await w.fake.reverseCard(w.clock)).ok).toBe(true); });
    await waitFor(() => expect(latest.hold!.moment).toBeNull());
    expect((await release('hold', w.old.hold!)).ok).toBe(true);
    expect(asked.mock.calls).toEqual([[w.old.hold]]);
  });

  test('a new rewind holds the reader again', async () => {
    const w = await world(['hold']);
    w.fake.signInAs(w.cy);
    expect((await w.fake.releaseEffect(w.clock)).ok).toBe(true);
    w.fake.signInAs(w.bo);
    w.fake.seed.cardEnd(w.clock);
    await w.rewind();
    const post = await open(w);
    await pictured(post, 'hold');
    expect(released('hold')).toEqual([]);
  });

  test('where it says its panel is, the rewind brought back a view with those elements, until it says it has none; one played since is told of no panel', async () => {
    const w = await world(['grip'], { after: ['hold'], upFor: DAY });
    const post = await open(w);
    await pictured(post, 'grip');
    await waitFor(() => expect(boxes(post, 'hold')).toHaveLength(1));
    expect(panelOf(latest.hold!)).toBeUndefined();
    const panel = panelOf(latest.grip!);
    expect(panel, 'the takeover from the picture is told where to say its panel').toBeDefined();
    const over = document.createElement('div');
    const line = document.createElement('div');
    const view = () => (brought ?? []).find((p) => p.kind === 'view');
    expect(view()).toBeUndefined();
    act(() => panel!({ over, line }));
    await waitFor(() => expect(view()).toBeDefined());
    expect(view()!.over).toBe(over);
    expect(view()!.line).toBe(line);
    expect(view()!.shut).toBe(true);
    act(() => panelOf(latest.grip!)!(null));
    await waitFor(() => expect(view()).toBeUndefined());
  });

  test('[holds] is not drawn in “As it landed”, which names it, nor on a History version', async () => {
    const w = await world(['hold', 'chips'], { upFor: DAY, rewound: false });
    const post = await open(w);
    await waitFor(() => expect(boxes(post, 'chips')).toHaveLength(1));
    await userEvent.click(within(post).getByRole('button', { name: /^Chips, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(latest.chips!.moment).not.toBeNull());
    expect(await screen.findByText(/^Also on the post then: .*\bHold\b/u)).toBeInTheDocument();
    expect(drawn.filter((d) => d.moment)).toEqual([]);
    cleanup();

    drawn = [];
    const again = await open(await world(['hold'], { upFor: DAY, rewound: false }));
    await waitFor(() => expect(boxes(again, 'hold')).toHaveLength(1));
    await userEvent.click(within(again).getByRole('button', { name: 'History' }));
    await screen.findByText('The first words.');
    expect(drawn.filter((d) => d.still || d.moment)).toEqual([]);
  });
});
