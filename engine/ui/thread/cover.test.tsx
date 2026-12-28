/**
 * A post wearing a live play of a card that covers the row (`CardUi.coversRow`) has the card's `Cover` drawn over its whole row, inside the row's grid, until the reader opens it.
 * The cards here are the engine's own test cards, never an instance's.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lazy, useEffect } from 'react';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { CardUi, CoverProps, EffectProps } from '../cards/types.ts';
import { useThread } from './context.ts';
import { overInkZ, ROW_Z_BASE, rowZ, useCovered } from './cover.tsx';
import { rowOf } from '../cards/body.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('../cards/Landing.tsx', () => ({ Landing: () => null }));

const rules = (key: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'], ...(extra.stack ? { stack: extra.stack } : {}) }, t, e, now),
  ...extra,
});
const here = path.dirname(fileURLToPath(import.meta.url));
const instance: Instance = {
  ...testInstance,
  cards: [...testInstance.cards, rules('cover-card', { lasts: { unit: 'day', count: 1 }, stack: 3 }), rules('slow-load', { lasts: { unit: 'day', count: 1 } }), rules('slow-fx2', { lasts: { unit: 'day', count: 1 } }), rules('slow-fx', { lasts: { unit: 'day', count: 1 } }), rules('cover-b', { lasts: { unit: 'day', count: 1 } }), rules('bare', { lasts: { unit: 'day', count: 1 } }), rules('probe', { lasts: { unit: 'day', count: 1 } }), rules('folder', { lasts: { unit: 'day', count: 1 } }), rules('filler', { lasts: { unit: 'day', count: 1 } }), rules('releaser', { lasts: { unit: 'day', count: 1 } }), rules('slow', { lasts: { unit: 'day', count: 1 } }), rules('leaver-cover', { lasts: { unit: 'day', count: 1 } }), rules('leaver-fill', { lasts: { unit: 'day', count: 1 } })],
};

/* The cover says how many are shut and opens one; the effect says what it was given and shuts them all again. */
const Cover = ({ cover, plays }: CoverProps) => (
  <div data-testid="cover" data-shut={cover.shut} data-plays={plays.length} data-first={plays[0]?.id}>
    <button type="button" onClick={cover.open}>open the curtain</button>
  </div>
);
const CoverB = ({ cover }: CoverProps) => (
  <div data-testid="cover-b" data-shut={cover.shut}><button type="button" onClick={cover.open}>open b</button></div>
);
const Curtain = ({ cover, covered, children }: EffectProps) => (
  <div data-testid="fx-curtain" data-covered={String(covered)} data-cover={cover ? `${cover.shut}/${cover.total}` : 'none'}>
    <button type="button" onClick={cover?.encore}>encore</button>
    {children}
  </div>
);
const Probe = ({ covered, children }: EffectProps) => <div data-testid="fx-probe" data-covered={String(covered)}>{children}</div>;
const Fill = ({ covered, children }: EffectProps) => <div data-testid="fx-fill" data-covered={String(covered)} data-thread={useThread().thread}>{children}</div>;
const Fold = ({ children }: EffectProps) => <div data-testid="fx-folder">{children}</div>;
/* A cover that says whether the reader is released from its play, and releases them on a press. */
const Releaser = ({ plays, release, released }: CoverProps) => (
  <div data-testid="releaser" data-released={String(released?.has(plays[0]!.id))}>
    <button type="button" onClick={() => { void release?.(plays[0]!.id); }}>let me go</button>
  </div>
);
/* A Cover that says it is settling (`CoverProps.settling`) from mount until a press says it is done; opening the curtain while it is busy leaves it unmounted busy. */
const Busy = ({ cover, settling }: CoverProps) => {
  useEffect(() => { settling(true); }, [settling]);
  return (
    <div data-testid="busy">
      <button type="button" onClick={() => settling(false)}>I am done</button>
      <button type="button" onClick={cover.open}>open the busy curtain</button>
    </div>
  );
};
/* An Effect whose code has not loaded yet, landed by hand; once it has, it says it is busy until a press. */
let landFx: () => void = () => {};
const BusyFx = ({ settling, children }: EffectProps) => {
  useEffect(() => { settling(true); }, [settling]);
  return <div data-testid="busy-fx"><button type="button" onClick={() => settling(false)}>fx done</button>{children}</div>;
};
const SlowEffect = lazy(() => new Promise<{ default: typeof BusyFx }>((resolve) => { landFx = () => resolve({ default: BusyFx }); }));
let landFx2: () => void = () => {};
const BusyFx2 = ({ settling, children }: EffectProps) => {
  useEffect(() => { settling(true); }, [settling]);
  return <div data-testid="busy-fx2"><button type="button" onClick={() => settling(false)}>fx2 done</button>{children}</div>;
};
const SlowEffect2 = lazy(() => new Promise<{ default: typeof BusyFx2 }>((resolve) => { landFx2 = () => resolve({ default: BusyFx2 }); }));
const art = { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' };
/* A Cover whose code has not loaded yet: it loads the first time a post wears it, as a card's cover does, and the test says when it lands. */
let landSlow: () => void = () => {};
let landLoad: () => void = () => {};
const LoadingCover = lazy(() => new Promise<{ default: typeof Cover }>((resolve) => { landLoad = () => resolve({ default: Cover }); }));
const SlowCover = lazy(() => new Promise<{ default: typeof Cover }>((resolve) => { landSlow = () => resolve({ default: Cover }); }));
const cards: CardUi[] = [
  { key: 'cover-card', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'cover-card', Effect: Curtain, Cover, coversRow: true },
  { key: 'cover-b', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'b', Effect: Probe, Cover: CoverB, coversRow: true },
  { key: 'bare', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'bare', Effect: Probe, coversRow: true },
  { key: 'probe', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'probe', Effect: Probe },
  { key: 'folder', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'folder', Effect: Fold, foldsRow: true },
  { key: 'filler', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'filler', Effect: Fill, fillsRow: true },
  { key: 'releaser', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'releaser', Effect: Probe, Cover: Releaser, coversRow: true },
  { key: 'slow', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'slow', Effect: Probe, Cover: SlowCover, coversRow: true },
  { key: 'slow-load', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'slow-load', Effect: Probe, Cover: LoadingCover, coversRow: true },
  { key: 'slow-fx2', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'slow-fx2', Effect: SlowEffect2 },
  { key: 'slow-fx', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'slow-fx', Effect: SlowEffect },
  { key: 'busy', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'busy', Effect: Probe, Cover: Busy, coversRow: true },
  { key: 'leaver-cover', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'leaver-cover', Effect: Probe, Cover, coversRow: true, leavesRow: true },
  { key: 'leaver-fill', art, summary: 'x', lasts: () => 'Until it ends', effect: () => 'leaver-fill', Effect: Fill, fillsRow: true, leavesRow: true },
];

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread, act: first } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const ids = [first, fake.seed.post(thread, pipe, 'post 2'), fake.seed.post(thread, spritey, 'post 3')];
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, thread, ids };
}
const open = (w: { fake: ReturnType<typeof buildWorld>; thread: string }, rowOrder: readonly string[] = ['cover-b', 'cover-card', 'bare', 'filler']) =>
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards, instance, rowOrder });
const grid = (article: HTMLElement) => article.querySelector<HTMLElement>('.kb-act-grid')!;
const covers = (article: HTMLElement) => article.querySelectorAll<HTMLElement>('.kb-row-cover');
/* Every child of the grid but the cover's host. */
const under = (article: HTMLElement) => [...grid(article).children].filter((el) => !el.classList.contains('kb-row-cover'));

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('a Cover says when it has settled', () => {
  const area = (article: HTMLElement) => article.querySelector<HTMLElement>('[data-kb-content-area]')!;
  test('the post\'s content area is marked while the Cover says it is busy, and not once it says it is done', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'busy');
    open(w, ['busy']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(area(second)).toHaveAttribute('data-kb-settling'));
    expect(area(screen.getByRole('article', { name: /^Post 3 by Spritey$/u }))).not.toHaveAttribute('data-kb-settling');
    await userEvent.click(within(second).getByRole('button', { name: 'I am done' }));
    expect(area(second)).not.toHaveAttribute('data-kb-settling');
  });

  test('while a card\'s Cover chunk loads the content area is busy, and then the Cover\'s own answer holds', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'slow-load');
    open(w, ['slow-load']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(area(second)).toHaveAttribute('data-kb-settling');
    await act(async () => { landLoad(); });
    await waitFor(() => expect(within(second).getByTestId('cover')).toBeInTheDocument());
    await waitFor(() => expect(area(second)).not.toHaveAttribute('data-kb-settling'));
  });

  test('while a card\'s Effect chunk loads the content area is busy, until the Effect has landed and said it is done', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'slow-fx');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(area(second)).toHaveAttribute('data-kb-settling');
    await act(async () => { landFx(); });
    await within(second).findByTestId('busy-fx');
    expect(area(second)).toHaveAttribute('data-kb-settling');
    await userEvent.click(within(second).getByRole('button', { name: 'fx done' }));
    expect(area(second)).not.toHaveAttribute('data-kb-settling');
  });

  /* This test never went red in jsdom: jsdom flushes the loaded Effect's passive effects before a task can look, so the gap it guards cannot be seen here. The browser case under KB_DELAY_CHUNKS is what exercises it;
     the clearing rule itself is held red by cards/Loading.test.tsx. */
  test('the mark is never taken off between the Effect\'s fallback and the loaded Effect\'s first answer', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'slow-fx2');
    const seen: boolean[] = [];
    let on = false;
    let sampler: ReturnType<typeof setInterval> | undefined;
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(area(second)).toHaveAttribute('data-kb-settling');
    /* Looked at between every task: what a waiter sees, not what one flush of effects passes through. */
    sampler = setInterval(() => { if (on || area(second).hasAttribute('data-kb-settling')) { on = true; seen.push(area(second).hasAttribute('data-kb-settling')); } }, 0);
    /* Outside act: React flushes the loaded Effect's passive effects in a task of its own, as it does for a reader's page. */
    landFx2();
    await within(second).findByTestId('busy-fx2');
    await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(undefined))); });
    expect(area(second)).toHaveAttribute('data-kb-settling');
    clearInterval(sampler);
    expect(seen.length).toBeGreaterThan(3);
    expect(seen.includes(false), `the mark was off at some task between the fallback and the Effect's answer: ${seen.join('')}`).toBe(false);
    await userEvent.click(within(second).getByRole('button', { name: 'fx2 done' }));
    expect(area(second)).not.toHaveAttribute('data-kb-settling');
  });

  test('a Cover that is opened while it is busy takes its mark with it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'busy');
    open(w, ['busy']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(area(second)).toHaveAttribute('data-kb-settling'));
    await userEvent.click(within(second).getByRole('button', { name: 'open the busy curtain' }));
    expect(within(second).queryByTestId('busy')).toBeNull();
    expect(area(second)).not.toHaveAttribute('data-kb-settling');
  });
});

describe('a post that wears a card that covers the row', () => {
  test('while its Cover loads, the row stays hidden and inert under a plain cover, and the rest of the thread is drawn; once it lands it is the Cover', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'slow');
    open(w, ['slow']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(screen.getByRole('article', { name: /^Post 3 by Spritey$/u })).toBeInTheDocument();
    expect(covers(second)).toHaveLength(1);
    expect(covers(second)[0]!.querySelector(':scope > .kb-row-cover-wait')).not.toBeNull();
    expect(under(second).every((el) => el.hasAttribute('inert'))).toBe(true);
    await act(async () => { landSlow(); });
    await waitFor(() => expect(within(covers(second)[0]!).getByTestId('cover')).toHaveAttribute('data-shut', '1'));
    expect(covers(second)[0]!.querySelector('.kb-row-cover-wait')).toBeNull();
  });

  test('gives the Cover the reader\'s releases and a release of its own, which the page then shows at once', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'releaser');
    open(w, ['releaser']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const cover = within(second).getByTestId('releaser');
    expect(cover).toHaveAttribute('data-released', 'false');
    await userEvent.click(within(cover).getByRole('button', { name: 'let me go' }));
    await waitFor(() => expect(within(second).getByTestId('releaser')).toHaveAttribute('data-released', 'true'));
  });

  test('draws the card\'s Cover over the row, makes the row inert and tells another effect the post is covered', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'probe');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(covers(second)).toHaveLength(1);
    expect(grid(second).contains(covers(second)[0]!)).toBe(true);
    expect(within(covers(second)[0]!).getByTestId('cover')).toHaveAttribute('data-shut', '1');
    const rest = under(second);
    expect(rest.length).toBeGreaterThan(1);
    expect(rest.every((el) => el.hasAttribute('inert'))).toBe(true);
    expect(within(second).getByTestId('fx-probe')).toHaveAttribute('data-covered', 'true');
    expect(within(second).getByTestId('fx-curtain')).toHaveAttribute('data-cover', '1/1');
    /* A post with no such play is drawn as ever. */
    const third = screen.getByRole('article', { name: /^Post 3 by Spritey$/u });
    expect(covers(third)).toHaveLength(0);
    expect(under(third).some((el) => el.hasAttribute('inert'))).toBe(false);
  });

  test('opens on a press: the cover goes, the row is no longer inert and covered is false', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'probe');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(covers(second)).toHaveLength(0);
    expect(under(second).some((el) => el.hasAttribute('inert'))).toBe(false);
    expect(within(second).getByTestId('fx-probe')).toHaveAttribute('data-covered', 'false');
    expect(within(second).getByTestId('fx-curtain')).toHaveAttribute('data-cover', '0/1');
  });

  test('with two plays, the first open leaves one shut and Encore shuts both again', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-shut', '2');
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-plays', '2');
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-shut', '1');
    expect(within(second).getByTestId('fx-curtain')).toHaveAttribute('data-covered', 'true');
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(covers(second)).toHaveLength(0);
    await userEvent.click(within(second).getByRole('button', { name: 'encore' }));
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-shut', '2');
    expect(under(second).every((el) => el.hasAttribute('inert'))).toBe(true);
  });

  test('is never stuck when a play is ended: fewer plays than were opened leaves none shut, and a new play shuts one', async () => {
    const w = world();
    w.fake.seed.admin(w.me);
    const a = w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(covers(second)).toHaveLength(0);
    await act(async () => { expect((await w.fake.reverseCard(a)).ok).toBe(true); });
    await waitFor(() => expect(within(second).getByTestId('fx-curtain')).toHaveAttribute('data-cover', '0/1'));
    expect(covers(second)).toHaveLength(0);
    w.fake.seed.cards(w.me, { 'cover-card': 1 });
    await act(async () => { expect((await w.fake.playCard('cover-card', w.pipe, w.ids[1]!, {}, '')).ok).toBe(true); });
    await waitFor(() => expect(within(second).getByTestId('cover')).toHaveAttribute('data-shut', '1'));
  });

  test('a play ended while it is the only one shut takes the host away and lifts the inert', async () => {
    const w = world();
    w.fake.seed.admin(w.me);
    const a = w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(covers(second)).toHaveLength(1);
    await act(async () => { expect((await w.fake.reverseCard(a)).ok).toBe(true); });
    await waitFor(() => expect(covers(second)).toHaveLength(0));
    expect(under(second).some((el) => el.hasAttribute('inert'))).toBe(false);
  });

  test('inert is only what the cover marked: a cell already inert stays so, and a cell added while shut becomes inert', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const fresh = document.createElement('div');
    const already = document.createElement('div');
    already.setAttribute('inert', '');
    grid(second).append(fresh, already);
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(fresh.hasAttribute('inert')).toBe(true);
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(covers(second)).toHaveLength(0);
    expect(fresh.hasAttribute('inert')).toBe(false);
    expect(already.hasAttribute('inert')).toBe(true);
  });

  test('the slot of a cue whose mark the cover hides is not made inert, though the cells around it are: its ✕ takes presses (cards/Cue.tsx)', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const slot = document.createElement('div');
    slot.setAttribute('data-kb-cue-slot', '');
    const cell = document.createElement('div');
    grid(second).append(slot, cell);
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(cell.hasAttribute('inert')).toBe(true);
    expect(slot.hasAttribute('inert')).toBe(false);
  });

  test('a covering card with no Cover never makes the post inert', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'bare');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(covers(second)).toHaveLength(0);
    expect(under(second).some((el) => el.hasAttribute('inert'))).toBe(false);
  });

  test('a play landing after the reader opened two shuts only the new one, and the Cover is given it first', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const first = () => within(second).getByTestId('cover').getAttribute('data-first');
    const b = first();
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    const a = first();
    expect(a).not.toBe(b);
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(covers(second)).toHaveLength(0);
    w.fake.seed.cards(w.me, { 'cover-card': 1 });
    await act(async () => { expect((await w.fake.playCard('cover-card', w.pipe, w.ids[1]!, {}, '')).ok).toBe(true); });
    await waitFor(() => expect(within(second).getByTestId('cover')).toHaveAttribute('data-shut', '1'));
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-plays', '1');
    expect(within(second).getByTestId('cover').getAttribute('data-first')).not.toBe(a);
    expect(within(second).getByTestId('cover').getAttribute('data-first')).not.toBe(b);
  });

  test('two covering cards stacked draw the outermost card\'s Cover first by the instance\'s order, then the one under it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-b');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(within(covers(second)[0]!).getByTestId('cover-b')).toHaveAttribute('data-shut', '2');
    expect(within(covers(second)[0]!).queryByTestId('cover')).toBeNull();
    await userEvent.click(within(second).getByRole('button', { name: 'open b' }));
    expect(within(second).queryByTestId('cover-b')).toBeNull();
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-shut', '1');
    expect(within(second).getByTestId('cover')).toHaveAttribute('data-plays', '1');
  });

  test('with a fold too, the fold\'s bar is outside the grid and the cover inside it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const bar = second.querySelector<HTMLElement>('.kb-fold-bar')!;
    expect(bar).not.toBeNull();
    expect(grid(second).contains(bar)).toBe(false);
    expect(grid(second).contains(covers(second)[0]!)).toBe(true);
    expect(bar.hasAttribute('inert')).toBe(false);
  });
});

describe('the row\'s layers are in the instance\'s order (InstanceUi.rowOrder)', () => {
  const layer = (article: HTMLElement) => article.querySelector<HTMLElement>('.kb-row-layer');

  test('the cover shown first is the outermost by rank, not the latest played', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-b');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w, ['cover-b', 'cover-card']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(within(covers(second)[0]!).getByTestId('cover-b')).toBeInTheDocument();
    expect(within(covers(second)[0]!).queryByTestId('cover')).toBeNull();
    await userEvent.click(within(second).getByRole('button', { name: 'open b' }));
    expect(within(second).getByTestId('cover')).toBeInTheDocument();
  });

  test('ranked the other way, the latest played of them is still the one shown last', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-b');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w, ['cover-card', 'cover-b']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(within(covers(second)[0]!).getByTestId('cover')).toBeInTheDocument();
    expect(within(covers(second)[0]!).queryByTestId('cover-b')).toBeNull();
  });

  test('a card that fills the row is drawn in a layer in the row\'s grid and not around the words, and makes nothing inert', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(layer(second)).not.toBeNull());
    const fill = within(second).getByTestId('fx-fill');
    expect(layer(second)!.parentElement).toBe(grid(second));
    expect(layer(second)!.contains(fill)).toBe(true);
    expect(fill.querySelector('[data-kb-words-box]')).toBeNull();
    expect(second.querySelector('[data-kb-words-box]')!.closest('[data-testid="fx-fill"]')).toBeNull();
    expect(fill).toHaveAttribute('data-covered', 'false');
    expect([...grid(second).children].some((el) => el.hasAttribute('inert'))).toBe(false);
  });

  test('a shut cover ranked outside it keeps the fill covered until it is opened', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    open(w, ['cover-card', 'filler']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(within(second).getByTestId('fx-fill')).toHaveAttribute('data-covered', 'true'));
    expect(layer(second)).toHaveAttribute('data-kb-covered', 'true');
    expect(layer(second)).toHaveAttribute('inert');
    await userEvent.click(within(second).getByRole('button', { name: 'open the curtain' }));
    expect(within(second).getByTestId('fx-fill')).toHaveAttribute('data-covered', 'false');
    expect(layer(second)).not.toHaveAttribute('inert');
  });

  test('a cover ranked inside the fill does not cover it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    open(w, ['filler', 'cover-card']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(layer(second)).not.toBeNull());
    expect(within(second).getByTestId('fx-fill')).toHaveAttribute('data-covered', 'false');
    expect(layer(second)).not.toHaveAttribute('inert');
  });

  const z = (el: Element | null) => Number((el as HTMLElement).style.zIndex);
  test('the stacking follows rank: a fill ranked outside a cover is drawn over it, and one inside it under it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    const first = open(w, ['filler', 'cover-card']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(layer(second)).not.toBeNull());
    expect(z(layer(second))).toBeGreaterThan(z(covers(second)[0]!));
    first.unmount();
    open(w, ['cover-card', 'filler']);
    const again = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(layer(again)).not.toBeNull());
    expect(z(layer(again))).toBeLessThan(z(covers(again)[0]!));
  });

  /* An over-ink box (the ORIGIN box, spin/Origin.tsx) stands over the row's fill layers (issue #1275). jsdom cannot composite, so the contract the browser stacks by is asserted: the grid names the box's level
     (`--kb-over-z`), it is over every layer and under a shut cover, and the CSS that uses it takes the body out of its own stacking context (else the level is trapped inside the body, under the layers). */
  const overZ = (article: HTMLElement) => Number(grid(article).style.getPropertyValue('--kb-over-z'));
  test('with a fill layer up, the grid\'s over-ink level is above the layer; with a cover shut it is under the cover and over the layers ranked inside it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    const first = open(w, ['filler', 'cover-card']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(layer(second)).not.toBeNull());
    expect(overZ(second)).toBeGreaterThan(z(layer(second)));
    first.unmount();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    open(w, ['cover-card', 'filler']);
    const again = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(covers(again).length).toBe(1));
    expect(overZ(again), 'under the shut cover').toBeLessThan(z(covers(again)[0]!));
    expect(overZ(again), 'over the layer ranked inside the cover').toBeGreaterThan(z(layer(again)));
    /* The marks strip, and the cue inside it, stand at the level above it (fold.css), still under the shut cover. */
    expect(overZ(again) + 1, 'the marks strip is under the shut cover').toBeLessThan(z(covers(again)[0]!));
    expect(Math.min(z(layer(again)), overZ(again)), 'every level of the row is over what a card draws inside the body (an effect\'s element there keeps under ROW_Z_BASE)').toBeGreaterThanOrEqual(ROW_Z_BASE);
  });

  test('the CSS lifts the marks strip, and the cue in it, over the ORIGIN box, so a mark on its top edge stays pressable, and frees nothing without a layer', () => {
    const fold = fs.readFileSync(path.resolve(here, 'fold.css'), 'utf8').replace(/\s+/gu, ' ');
    expect(fold).toMatch(/\.kb-act-grid:has\(> \.kb-row-layer\) \.kb-marks \{[^}]*z-index: calc\(var\(--kb-over-z\) \+ 1\);/u);
    expect(fold).toMatch(/\.kb-act-grid:has\(> \.kb-row-layer\) > \.kb-act-meta\[data-kb-landed\] \{[^}]*z-index: calc\(var\(--kb-over-z\) \+ 1\);/u);
  });

  test('no effect element a card draws in the body stands at or over the row\'s lowest level, so a shut cover hides it (the grid is the context, the body is not)', () => {
    const root = path.resolve(here, '../../..');
    const dirs = ['engine/ui/cards', 'instances/divided-world/cards'];
    const files = dirs.flatMap((d) => (fs.readdirSync(path.join(root, d), { recursive: true }) as string[]).filter((f) => f.endsWith('.css')).map((f) => path.join(root, d, f)));
    expect(files.length).toBeGreaterThan(5);
    const worst = Math.max(...files.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/z-index:\s*(\d+)/gu)].map((m) => Number(m[1]))));
    expect(worst, 'the highest z-index an effect or card stylesheet sets (Whoops! cursor, 60)').toBeGreaterThanOrEqual(60);
    expect(worst).toBeLessThan(ROW_Z_BASE);
    expect(fs.readFileSync(path.resolve(here, 'thread.css'), 'utf8')).toMatch(/\.kb-act-grid \{\s*isolation: isolate;/u);
  });

  test('the level is defined from the order alone: over every layer with no cover, and between the layers around a cover', () => {
    expect(overInkZ(['a', 'b'], undefined)).toBeGreaterThan(rowZ(['a', 'b'], 'a'));
    expect(overInkZ(['a', 'b'], undefined)).toBeGreaterThan(rowZ(['a', 'b'], 'zzz'));
    expect(overInkZ(['a', 'b'], 'a') + 2).toBeLessThan(rowZ(['a', 'b'], 'a'));
    expect(overInkZ(['a', 'b'], 'a'), 'over the layer ranked inside the cover').toBeGreaterThan(rowZ(['a', 'b'], 'b'));
  });

  test('a row with no fill layer names no over-ink level', async () => {
    const w = world();
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(grid(second).style.getPropertyValue('--kb-over-z')).toBe('');
  });

  test('the CSS lifts the ORIGIN box by that level and frees the body of its stacking context only where a layer is up', () => {
    const fold = fs.readFileSync(path.resolve(here, 'fold.css'), 'utf8').replace(/\s+/gu, ' ');
    expect(fold).toMatch(/\.kb-act-grid:has\(> \.kb-row-layer\) > \.kb-act-main \{[^}]*isolation: auto;[^}]*z-index: auto;/u);
    expect(fold).toMatch(/\.kb-act-grid:has\(> \.kb-row-layer\) \.kb-origin\[data-kb-over-ink\] \{[^}]*z-index: var\(--kb-over-z\);/u);
  });

  test('a fill\'s play ending removes its layer', async () => {
    const w = world();
    w.fake.seed.admin(w.me);
    const a = w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(within(second).getByTestId('fx-fill')).toBeInTheDocument());
    await act(async () => { expect((await w.fake.reverseCard(a)).ok).toBe(true); });
    await waitFor(() => expect(layer(second)).toBeNull());
    expect(within(second).queryByTestId('fx-fill')).toBeNull();
  });

  test('a layer appearing does not remount the words', async () => {
    const w = world();
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const words = second.querySelector('[data-kb-words-box]')!;
    w.fake.seed.cards(w.me, { filler: 1 });
    await act(async () => { expect((await w.fake.playCard('filler', w.pipe, w.ids[1]!, {}, '')).ok).toBe(true); });
    await waitFor(() => expect(layer(second)).not.toBeNull());
    expect(second.querySelector('[data-kb-words-box]')).toBe(words);
    expect(words.isConnected).toBe(true);
  });

  test('the effect in a layer reads the contexts the post provides', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'filler');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await waitFor(() => expect(within(second).getByTestId('fx-fill')).toHaveAttribute('data-thread', w.thread));
  });
});

describe('a layer over the row says so (data-kb-row-layer), so the row\'s corners cut it', () => {
  const marked = (article: HTMLElement, sel: string) => article.querySelector<HTMLElement>(sel)!;

  test('the cover\'s host and a fill\'s layer carry the mark, and neither carries the leaves mark', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card');
    w.fake.seed.card(w.spritey, w.ids[2]!, 'filler');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const host = marked(second, '.kb-row-cover');
    expect(host).toHaveAttribute('data-kb-row-layer', '');
    expect(host).not.toHaveAttribute('data-kb-leaves');
    const third = await screen.findByRole('article', { name: /^Post 3 by Spritey$/u });
    await waitFor(() => expect(third.querySelector('.kb-row-layer')).not.toBeNull());
    expect(marked(third, '.kb-row-layer')).toHaveAttribute('data-kb-row-layer', '');
    expect(marked(third, '.kb-row-layer')).not.toHaveAttribute('data-kb-leaves');
  });

  test('a card that leavesRow has its host and its layer marked as leaving too', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'leaver-cover');
    w.fake.seed.card(w.spritey, w.ids[2]!, 'leaver-fill');
    open(w, ['leaver-cover', 'leaver-fill']);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(marked(second, '.kb-row-cover')).toHaveAttribute('data-kb-row-layer', '');
    expect(marked(second, '.kb-row-cover')).toHaveAttribute('data-kb-leaves', '');
    const third = await screen.findByRole('article', { name: /^Post 3 by Spritey$/u });
    await waitFor(() => expect(third.querySelector('.kb-row-layer')).not.toBeNull());
    expect(marked(third, '.kb-row-layer')).toHaveAttribute('data-kb-row-layer', '');
    expect(marked(third, '.kb-row-layer')).toHaveAttribute('data-kb-leaves', '');
  });
});

describe('the next shut cover, under the one the reader is at (#2396)', () => {
  const beneath = (article: HTMLElement) => article.querySelectorAll<HTMLElement>('.kb-act-grid > .kb-row-under');
  const stacked = async (over: Partial<CardUi> = {}, order = ['cover-b', 'cover-card', 'bare', 'filler']) => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card', { layer: 1 });
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-b', { layer: 1 });
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards: cards.map((c) => (c.key === 'cover-card' ? { ...c, ...over } : c)), instance, rowOrder: order });
    return { w, second: await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u }) };
  };

  test('is on the page, shut, inert and stacked under the outer one, and counts as it will once the outer one goes', async () => {
    const { second } = await stacked();
    expect(covers(second)).toHaveLength(1);
    expect(beneath(second)).toHaveLength(1);
    const under1 = beneath(second)[0]!;
    expect(within(under1).getByTestId('cover')).toHaveAttribute('data-shut', '1');
    expect(under1).toHaveAttribute('inert');
    expect(under1).toHaveAttribute('data-kb-row-layer', '');
    expect(Number(under1.style.zIndex)).toBeLessThan(Number(covers(second)[0]!.style.zIndex));
  });

  test('is the very element the reader is given when the outer one opens, and is then pressable', async () => {
    const { second } = await stacked();
    const was = beneath(second)[0]!, inside = within(was).getByTestId('cover');
    await userEvent.click(within(second).getByRole('button', { name: 'open b' }));
    expect(beneath(second)).toHaveLength(0);
    expect([...covers(second)]).toEqual([was]);
    expect(within(was).getByTestId('cover')).toBe(inside);
    expect(was).not.toHaveAttribute('inert');
    await userEvent.click(within(was).getByRole('button', { name: 'open the curtain' }));
    expect(covers(second)).toHaveLength(0);
  });

  test('is told it is covered, opens nothing and releases nothing while it is under, and the outer one is told it is not covered', async () => {
    let given: CoverProps | null = null;
    const told: boolean[] = [];
    const Asks = (p: CoverProps) => { given = p; told.push(useCovered()); return <div data-testid="asks" />; };
    const { second } = await stacked({ Cover: Asks });
    expect(told.at(-1)).toBe(true);
    act(() => { given!.cover.open(); given!.cover.encore(); });
    expect(covers(second)).toHaveLength(1);
    expect(beneath(second)).toHaveLength(1);
    expect(await given!.release!('x')).toMatchObject({ ok: false });
    await userEvent.click(within(second).getByRole('button', { name: 'open b' }));
    expect(told.at(-1)).toBe(false);
    act(() => { given!.cover.open(); });
    expect(covers(second)).toHaveLength(0);
  });

  test('a cover in play when another lands over it stops as it did when it left the page: a fresh one stands under, and what it had begun opens nothing later', async () => {
    const stopped = vi.fn();
    const Busy = (p: CoverProps) => { useEffect(() => () => stopped(), []); return <button data-testid="busy" onClick={p.cover.open}>open busy</button>; };
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card', { layer: 1 });
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards: cards.map((c) => (c.key === 'cover-card' ? { ...c, Cover: Busy } : c)), instance, rowOrder: ['cover-b', 'cover-card'] });
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const was = within(covers(second)[0]!).getByTestId('busy');
    w.fake.seed.cards(w.me, { 'cover-b': 1 });
    await act(async () => { expect((await w.fake.playCard('cover-b', w.pipe, w.ids[1]!, {}, '')).ok).toBe(true); });
    await waitFor(() => expect(beneath(second)).toHaveLength(1));
    expect(stopped, 'whatever it had going is stopped').toHaveBeenCalledTimes(1);
    const now = within(beneath(second)[0]!).getByTestId('busy');
    expect(now).not.toBe(was);
    await userEvent.click(within(second).getByRole('button', { name: 'open b' }));
    expect(within(covers(second)[0]!).getByTestId('busy'), 'and the fresh one is the one the reader is given').toBe(now);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  test('two plays of one card are the one Cover\'s to draw: none is mounted under it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card', { layer: 1 });
    w.fake.seed.card(w.spritey, w.ids[1]!, 'cover-card', { layer: 2 });
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(covers(second)).toHaveLength(1);
    expect(beneath(second)).toHaveLength(0);
  });

  test('a card with no Cover next in the order puts nothing under', async () => {
    const { second } = await stacked({ Cover: undefined as never });
    expect(covers(second)).toHaveLength(1);
    expect(beneath(second)).toHaveLength(0);
  });

  test('the row\'s own box is found from inside it, and an over-ink box stands under it', () => {
    const css = fs.readFileSync(path.join(here, 'fold.css'), 'utf8');
    expect(css).toMatch(/> \.kb-row-cover,\s*\[data-kb-post-row\] > \.kb-row-under \{/u);
    const row = document.createElement('div');
    row.setAttribute('data-kb-post-row', '');
    row.innerHTML = '<div class="kb-row-under"><i></i></div>';
    expect(rowOf(row.querySelector('i')!)).toBe(row);
  });

  test('with a fill layer up, the over-ink level is under the next cover too, which hides the box as the outer one does', async () => {
    const w = world();
    for (const card of ['cover-card', 'cover-b', 'filler']) w.fake.seed.card(w.spritey, w.ids[1]!, card, { layer: 1 });
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    expect(Number(grid(second).style.getPropertyValue('--kb-over-z'))).toBeLessThan(Number(beneath(second)[0]!.style.zIndex));
  });
});
