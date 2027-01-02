/**
 * The row's side of the pieces a rewind brought back (cards/brought.ts), beyond the acceptance tests (brought-pieces.acceptance.test.tsx): a post with no rewind has no element of theirs in its page,
 * a fold, cover or fill counts only when every play of it is from the picture, and of two fills the piece is the outermost's. The row is the three hooks, `FoldedRow` and `PostEffects` over a
 * store taken from the fake's own page, and the cards are the engine's own test cards.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useRef, useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPlays, hydrate } from '../cards/plays.ts';
import { PostEffects } from '../cards/Effects.tsx';
import { useReleaseEffect } from '../cards/release.ts';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { useRowCovering } from './cover.tsx';
import { useRowFilling } from './fill.tsx';
import { FoldBar } from './FoldBar.tsx';
import { FoldedRow, useRowFolding } from './fold.tsx';

vi.mock('../cards/Landing.tsx', () => ({ Landing: () => null }));

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
const rules = (key: string, extra: Partial<Rules> = {}): Rules => ({
  key, name: key, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0, stack: 3,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), lasts: { unit: 'minute', count: 10 }, ...extra,
});
const KEYS = ['bend', 'shade', 'paint', 'wash', 'clock'];
const instance = {
  ...testInstance,
  cards: [rules('bend'), rules('shade'), rules('paint'), rules('wash'), rules('clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } })],
};
const order = ['shade', 'paint', 'wash', 'bend', 'clock'];

let given: EffectProps['brought'];
const Clock = (p: EffectProps) => { given = p.brought; return <>{p.children}</>; };
const Wrap = ({ children }: EffectProps) => <>{children}</>;
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: Wrap, ...extra });
const cards: CardUi[] = [
  ui('bend', { foldsRow: true }), ui('shade', { coversRow: true, Cover: () => <span data-testid="cover-body" /> }),
  ui('paint', { fillsRow: true }), ui('wash', { fillsRow: true }), ui('clock', { Effect: Clock }),
];

beforeEach(() => {
  given = undefined;
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); });

/** The cards in `before` have worn off by the time of the rewind; those in `after` are played after it. */
async function draw(before: readonly string[], after: readonly string[] = [], { rewound = true } = {}) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(boFace, post, card, { message: '', ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() });
  wait(1);
  before.forEach(play);
  wait(3);
  fake.signInAs(ana);
  expect((await fake.edit(post, anaFace, 'The second words.')).ok).toBe(true);
  const point = (await fake.history(post)).at(-1)!;
  wait(12);
  if (rewound) {
    fake.signInAs(bo);
    expect((await fake.playCard('clock', boFace, post, { to: point.id }, '')).ok).toBe(true);
  }
  wait(1);
  after.forEach(play);
  fake.signInAs(cy);
  const doc = (await fake.threadPage(thread, {}, 20, KEYS))!;
  const act = doc.acts.find((a) => a.id === post)!;

  function Row() {
    const [plays] = useState(() => { const p = createPlays(); hydrate(p, doc.plays, doc.states, doc.releases, {}, {}, [], doc.counts, doc.rewinds); return p; });
    const article = useRef<HTMLElement>(null);
    const args = { plays, actId: post, eligible: true, now: fake.clock.now(), cards };
    const fold = useRowFolding({ ...args, article });
    const cover = useRowCovering({ ...args, act: null, grid: fold.grid, post, order, release: useReleaseEffect(plays) });
    const fill = useRowFilling({ ...args, order, covering: cover });
    return (
      <article ref={article} aria-label="The post">
        <FoldedRow fold={fold} cover={cover} fill={fill} id="row" bar={{ person: undefined, name: 'Ana Face', spoken: 'Ana Face', seq: 1, marks: null }}>
          <PostEffects plays={plays} post={act} place="thread" nameOf={() => 'Ana Face'} bodyOf={() => 'The second words.'}>The third words.</PostEffects>
        </FoldedRow>
      </article>
    );
  }
  renderIn(fake, <Row />, { instance, cards });
  return screen.findByRole('article', { name: 'The post' });
}

const kinds = () => (given ?? []).map((p) => p.kind);
const added = (post: HTMLElement) => post.querySelectorAll('.kb-brought-over, .kb-brought-line').length;
/** The row has drawn each of these: its fold bar, a cover's host and so many fill layers. */
const rowDrawn = (post: HTMLElement, layers: number) => waitFor(() => {
  expect(post.querySelector('.kb-fold-bar')).not.toBeNull();
  expect(post.querySelector('.kb-row-cover')).not.toBeNull();
  expect(post.querySelectorAll('.kb-row-layer')).toHaveLength(layers);
});

describe('the pieces a row holds', () => {
  test('a fold bar that is told of no rewind has neither element', () => {
    const { container } = render(<FoldBar person={undefined} name="Ana Face" spoken="Ana Face" seq={1} open={false} toggle={() => {}} marks={null} controls="row" />);
    expect(added(container)).toBe(0);
  });

  test('a post that never had a rewind has no `over` and no `line` in its page', async () => {
    const post = await draw([], ['bend', 'shade', 'paint'], { rewound: false });
    await rowDrawn(post, 1);
    expect(added(post)).toBe(0);
    expect(given).toBeUndefined();
  });

  test('under a rewind each piece the card is handed is an element of the row, told apart by class', async () => {
    const post = await draw(['bend', 'shade']);
    await waitFor(() => expect(kinds()).toEqual(['bar', 'cover']));
    const [bar, cover] = given!;
    expect(post.querySelector('.kb-fold-bar .kb-brought-over')).toBe(bar!.over);
    expect(post.querySelector('.kb-fold-bar .kb-fold-seq + .kb-brought-line')).toBe(bar!.line);
    expect(post.querySelector('.kb-row-cover > .kb-brought-over')).toBe(cover!.over);
  });

  test('a fold, a cover and a fill with a play from after the rewind among their plays are no piece', async () => {
    const post = await draw(['bend', 'shade', 'paint'], ['bend', 'shade', 'paint']);
    await rowDrawn(post, 1);
    await waitFor(() => expect(given).toBeDefined());
    expect(given).toEqual([]);
    expect(added(post)).toBe(0);
  });

  test('of two fills the piece is the outermost by the instance’s order', async () => {
    const post = await draw(['wash', 'paint']);
    await waitFor(() => expect(post.querySelectorAll('.kb-row-layer > .kb-brought-over')).toHaveLength(2));
    await waitFor(() => expect(kinds()).toEqual(['fill']));
    expect(given![0]!.over.closest('.kb-row-layer')!.getAttribute('data-kb-card')).toBe('paint');
  });
});
