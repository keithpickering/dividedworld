/**
 * One row, for any place that draws a post (`usePostRow`, thread/row.tsx): the fold, the covers and the fills held together as the thread's post holds them, so the ORIGIN box,
 * the front door and a moment can draw the same row with the same effects. These tests drive the hook over a `Plays` store in a harness row and say that it gives what the three hooks
 * give alone, that the row's element is marked `data-kb-post-row` under either class, and that `rowOf` and `areaOfRow` (cards/body.ts) find the row and its content area from what is inside it.
 * The cards here are the engine's own test cards, never an instance's.
 */
import { act as inAct, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState, type ReactNode } from 'react';
import { vi } from 'vitest';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { areaOfRow, rowOf } from '../cards/body.ts';
import { createPlays, type Plays } from '../cards/plays.ts';
import type { Act, PlayMoment } from '../data/api.ts';
import { useLensStore, type LensStore } from '../cards/Lens.tsx';
import { LoadedThread } from '../loaded.tsx';
import { useReleaseEffect } from '../cards/release.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { useRowCovering } from './cover.tsx';
import { useRowFilling } from './fill.tsx';
import { FoldBar } from './FoldBar.tsx';
import { FoldedRow, useRowFolding } from './fold.tsx';
import { usePostRow } from './row.tsx';
import type { CoverProps } from '../cards/types.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx, cards/moment-landing.test.tsx). Here none joins, so a play a moment lands is drawn at once: this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('../cards/Landing.tsx', () => ({ Landing: () => null }));

const rules = (key: string): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now), lasts: { unit: 'day', count: 1 },
});
const instance: Instance = { ...testInstance, cards: [...testInstance.cards, rules('folder'), rules('curtain'), rules('inker')] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, extra: Partial<CardUi>): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: ({ children }: EffectProps) => <>{children}</>, ...extra });
const cards: CardUi[] = [
  ui('folder', { foldsRow: true }),
  ui('curtain', { coversRow: true, Cover: () => <span data-testid="cover-body" /> }),
  ui('inker', { fillsRow: true }),
];
const order = ['curtain', 'inker', 'folder'];

const T0 = Date.UTC(2026, 10, 3, 12, 0);
const NOW = T0 + 60_000;
const card = (id: string, key: string): Act => ({
  id, character: 'c-caster', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: new Date(T0).toISOString(),
  payload: { card: key, message: '', config: {}, layer: 1 }, currentPayload: { card: key, message: '', config: {}, layer: 1 }, editedAt: null, shownEditedAt: null,
});
const stocked = (...keys: string[]): Plays => { const plays = createPlays(); plays.add(keys.map((k) => card(`play-${k}`, k))); return plays; };

const wrap = (children: React.ReactNode) => {
  const kayfa = { api: buildWorld({}, instance), instance, ui: { cards, glass: {} }, settings: {} } as unknown as Kayfa;
  return <KayfaProvider value={kayfa}>{children}</KayfaProvider>;
};

/* What a row's three states say, in words a test can compare. */
const said = (fold: { folding: boolean; rowFold: { open: boolean } | null }, cover: { covering: boolean; shut: number; rowCover: { total: number } | null; shutCards: readonly string[]; overZ: number; host: unknown }, fill: { layers: unknown; overZ: number }) =>
  JSON.stringify({ folding: fold.folding, open: fold.rowFold?.open ?? null, covering: cover.covering, shut: cover.shut, total: cover.rowCover?.total ?? null, shutCards: cover.shutCards, overZ: cover.overZ, host: cover.host !== null, layers: fill.layers !== null, fillZ: fill.overZ });

function Alone({ plays, on }: { readonly plays: Plays; readonly on: (s: string) => void }) {
  const article = useRef<HTMLElement>(null);
  const args = { plays, actId: 'p1', eligible: true, now: NOW, cards };
  const fold = useRowFolding({ ...args, article });
  const cover = useRowCovering({ ...args, act: null, grid: fold.grid, post: 'p1', order, release: useReleaseEffect(plays) });
  const fill = useRowFilling({ ...args, order, covering: cover });
  on(said(fold, cover, fill));
  return <article ref={article} />;
}

function Together({ plays, on, className }: { readonly plays: Plays; readonly on: (s: string) => void; readonly className?: string }) {
  const article = useRef<HTMLElement>(null);
  const { fold, cover, fill } = usePostRow({ plays, actId: 'p1', act: null, eligible: true, now: NOW, cards, order, article });
  on(said(fold, cover, fill));
  return (
    <article ref={article}>
      <FoldedRow fold={fold} cover={cover} fill={fill} id="row" bar={{ person: undefined, name: 'Someone', spoken: 'someone', seq: 1, marks: null }} {...(className ? { className } : {})}>
        <div data-testid="words" />
      </FoldedRow>
    </article>
  );
}

const both = (keys: string[]) => {
  let alone = '';
  let together = '';
  const plays = stocked(...keys);
  render(wrap(<><Alone plays={plays} on={(s) => { alone = s; }} /><Together plays={plays} on={(s) => { together = s; }} /></>));
  return { alone, together };
};

describe('usePostRow', () => {
  afterEach(cleanup);

  test.each([['a fold', ['folder']], ['a cover', ['curtain']], ['a fill', ['inker']], ['all three', ['folder', 'curtain', 'inker']], ['none', []]] as const)('gives what the three hooks give alone, for %s', (_name, keys) => {
    const { alone, together } = both([...keys]);
    expect(together).toBe(alone);
    const got = JSON.parse(together) as { folding: boolean; covering: boolean; layers: boolean };
    expect(got.folding).toBe(keys.includes('folder' as never));
    expect(got.covering).toBe(keys.includes('curtain' as never));
    expect(got.layers).toBe(keys.includes('inker' as never));
  });

  test('the row element carries data-kb-post-row under either class', () => {
    const plays = createPlays();
    const { rerender } = render(wrap(<Together plays={plays} on={() => {}} />));
    expect(screen.getByTestId('words').parentElement).toHaveAttribute('data-kb-post-row', '');
    expect(screen.getByTestId('words').parentElement).toHaveClass('kb-act-grid');
    rerender(wrap(<Together plays={plays} on={() => {}} className="kb-origin-row" />));
    expect(screen.getByTestId('words').parentElement).toHaveAttribute('data-kb-post-row', '');
    expect(screen.getByTestId('words').parentElement).toHaveClass('kb-origin-row');
    expect(screen.getByTestId('words').parentElement).not.toHaveClass('kb-act-grid');
  });
});

describe('rowOf and areaOfRow', () => {
  afterEach(cleanup);
  const mount = () => {
    document.body.innerHTML = `
      <div data-kb-post-row="" id="row">
        <div class="kb-row-cover"><span id="in-cover"></span></div>
        <div class="kb-row-layer"><span id="in-layer"></span></div>
        <div class="kb-act-meta"><div class="kb-origin"><div data-kb-content-area="" id="nested-area"></div></div></div>
        <div class="kb-act-main" data-kb-content-area="" id="own-area">
          <span id="in-words"></span>
        </div>
      </div>`;
    return (id: string) => document.getElementById(id)!;
  };

  test('rowOf finds the row from inside a layer and a cover, and is null from inside the words', () => {
    const el = mount();
    expect(rowOf(el('in-cover'))).toBe(el('row'));
    expect(rowOf(el('in-layer'))).toBe(el('row'));
    expect(rowOf(el('in-words'))).toBeNull();
    expect(rowOf(el('row'))).toBeNull();
  });

  test('areaOfRow is the first content area in the row that is not inside a nested ORIGIN box', () => {
    const el = mount();
    expect(areaOfRow(el('row'))).toBe(el('own-area'));
    el('own-area').removeAttribute('data-kb-content-area');
    expect(areaOfRow(el('row'))).toBeNull();
  });

  test('areaOfRow finds the area of a row that is itself inside an ORIGIN box (the box\'s own row)', () => {
    document.body.innerHTML = `
      <div class="kb-origin"><div class="kb-origin-band"></div>
        <div data-kb-post-row="" class="kb-origin-row" id="row"><div class="kb-origin-area" data-kb-content-area="" id="area"></div></div>
      </div>`;
    expect(areaOfRow(document.getElementById('row')!)).toBe(document.getElementById('area'));
  });
});

describe('FoldBar', () => {
  afterEach(cleanup);
  const bar = (marks: ReactNode | null) => <FoldBar person={undefined} name="Staff" spoken="Staff" seq={3} open={false} toggle={() => {}} marks={marks} controls="r" />;

  test('draws the marks anchor when given marks, and none when marks is null (the ORIGIN box\'s bar)', () => {
    const { container, rerender } = render(bar(<span>m</span>));
    expect(container.querySelector('.kb-fold-marks')).not.toBeNull();
    rerender(bar(null));
    expect(container.querySelector('.kb-fold-marks')).toBeNull();
  });
});

/* A thread's post whose Lens shows a moment of a play on it (thread/Post.tsx): the row is the moment's, and Back to now returns the live one. */
describe('a post shown in a moment draws the moment\'s row', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  const keyed = ['plain', 'folder', 'folderb', 'curtain', 'inker'];
  const inst: Instance = { ...testInstance, cards: [...testInstance.cards, ...keyed.map((k) => ({ ...rules(k), lasts: { unit: 'day' as const, count: 1 } }))] };
  const lens: { current: LensStore | null } = { current: null };
  const covers: { moment: boolean | undefined; release: CoverProps['release'] }[] = [];
  const kinds: CardUi[] = [
    /* A live play of this card only gives the test the page's Lens store. */
    ui('plain', { Effect: ({ children }: EffectProps) => { lens.current = useLensStore(); return <>{children}</>; } }),
    ui('folder', { foldsRow: true }),
    ui('folderb', { foldsRow: true }),
    ui('curtain', {
      coversRow: true,
      Cover: ({ cover, plays, post, release, moment }: CoverProps) => {
        covers.push({ moment, release });
        const [said, setSaid] = useState('');
        return (
          <div data-testid="cover">
            <button type="button" onClick={cover.open}>open the curtain</button>
            <button type="button" onClick={() => { void release?.(plays[0]!.id).then((r) => setSaid(r.ok ? 'released' : 'refused')); }}>release {post}</button>
            <output>{said}</output>
          </div>
        );
      },
    }),
    ui('inker', { fillsRow: true, Effect: ({ children }: EffectProps) => <div data-kb-fill="inker">{children}</div> }),
  ];

  /* A thread of two posts, with `live` cards played on post 2 (each a play of its own, named by `play-<card>`). */
  const world = (live: readonly string[]) => {
    const fake = buildWorld(undefined, inst);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, pipe, 'post 2');
    fake.signInAs(me);
    for (const k of ['plain', ...live]) fake.seed.card(spritey, second, k, { id: `play-${k}` });
    return { fake, thread, second, spritey };
  };
  /* The moment of the play `play-<key>`: that card, live then, on post 2. */
  const momentOf = (w: ReturnType<typeof world>, key: string): PlayMoment => {
    const payload = { card: key, message: '', config: {}, layer: 1 };
    const stamp = new Date(Date.now() - 60_000).toISOString();
    const own: Act = { id: `play-${key}`, character: w.spritey, kind: 'card', thread: w.thread, targetActId: w.second, seq: null, createdAt: stamp, payload, currentPayload: payload, editedAt: null, shownEditedAt: null };
    const version: Act = { id: w.second, character: w.spritey, kind: 'post', thread: w.thread, targetActId: null, seq: 2, createdAt: stamp, payload: { body: 'then' }, currentPayload: { body: 'then' }, editedAt: null, shownEditedAt: null };
    return { version, layers: [{ act: own, state: null }], above: [], recorded: true, at: stamp };
  };
  const open = (w: ReturnType<typeof world>) => {
    lens.current = null; covers.length = 0;
    return renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards: kinds, instance: inst });
  };
  const show = (m: PlayMoment | null, key?: string) => inAct(() => {
    if (m === null) { lens.current!.showMoment(null); return; }
    lens.current!.seedMoment(key!, m);
    lens.current!.showMoment(key!);
  });
  const article = async () => screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });

  test('the post gives a slot for the plate, empty and before the row, and an edge, drawn by nothing until a moment marks the article', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    const slot = post.querySelector<HTMLElement>(':scope > .kb-moment-plate-slot')!;
    expect(slot).not.toBeNull();
    expect(slot.childElementCount).toBe(0);
    expect(slot.compareDocumentPosition(post.querySelector('[data-kb-post-row]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(post.querySelector(':scope > .kb-moment-edge')).toHaveAttribute('aria-hidden', 'true');
    expect(post).not.toHaveAttribute('data-kb-moment');
    expect(post.querySelector('.kb-act-foot')).not.toHaveAttribute('inert');
    expect(post.querySelector('.kb-act-foot')).not.toHaveAttribute('data-kb-unavailable');
  });

  test('a shown moment puts its plate in the slot, outside the row, marks the article, and makes the foot and its panels inert; Back to now returns all of it', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await show(momentOf(w, 'folder'), 'play-plain');
    const slot = post.querySelector<HTMLElement>(':scope > .kb-moment-plate-slot')!;
    await waitFor(() => expect(slot.querySelector('.kb-moment-plate')).not.toBeNull());
    expect(slot.querySelector('.kb-moment-plate')!.closest('[data-kb-post-row]')).toBeNull();
    expect(post).toHaveAttribute('data-kb-moment', 'moment');
    expect(post.querySelector('.kb-moment-ring, .kb-moment-tag, .kb-moment-list')).toBeNull();
    for (const part of ['.kb-act-foot', '.kb-act-panels']) {
      expect(post.querySelector(part)).toHaveAttribute('inert');
      expect(post.querySelector(part)).toHaveAttribute('data-kb-unavailable');
    }
    await show(null);
    await waitFor(() => expect(slot.querySelector('.kb-moment-plate')).toBeNull());
    expect(post).not.toHaveAttribute('data-kb-moment');
    for (const part of ['.kb-act-foot', '.kb-act-panels']) {
      expect(post.querySelector(part)).not.toHaveAttribute('inert');
      expect(post.querySelector(part)).not.toHaveAttribute('data-kb-unavailable');
    }
  });

  test('focus inside the foot when a moment makes it inert goes to the plate\'s first control, or the article, never the body', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    const spin = post.querySelector<HTMLElement>('.kb-act-foot button')!;
    spin.focus();
    expect(document.activeElement).toBe(spin);
    await show(momentOf(w, 'folder'), 'play-plain');
    await waitFor(() => expect(post.querySelector('.kb-act-foot')).toHaveAttribute('inert'));
    const slot = post.querySelector<HTMLElement>(':scope > .kb-moment-plate-slot')!;
    expect(document.activeElement).not.toBe(document.body);
    const plateControl = slot.querySelector<HTMLElement>('button');
    expect(plateControl, 'the plate is in the slot when the foot goes inert').not.toBeNull();
    expect(document.activeElement).toBe(plateControl);
  });

  test('the foot\'s Edit button opens the editor on the author\'s own post', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    expect(within(post).queryByRole('textbox')).toBeNull();
    await userEvent.click(within(post).getByRole('button', { name: 'Edit' }));
    expect(await within(post).findByRole('textbox')).toBeInTheDocument();
  });

  test('the slot stands before a folded moment\'s bar, so the plate is above it', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await show(momentOf(w, 'folder'), 'play-plain');
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).not.toBeNull());
    const slot = post.querySelector(':scope > .kb-moment-plate-slot')!;
    expect(slot.compareDocumentPosition(post.querySelector('.kb-fold-bar')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('a moment whose plays held a fold draws the fold\'s bar; Back to now takes it away', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    expect(post.querySelector('.kb-fold-bar')).toBeNull();
    await show(momentOf(w, 'folder'), 'play-plain');
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).not.toBeNull());
    await show(null);
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).toBeNull());
  });

  test('a curtain opened in the moment is shut again after Reset', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await show(momentOf(w, 'curtain'), 'play-plain');
    await userEvent.click(await within(post).findByRole('button', { name: 'open the curtain' }));
    expect(within(post).queryByTestId('cover')).toBeNull();
    await inAct(async () => { lens.current!.reset('play-plain'); });
    expect(await within(post).findByTestId('cover')).toBeInTheDocument();
  });

  test('a curtain opened in the moment is shut again when the moment is shown again after Back to now (#1941)', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await show(momentOf(w, 'curtain'), 'play-plain');
    await userEvent.click(await within(post).findByRole('button', { name: 'open the curtain' }));
    expect(within(post).queryByTestId('cover')).toBeNull();
    await show(null);
    await show(momentOf(w, 'curtain'), 'play-plain');
    expect(await within(post).findByTestId('cover')).toBeInTheDocument();
  });

  test('a moment\'s Cover is told it stands in a moment, its release refuses and sends nothing; a live Cover is not told', async () => {
    const w = world(['curtain']);
    const released = vi.spyOn(w.fake, 'releaseEffect');
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await within(post).findByTestId('cover');
    expect(covers.every((c) => c.moment === undefined)).toBe(true);
    covers.length = 0;
    await show(momentOf(w, 'curtain'), 'play-plain');
    await userEvent.click(await within(post).findByRole('button', { name: /^release / }));
    expect(await within(post).findByText('refused')).toBeInTheDocument();
    expect(covers.length).toBeGreaterThan(0);
    expect(covers.every((c) => c.moment === true)).toBe(true);
    expect(released).not.toHaveBeenCalled();
  });

  test('a fill on the live post and in its moment draws once at a time, in the row\'s layer', async () => {
    const w = world(['inker']);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    const fills = () => post.querySelectorAll('[data-kb-fill="inker"]');
    await waitFor(() => expect(post.querySelectorAll('.kb-row-layer [data-kb-fill="inker"]')).toHaveLength(1));
    await show(momentOf(w, 'inker'), 'play-inker');
    await waitFor(() => expect(post.querySelectorAll('.kb-row-layer [data-kb-fill="inker"]')).toHaveLength(1));
    expect(fills()).toHaveLength(1);
    await show(null);
    await waitFor(() => expect(post.querySelectorAll('.kb-row-layer [data-kb-fill="inker"]')).toHaveLength(1));
    expect(fills()).toHaveLength(1);
  });

  test('a fold and a cover pressed in the moment leave the live row as it was after Back to now', async () => {
    const w = world(['folder', 'curtain']);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await within(post).findByTestId('cover');
    await show(momentOf(w, 'folder'), 'play-folder');
    await userEvent.click(await within(post).findByRole('button', { name: /^Show post #/u }));
    await show(momentOf(w, 'curtain'), 'play-curtain');
    await userEvent.click(await within(post).findByRole('button', { name: 'open the curtain' }));
    await show(null);
    expect(await within(post).findByRole('button', { name: /^Show post #/u })).toHaveAttribute('aria-expanded', 'false');
    expect(await within(post).findByTestId('cover')).toBeInTheDocument();
  });

  test('two moments of different plays on one post keep their own fold state, and each starts from its landing state when shown (#1941)', async () => {
    const w = world(['folder', 'folderb']);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    const bar = () => within(post).findByRole('button', { name: /^(Show|Hide) post #/u });
    await show(momentOf(w, 'folder'), 'play-folder');
    await userEvent.click(await bar());
    expect(await bar()).toHaveAttribute('aria-expanded', 'true');
    await show(momentOf(w, 'folderb'), 'play-folderb');
    expect(await bar()).toHaveAttribute('aria-expanded', 'false');
    await show(momentOf(w, 'folder'), 'play-folder');
    expect(await bar()).toHaveAttribute('aria-expanded', 'false');
  });

  /*
   * A moment whose row folds where the live row does not (or the reverse) moves the post's marks between the date row and the fold's bar. The strip is the one that holds the
   * Lens, so it must be the same strip in both places: a strip drawn afresh closed the Lens as the old one went, and the moment went with it (#2130).
   */
  const openLens = async (post: HTMLElement, kind: string) => {
    await waitFor(() => expect(post.querySelector(`.kb-mark[data-kb-card="${kind}"]`)).not.toBeNull());
    await userEvent.click(post.querySelector<HTMLElement>(`.kb-mark[data-kb-card="${kind}"]`)!);
    return screen.findByRole('region', { name: 'Cards on this post' }).catch(() => document.querySelector<HTMLElement>('.kb-lens')!);
  };
  const landed = async () => {
    const lensEl = document.querySelector<HTMLElement>('.kb-lens');
    expect(lensEl, 'the Lens is open').not.toBeNull();
    await userEvent.click(within(lensEl!).getByRole('button', { name: 'As it landed' }));
  };

  test('As it landed on a play whose moment folds a row that is not folded now keeps the Lens open, the moment shown and the same strip, in the bar (#2130)', async () => {
    const w = world([]);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await openLens(post, 'plain');
    const strip = post.querySelector('.kb-marks-anchor')!;
    expect(strip.closest('header.kb-act-meta')).not.toBeNull();
    lens.current!.seedMoment('play-plain', momentOf(w, 'folder'));
    await landed();
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).not.toBeNull());
    expect(document.querySelector('.kb-lens'), 'the Lens is still open').not.toBeNull();
    expect(lens.current!.moment()).toBe('play-plain');
    expect(post.querySelector(':scope > .kb-moment-plate-slot .kb-moment-plate')).not.toBeNull();
    expect(post.querySelector('.kb-marks-anchor')).toBe(strip);
    expect(strip.closest('.kb-fold-bar')).not.toBeNull();
    /* Back to now: the row does not fold again, and the same strip is back on the date row, the Lens still open. */
    await userEvent.click(within(post).getByRole('button', { name: 'Back to now' }));
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).toBeNull());
    expect(document.querySelector('.kb-lens')).not.toBeNull();
    expect(post.querySelector('.kb-marks-anchor')).toBe(strip);
    expect(strip.closest('header.kb-act-meta')).not.toBeNull();
  });

  test('As it landed on a play whose moment does not fold a row folded now keeps the Lens open, the moment shown and the same strip, on the date row (#2130)', async () => {
    const w = world(['folder']);
    open(w);
    const post = await article();
    await waitFor(() => expect(lens.current).not.toBeNull());
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).not.toBeNull());
    await openLens(post, 'plain');
    const strip = post.querySelector('.kb-marks-anchor')!;
    expect(strip.closest('.kb-fold-bar')).not.toBeNull();
    lens.current!.seedMoment('play-plain', momentOf(w, 'plain'));
    await landed();
    await waitFor(() => expect(post.querySelector('.kb-fold-bar')).toBeNull());
    expect(document.querySelector('.kb-lens'), 'the Lens is still open').not.toBeNull();
    expect(lens.current!.moment()).toBe('play-plain');
    expect(post.querySelector(':scope > .kb-moment-plate-slot .kb-moment-plate')).not.toBeNull();
    expect(post.querySelector('.kb-marks-anchor')).toBe(strip);
    expect(strip.closest('header.kb-act-meta')).not.toBeNull();
  });
});
