import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useLayoutEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import type { CardUi } from '../cards/types.ts';
import { ReadFailure, type Act, type FailureKind, type Id, type ThreadListener } from '../data/api.ts';
import type { Instance } from '../../rules/types.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, holdReads, renderIn, tapThread, testCutter, testInstance } from '../test-world.tsx';
import { landsOn, ok, refuse, type CardRules } from '../../rules/cards.ts';
import { adoptionInstance, poundWorld } from '../test-pound-world.ts';
import { pageOf, pageRange, threadHref } from './pages.ts';
import { createTallies } from './tallies.ts';
import { landingsOf } from '../cards/landings.ts';
import { REACTION_GRACE_MS } from '../reactions/mine.ts';
import { GAP_FILL_MS, GAP_RETRY_MAX_MS, READ_DEBOUNCE_MS, ThreadScreen } from './Thread.tsx';
import { ACT_CACHE_SIZE, actLoader } from './locate.tsx';
import { returnState } from '../glass/back.ts';
import { Link, useNavigation } from '../router.tsx';
import { LoadedThread } from '../loaded.tsx';
import { Frame } from '../frame/Frame.tsx';
import { spunLoader } from '../spin/spun.ts';
import { SIGNED_OUT_DOC } from '../screen-docs.ts';
import { tokensOf } from '../contrast.ts';
import { POST_INK } from '../shine/band.ts';
import { cling, landAll, loose, makeFlakes } from '../shine/flakes.ts';
import { probe } from '../shine/landing.ts';
import { axeViolations, describeViolations } from '../a11y.ts';
import { resetSound } from '../audio/sound.ts';
import { boardClick } from '../audio/test-sound.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('../cards/Landing.tsx', () => ({ Landing: () => null }));

/* The HUD's estimate is asked for through the player; this test file watches that call. */
const landed = vi.hoisted(() => vi.fn());
vi.mock('../player.tsx', async (original) => {
  const m = await original<typeof import('../player.tsx')>();
  return { ...m, usePlayer: () => ({ ...m.usePlayer(), reactionLanded: landed }) };
});

/* The stores of plays the screens make, so a test can read one directly. */
const stores = vi.hoisted(() => ({ made: [] as import('../cards/plays.ts').Plays[], onMade: undefined as ((made: import('../cards/plays.ts').Plays) => void) | undefined }));
vi.mock('../cards/plays.ts', async (original) => {
  const m = await original<typeof import('../cards/plays.ts')>();
  return { ...m, createPlays: () => { const made = m.createPlays(); stores.made.push(made); stores.onMade?.(made); return made; } };
});

/* Glitter's landing places: the real ones, counted, so a test can ask what is registered and what has been let go. */
const landing = vi.hoisted(() => ({ posts: new Set<HTMLElement>(), pages: 0, pageCalls: 0 }));
vi.mock('../shine/landing.ts', async (original) => {
  const m = await original<typeof import('../shine/landing.ts')>();
  return {
    ...m,
    landPost: (article: HTMLElement) => {
      const off = m.landPost(article);
      landing.posts.add(article);
      return () => { landing.posts.delete(article); off(); };
    },
    landPage: () => {
      const off = m.landPage();
      landing.pages++; landing.pageCalls++;
      return () => { landing.pages--; off(); };
    },
  };
});

/* What a post's words cost to draw: every render of a body, and every parse of a long one. */
const drawn = vi.hoisted(() => ({ bodies: [] as string[], parses: [] as string[] }));
vi.mock('../bbcode/render.tsx', async (original) => {
  const m = await original<typeof import('../bbcode/render.tsx')>();
  const Inner = m.BbCode;
  return { ...m, BbCode: (p: React.ComponentProps<typeof Inner>) => { drawn.bodies.push(p.text); return <Inner {...p} />; } };
});
vi.mock('../../bbcode/parse.ts', async (original) => {
  const m = await original<typeof import('../../bbcode/parse.ts')>();
  return { ...m, parse: (...a: Parameters<typeof m.parse>) => { drawn.parses.push(a[0]); return m.parse(...a); } };
});

/* ---------------------------------------------------------------- the browser's observer ---- */
class MockObserver {
  static all: MockObserver[] = [];
  readonly els = new Set<Element>();
  gone = false;
  constructor(readonly cb: IntersectionObserverCallback) { MockObserver.all.push(this); }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); this.gone = true; }
  takeRecords() { return []; }
}
/** The observer reports an element in view, or out of it. */
function see(el: Element | null, visible = true) {
  if (!el) throw new Error('no such element to see');
  act(() => {
    for (const o of MockObserver.all) if (o.els.has(el)) o.cb([{ target: el, isIntersecting: visible } as IntersectionObserverEntry], o as unknown as IntersectionObserver);
  });
}
const post = (seq: number) => document.getElementById(`post-${seq}`)!;
const sentinel = () => document.querySelector('[data-kb-end]');
/* The debounce is waited out on a fake clock, so a loaded machine cannot make it late. Call before the first `see`. */
const clock = () => vi.useFakeTimers({ shouldAdvanceTime: true });
const debounced = () => act(() => vi.advanceTimersByTimeAsync(READ_DEBOUNCE_MS + 50));
/* A post is observed in an effect, which can land after the post is on screen: wait for it before reporting it in view. */
const watched = (el: Element | null) => waitFor(() => expect(MockObserver.all.some((o) => !!el && o.els.has(el))).toBe(true));
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  landing.posts.clear(); landing.pages = 0; landing.pageCalls = 0;
  MockObserver.all = [];
  drawn.bodies = [];
  drawn.parses = [];
  vi.stubGlobal('IntersectionObserver', MockObserver);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.removeAttribute('data-kb-motion');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/* ---------------------------------------------------------------------------- the world ---- */
function world(acts: number, settings: Parameters<typeof buildWorld>[0] = undefined, instance: Instance = testInstance) {
  const fake = buildWorld(settings, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread, act: first } = fake.seed.thread('general', spritey, 'A long thread', 'post 1');
  const ids = [first];
  for (let i = 2; i <= acts; i++) ids.push(fake.seed.post(thread, i % 2 ? spritey : pipe, `post ${i}`));
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, thread, ids };
}
const open = (w: { fake: Fake; thread: Id }, hash = '', query = '') =>
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}${query}${hash}` });

let counter = 0;
const live = (thread: Id, seq: number, character: Id | null, over: Partial<Act> = {}): Act => ({
  id: `99999999-0000-4000-8000-${String(++counter).padStart(12, '0')}`, character, kind: 'post', thread, targetActId: null, seq,
  createdAt: '2026-10-29T12:00:00Z', payload: { body: `live ${seq}` }, currentPayload: { body: `live ${seq}` }, editedAt: null, shownEditedAt: null, ...over,
});
const deliver = (fn: () => void) => act(() => { fn(); });

/* ------------------------------------------------------------------------------ pages ---- */
/** The thread's own polite region (the reply box keeps status regions of its own). */
const announcer = () => document.querySelector<HTMLElement>('.kb-thread > [aria-live="polite"]')!;

describe('pages and permalinks', () => {
  test('page N holds seqs (N-1)*P+1..N*P, and post 142 is on page 8', () => {
    expect(pageOf(142, 20)).toBe(8);
    expect(pageOf(140, 20)).toBe(7);
    expect(pageOf(141, 20)).toBe(8);
    expect(pageRange(8, 20)).toEqual({ start: 141, end: 160 });
    expect(threadHref('t', 8, 142)).toBe('/t/t?page=8#post-142');
    expect(threadHref('t', 1)).toBe('/t/t?page=1');
  });

  test('a permalink to post 142 opens page 8 at it', async () => {
    const w = world(170);
    open(w, '#post-142');
    await screen.findByRole('article', { name: /^Post 142 /u });
    expect(post(141)).toBeInTheDocument();
    expect(post(160)).toBeInTheDocument();
    expect(document.getElementById('post-140')).toBeNull();
    expect(document.getElementById('post-161')).toBeNull();
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1)).toBe(post(142));
    expect(window.location.search + window.location.hash).toBe('?page=8#post-142');
  });

  test('?page=3 opens 41 to 60, and a page past the end shows the last', async () => {
    const w = world(45);
    const { unmount } = open(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 41 /u });
    expect(post(45)).toBeInTheDocument();
    expect(document.getElementById('post-40')).toBeNull();
    unmount();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}?page=99` });
    await screen.findByRole('article', { name: /^Post 41 /u });
  });

  test('?page=last opens the last page at the thread\'s last post, and the address becomes that post\'s own', async () => {
    const w = world(45);
    open(w, '', '?page=last');
    await screen.findByRole('article', { name: /^Post 45 /u });
    expect(document.getElementById('post-40')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(post(45)));
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1)).toBe(post(45));
    expect(window.location.search + window.location.hash).toBe('?page=3#post-45');
  });

  test('a post the address names wins over ?page=last', async () => {
    const w = world(45);
    open(w, '#post-3', '?page=last');
    await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(document.activeElement).toBe(post(3)));
    expect(window.location.search + window.location.hash).toBe('?page=1#post-3');
  });

  test('?page=last asked for while the thread is open goes to its last post', async () => {
    const w = world(45);
    renderIn(w.fake, <><Link to={`/t/${w.thread}?page=last`}>The newest</Link><LoadedThread thread={w.thread} /></>, { path: `/t/${w.thread}?page=1` });
    await screen.findByRole('article', { name: /^Post 20 /u });
    await userEvent.click(screen.getByRole('link', { name: 'The newest' }));
    await screen.findByRole('article', { name: /^Post 45 /u });
    await waitFor(() => expect(document.activeElement).toBe(post(45)));
    expect(document.getElementById('post-40')).toBeNull();
    expect(window.location.search + window.location.hash).toBe('?page=3#post-45');
  });

  test('?page=last asked for while the last page is on screen goes to its last post, and the address becomes that post\'s own', async () => {
    const w = world(45);
    renderIn(w.fake, <><Link to={`/t/${w.thread}?page=last`}>The newest</Link><LoadedThread thread={w.thread} /></>, { path: `/t/${w.thread}?page=3` });
    await screen.findByRole('article', { name: /^Post 45 /u });
    const page = vi.spyOn(w.fake, 'threadPage');
    await userEvent.click(screen.getByRole('link', { name: 'The newest' }));
    await waitFor(() => expect(document.activeElement).toBe(post(45)));
    expect(window.location.search + window.location.hash).toBe('?page=3#post-45');
    expect(page).not.toHaveBeenCalled();
  });

  test('a page opened with no post asked stays at its top, where its breadcrumb, title and pages are; a page the reader moves to lands at its first post', async () => {
    const w = world(45);
    open(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 41 /u });
    await screen.findByRole('article', { name: /^Post 45 /u });
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole('link', { name: 'Page 1' })[0]!);
    await screen.findByRole('article', { name: /^Post 1 /u });
    await waitFor(() => expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1)).toBe(post(1)));
  });

  test('a page is twenty posts, then "Continue to page 2" loads the next in place and updates the address without scrolling', async () => {
    const w = world(45);
    open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    expect(document.querySelectorAll('article.kb-act')).toHaveLength(20);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole('link', { name: 'Continue to page 2' })[0]!);
    await screen.findByRole('article', { name: /^Post 40 /u });
    expect(document.querySelectorAll('article.kb-act')).toHaveLength(40);
    expect(post(1)).toBeInTheDocument();
    expect(window.location.search).toBe('?page=2');
    expect(window.location.hash).toBe('');
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(screen.getAllByRole('link', { name: 'Continue to page 3' }).length).toBeGreaterThan(0);
  });

  test('no address carries the HUD\'s character', async () => {
    const w = world(45);
    open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    await userEvent.click(screen.getAllByRole('link', { name: 'Continue to page 2' })[0]!);
    await screen.findByRole('article', { name: /^Post 40 /u });
    /* A character's own public page is the one place its id is an address: the postbit's name links to it. */
    for (const link of screen.getAllByRole('link')) {
      const href = link.getAttribute('href') ?? '';
      if (!href.startsWith('/c/')) expect(href).not.toContain(w.pipe);
    }
    expect(window.location.href).not.toContain(w.pipe);
  });

  test('"Jump to latest" goes to the last page\'s last post', async () => {
    const w = world(45);
    open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    await userEvent.click(screen.getAllByRole('link', { name: 'Jump to latest' })[0]!);
    await screen.findByRole('article', { name: /^Post 45 /u });
    expect(document.getElementById('post-40')).toBeNull();
    expect(window.location.search + window.location.hash).toBe('?page=3#post-45');
  });

  test('a page is one threadPage read, and none of the reads it replaces: the Acts, characters, stats, standings, reveals, turns, tallies, board, preferences or reading', async () => {
    const w = world(20);
    const page = vi.spyOn(w.fake, 'threadPage');
    const names = ['acts', 'characters', 'characterStats', 'standingAmounts', 'classReveals', 'turnsAnnounced', 'tallies', 'myReactions', 'postPlays', 'effectsAbove', 'board', 'boards', 'preferences', 'reading', 'following', 'standingsPage'] as const;
    const spies = names.map((m) => [m, vi.spyOn(w.fake, m)] as const);
    /* The page is read twice: once for the document, and once more by the catch-up when the channels are joined. The summary is no longer read. */
    const summary = vi.spyOn(w.fake, 'thread');
    open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
    await act(async () => { await pause(20); });
    expect(page).toHaveBeenCalledTimes(2);
    expect(summary).not.toHaveBeenCalled();
    expect(spies.map(([name, spy]) => [name, spy.mock.calls.length])).toEqual(names.map((n) => [n, 0]));
  });

  test('a thread that is not there is the router\'s "cannot be found" (no document), which leads back', async () => {
    const w = world(3);
    renderIn(w.fake, <LoadedThread thread="00000000-0000-4000-8000-00000000ffff" />, { path: '/t/00000000-0000-4000-8000-00000000ffff' });
    expect(await screen.findByRole('heading', { level: 1, name: 'The thread you requested does not exist.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Click here to return to the index' })).toHaveAttribute('href', '/');
  });

  test('a visitor who is not signed in sees the front door', async () => {
    const w = world(3);
    w.fake.signInAs(null);
    open(w);
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(screen.queryByText(/The board is for players\./u)).toBeNull();
  });
});

/* ------------------------------------------------------------------------------ postbit ---- */
describe('the thread\'s head, as the Main board draws it', () => {
  test('the title and the pages share one head, and no line says when the thread started', async () => {
    const w = world(45);
    open(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 41 /u });
    const title = screen.getByRole('heading', { level: 1 });
    const pages = screen.getByRole('navigation', { name: 'Pages, top' });
    expect(title.parentElement).toHaveClass('kb-thread-head');
    expect(pages.parentElement).toBe(title.parentElement);
    expect(screen.queryByText(/^Started/u)).toBeNull();
  });

  test('side by side, a column head names the Author and the Message, outside the reading order', async () => {
    const w = world(3);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    const head = document.querySelector('.kb-acts-head');
    expect(head).toHaveTextContent(/^AuthorMessage$/u);
    expect(head).toHaveAttribute('aria-hidden', 'true');
  });

  test('stacked, the postbit heads each post, and there is no column head', async () => {
    const w = world(3);
    await w.fake.setPreferences({ postbit: 'stacked' });
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(document.querySelector('.kb-acts-head')).toBeNull();
  });
});

describe('the thread\'s crumb, post cells and bottom row (the board look, Task 6)', () => {
  test('the crumb is Index, the thread\'s board as a link, then the thread', async () => {
    const w = world(3);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    const crumb = document.querySelector('.kb-crumb')!;
    expect(crumb).toHaveTextContent('Index › General › A long thread');
    expect(within(crumb as HTMLElement).getByRole('link', { name: 'General' })).toHaveAttribute('href', '/b/general');
    expect(within(crumb as HTMLElement).getByRole('link', { name: 'Index' })).toHaveAttribute('href', '/');
  });

  test('with no board on the thread\'s document, the crumb\'s board comes from the frame\'s board list by the thread\'s board', async () => {
    const w = world(3);
    const boot = await w.fake.boot();
    const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
    renderIn(w.fake, <ThreadScreen thread={w.thread} doc={{ ...doc, board: null }} />, { path: `/t/${w.thread}?page=1`, boot });
    await screen.findByRole('article', { name: /^Post 3 /u });
    const crumb = document.querySelector<HTMLElement>('.kb-crumb')!;
    const general = boot.boards.find((b) => b.id === doc.thread.board)!;
    expect(crumb).toHaveTextContent(`Index › ${general.name} › A long thread`);
    expect(within(crumb).getByRole('link', { name: general.name })).toHaveAttribute('href', `/b/${general.slug}`);
  });

  test('a post\'s cells are the children of one inner grid, after the hidden heading, in reading order', async () => {
    const w = world(3);
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    expect(second.firstElementChild!.tagName).toBe('H2');
    const grids = [...second.children].filter((c) => c.classList.contains('kb-act-grid'));
    expect(grids).toHaveLength(1);
    expect(second.querySelectorAll('.kb-act-grid')).toHaveLength(1);
    const kinds = [...grids[0]!.children].map((c) => ['kb-postbit', 'kb-act-meta', 'kb-act-main', 'kb-act-foot', 'kb-act-panels'].find((k) => c.classList.contains(k)));
    expect(kinds).toEqual(['kb-postbit', 'kb-act-meta', 'kb-act-main', 'kb-act-foot', 'kb-act-panels']);
  });

  test('a post is three cells beside its postbit: the post line holds the time and permalink and none of the words, the words hold the words, the actions the buttons', async () => {
    const w = world(3);
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    const cells = [...second.querySelector('.kb-act-grid')!.children].filter((c) => c.hasAttribute('data-kb-cell'));
    expect(cells.map((c) => c.getAttribute('data-kb-cell'))).toEqual(['line', 'words', 'actions']);
    const [line, words, actions] = cells as HTMLElement[];
    expect(line).toContainElement(within(second).getByRole('link', { name: 'Permalink to post #2' }));
    expect(line!.querySelector('time')).not.toBeNull();
    expect(line).not.toHaveTextContent('post 2');
    expect(words).toHaveTextContent('post 2');
    expect(within(actions!).getByRole('button', { name: 'Quote' })).toBeInTheDocument();
    expect(second.querySelector('.kb-postbit')!.parentElement).toBe(second.querySelector('.kb-act-grid'));
  });

  test('no button in a post\'s actions submits a form it may sit in', async () => {
    const w = world(3);
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    const buttons = [...second.querySelectorAll('[data-kb-cell="actions"] button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) expect(b.getAttribute('type'), b.textContent ?? '').toBe('button');
  });

  test('a post\'s row color follows its seq, not its place on the page: an odd page opened at 41 starts on odd', async () => {
    const w = world(45);
    open(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 41 /u });
    expect(post(41)).toHaveAttribute('data-kb-parity', 'odd');
    expect(post(42)).toHaveAttribute('data-kb-parity', 'even');
    expect(post(45)).toHaveAttribute('data-kb-parity', 'odd');
  });

  test('Unfollow shares the bottom pager\'s row, after it', async () => {
    const w = world(45);
    open(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 41 /u });
    const pager = screen.getByRole('navigation', { name: 'Pages, bottom' });
    const follow = screen.getByRole('button', { name: /^(Un)?[Ff]ollow this thread$/u });
    expect(follow.closest('.kb-thread-controls')!.parentElement).toBe(pager.parentElement);
    expect(pager.parentElement).toHaveClass('kb-thread-below');
    expect(pager.compareDocumentPosition(follow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('the postbit in a thread', () => {
  test('side by side by default, stacked by the reader\'s preference', async () => {
    const w = world(3);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(within(post(2)).getByRole('group', { name: 'About Pipewrench' })).toHaveAttribute('data-kb-postbit', 'side');
  });

  test('a post is read author first, then its line (when, and the permalink), then its words', async () => {
    const w = world(3);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    const bit = within(post(2)).getByRole('group', { name: 'About Pipewrench' });
    const permalink = within(post(2)).getByRole('link', { name: 'Permalink to post #2' });
    expect(bit.compareDocumentPosition(permalink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('stacked when the reader chose it', async () => {
    const w = world(3);
    await w.fake.setPreferences({ postbit: 'stacked' });
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(within(post(2)).getByRole('group', { name: 'About Pipewrench' })).toHaveAttribute('data-kb-postbit', 'stacked');
  });

  test('rank, posts, the month joined and a class made public', async () => {
    const w = world(5);
    w.fake.seed.settle({ standings: { [w.pipe]: 350 } });
    w.fake.seed.reveal(w.pipe, w.thread, { class: 'heel', at: Date.parse('2026-10-03T12:00:00Z') });
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    const bit = within(post(2)).getByRole('group', { name: 'About Pipewrench' });
    expect(within(bit).getByRole('img', { name: 'Rank 2 of 3: Midcarder' })).toBeInTheDocument();
    expect(bit).toHaveTextContent('Posts: 2');
    expect(bit).toHaveTextContent('Joined Oct 2026');
    expect(bit.querySelector('.kb-group-bar[data-kb-class="heel"]')).toHaveTextContent(/^Heel$/u);
  });

  test('a null-character Act has the staff word for a name (staffWord) and no postbit', async () => {
    const w = world(1);
    const sys = w.fake.seed.thread('announcements', null, 'Tally', 'Tonight, the board turns.');
    renderIn(w.fake, <LoadedThread thread={sys.thread} />, { path: `/t/${sys.thread}` });
    const article = await screen.findByRole('article', { name: /^Post 1 by the staff/u });
    expect(within(article).queryByRole('group')).toBeNull();
    expect(article).toHaveTextContent('Tonight, the board turns.');
  });

  test('a staff post\'s reaction picker reads "React to the staff\'s post", the name slot staying "The staff"', async () => {
    const w = world(1);
    const sys = w.fake.seed.thread('announcements', null, 'Tally', 'Tonight, the board turns.');
    renderIn(w.fake, <LoadedThread thread={sys.thread} />, { path: `/t/${sys.thread}` });
    const article = await screen.findByRole('article', { name: /^Post 1 by the staff/u });
    expect(article.querySelector('.kb-postbit-name')).toHaveTextContent(/^The staff$/u);
    await userEvent.click(within(article).getByRole('button', { name: /React/u }));
    expect(await screen.findByRole('dialog', { name: "React to the staff's post" })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------- acts that are not posts ---- */
describe('Acts that are not posts', () => {
  test('a card play is a mark on its post, naming the card, and never a line of its own', async () => {
    const w = world(3);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(w.thread, null as unknown as number, w.pipe, { kind: 'card', seq: null, targetActId: w.ids[1]!, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' }, createdAt: '2026-10-29T21:16:00Z' })));
    const mark = await within(post(2)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' });
    /* The mark has no words on it: the caster's words, who and when are the Lens's. */
    expect(mark.textContent).not.toMatch(/\boops|Pipewrench/u);
    /* No line of its own: still three posts, and no other post carries the mark. */
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(post(3).querySelector('.kb-mark')).toBeNull();
    expect(screen.queryByRole('button', { name: /new posts?$/u })).toBeNull();
  });

  test('a card play heard live arrives at its post\'s landings, and one the page read does not', async () => {
    const w = world(3);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'read' });
    const tapped = tapThread(w.fake);
    /* A host joined by hand on every store the screen makes, before the page's read is in: what arrives live is withheld on it, a read is not. */
    const hosts: ReturnType<typeof landingsOf>[] = [];
    stores.onMade = (made) => { const l = landingsOf(made); l.join(w.ids[1]!, { homes: [], rank: 0 }); hosts.push(l); };
    onTestFinished(() => { stores.onMade = undefined; });
    open(w);
    await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^Whoops!, 1 play/u });
    const withheld = () => hosts.flatMap((l) => [...l.state(w.ids[1]!).withheld]);
    expect(withheld()).toEqual([]);
    const heard = live(w.thread, null as unknown as number, w.pipe, { kind: 'card', seq: null, targetActId: w.ids[1]!, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' }, createdAt: '2026-10-29T21:16:00Z' });
    deliver(() => tapped().onAct?.(heard));
    await waitFor(() => expect(withheld()).toEqual([heard.id]));
  });

  test('the page\'s counts are in the store: a post with more ended plays than the page holds counts the server\'s number', async () => {
    const w = world(4);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'first' });
    const real = w.fake.threadPage.bind(w.fake);
    vi.spyOn(w.fake, 'threadPage').mockImplementation(async (id, ...rest) => {
      const got = await real(id, ...rest);
      return got && { ...got, counts: got.counts.map((c) => (c.card === 'whoops' ? { ...c, all: 45 } : c)) };
    });
    stores.made.length = 0;
    open(w);
    await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' });
    const counted = stores.made.map((m) => m.get(w.ids[1]!).counts.get('whoops')?.all);
    expect(counted).toContain(45);
  });

  test('a play already on a post is its mark when the page opens, read for the whole page in one request, and the posts keep their numbers', async () => {
    const w = world(4);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'first' });
    const next = w.fake.seed.post(w.thread, w.spritey, 'after the card');
    w.fake.seed.card(w.pipe, w.ids[2]!, 'whoops', { message: 'second' });
    const page = vi.spyOn(w.fake, 'threadPage');
    const plays = vi.spyOn(w.fake, 'postPlays');
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    expect(post(5)).toHaveTextContent('after the card');
    expect((await w.fake.act(next))?.seq).toBe(5);
    expect(await within(post(2)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' })).toBeInTheDocument();
    expect(await within(post(3)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(5);
    /* The whole page's plays are in the page's own document: one request, whatever the plays, and the catch-up's read of it again once the channels are joined. */
    await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
    await act(async () => { await pause(20); });
    expect(page).toHaveBeenCalledTimes(2);
    expect(plays).not.toHaveBeenCalled();
  });

  test('plays of several cards on one post are several marks, in billing order: with nothing drawn yet, the newest first', async () => {
    const w = world(2);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'one' });
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'stick-around', { message: 'two' });
    open(w);
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(billed(2)).toEqual(['stick-around:1', 'whoops:1']));
  });

  test('an unmask says who revealed which class, and its message', async () => {
    const w = world(2);
    w.fake.seed.reveal(w.pipe, w.thread, { class: 'heel', message: 'It was me.' });
    open(w);
    const line = await screen.findByRole('article', { name: /^Post 3 /u });
    expect(line).toHaveTextContent('Pipewrench revealed: Heel');
    expect(line).toHaveTextContent('It was me.');
  });

  test('an announced Turn is a character\'s own Act: its band (the line said once, the character\'s face), its reactions, and a thread can be spun from it', async () => {
    const w = world(1);
    w.fake.seed.season({ number: 1 });
    const announced = w.fake.seed.announce(w.spritey, 'turn', { was: 'face', class: 'heel' });
    w.fake.seed.react(w.me, w.pipe, announced, 'fire');
    const promos = (await w.fake.actsById([announced]))[0]!.thread;
    renderIn(w.fake, <LoadedThread thread={promos} />, { path: `/t/${promos}` });
    const line = await screen.findByRole('article', { name: /^Post 1 by Spritey/u });
    expect(line).toHaveTextContent('Spritey has Turned from Face to Heel.');
    expect(line.querySelector('.kb-event-star .kb-avatar')).not.toBeNull();
    expect(line.querySelector('.kb-postbit')).toBeNull();
    expect(line.querySelector('[data-kb-reaction="fire"]')).toHaveTextContent('1');
    const user = userEvent.setup();
    await user.click(within(line).getByRole('button', { name: 'Spin thread' }));
    expect(await screen.findByRole('form', { name: 'Spin a thread from post 1' })).toBeInTheDocument();
  });

  describe('the event band (docs/plans/2026-12-14-event-band-plan.md, Task 6)', () => {
    const band = (article: HTMLElement) => article.querySelector<HTMLElement>('.kb-event-window')!;

    test('a reveal is a band that says what the line said, with the reactions a reveal lacked, and a reaction on it is sent as for a post', async () => {
      const w = world(2);
      const revealed = w.fake.seed.reveal(w.spritey, w.thread, { class: 'face', message: 'It was me.' });
      w.fake.seed.tally(revealed, { fire: 1 });
      const react = vi.spyOn(w.fake, 'react');
      clock();
      open(w);
      const article = await screen.findByRole('article', { name: /^Post 3 by Spritey/u });
      expect(band(article)).not.toBeNull();
      expect(article).toHaveAttribute('data-kb-event');
      expect(article.querySelector('.kb-postbit')).toBeNull();
      expect(article.querySelector('.kb-act-meta')).toBeNull();
      expect(article.querySelector('.kb-event-said')).toHaveTextContent('Spritey revealed: Face — “It was me.”');
      expect(within(article).getByRole('link', { name: 'Permalink to post #3' })).toBeInTheDocument();
      expect(within(article).getByRole('button', { name: 'Spin thread' })).toBeInTheDocument();
      const tile = within(article).getByRole('button', { name: 'Fire, 1. React as Pipewrench' });
      await act(async () => { fireEvent.click(tile); });
      await act(() => vi.advanceTimersByTimeAsync(REACTION_GRACE_MS));
      await waitFor(() => expect(react).toHaveBeenCalledTimes(1));
      expect(react.mock.calls[0]).toEqual(expect.arrayContaining([revealed, w.pipe, 'fire']));
    });

    test('a Turn announced ahead says it takes effect at the next settlement until the thread\'s turns list its Act, and then that it took effect', async () => {
      const w = world(1);
      const told = await w.fake.turn(w.pipe, 'face', 'announced', true, true, w.thread);
      if (!told.ok || told.value.announced === null) throw new Error('the Turn was not announced');
      open(w);
      const ahead = await screen.findByRole('article', { name: /^Post 2 by Pipewrench/u });
      expect(ahead.querySelector('.kb-event-effect')).toHaveTextContent('Takes effect at the next settlement');
      expect(ahead.querySelector('.kb-event-said')).toHaveTextContent('Pipewrench has Turned from Heel to Face. It takes effect at the next settlement.');
      cleanup();
      w.fake.clock.advance(60_000);
      w.fake.seed.settle({});
      open(w);
      const landed = await screen.findByRole('article', { name: /^Post 2 by Pipewrench/u });
      await waitFor(() => expect(landed.querySelector('.kb-event-effect')).toHaveTextContent(/^Took effect \w{3} \d/u));
      expect(landed.querySelector('.kb-event-said')).toHaveTextContent('It has taken effect.');
    });

    test('a Turn announced live by an author already on the page reads that author\'s announced Turns again', async () => {
      const w = world(2);
      const read = vi.spyOn(w.fake, 'turnsAnnounced');
      open(w);
      await screen.findByRole('article', { name: /^Post 2 by Pipewrench/u });
      read.mockClear();
      await act(async () => { await w.fake.turn(w.pipe, 'face', 'announced', true, true, w.thread); });
      await waitFor(() => expect(read).toHaveBeenCalledWith([w.pipe]));
    });

    test('a debut announcement, which nothing writes now, keeps its line and its postbit', async () => {
      const w = world(1);
      w.fake.seed.season({ number: 1 });
      const debut = w.fake.seed.debutHistory(w.spritey, { class: 'face' });
      const history = (await w.fake.actsById([debut]))[0]!.thread;
      renderIn(w.fake, <LoadedThread thread={history} />, { path: `/t/${history}` });
      const line = await screen.findByRole('article', { name: /^Post 1 by Spritey/u });
      expect(line).toHaveTextContent('Spritey debuts as a Face.');
      expect(line.querySelector('.kb-event-window')).toBeNull();
      expect(line).not.toHaveAttribute('data-kb-event');
      expect(line.querySelector('.kb-postbit-avatar')).not.toBeNull();
    });
  });

  test('The System\'s tally lists debuts and announced Turns by name and class', async () => {
    const w = world(1);
    const sys = w.fake.seed.thread('announcements', null, 'Tally', '');
    w.fake.seed.post(sys.thread, null, '', { payload: { debuts: [{ character: w.spritey, name: 'Spritey', class: 'face' }, { character: w.pipe, name: 'Pipewrench' }], turns: [{ character: w.pipe, name: 'Pipewrench', loudness: 'announced', was: 'face', class: 'heel' }] } });
    renderIn(w.fake, <LoadedThread thread={sys.thread} />, { path: `/t/${sys.thread}` });
    const line = await screen.findByRole('article', { name: /^Post 2 by the staff/u });
    expect(line).toHaveTextContent('Spritey debuts as Face');
    expect(line).toHaveTextContent('Pipewrench debuts');
    expect(line).toHaveTextContent('Pipewrench has Turned from Face to Heel');
  });

  test('a spun thread opens on an ORIGIN box that links to its origin', async () => {
    const w = world(3);
    const spun = await w.fake.spin(w.ids[1]!, (await w.fake.myCharacters())[0]!.id, 'Spun off', 'Taking this elsewhere.');
    if (!spun.ok) throw new Error(spun.error);
    renderIn(w.fake, <LoadedThread thread={spun.value.thread.id} />, { path: `/t/${spun.value.thread.id}` });
    const first = await screen.findByRole('article', { name: /^Post 1 /u });
    const origin = within(first).getByRole('group', { name: 'Origin' });
    expect(within(origin).getByRole('link', { name: /#2 in A long thread/u })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-2`);
    expect(first).toHaveTextContent('Taking this elsewhere.');
  });

  test('the origin rides the page: its words are in the first frame the thread draws, and no read of the Act is made', async () => {
    const w = world(3);
    const spun = await w.fake.spin(w.ids[1]!, (await w.fake.myCharacters())[0]!.id, 'Spun off', 'Taking this elsewhere.');
    if (!spun.ok) throw new Error(spun.error);
    const reads = [vi.spyOn(w.fake, 'act'), vi.spyOn(w.fake, 'postPlays'), vi.spyOn(w.fake, 'characters'), vi.spyOn(w.fake, 'effectStates')];
    renderIn(w.fake, <LoadedThread thread={spun.value.thread.id} />, { path: `/t/${spun.value.thread.id}` });
    const origin = await screen.findByRole('group', { name: 'Origin' });
    expect(origin).toHaveTextContent('post 2');
    expect(origin).not.toHaveTextContent('Loading the origin');
    expect(reads.map((r) => r.mock.calls.length)).toEqual([0, 0, 0, 0]);
  });

  test('a page read again that carries no origin leaves the box as it was', async () => {
    const w = world(3);
    const spun = await w.fake.spin(w.ids[1]!, (await w.fake.myCharacters())[0]!.id, 'Spun off', 'Taking this elsewhere.');
    if (!spun.ok) throw new Error(spun.error);
    const thread = spun.value.thread.id;
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    const origin = await screen.findByRole('group', { name: 'Origin' });
    const real = w.fake.threadPage.bind(w.fake);
    const page = vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => {
      const got = await real(...a);
      return got ? { ...got, origin: null } : got;
    });
    await act(async () => { w.fake.broadcast.rejoin(); await new Promise((r) => setTimeout(r, 50)); });
    expect(page).toHaveBeenCalled();
    expect(origin).toHaveTextContent('post 2');
    expect(origin).not.toHaveTextContent('is not there');
  });
});

/* ------------------------------------------------------------------------------ quoting ---- */
/* The marks on a post, in the order they are drawn: each card kind and how many plays of it the post carries. */
const billed = (seq: number) => [...post(seq).querySelectorAll('.kb-mark[data-kb-card]')].map((el) => `${el.getAttribute('data-kb-card')}:${el.getAttribute('data-kb-plays')}`);

describe('the plays on a post: their tallies, own reactions and spins, read with the page', () => {
  /* Three plays on post 2, a minute apart: Spritey's, then Pipewrench's, then Spritey's again. */
  function played(acts = 3) {
    const w = world(acts);
    const first = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'one' });
    w.fake.clock.advance(60_000);
    const second = w.fake.seed.card(w.pipe, w.ids[1]!, 'stick-around', { message: 'two' });
    w.fake.clock.advance(60_000);
    const third = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'three', layer: 2 });
    return { ...w, first, second, third };
  }

  test('a page whose post has three plays is one document, with their tallies and the player\'s own reactions in it and no read for them', async () => {
    const w = played();
    const page = vi.spyOn(w.fake, 'threadPage');
    const tallies = vi.spyOn(w.fake, 'tallies');
    const own = vi.spyOn(w.fake, 'myReactions');
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    /* The document, and the catch-up's read of the page again. */
    await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
    expect(tallies).not.toHaveBeenCalled();
    expect(own).not.toHaveBeenCalled();
    const doc = await page.mock.results[0]!.value;
    for (const play of [w.first, w.second, w.third, w.ids[1]]) expect(doc.tallies).toHaveProperty(play!);
  });

  test('a post\'s Lens on the thread page draws no Go to post: the reader is on the page it would lead to', async () => {
    const w = played();
    open(w);
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    await userEvent.click(within(post(2)).getByRole('button', { name: /^Whoops!, 2 plays\b/u }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByRole('button', { name: 'Spin thread' }).length).toBeGreaterThan(0);
    expect(within(dialog).queryByRole('link', { name: 'Go to post' })).toBeNull();
  });

  test('the play that has drawn the most is billed first; with no draws the newest is', async () => {
    const w = played();
    open(w);
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    expect(billed(2)).toEqual(['whoops:2', 'stick-around:1']);
  });

  test('a play\'s reactions and the threads spun from it are what it has drawn', async () => {
    const w = played();
    w.fake.seed.react(w.me, w.pipe, w.first, 'fire');
    w.fake.seed.react(w.other, w.spritey, w.second, 'fire');
    await w.fake.spin(w.second, w.pipe, 'From the second play', '');
    open(w);
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    expect(billed(2)).toEqual(['stick-around:1', 'whoops:2']);
  });

  test('a live reaction that makes a later play the most drawn leaves the order as it was, and a reread of the page reorders it', async () => {
    const w = played(25);
    const tapped = tapThread(w.fake);
    const page = vi.spyOn(w.fake, 'threadPage');
    open(w);
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    expect(billed(2)).toEqual(['whoops:2', 'stick-around:1']);
    /* The catch-up's read of the page bills the post again, so it is taken in before the reactions land: on a slow machine it came after them and read them. */
    await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
    await act(async () => { await page.mock.results[1]!.value; });
    w.fake.seed.react(w.other, w.spritey, w.second, 'fire');
    w.fake.seed.react(w.other, w.spritey, w.second, 'tea');
    deliver(() => tapped().onTally?.(w.second, { fire: 1, tea: 1 }));
    /* The count grows in place, from the same store the posts' tallies are kept in: the play has drawn more than its post, and its mark does not move. */
    await waitFor(() => expect(post(2).querySelector('[data-kb-card="stick-around"]')).toHaveAccessibleName(/One has more reactions than the post\.$/u));
    expect(billed(2)).toEqual(['whoops:2', 'stick-around:1']);
    await userEvent.click(screen.getAllByRole('link', { name: 'Page 2' })[0]!);
    await screen.findByRole('article', { name: /^Post 21 /u });
    await userEvent.click(screen.getAllByRole('link', { name: 'Page 1' })[0]!);
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    expect(billed(2)).toEqual(['stick-around:1', 'whoops:2']);
  });

  test('two posts with plays are one document, with the plays and the threads spun from them in it: no read of the plays or the spins, one per post or play or in chunks', async () => {
    const w = played(4);
    w.fake.seed.card(w.spritey, w.ids[3]!, 'whoops', { message: 'on four' });
    await w.fake.spin(w.second, w.pipe, 'From the second play', '');
    const page = vi.spyOn(w.fake, 'threadPage');
    const many = vi.spyOn(w.fake, 'postPlays');
    const spins = vi.spyOn(w.fake, 'spunFromMany');
    const one = vi.spyOn(w.fake, 'spunFrom');
    open(w);
    await waitFor(() => expect(billed(4)).toHaveLength(1));
    expect(billed(2)).toHaveLength(2);
    /* The document, and the catch-up's read of the page again. */
    await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
    expect(many).not.toHaveBeenCalled();
    expect(spins).not.toHaveBeenCalled();
    expect(one).not.toHaveBeenCalled();
    /* What the line under the play that was spun from draws is the document's own answer. */
    expect(spunLoader(w.fake).peek(w.second)?.threads.map((t) => t.title)).toEqual(['From the second play']);
  });

  test('a play of a new card that arrives live is billed last, however new it is', async () => {
    const w = played();
    const tapped = tapThread(w.fake);
    open(w);
    await waitFor(() => expect(billed(2)).toHaveLength(2));
    expect(billed(2)).toEqual(['whoops:2', 'stick-around:1']);
    const late = live(w.thread, null as unknown as number, w.pipe, { kind: 'card', seq: null, targetActId: w.ids[1]!, payload: { card: 'late-card', layer: 3, message: 'late' }, currentPayload: { card: 'late-card', layer: 3, message: 'late' }, createdAt: '2026-11-01T00:00:00Z' });
    deliver(() => tapped().onAct?.(late));
    await waitFor(() => expect(billed(2)).toHaveLength(3));
    expect(billed(2)).toEqual(['whoops:2', 'stick-around:1', 'late-card:1']);
  });
});

describe('quote heads', () => {
  const GHOST = '33333333-3333-4333-8333-333333333333';

  test('a real quote names its author and links both the profile and the post', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.ids[0]}]post 1[/quote]I agree.`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const head = await waitFor(() => {
      const h = reply.querySelector('blockquote cite')!;
      expect(within(h as HTMLElement).getByRole('link', { name: 'Spritey' })).toBeInTheDocument();
      return h as HTMLElement;
    });
    expect(within(head).getByRole('link', { name: 'Spritey' })).toHaveAttribute('href', `/c/${w.spritey}`);
    expect(within(head).getByRole('link', { name: 'Post #1' })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
  });

  test('a counterfeit names the character, has no link and carries the mark', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `[quote=Geno user=${w.spritey}]never said it[/quote]`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const quote = reply.querySelector('blockquote')!;
    expect(quote).toHaveAttribute('data-kb-counterfeit');
    await waitFor(() => expect(quote.querySelector('cite')).toHaveTextContent('Spritey'));
    expect(quote.querySelector('cite')).not.toHaveTextContent('Geno');
    expect(quote.querySelector('cite a')).toBeNull();
  });

  test('an unknown user and an undebuted one both fall back to the typed name, alike', async () => {
    const w = world(2);
    const shy = w.fake.seed.character(w.other, 'Shy', 'face', { debuted: false });
    w.fake.seed.post(w.thread, w.pipe, `[quote=Geno user=${GHOST}]a[/quote][quote=Geno user=${shy}]b[/quote]`);
    const read = vi.spyOn(w.fake, 'characters');
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(read).toHaveBeenCalled());
    await waitFor(() => expect(reply.querySelectorAll('blockquote cite .kb-byline-name')).toHaveLength(2));
    const names = [...reply.querySelectorAll('blockquote cite')].map((c) => c.innerHTML);
    expect(names[0]).toBe(names[1]);
    expect(names[0]).toContain('Geno');
    expect(reply.querySelector('blockquote cite a')).toBeNull();
    expect(reply).not.toHaveTextContent('Shy');
  });

  test('a page of ten counterfeit quotes asks for characters once', async () => {
    const w = world(2);
    const others = Array.from({ length: 10 }, (_, i) => w.fake.seed.character(w.other, `Extra ${i}`, 'face'));
    for (const c of others) w.fake.seed.post(w.thread, w.pipe, `[quote=Geno user=${c}]x[/quote]`);
    const read = vi.spyOn(w.fake, 'characters');
    open(w);
    await screen.findByRole('article', { name: /^Post 12 /u });
    await waitFor(() => expect(screen.getAllByText(/^Extra \d$/u)).toHaveLength(10));
    const asked = read.mock.calls.filter(([ids]) => ids.some((id) => others.includes(id)));
    expect(asked).toHaveLength(1);
  });
});

describe('mentions', () => {
  const GHOST = '33333333-3333-4333-8333-333333333333';

  test('a debuted character is drawn as its current name, linked, whatever name was typed', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `hello @[Typed](${w.spritey}) friend`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const link = await within(reply).findByRole('link', { name: '@Spritey' });
    expect(link).toHaveAttribute('href', `/c/${w.spritey}`);
    expect(link.closest('strong.kb-mention')).not.toBeNull();
    expect(reply).not.toHaveTextContent('Typed');
  });

  test('while the character is still loading, the typed name is drawn bold with no avatar and no link', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `hi @[Typed](${w.spritey}) there`);
    vi.spyOn(w.fake, 'characters').mockImplementation((ids) => (ids.includes(w.spritey) ? new Promise(() => {}) : Promise.resolve([])));
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const m = reply.querySelector('strong.kb-mention')!;
    expect(m).toHaveTextContent('@Typed');
    expect(m.querySelector('a')).toBeNull();
    expect(m.querySelector('.kb-mini')).toBeNull();
  });

  test('a page of mentions of ten characters asks for them once', async () => {
    const w = world(2);
    const others = Array.from({ length: 10 }, (_, i) => w.fake.seed.character(w.other, `Named ${i}`, 'face'));
    for (const c of others) w.fake.seed.post(w.thread, w.pipe, `@[x](${c}) is here`);
    const read = vi.spyOn(w.fake, 'characters');
    open(w);
    await screen.findByRole('article', { name: /^Post 12 /u });
    await waitFor(() => expect(screen.getAllByRole('link', { name: /^@Named \d$/u })).toHaveLength(10));
    expect(read.mock.calls.filter(([ids]) => ids.some((id) => others.includes(id)))).toHaveLength(1);
  });

  test('an unknown id and an undebuted one draw the same markup: the typed name, bold, no link', async () => {
    const w = world(2);
    const shy = w.fake.seed.character(w.other, 'Shy', 'face', { debuted: false });
    w.fake.seed.post(w.thread, w.pipe, `@[Same](${GHOST}) and @[Same](${shy})`);
    const read = vi.spyOn(w.fake, 'characters');
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(read).toHaveBeenCalled());
    await waitFor(() => expect(reply.querySelectorAll('strong.kb-mention')).toHaveLength(2));
    await act(async () => { await Promise.resolve(); });
    const [a, b] = [...reply.querySelectorAll('strong.kb-mention')];
    expect(a!.outerHTML).toBe(b!.outerHTML);
    expect(a).toHaveTextContent('@Same');
    expect(reply.querySelector('strong.kb-mention a')).toBeNull();
    expect(reply).not.toHaveTextContent('Shy');
  });
});

/* Forged quotes (docs/plans/2026-11-20-forged-quotes-design.md, sections 1, 7 and 9): a real quote whose words are not in the post it names is drawn as a counterfeit of that post's author. */
describe('forged quotes', () => {
  const MIN = 60_000;
  const okAnswer = <T,>(value: T) => ({ ok: true as const, value });
  const veiling: Instance = {
    ...testInstance,
    anonymous: { name: 'Nobody', tagline: 'Could be anyone.' },
    cards: [...testInstance.cards, {
      key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'minute', count: 10 }, veil: 'author',
      playPrice: () => 0, validateConfig: (c) => okAnswer(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'whodunnit', reaches: ['post'] }, t, e, now),
    }],
  };

  test('a doctored quote shows the counterfeit head: the author\'s name as text, no link, the mark', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.ids[0]}]post 1, which it never said[/quote]I agree.`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const quote = reply.querySelector('blockquote')!;
    expect(quote).toHaveAttribute('data-kb-counterfeit');
    await waitFor(() => expect(quote.querySelector('cite')).toHaveTextContent('Spritey'));
    expect(quote.querySelector('cite a')).toBeNull();
    expect(quote.querySelector('cite')).not.toHaveTextContent('Post #1');
  });

  test('an honest quote of the same post shows the real head, with both links', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.ids[0]}]post 1[/quote]I agree.`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const head = await waitFor(() => {
      const h = reply.querySelector('blockquote cite') as HTMLElement;
      expect(within(h).getByRole('link', { name: 'Spritey' })).toBeInTheDocument();
      return h;
    });
    expect(reply.querySelector('blockquote')).not.toHaveAttribute('data-kb-counterfeit');
    expect(within(head).getByRole('link', { name: 'Post #1' })).toBeInTheDocument();
  });

  test('a quote of an Act that is no post says "Someone", with no link', async () => {
    const w = world(2);
    const nowhere = '99999999-9999-4999-8999-999999999999';
    w.fake.seed.post(w.thread, w.pipe, `[quote=${nowhere}]words[/quote]`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    const quote = reply.querySelector('blockquote')!;
    expect(quote).toHaveAttribute('data-kb-counterfeit');
    await waitFor(() => expect(quote.querySelector('cite')).toHaveTextContent(/^Someone$/u));
    expect(quote.querySelector('cite a')).toBeNull();
  });

  test('History draws each version with its own verdict: an honest quote in the original, a doctored one in the edit', async () => {
    const w = world(2);
    const mine = (await w.fake.myCharacters())[0]!.id;
    const made = await w.fake.post(w.thread, mine, `[quote=${w.ids[0]}]post 1[/quote]original`, null);
    if (!made.ok) throw new Error(made.error);
    w.fake.clock.advance(10 * MIN);
    await w.fake.edit(made.value.id, mine, `[quote=${w.ids[0]}]post one, reworded[/quote]edited`);
    open(w);
    const article = await screen.findByRole('article', { name: /^Post 3 /u });
    await userEvent.click(within(article).getByRole('button', { name: 'History' }));
    const list = await within(article).findByRole('list', { name: 'Versions of this post, oldest first' });
    const [original, edited] = within(list).getAllByRole('listitem');
    await waitFor(() => expect(original!.querySelector('blockquote cite a')).not.toBeNull());
    expect(original!.querySelector('blockquote')).not.toHaveAttribute('data-kb-counterfeit');
    expect(edited!.querySelector('blockquote')).toHaveAttribute('data-kb-counterfeit');
    await waitFor(() => expect(edited!.querySelector('blockquote cite')).toHaveTextContent('Spritey'));
    expect(edited!.querySelector('blockquote cite a')).toBeNull();
  });

  test('under a live veil the counterfeit head names the stand-in, and the author\'s name is nowhere in the markup', async () => {
    const w = world(3, undefined, veiling);
    const third = w.fake.seed.account('third');
    w.fake.seed.character(third, 'Thirdwheel', 'face');
    w.fake.seed.cards(w.other, { whodunnit: 1 });
    w.fake.signInAs(w.other);
    expect((await w.fake.playCard('whodunnit', w.spritey, w.ids[1]!, {}, '')).ok).toBe(true);
    w.fake.seed.post(w.thread, w.spritey, `[quote=${w.ids[1]}]post 2, as nobody wrote it[/quote]`);
    w.fake.signInAs(third);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: veiling });
    const reply = await screen.findByRole('article', { name: /^Post 4 /u });
    const quote = reply.querySelector('blockquote')!;
    expect(quote).toHaveAttribute('data-kb-counterfeit');
    await waitFor(() => expect(quote.querySelector('cite')).toHaveTextContent('Nobody'));
    expect(quote.querySelector('cite a')).toBeNull();
    expect(quote.innerHTML).not.toContain('Pipewrench');
  });
});

describe('quotes', () => {
  test('a quote of an Act in this thread links to its post', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `[quote=${w.ids[0]}]post 1[/quote]I agree.`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    expect(within(reply).getByRole('link', { name: 'Post #1' })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-1`);
  });

  test('a quote of an Act in another thread finds it', async () => {
    const w = world(2);
    const other = w.fake.seed.thread('general', w.spritey, 'Elsewhere', 'x');
    const quoted = w.fake.seed.post(other.thread, w.pipe, 'elsewhere post');
    w.fake.seed.post(w.thread, w.pipe, `[quote=${quoted}]elsewhere post[/quote]`);
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(within(reply).getByRole('link', { name: 'Post #2' })).toHaveAttribute('href', `/t/${other.thread}?page=1#post-2`));
  });
});

/* ------------------------------------------------------------------------------ mark read ---- */
describe('mark_read', () => {
  test('sends the highest seq in view, debounced, through the HUD\'s character', async () => {
    const w = world(10);
    const spy = vi.spyOn(w.fake, 'markRead');
    open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    clock();
    see(post(3));
    see(post(5));
    expect(spy).not.toHaveBeenCalled();
    await debounced();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe(w.thread);
    expect(spy.mock.calls[0]![1]).toBe(5);
    expect(spy.mock.calls[0]![2]).toBe(w.pipe);
    expect(await w.fake.reading([w.thread])).toEqual({ [w.thread]: 5 });
  });

  test('never sends a lower seq than it has sent', async () => {
    const w = world(10);
    const spy = vi.spyOn(w.fake, 'markRead');
    open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    clock();
    see(post(8));
    await debounced();
    see(post(2));
    see(post(8));
    await debounced();
    expect(spy).toHaveBeenCalledTimes(1);
    see(post(9));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([8, 9]);
  });

  test('starts from what the server already has: a read row of 6 is not sent again at 4', async () => {
    const w = world(10);
    await w.fake.markRead(w.thread, 6, null);
    const spy = vi.spyOn(w.fake, 'markRead');
    open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    clock();
    see(post(4));
    await debounced();
    expect(spy).not.toHaveBeenCalled();
  });

  test('a read in flight when the reader leaves is still sent', async () => {
    const w = world(10);
    const spy = vi.spyOn(w.fake, 'markRead');
    const { unmount } = open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    see(post(7));
    unmount();
    expect(spy.mock.calls[0]!.slice(0, 2)).toEqual([w.thread, 7]);
  });
});

/* ---------------------------------------------------------------------------------- live ---- */
describe('live updates', () => {
  test('on the last page and at the bottom, a new post slides in at the bottom', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.spritey)));
    const added = await screen.findByRole('article', { name: /^Post 6 by Spritey/u });
    expect(added).toHaveAttribute('data-kb-arrived', 'slide');
    expect(added).toHaveTextContent('live 6');
    expect(screen.queryByRole('button', { name: /new post/u })).toBeNull();
    expect(added.previousElementSibling).toBe(post(5));
  });

  test('reduced motion inserts it without sliding', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.spritey)));
    const added = await screen.findByRole('article', { name: /^Post 6 /u });
    expect(added).not.toHaveAttribute('data-kb-arrived');
  });

  test('reading higher up, a bar above the HUD counts the new posts and nothing moves; clicking shows them and scrolls to the first', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), false);
    deliver(() => { tapped().onAct?.(live(w.thread, 6, w.spritey)); tapped().onAct?.(live(w.thread, 7, w.pipe)); tapped().onAct?.(live(w.thread, 8, w.spritey)); });
    const bar = await screen.findByRole('button', { name: '3 new posts' });
    expect(document.getElementById('post-6')).toBeNull();
    (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();
    await userEvent.click(bar);
    await screen.findByRole('article', { name: /^Post 8 /u });
    expect(screen.queryByRole('button', { name: /new posts?$/u })).toBeNull();
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1)).toBe(post(6));
  });

  describe('the new-posts bar and the frame', () => {
    const arrive = async (w: ReturnType<typeof world>) => {
      const tapped = tapThread(w.fake);
      renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}` });
      await screen.findByRole('article', { name: /^Post 5 /u });
      see(sentinel(), false);
      deliver(() => { tapped().onAct?.(live(w.thread, 6, w.spritey)); tapped().onAct?.(live(w.thread, 7, w.pipe)); });
    };

    test('in a frame, the bar is drawn in the frame\'s glass host, outside the page, so no jolted part holds it, and keeps its tab order; its button still shows the held posts', async () => {
      const w = world(5);
      await arrive(w);
      const bar = await screen.findByRole('button', { name: '2 new posts' });
      const box = bar.closest('.kb-new-bar')!;
      expect(box.parentElement).toBe(document.querySelector('.kb-frame > .kb-glass-host'));
      expect(document.querySelector('main.kb-page')!.contains(box)).toBe(false);
      expect(box.closest('[data-kb-jolt]')).toBeNull();
      /* It keeps its place in the tab order: after the page's posts, before the footer and the HUD. */
      const after = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      expect(after(document.querySelector('main.kb-page')!, box)).toBe(true);
      expect(after(box, document.querySelector('footer.kb-footer')!)).toBe(true);
      expect(after(box, document.querySelector('.kb-hud')!)).toBe(true);
      await userEvent.click(bar);
      await screen.findByRole('article', { name: /^Post 7 /u });
      expect(screen.queryByRole('button', { name: /new posts?$/u })).toBeNull();
    });

    test('in a frame, the link bar still goes to its page', async () => {
      const w = world(45);
      const tapped = tapThread(w.fake);
      renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}?page=1` });
      await screen.findByRole('article', { name: /^Post 20 /u });
      deliver(() => tapped().onAct?.(live(w.thread, 46, w.spritey)));
      const bar = await screen.findByRole('link', { name: '1 new post on page 3' });
      expect(bar).toHaveAttribute('href', `/t/${w.thread}?page=3#post-46`);
      expect(bar.closest('.kb-new-bar')!.parentElement).toBe(document.querySelector('.kb-frame > .kb-glass-host'));
    });

    test('with no frame, the bar is drawn in the thread as before', async () => {
      const w = world(5);
      const tapped = tapThread(w.fake);
      open(w);
      await screen.findByRole('article', { name: /^Post 5 /u });
      see(sentinel(), false);
      deliver(() => tapped().onAct?.(live(w.thread, 6, w.spritey)));
      const bar = await screen.findByRole('button', { name: '1 new post' });
      expect(bar.closest('.kb-new-bar')!.parentElement).toBe(document.querySelector('.kb-thread'));
    });
  });

  test('one new post says "1 new post"', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), false);
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.spritey)));
    expect(await screen.findByRole('button', { name: '1 new post' })).toBeInTheDocument();
  });

  test('reading on, to the bottom, shows them without a click', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), false);
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.spritey)));
    await screen.findByRole('button', { name: '1 new post' });
    see(sentinel(), true);
    await screen.findByRole('article', { name: /^Post 6 /u });
    expect(screen.queryByRole('button', { name: /new post/u })).toBeNull();
  });

  test('on an earlier page the bar says which page, and leads there', async () => {
    const w = world(45);
    const tapped = tapThread(w.fake);
    open(w, '', '?page=1');
    await screen.findByRole('article', { name: /^Post 20 /u });
    deliver(() => tapped().onAct?.(live(w.thread, 46, w.spritey)));
    deliver(() => tapped().onAct?.(live(w.thread, 47, w.spritey)));
    const bar = await screen.findByRole('link', { name: '2 new posts on page 3' });
    expect(bar).toHaveAttribute('href', `/t/${w.thread}?page=3#post-46`);
    expect(document.getElementById('post-46')).toBeNull();
    await userEvent.click(bar);
    // The posts arrived live only; the server has none of them, so the page ends at the 45 it holds.
    await screen.findByRole('article', { name: /^Post 45 /u });
  });

  test('out of order, and twice, each post appears once and in order', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    const six = live(w.thread, 6, w.spritey);
    const seven = live(w.thread, 7, w.pipe);
    deliver(() => { tapped().onAct?.(seven); tapped().onAct?.(six); tapped().onAct?.(six); tapped().onAct?.(seven); });
    await screen.findByRole('article', { name: /^Post 7 /u });
    expect(document.querySelectorAll('[id="post-6"]')).toHaveLength(1);
    expect(document.querySelectorAll('[id="post-7"]')).toHaveLength(1);
    expect(post(6).nextElementSibling).toBe(post(7));
  });

  /* A card numbered before cards took none (0035_card_takes_no_seq.sql) is a seq no read returns: the fake cannot hold
     one, so the page's read is stubbed to leave it out, as the server's reads leave cards out. */
  const withoutSeq = (w: ReturnType<typeof world>, gone: number) => {
    const real = w.fake.threadPage.bind(w.fake);
    vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...args) => {
      const page = await real(...args);
      return page && { ...page, acts: page.acts.filter((x) => x.seq !== gone) };
    });
  };

  test('a page with a legacy numbered card missing from it is short but is not the end of the thread', async () => {
    const w = world(30);
    withoutSeq(w, 4);
    open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    expect(post(4)).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Continue to page 2' }).length).toBeGreaterThan(0);
  });

  test('a post that follows a legacy numbered card at the tail is shown at the bottom as any next post is', async () => {
    const w = world(4);
    withoutSeq(w, 4);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    see(sentinel(), true);
    w.fake.seed.post(w.thread, w.pipe, 'post 5');
    const five = (await w.fake.acts(w.thread, 5, 5))[0]!;
    deliver(() => tapped().onAct?.(five));
    await screen.findByRole('article', { name: /^Post 5 /u });
  });

  test('a gap that never fills is read from the server', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    // Post 6 is real on the server but its broadcast is lost; post 7 arrives alone.
    w.fake.seed.post(w.thread, w.pipe, 'post 6');
    w.fake.seed.post(w.thread, w.spritey, 'post 7');
    const seven = (await w.fake.acts(w.thread, 7, 7))[0]!;
    deliver(() => tapped().onAct?.(seven));
    await screen.findByRole('article', { name: /^Post 6 /u }, { timeout: GAP_FILL_MS + 1500 });
    expect(post(7)).toBeInTheDocument();
  });

  test('an edit arrives again under its own id and updates in place, as "Last edited", and is not announced', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    const before = within(announcer()).queryAllByText(/./u).length;
    const original = (await w.fake.acts(w.thread, 3, 3))[0]!;
    expect(post(3)).not.toHaveTextContent('Last edited');
    deliver(() => tapped().onAct?.({ ...original, currentPayload: { body: 'post 3, fixed' }, editedAt: '2026-10-29T13:00:00Z', shownEditedAt: '2026-10-29T13:00:00Z' }));
    await waitFor(() => expect(post(3)).toHaveTextContent('post 3, fixed'));
    expect(post(3)).toHaveTextContent('Last edited');
    expect(within(post(3)).getByRole('button', { name: 'History' })).toBeInTheDocument();
    expect(within(announcer()).queryAllByText(/./u)).toHaveLength(before);
  });

  test('History lists every version, so it leads somewhere', async () => {
    const w = world(3);
    const mine = (await w.fake.myCharacters())[0]!.id;
    const made = await w.fake.post(w.thread, mine, 'first words', null);
    if (!made.ok) throw new Error(made.error);
    w.fake.clock.advance(10 * 60_000);
    await w.fake.edit(made.value.id, mine, 'second words');
    open(w);
    const article = await screen.findByRole('article', { name: /^Post 4 /u });
    expect(article).toHaveTextContent('Last edited');
    await userEvent.click(within(article).getByRole('button', { name: 'History' }));
    const list = await within(article).findByRole('list', { name: 'Versions of this post, oldest first' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list).toHaveTextContent('first words');
    expect(list).toHaveTextContent('second words');
  });

  test('a tally updates its post in place and only grows', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    deliver(() => tapped().onTally?.(w.ids[2]!, { fire: 2 }));
    await waitFor(() => expect(within(post(3)).getByRole('button', { name: /^Fire, 2\./u })).toBeInTheDocument());
    deliver(() => tapped().onTally?.(w.ids[2]!, { fire: 1, tea: 1 }));
    await waitFor(() => expect(within(post(3)).getByRole('button', { name: /^Tea, 1\./u })).toBeInTheDocument());
    expect(within(post(3)).getByRole('button', { name: /^Fire, 2\./u })).toBeInTheDocument();
    expect(within(post(2)).queryByText(/^Fire, /u)).toBeNull();
  });

  test('a tally that lands on one of the player\'s own Acts asks for the estimate, and on anyone else\'s does not', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 4 /u });
    await pause(80);
    landed.mockClear();
    deliver(() => tapped().onTally?.(w.ids[2]!, { fire: 1 }));
    await pause(80);
    expect(landed).not.toHaveBeenCalled();
    deliver(() => tapped().onTally?.(w.ids[3]!, { fire: 1 }));
    await waitFor(() => expect(landed).toHaveBeenCalledTimes(1));
    deliver(() => tapped().onTally?.(w.ids[3]!, { fire: 1 }));
    await pause(80);
    expect(landed).toHaveBeenCalledTimes(1);
  });

  test('and so does one on an Act of the player\'s own that is on another page', async () => {
    const w = world(45);
    const tapped = tapThread(w.fake);
    open(w, '', '?page=1');
    await screen.findByRole('article', { name: /^Post 20 /u });
    landed.mockClear();
    deliver(() => tapped().onTally?.(w.ids[43]!, { fire: 1 }));
    await waitFor(() => expect(landed).toHaveBeenCalledTimes(1));
  });
});

/* ------------------------------------------------------------------- back from the glass ---- */
/* A find waits five seconds (web/test-setup.ts), so a test is given longer than that to say what it did not find. */
describe('back from the glass, to a thread that grew meanwhile', { timeout: 15_000 }, () => {
  /** The thread opened as Back opens it: at the post that was in view, with what it showed and knew of when the reader left. */
  const returning = (w: { fake: Fake; thread: Id }, where: string, shown: number, known = shown) =>
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}${where}`, state: returnState({ shown, known }) });
  const scrolledTo = () => (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1);

  test('the posts that came while the reader was away wait behind the bar, and the reader is at their post', async () => {
    const w = world(5);
    w.fake.seed.post(w.thread, w.spritey, 'came while away');
    w.fake.seed.post(w.thread, w.spritey, 'and another');
    returning(w, '?page=1#post-3', 5);
    const at = await screen.findByRole('article', { name: /^Post 3 /u });
    const bar = await screen.findByRole('button', { name: '2 new posts' });
    expect(document.getElementById('post-6')).toBeNull();
    expect(scrolledTo()).toBe(at);
    expect(at).toHaveFocus();
    await userEvent.click(bar);
    await screen.findByRole('article', { name: /^Post 7 /u });
    expect(screen.queryByRole('button', { name: /new posts?$/u })).toBeNull();
  });

  test('reading on to the bottom brings them in, as it does a live post', async () => {
    const w = world(5);
    w.fake.seed.post(w.thread, w.spritey, 'came while away');
    returning(w, '?page=1#post-3', 5);
    await screen.findByRole('button', { name: '1 new post' });
    see(sentinel(), true);
    await screen.findByRole('article', { name: /^Post 6 /u });
    expect(screen.queryByRole('button', { name: /new post/u })).toBeNull();
  });

  test('on a page the thread grew past, the bar says which pages and leads to the first post that came', async () => {
    const w = world(25);
    for (let i = 26; i <= 45; i++) w.fake.seed.post(w.thread, w.spritey, `came ${i}`);
    returning(w, '?page=2#post-22', 25);
    await screen.findByRole('article', { name: /^Post 22 /u });
    const bar = await screen.findByRole('link', { name: '20 new posts on pages 2 to 3' });
    expect(bar).toHaveAttribute('href', `/t/${w.thread}?page=2#post-26`);
    expect(document.getElementById('post-26')).toBeNull();
    await userEvent.click(bar);
    await waitFor(() => expect(scrolledTo()).toBe(post(26)));
  });

  test('on an earlier page, the bar counts only the posts that came, not the pages the reader had not reached', async () => {
    const w = world(45);
    w.fake.seed.post(w.thread, w.spritey, 'came 46');
    returning(w, '?page=1#post-5', 20, 45);
    await screen.findByRole('article', { name: /^Post 5 /u });
    expect(await screen.findByRole('link', { name: '1 new post on page 3' })).toHaveAttribute('href', `/t/${w.thread}?page=3#post-46`);
  });

  test('a post edited, and a card played on one, while the reader was away show as they are now', async () => {
    const w = world(5);
    const [fourth] = await w.fake.acts(w.thread, 4, 4);
    w.fake.clock.advance(10 * 60_000);
    const edited = await w.fake.edit(fourth!.id, w.pipe, 'post 4, edited while away');
    if (!edited.ok) throw new Error(edited.error);
    w.fake.seed.card(w.spritey, fourth!.id, 'whoops');
    returning(w, '?page=1#post-3', 5);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(post(4)).toHaveTextContent('post 4, edited while away');
    expect(post(4)).toHaveTextContent('Last edited');
    /* The play is no post that came after the reader left: no bar, and its mark is on the post it landed on. */
    expect(await within(post(4)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /new posts?$/u })).toBeNull();
  });

  test('a thread opened with no return is the page as it is, and holds nothing back', async () => {
    const w = world(7);
    open(w, '#post-3', '?page=1');
    await screen.findByRole('article', { name: /^Post 7 /u });
    expect(screen.queryByRole('button', { name: /new posts?$/u })).toBeNull();
  });
});

/* ------------------------------------------------------------------------ card effects ---- */
/** An instance's card, drawing what it is given as data a test can read, around the post's words. */
function fx(key: string): CardUi {
  return {
    key, art: { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' }, summary: `${key}`, lasts: () => 'Until it ends', effect: () => `${key}`,
    Effect: ({ plays, states, released, reader, place, save, release, children }) => (
      <div
        data-testid={`fx-${key}`} data-plays={plays.map((p) => `${p.layer}:${p.message}`).join('|')} data-author={String(reader.author)} data-caster={String(reader.caster)}
        data-place={place} data-states={JSON.stringify(states)} data-released={[...released].join(',')}
      >
        <button type="button" onClick={() => void save(plays[0]!.id, { saved: key })}>save {key}</button>
        <button type="button" onClick={() => void release(plays[0]!.id)}>release {key}</button>
        {children}
      </div>
    ),
  };
}
const openWith = (w: { fake: Fake; thread: Id }, cards: readonly CardUi[]) =>
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards });

describe('a card\'s effect on a post', () => {
  test('a card with no CardUi draws the post untouched, and its play as its mark alone', async () => {
    const w = world(3);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
    openWith(w, []);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    const mark = await within(second).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' });
    expect(second).toHaveTextContent('post 2');
    expect(within(second).queryByTestId('fx-whoops')).toBeNull();
    /* The mark stands in the post's date row, not in its words. */
    expect(mark.closest('.kb-act-meta')).not.toBeNull();
    expect(second.querySelector('.kb-act-main .kb-mark')).toBeNull();
  });

  test('a card the instance gives an effect wraps the post\'s words, given its plays and who the reader is', async () => {
    const w = world(3);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
    w.fake.seed.card(w.pipe, w.ids[2]!, 'whoops', { message: 'mine' });
    openWith(w, [fx('whoops')]);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    const wrapped = await within(second).findByTestId('fx-whoops');
    expect(wrapped).toHaveTextContent('post 2');
    expect(wrapped.getAttribute('data-plays')).toBe('1:oops');
    /* Post 2 is the reader's own character's: the author, and not a caster. Post 3 is Spritey's, played on by the reader's own. */
    expect([wrapped.dataset.author, wrapped.dataset.caster, wrapped.dataset.place]).toEqual(['true', 'false', 'thread']);
    const third = within(await screen.findByRole('article', { name: /^Post 3 /u })).getByTestId('fx-whoops');
    expect([third.dataset.author, third.dataset.caster]).toEqual(['false', 'true']);
    /* A post no card was played on is the post as it is. */
    expect(within(post(1)).queryByTestId('fx-whoops')).toBeNull();
  });

  test('a busy effect marks the post\'s bordered body, .kb-act-main, and nothing inside it', async () => {
    const w = world(3);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
    let say!: (busy: boolean) => void;
    const busy: CardUi = { ...fx('whoops'), Effect: ({ settling, children }) => { say = settling; return <div data-testid="fx-whoops">{children}</div>; } };
    openWith(w, [busy]);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    const body = second.querySelector<HTMLElement>('.kb-act-main')!;
    await within(second).findByTestId('fx-whoops');
    expect(body).not.toHaveAttribute('data-kb-settling');
    act(() => say(true));
    expect(body).toHaveAttribute('data-kb-settling');
    expect(second.querySelectorAll('[data-kb-settling]')).toHaveLength(1);
    expect(within(second).getByTestId('fx-whoops')).not.toHaveAttribute('data-kb-settling');
    expect(second.querySelector('[data-kb-words-box]')).not.toHaveAttribute('data-kb-settling');
    act(() => say(false));
    expect(body).not.toHaveAttribute('data-kb-settling');
  });

  test('each played card\'s effect wraps the one played before it, in play order, the latest outermost', async () => {
    const w = world(2);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'stick-around', { message: 'first' });
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'second' });
    openWith(w, [fx('whoops'), fx('stick-around')]);
    const outer = await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByTestId('fx-whoops');
    const inner = within(outer).getByTestId('fx-stick-around');
    expect(inner).toHaveTextContent('post 2');
    expect(within(inner).queryByTestId('fx-whoops')).toBeNull();
  });

  test('its saved state and the reader\'s release arrive with the page\'s document, with no read, for the cards that draw an effect only', async () => {
    const w = world(2);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
    const other = w.fake.seed.card(w.spritey, w.ids[1]!, 'no-effect', { message: 'plain' });
    expect((await w.fake.saveEffect(played, w.pipe, { strokes: [1] })).ok).toBe(true);
    expect((await w.fake.releaseEffect(played)).ok).toBe(true);
    const states = vi.spyOn(w.fake, 'effectStates');
    const releases = vi.spyOn(w.fake, 'myReleases');
    openWith(w, [fx('whoops')]);
    const wrapped = await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByTestId('fx-whoops');
    await waitFor(() => expect(JSON.parse(wrapped.dataset.states!)[played].state).toEqual({ strokes: [1] }));
    expect(wrapped.dataset.released).toBe(played);
    /* The document was asked for the cards the instance draws an effect for, so the plain one's play has no state in it. */
    expect(Object.keys(JSON.parse(wrapped.dataset.states!))).toEqual([played]);
    expect(other).not.toBe(played);
    expect(states).not.toHaveBeenCalled();
    expect(releases).not.toHaveBeenCalled();
  });

  test('the author\'s save lands at once and is heard live by another reader; a release shows at once', async () => {
    const w = world(2);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
    openWith(w, [fx('whoops')]);
    const wrapped = await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByTestId('fx-whoops');
    await userEvent.click(within(wrapped).getByRole('button', { name: 'save whoops' }));
    await waitFor(() => expect(JSON.parse(wrapped.dataset.states!)[played].state).toEqual({ saved: 'whoops' }));
    expect((await w.fake.effectStates([played]))[played]?.state).toEqual({ saved: 'whoops' });
    await userEvent.click(within(wrapped).getByRole('button', { name: 'release whoops' }));
    await waitFor(() => expect(wrapped.dataset.released).toBe(played));
    expect(await w.fake.myReleases([played])).toEqual([played]);
    /* The same state saved elsewhere (another device of the author's) is heard by the broadcast and read. */
    w.fake.clock.advance(1000);
    await w.fake.saveEffect(played, w.pipe, { saved: 'from elsewhere' });
    await waitFor(() => expect(JSON.parse(wrapped.dataset.states!)[played].state).toEqual({ saved: 'from elsewhere' }));
  });

  /*
   * #85: a splat on a post whose author was later retired. Its own player washes it through the retired mask that wrote the post
   * (supabase/migrations/0038_retired_author_washes.sql), and another reader loads the layer as they left it. Every other
   * refusal stands: a retired mask that did not write the post, and another player's retired mask, which reads as any mask
   * they do not play.
   */
  test('the player of a retired author washes the post it wrote clean, and another reader loads the layer clean', async () => {
    const w = world(3);
    const spare = w.fake.seed.character(w.me, 'Spare Mask', 'face');
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
    w.fake.seed.retire(w.pipe);
    w.fake.seed.retire(spare);
    /* Whoops!'s own control marks the layer clean when the author washes to the share (whoops/Effect.test.tsx, given `reader.author`); here it is that save. */
    const washes: CardUi = { ...fx('whoops'), Effect: ({ plays, reader, save, children }) => (
      <div data-testid="fx-whoops" data-author={String(reader.author)}>
        <button type="button" onClick={() => void save(plays[0]!.id, { clean: true, strokes: [] })}>wash clean</button>
        {children}
      </div>
    ) };
    openWith(w, [washes]);
    const wrapped = await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByTestId('fx-whoops');
    await waitFor(() => expect(wrapped.dataset.author).toBe('true'));
    await userEvent.click(within(wrapped).getByRole('button', { name: 'wash clean' }));
    await waitFor(async () => expect((await w.fake.effectStates([played]))[played]?.state).toEqual({ clean: true, strokes: [] }));
    expect(await w.fake.saveEffect(played, spare, {})).toEqual({ ok: false, error: 'that character is retired; an admin can restore it' });
    w.fake.signInAs(w.other);
    expect((await w.fake.effectStates([played]))[played]?.state).toEqual({ clean: true, strokes: [] });
    const theirs = await w.fake.saveEffect(played, w.pipe, {});
    expect(theirs).toEqual(await w.fake.saveEffect(played, w.fake.seed.character(w.me, 'Not Retired', 'face'), {}));
    expect(theirs).toEqual({ ok: false, error: 'you do not play that character' });
  });

  test('a reader who is not the post\'s author cannot save: the effect is told so in the server\'s words', async () => {
    const w = world(3);
    w.fake.seed.card(w.pipe, w.ids[2]!, 'whoops', { message: 'mine' });
    openWith(w, [fx('whoops')]);
    const third = within(await screen.findByRole('article', { name: /^Post 3 /u }));
    const saved = vi.spyOn(w.fake, 'saveEffect');
    await userEvent.click(await third.findByRole('button', { name: 'save whoops' }));
    expect(saved).not.toHaveBeenCalled();
  });

  test('a card can choose the ink of its mark\'s edge and border from its top-billed play (Whoops!\'s top layer takes its ink)', async () => {
    /* The glass's key resolves the tab's words on the root, as the app's stylesheet does (web/src/main.tsx); a test page has none. */
    document.documentElement.style.setProperty('--kb-glass-ink-neon', '#000000');
    onTestFinished(() => { document.documentElement.style.removeProperty('--kb-glass-ink-neon'); });
    const w = world(2);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'under', layer: 1 });
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'over', layer: 2 });
    const tint: CardUi = { ...fx('whoops'), tag: (play, all) => (play === all[all.length - 1] ? '#ff2bd6' : undefined) };
    openWith(w, [tint]);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(second.querySelector<HTMLElement>('.kb-mark')).not.toBeNull());
    /* The kind is one mark, billed newest first with neither drawing yet, so the top layer's ink is the mark's; the card's plays are given to `tag` in play order. */
    expect(second.querySelectorAll('.kb-mark')).toHaveLength(1);
    expect(second.querySelector<HTMLElement>('.kb-mark')!.style.getPropertyValue('--kb-mark-ink')).toBe('#ff2bd6');
  });

  test('a play that arrives live gets its mark and its effect on a post already on screen', async () => {
    const w = world(3);
    const tapped = tapThread(w.fake);
    openWith(w, [fx('whoops')]);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(within(post(2)).queryByTestId('fx-whoops')).toBeNull();
    deliver(() => tapped().onAct?.(live(w.thread, 0, w.spritey, { kind: 'card', seq: null, targetActId: w.ids[1]!, payload: { card: 'whoops', layer: 1, message: 'live' }, currentPayload: { card: 'whoops', layer: 1, message: 'live' } })));
    expect(await within(post(2)).findByTestId('fx-whoops')).toHaveAttribute('data-plays', '1:live');
    expect(within(post(2)).getByRole('button', { name: 'Whoops!, 1 play, whoops. Opens the cards on this post.' })).toBeInTheDocument();
  });
});

/* ---------------------------------------------------------------------------- announcer ---- */
describe('the announcer', () => {
  test('says each new post once, however many times it arrives, and no reaction or edit', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    const region = announcer();
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();
    const six = live(w.thread, 6, w.spritey);
    deliver(() => { tapped().onAct?.(six); tapped().onAct?.(six); });
    await waitFor(() => expect(region).toHaveTextContent('New post by Spritey'));
    deliver(() => tapped().onAct?.(six));
    deliver(() => tapped().onTally?.(w.ids[0]!, { fire: 3 }));
    deliver(() => tapped().onAct?.({ ...(live(w.thread, 3, w.pipe, { id: w.ids[2]! })), currentPayload: { body: 'changed' } }));
    await pause(60);
    expect(region.textContent!.match(/New post by Spritey/gu)).toHaveLength(1);
    expect(region.textContent).not.toMatch(/fire|changed|edit/iu);
  });

  test('stays silent for a card, an unmask and a tally: the card is a mark, the others still appear', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(w.thread, 0, w.pipe, { kind: 'card', seq: null, targetActId: w.ids[1]!, payload: { card: 'whoops' }, currentPayload: { card: 'whoops' } })));
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.pipe, { kind: 'unmask', payload: { class: 'heel', message: '' }, currentPayload: { class: 'heel', message: '' } })));
    deliver(() => tapped().onAct?.(live(w.thread, 7, null, { kind: 'tally', payload: { body: 'x' }, currentPayload: { body: 'x' } })));
    await screen.findByRole('article', { name: /^Post 7 by the staff/u });
    expect(post(6)).toBeInTheDocument();
    expect(await within(post(2)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' })).toBeInTheDocument();
    expect(announcer()).toBeEmptyDOMElement();
    deliver(() => tapped().onAct?.(live(w.thread, 8, w.spritey)));
    await waitFor(() => expect(announcer()).toHaveTextContent('New post by Spritey'));
  });

  test('names the staff in lower case mid-sentence: "New post by the staff"', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    deliver(() => tapped().onAct?.(live(w.thread, 6, null)));
    await waitFor(() => expect(announcer()).toHaveTextContent('New post by the staff'));
    expect(announcer()).not.toHaveTextContent('The staff');
  });

  test('says it for a post held back by the bar too, since the reader cannot see it', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), false);
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.pipe)));
    await waitFor(() => expect(announcer()).toHaveTextContent('New post by Pipewrench'));
  });
});

/* ----------------------------------------------------------------------------- tallies ---- */
describe('the tally store', () => {
  test('keeps each kind\'s largest, whatever order the counts arrive in', () => {
    const t = createTallies();
    expect(t.merge('a', { fire: 2 })).toBe(true);
    expect(t.merge('a', { fire: 1 })).toBe(false);
    expect(t.merge('a', { fire: 1, tea: 4 })).toBe(true);
    expect(t.get('a')).toEqual({ fire: 2, tea: 4 });
    expect(t.get('never')).toEqual({});
  });

  test('wakes only the post a tally is for, so a storm does not re-render a page', () => {
    const t = createTallies();
    const a = vi.fn();
    const b = vi.fn();
    t.subscribe('a', a);
    t.subscribe('b', b);
    for (let i = 1; i <= 50; i++) t.merge('a', { fire: i });
    t.merge('a', { fire: 50 });
    expect(a).toHaveBeenCalledTimes(50);
    expect(b).not.toHaveBeenCalled();
  });

  test('hands the same object back until it changes', () => {
    const t = createTallies();
    t.merge('a', { fire: 1 });
    const first = t.get('a');
    t.merge('a', { fire: 1 });
    expect(t.get('a')).toBe(first);
  });
});


/* ------------------------------------------------------- from the Task 5 quality review ---- */
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/* A step at a time, so what each step renders runs before the next. */
const longWait = async () => { for (let i = 0; i < 20; i++) await advance(GAP_RETRY_MAX_MS / 2); };
const UNKNOWN = '00000000-0000-4000-8000-00000000ffff';

describe('a gap in the live Acts', () => {
  test('an Act every 500 ms past a gap does not keep the gap from being read', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    clock();
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    /* The catch-up's read of the page (the channels joined) is over before the window the test means. */
    await advance(50);
    const read = vi.spyOn(w.fake, 'threadPage');
    w.fake.seed.post(w.thread, w.pipe, 'post 6');
    w.fake.seed.post(w.thread, w.spritey, 'post 7');
    const seven = (await w.fake.acts(w.thread, 7, 7))[0]!;
    read.mockClear();
    deliver(() => tapped().onAct?.(seven));
    for (let seq = 8; seq <= 12; seq++) {
      await advance(500);
      deliver(() => tapped().onAct?.(live(w.thread, seq, w.pipe)));
    }
    /* The gap is read from the page that holds its first missing post: one page read. */
    expect(read).toHaveBeenCalledWith(w.thread, { seq: 6 }, expect.any(Number), expect.anything());
    await screen.findByRole('article', { name: /^Post 6 /u });
  });

  test('when the gap cannot be read, the bar offers the held posts, and clicking shows them', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    clock();
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    /* The catch-up's read of the page (the channels joined) is over before the window the test means. */
    await advance(50);
    const read = vi.spyOn(w.fake, 'threadPage').mockRejectedValue(new Error('down'));
    deliver(() => tapped().onAct?.(live(w.thread, 7, w.spritey)));
    await advance(50);
    await advance(GAP_FILL_MS + 100);
    expect(read).toHaveBeenCalled();
    const bar = await screen.findByRole('button', { name: '1 new post' });
    expect(document.getElementById('post-7')).toBeNull();
    await userEvent.click(bar);
    await screen.findByRole('article', { name: /^Post 7 /u });
    expect(screen.queryByRole('button', { name: /new post/u })).toBeNull();
  });

  test('a gap read that failed is tried again, with longer waits, until it fills', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    clock();
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    /* The catch-up's read of the page (the channels joined) is over before the window the test means. */
    await advance(50);
    w.fake.seed.post(w.thread, w.pipe, 'post 6');
    w.fake.seed.post(w.thread, w.spritey, 'post 7');
    const seven = (await w.fake.acts(w.thread, 7, 7))[0]!;
    const real = w.fake.threadPage.bind(w.fake);
    const read = vi.spyOn(w.fake, 'threadPage').mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down')).mockImplementation(real);
    deliver(() => tapped().onAct?.(seven));
    await advance(50);
    await advance(GAP_FILL_MS + 50);
    expect(read).toHaveBeenCalledTimes(1);
    await advance(GAP_FILL_MS + 50);
    expect(read.mock.calls.length).toBeLessThanOrEqual(2);
    await advance(GAP_FILL_MS * 4);
    await screen.findByRole('article', { name: /^Post 6 /u });
    expect(read).toHaveBeenCalledTimes(3);
  });

  test('a gap read that comes back short is asked again, until it fills', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    clock();
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    await advance(50);
    w.fake.seed.post(w.thread, w.pipe, 'post 6');
    w.fake.seed.post(w.thread, w.spritey, 'post 7');
    const seven = (await w.fake.acts(w.thread, 7, 7))[0]!;
    const real = w.fake.threadPage.bind(w.fake);
    const short = async (...args: Parameters<typeof real>) => { const page = (await real(...args))!; return { ...page, acts: page.acts.filter((a) => a.seq !== 6) }; };
    const read = vi.spyOn(w.fake, 'threadPage').mockImplementationOnce(short).mockImplementation(real);
    deliver(() => tapped().onAct?.(seven));
    await advance(50);
    await advance(GAP_FILL_MS + 50);
    expect(read).toHaveBeenCalledTimes(1);
    expect(document.getElementById('post-6')).toBeNull();
    await advance(GAP_FILL_MS + 50);
    expect(read).toHaveBeenCalledTimes(2);
    await screen.findByRole('article', { name: /^Post 6 /u });
  });

  /** Post 7 heard with post 6 missing, and every read of the page failing as `kind`. */
  async function gapThatFails(kind: FailureKind) {
    const w = world(5);
    const tapped = tapThread(w.fake);
    clock();
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    await advance(50);
    w.fake.seed.post(w.thread, w.pipe, 'post 6');
    w.fake.seed.post(w.thread, w.spritey, 'post 7');
    const seven = (await w.fake.acts(w.thread, 7, 7))[0]!;
    const read = vi.spyOn(w.fake, 'threadPage').mockRejectedValue(new ReadFailure(kind));
    deliver(() => tapped().onAct?.(seven));
    await advance(50);
    const tell = async (seq: number) => {
      const heard = (await w.fake.acts(w.thread, seq, seq))[0]!;
      deliver(() => tapped().onAct?.(heard));
      await advance(50);
    };
    const hear = (seq: number) => { w.fake.seed.post(w.thread, w.pipe, `post ${seq}`); return tell(seq); };
    return { read, hear, tell };
  }

  test('a gap the server refuses is asked for three times and no more, and pressing the bar reads it and shows the posts', async () => {
    const { read } = await gapThatFails('server');
    await longWait();
    expect(read).toHaveBeenCalledTimes(3);
    read.mockRestore();
    await userEvent.click(await screen.findByRole('button', { name: '1 new post' }));
    await screen.findByRole('article', { name: /^Post 6 /u });
    await screen.findByRole('article', { name: /^Post 7 /u });
  });

  test('a gap left after refusals is read once more when a new post is heard, and fills (#2990)', async () => {
    const { read, hear } = await gapThatFails('server');
    await longWait();
    expect(read).toHaveBeenCalledTimes(3);
    read.mockRestore();
    await hear(8);
    await advance(50);
    for (const seq of [6, 7, 8]) await screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
  });

  test('a gap filled by the post it waited for is not read again', async () => {
    const { read, tell } = await gapThatFails('silent');
    await advance(GAP_FILL_MS * 3 + 50);
    await tell(6);
    await screen.findByRole('article', { name: /^Post 7 /u });
    read.mockClear();
    await longWait();
    expect(read).not.toHaveBeenCalled();
  });

  test('a gap the server goes on refusing is read once for a new post, and posts that come fast share one read', async () => {
    const { read, hear } = await gapThatFails('server');
    await longWait();
    await hear(8);
    await longWait();
    expect(read).toHaveBeenCalledTimes(4);
    for (let seq = 9; seq <= 13; seq++) await hear(seq);
    await longWait();
    expect(read.mock.calls.length).toBeLessThanOrEqual(6);
    expect(read.mock.calls.length).toBeGreaterThan(4);
  });

  test.each(['silent', 'offline'] as const)('a gap whose read never reached the server (%s) is asked for until it does', async (kind) => {
    const { read } = await gapThatFails(kind);
    await longWait();
    expect(read.mock.calls.length).toBeGreaterThan(8);
    read.mockRestore();
    await advance(GAP_RETRY_MAX_MS + 50);
    await screen.findByRole('article', { name: /^Post 6 /u });
  });
});

describe('an Act read while its author is read', () => {
  test('an edited version is not overwritten by the original arriving late', async () => {
    const w = world(5);
    const stranger = w.fake.seed.character(w.fake.seed.account('stranger'), 'Newcomer', 'face');
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), true);
    let open_!: () => void;
    const gate = new Promise<void>((r) => { open_ = r; });
    const real = w.fake.characters.bind(w.fake);
    vi.spyOn(w.fake, 'characters').mockImplementation(async (ids) => { await gate; return real(ids); });
    const original = live(w.thread, 6, stranger);
    const edited = { ...original, currentPayload: { body: 'edited words' }, editedAt: '2026-10-29T13:00:00Z', shownEditedAt: '2026-10-29T13:00:00Z' };
    deliver(() => { tapped().onAct?.(original); tapped().onAct?.(edited); tapped().onAct?.(original); });
    open_();
    const added = await screen.findByRole('article', { name: /^Post 6 /u });
    expect(added).toHaveTextContent('edited words');
    expect(added).not.toHaveTextContent('live 6');
  });
});

describe('quotes and tallies off the page', () => {
  const quoting = (n: number) => {
    const w = world(2);
    const other = w.fake.seed.thread('general', w.spritey, 'Elsewhere', 'x');
    const quoted = Array.from({ length: n }, (_, i) => w.fake.seed.post(other.thread, w.pipe, `elsewhere ${i}`));
    quoted.forEach((q, i) => w.fake.seed.post(w.thread, w.pipe, `[quote=${q}]elsewhere ${i}[/quote]`));
    return { w, other, quoted };
  };

  test('a page of quotes of other threads is one read', async () => {
    const { w, other } = quoting(5);
    const many = vi.spyOn(w.fake, 'actsById');
    const one = vi.spyOn(w.fake, 'act');
    open(w);
    await screen.findByRole('article', { name: /^Post 7 /u });
    await waitFor(() => expect(screen.getAllByRole('link', { name: /^Post #/u })).toHaveLength(5));
    expect(many).toHaveBeenCalledTimes(1);
    expect(one).not.toHaveBeenCalled();
    expect(screen.getAllByRole('link', { name: 'Post #2' })[0]).toHaveAttribute('href', `/t/${other.thread}?page=1#post-2`);
  });

  test('a quote whose read failed is asked again on a later render', async () => {
    const { w } = quoting(1);
    const many = vi.spyOn(w.fake, 'actsById').mockRejectedValueOnce(new Error('down'));
    const first = open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(many).toHaveBeenCalledTimes(1));
    await pause(30);
    expect(within(reply).queryByRole('link', { name: /^Post #/u })).toBeNull();
    expect(reply).toHaveTextContent('Quoted post');
    first.unmount();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}` });
    const again = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(within(again).getByRole('link', { name: 'Post #2' })).toBeInTheDocument());
  });

  test('a quote of an Act that does not exist is a counterfeit that says "Someone" and links nowhere, and is not asked about again', async () => {
    const w = world(2);
    w.fake.seed.post(w.thread, w.pipe, `[quote=${UNKNOWN}]gone[/quote]reply`);
    const many = vi.spyOn(w.fake, 'actsById');
    open(w);
    const reply = await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(many).toHaveBeenCalledTimes(1));
    await pause(30);
    expect(reply.querySelector('blockquote')).toHaveAttribute('data-kb-counterfeit');
    expect(reply.querySelector('blockquote cite')).toHaveTextContent(/^Someone$/u);
    expect(within(reply).queryByRole('link', { name: /^Post #/u })).toBeNull();
    expect(await actLoader(w.fake).ask(UNKNOWN)).toBeNull();
    expect(many).toHaveBeenCalledTimes(1);
  });

  test('tallies on Acts of other pages are one read for the author of each, in one call', async () => {
    const w = world(45);
    const tapped = tapThread(w.fake);
    open(w, '', '?page=1');
    await screen.findByRole('article', { name: /^Post 20 /u });
    const many = vi.spyOn(w.fake, 'actsById');
    const one = vi.spyOn(w.fake, 'act');
    landed.mockClear();
    deliver(() => { for (const i of [40, 41, 42, 43]) tapped().onTally?.(w.ids[i]!, { fire: 1 }); });
    await waitFor(() => expect(landed).toHaveBeenCalled());
    expect(many).toHaveBeenCalledTimes(1);
    expect(one).not.toHaveBeenCalled();
  });

  test('what is remembered of the Acts read is bounded, the oldest asked for forgotten first', async () => {
    const w = world(2);
    const loader = actLoader(w.fake);
    const many = vi.spyOn(w.fake, 'actsById');
    const first = w.ids[0]!;
    await loader.ask(first);
    for (let i = 0; i < ACT_CACHE_SIZE + 5; i++) await loader.ask(`ffffffff-0000-4000-8000-${String(i).padStart(12, '0')}`);
    many.mockClear();
    await loader.ask(w.ids[1]!);
    expect(many).toHaveBeenCalledTimes(1);
    many.mockClear();
    await loader.ask(first);
    expect(many).toHaveBeenCalledTimes(1);
    many.mockClear();
    await loader.ask(first);
    expect(many).not.toHaveBeenCalled();
  });
});

describe('what a tally storm and a long post cost', () => {
  test('a storm of tallies re-renders the post it lands on and no other post body', async () => {
    const w = world(5);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    see(sentinel(), false);
    await pause(30);
    const before = drawn.bodies.length;
    /* A live post held by the bar changes the page itself in the middle of the storm. */
    deliver(() => tapped().onAct?.(live(w.thread, 6, w.spritey)));
    for (let i = 1; i <= 30; i++) {
      deliver(() => tapped().onTally?.(w.ids[1]!, { fire: i }));
      if (i === 15) deliver(() => tapped().onAct?.(live(w.thread, 7, w.pipe)));
    }
    await waitFor(() => expect(within(post(2)).getByText('Fire, 30')).toBeInTheDocument());
    await screen.findByRole('button', { name: '2 new posts' });
    expect(drawn.bodies.length).toBe(before);
    expect(within(post(3)).queryByText(/^Fire, /u)).toBeNull();
  });

  test('a 20,000-character post is drawn once and parsed once, whatever happens around it', async () => {
    const w = world(2, { postMaxLength: 30_000 });
    const long = `${'word '.repeat(3999)}end`;
    expect(long.length).toBeGreaterThan(19_000);
    w.fake.seed.post(w.thread, w.pipe, long);
    const tapped = tapThread(w.fake);
    open(w);
    const article = await screen.findByRole('article', { name: /^Post 3 /u });
    see(sentinel(), false);
    deliver(() => tapped().onAct?.(live(w.thread, 4, w.spritey)));
    deliver(() => tapped().onTally?.(w.ids[1]!, { fire: 1 }));
    deliver(() => tapped().onTally?.(w.ids[0]!, { fire: 1 }));
    await screen.findByRole('button', { name: '1 new post' });
    expect(drawn.bodies.filter((t) => t === long)).toHaveLength(1);
    expect(drawn.parses.filter((t) => t === long)).toHaveLength(1);
    expect(article.querySelector('.kb-bb')).toHaveTextContent(/end$/u);
  });
});

describe('reading when it cannot be sent', () => {
  test('a read that fails while the reader signs out is caught, not left to throw on its own', async () => {
    const w = world(10);
    /* A rejection nobody handles surfaces in the browser; one `.then` or `.catch` is called on is handled. */
    const failed = Promise.reject(new Error('signed out'));
    failed.catch(() => { /* this one is the test's own */ });
    const asked = vi.spyOn(failed, 'then');
    const sent: unknown[][] = [];
    /* Assigned, not spied: a spy attaches a handler of its own and would hide the defect. */
    w.fake.markRead = ((...a: unknown[]) => { sent.push(a); return failed; }) as unknown as typeof w.fake.markRead;
    const view = open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    clock();
    see(post(7));
    asked.mockClear();
    /* The screen leaves (the router draws the front door for a reader who signed out): what was read is sent as it goes. */
    view.unmount();
    await debounced();
    expect(sent[0]!.slice(0, 2)).toEqual([w.thread, 7]);
    expect(asked).toHaveBeenCalled();
  });

  test('a read that failed is sent again with the next position', async () => {
    const w = world(10);
    const spy = vi.spyOn(w.fake, 'markRead').mockRejectedValueOnce(new Error('down'));
    open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    clock();
    see(post(4));
    await debounced();
    await advance(10);
    see(post(4));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([4, 4]);
  });
  test('a read the server refused is sent again with the next position', async () => {
    const w = world(10);
    const spy = vi.spyOn(w.fake, 'markRead').mockResolvedValueOnce(false);
    open(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await watched(post(10));
    clock();
    see(post(4));
    await debounced();
    await advance(10);
    see(post(4));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([4, 4]);
  });
});

describe('the observers', () => {
  test('a thread has one observer for what is read and one for the bottom, however many posts, and leaving lets go of both', async () => {
    const w = world(20);
    const tapped = tapThread(w.fake);
    const { unmount } = open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    await watched(post(20));
    /* The debut bands (a band for each author's first post) watch for their own framing and haze: the thread's observers are those that watch its posts and its foot. */
    const thread = () => MockObserver.all.filter((o) => [...o.els].some((el) => el.tagName === 'ARTICLE' || el === sentinel()));
    expect(thread()).toHaveLength(2);
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(w.thread, 21, w.spritey)));
    await screen.findByRole('article', { name: /^Post 21 /u });
    await watched(post(21));
    expect(thread()).toHaveLength(2);
    const reading = MockObserver.all.find((o) => o.els.has(post(1)))!;
    expect(reading.els.size).toBe(21);
    unmount();
    for (const o of MockObserver.all) { expect(o.els.size).toBe(0); expect(o.gone).toBe(true); }
  });
});

describe('landmarks and focus', () => {
  test('each post has a heading that names its author and number', async () => {
    const w = world(3);
    open(w);
    const article = await screen.findByRole('article', { name: /^Post 2 by Pipewrench/u });
    expect(within(article).getByRole('heading', { level: 2, name: 'Post 2 by Pipewrench' })).toBeInTheDocument();
    /* One per post, each inside its article; the presence box's heading is the page's only other. */
    expect(screen.getAllByRole('article').flatMap((a) => within(a).getAllByRole('heading', { level: 2 }))).toHaveLength(3);
  });

  test('the History button controls the list it opens', async () => {
    const w = world(3);
    const mine = (await w.fake.myCharacters())[0]!.id;
    const made = await w.fake.post(w.thread, mine, 'first words', null);
    if (!made.ok) throw new Error(made.error);
    w.fake.clock.advance(10 * 60_000);
    await w.fake.edit(made.value.id, mine, 'second words');
    open(w);
    const article = await screen.findByRole('article', { name: /^Post 4 /u });
    const button = within(article).getByRole('button', { name: 'History' });
    const controlled = button.getAttribute('aria-controls');
    expect(controlled).toBeTruthy();
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(controlled!)).toContainElement(await within(article).findByRole('list', { name: 'Versions of this post, oldest first' }));
  });

  test('"Continue" that loads nothing leaves focus on the last post and not on the page', async () => {
    const w = world(25);
    open(w);
    await screen.findByRole('article', { name: /^Post 20 /u });
    const real = w.fake.threadPage.bind(w.fake);
    vi.spyOn(w.fake, 'threadPage').mockImplementation(async (t, at, p, e) => {
      const page = await real(t, at, p, e);
      return page && (at.page === 2 ? { ...page, acts: [] } : page);
    });
    const link = screen.getAllByRole('link', { name: 'Continue to page 2' })[0]!;
    link.focus();
    await userEvent.click(link);
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Continue to page 2' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(post(20)));
  });
});

describe('the tally store keeps no empty sets', () => {
  test('a key with no listener left is gone', () => {
    const t = createTallies();
    const off = t.subscribe('a', () => {});
    const off2 = t.subscribe('a', () => {});
    expect(t.listening()).toBe(1);
    off();
    expect(t.listening()).toBe(1);
    off2();
    expect(t.listening()).toBe(0);
    t.subscribe('a', () => {})();
    expect(t.listening()).toBe(0);
  });
});

describe('who is browsing', () => {
  test('the thread\'s foot holds "Users browsing this thread", listing the HUD\'s mask', async () => {
    const w = world(2);
    open(w);
    const box = await screen.findByRole('region', { name: 'Users browsing this thread' });
    expect(await within(box).findByRole('link', { name: 'Pipewrench' })).toHaveAttribute('href', `/c/${w.pipe}`);
  });
});

/* ------------------------------------------------------------------ the document ---- */
describe('a thread drawn from its document (the forum-load plan, Task 13)', () => {
  /** The thread's first page as the router would hand it over, with the backend held to the reads a landed page makes. */
  async function landed(w: ReturnType<typeof world>, at: { page?: number; seq?: number } = { page: 1 }, allowed: readonly string[] = [], between?: () => void | Promise<void>, cards: readonly CardUi[] = []) {
    const boot = await w.fake.boot();
    const doc = (await w.fake.threadPage(w.thread, at, 20, cards.map((c) => c.key)))!;
    /* What happens after the server has read the page and before the screen is drawn. */
    await between?.();
    /* The screen reads its drawn pages again once its channels are joined (the catch-up): `threadPage` is its read, and the summary is not. */
    const read = holdReads(w.fake, ['markRead', 'here', 'session', 'threadPage', ...allowed]);
    renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=${at.page ?? 1}`, boot, ...(cards.length > 0 ? { cards } : {}) });
    return { read, doc };
  }

  test('its whole page is in the first render, and nothing is read for it', async () => {
    const w = world(45);
    w.fake.seed.react(w.other, w.spritey, w.ids[1]!, 'fire');
    w.fake.seed.react(w.me, w.pipe, w.ids[0]!, 'tea');
    const { read } = await landed(w);
    /* Synchronously after render: the posts, their authors, the tallies, the player's own reaction, the follow button, the box and the reply form. */
    expect(post(1)).toBeInTheDocument();
    expect(post(20)).toBeInTheDocument();
    expect(within(post(2)).getAllByText('Pipewrench').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Follow this thread' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Users browsing this thread' })).toHaveTextContent('Pipewrench');
    expect(document.querySelector('form.kb-composer')).not.toBeNull();
    expect(within(post(2)).getByText('Fire, 1')).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    await act(async () => { await pause(20); });
    expect(read).toEqual([]);
  });

  test('the reply box is in the first commit, before any passive effect runs', async () => {
    const w = world(45);
    localStorage.setItem(`kb-draft:${w.me}:${w.thread}`, JSON.stringify({ text: 'half a thought', as: null }));
    const seen: (string | null)[] = [];
    function Probe() {
      useLayoutEffect(() => { seen.push(document.querySelector('form.kb-composer textarea, form.kb-composer [role="textbox"]')?.textContent ?? (document.querySelector('form.kb-composer') ? '' : null)); }, []);
      return null;
    }
    const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
    renderIn(w.fake, <><ThreadScreen thread={w.thread} doc={doc} /><Probe /></>, { path: `/t/${w.thread}?page=1`, boot: await w.fake.boot() });
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toBeNull();
    localStorage.clear();
  });

  test('a post written after the server read the document and before the subscription shows with no later live event', async () => {
    const w = world(45);
    clock();
    const { doc } = await landed(w, { page: 3 }, [], async () => { w.fake.seed.post(w.thread, w.pipe, 'post 46'); });
    expect(doc.thread.lastSeq).toBe(45);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(await screen.findByRole('button', { name: '1 new post' })).toBeInTheDocument();
  });

  test('its next page is one threadPage read, on the meter, and nothing else', async () => {
    const w = world(45);
    const board = vi.spyOn(w.fake, 'threadPage');
    const { read } = await landed(w, { page: 1 }, ['threadPage']);
    board.mockClear();
    await userEvent.click(screen.getByRole('link', { name: 'Continue to page 2' }));
    await waitFor(() => expect(post(21)).toBeInTheDocument());
    expect(board).toHaveBeenCalledTimes(1);
    expect(board.mock.calls[0]![0]).toBe(w.thread);
    expect(board.mock.calls[0]![1]).toEqual({ page: 2 });
    expect(read).toEqual([]);
  });

  test('the live channel starts after the first render and a gap is read from the document\'s last seq, with one threadPage read', async () => {
    const w = world(45);
    const listener = tapThread(w.fake);
    const page = vi.spyOn(w.fake, 'threadPage');
    clock();
    const { doc, read } = await landed(w, { page: 3 }, ['acts']);
    expect(doc.thread.lastSeq).toBe(45);
    /* The catch-up (the channels joined) reads the page once; what lands after it is the live channel's, and a gap in it is read from the document's last seq. */
    await screen.findByRole('article', { name: /^Post 45 /u });
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    w.fake.seed.post(w.thread, w.pipe, 'post 46');
    w.fake.seed.post(w.thread, w.spritey, 'post 47');
    w.fake.seed.post(w.thread, w.pipe, 'post 48');
    const last = (await w.fake.acts(w.thread, 48, 48))[0]!;
    page.mockClear();
    deliver(() => listener().onAct?.(last));
    /* The held post is in before the gap's clock starts. */
    await act(async () => {});
    await act(async () => { await vi.advanceTimersByTimeAsync(GAP_FILL_MS + 100); });
    expect(page).toHaveBeenCalledTimes(1);
    expect(page.mock.calls[0]![0]).toBe(w.thread);
    expect(page.mock.calls[0]![1]).toEqual({ seq: 46 });
    expect(read).toEqual([]);
    expect(await screen.findByRole('button', { name: '3 new posts' })).toBeInTheDocument();
  });

  /*
   * The catch-up (the thread catch-up plan, Task 2): once its channels are joined the screen reads the pages it draws again, so whatever
   * landed between the server's read and the join (a play, a back, a spring, an end, an edit, a reaction, a saved state, a play beyond a post) is
   * shown with no later live event. Each `between` writes what nobody hears: a muted seed, or a real write made before the screen subscribes.
   */
  describe('the catch-up reads the drawn pages again', () => {
    const mark = /^Whoops!, 1 play\b/u;
    const article = (n: number) => screen.findByRole('article', { name: new RegExp(`^Post ${n} `, 'u') });

    test('a card played on a shown post in the window shows its mark', async () => {
      const w = world(3);
      await landed(w, { page: 1 }, [], () => { w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' }); });
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
    });

    test('a card set face down in the window shows its back, and one sprung in the window shows revealed', async () => {
      const w = world(3);
      /* A back is drawn until its end, read against the browser's clock while the fake dates its Acts on its own: the browser's is set to the fake's. */
      vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
      /* A back is set on its setter's own post: post 2 is Pipewrench's, posts 1 and 3 are Spritey's. */
      w.fake.seed.set(w.pipe, w.ids[1]!, 'whoops');
      const springing = w.fake.seed.set(w.spritey, w.ids[2]!, 'whoops');
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
      w.fake.seed.set(w.spritey, w.ids[0]!, 'whoops');
      w.fake.seed.spring(springing, { trigger: 'quote', by: w.me });
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=1`, boot });
      const back = (seq: number) => post(seq).querySelector('[data-kb-back]');
      await waitFor(() => expect(back(1)?.getAttribute('data-kb-back')).toBe('down'));
      expect(back(2)?.getAttribute('data-kb-back')).toBe('down');
      expect(back(3)?.getAttribute('data-kb-back')).toBe('sprung');
    });

    test('a play on a shown post that an admin ended in the window (after the document, before the join) is drawn ended', async () => {
      const w = world(3);
      w.fake.seed.admin(w.me);
      const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'live' });
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, ['whoops']))!;
      expect((await w.fake.reverseCard(played)).ok).toBe(true);
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=1`, boot, cards: [fx('whoops')] });
      await article(2);
      await waitFor(() => expect(within(post(2)).queryByTestId('fx-whoops')).toBeNull());
      expect(within(post(2)).getByRole('button', { name: mark })).toBeInTheDocument();
    });

    test('a post edited in the window shows its new words', async () => {
      const w = world(3);
      await landed(w, { page: 1 }, [], async () => { expect((await w.fake.edit(w.ids[1]!, w.pipe, 'post two, mended')).ok).toBe(true); });
      expect(await within(post(2)).findByText('post two, mended')).toBeInTheDocument();
    });

    test('a reaction made in the window shows in the tally', async () => {
      const w = world(3);
      await landed(w, { page: 1 }, [], () => { w.fake.seed.react(w.other, w.spritey, w.ids[1]!, 'fire'); });
      expect(await within(post(2)).findByText('Fire, 1')).toBeInTheDocument();
    });

    test('a saved effect state written in the window is the state shown', async () => {
      const w = world(3);
      const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
      expect((await w.fake.saveEffect(played, w.pipe, { v: 1 })).ok).toBe(true);
      await landed(w, { page: 1 }, [], async () => { w.fake.clock.advance(1000); expect((await w.fake.saveEffect(played, w.pipe, { v: 2 })).ok).toBe(true); }, [fx('whoops')]);
      const wrapped = await within(await article(2)).findByTestId('fx-whoops');
      await waitFor(() => expect(JSON.parse(wrapped.dataset.states!)[played].state).toEqual({ v: 2 }));
    });

    test('a play beyond a post made in the window is drawn, and one in the document that was ended in the window is not', async () => {
      const w = world(3);
      w.fake.seed.admin(w.me);
      const ended = w.fake.seed.reach(w.spritey, 'thread', w.thread, 'whoops', { ends: Date.now() + 86_400_000, message: 'first' });
      const head = () => document.querySelector('.kb-thread-head') as HTMLElement;
      const beyond = /^Whoops!, \d plays?\b.*Opens the cards on this thread\./u;
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
      expect(doc.above.map((x) => x.act.id)).toContain(ended);
      expect((await w.fake.reverseCard(ended)).ok).toBe(true);
      w.fake.seed.reach(w.pipe, 'thread', w.thread, 'whoops', { ends: Date.now() + 86_400_000, message: 'second' });
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=1`, boot });
      /* The head first draws the document's one play; then the read after the join ends it and draws the new one. */
      await waitFor(() => expect(within(head()).getByRole('button', { name: /^Whoops!, 1 play\b.*Opens the cards on this thread\./u })).toBeInTheDocument());
      const lens = async () => {
        await userEvent.click(within(head()).getByRole('button', { name: beyond }));
        const dialog = await screen.findByRole('dialog');
        return dialog;
      };
      const dialog = await lens();
      /* One play, and it is the new one's caster's, not the ended one's. */
      expect(dialog).toHaveTextContent('1 play · Pipewrench');
      expect(dialog).not.toHaveTextContent('Spritey');
    });

    test('the same card play on a page that is not the last is caught up, and no page beyond it is read', async () => {
      const w = world(45);
      const page = vi.spyOn(w.fake, 'threadPage');
      await landed(w, { page: 1 }, [], () => { page.mockClear(); w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' }); });
      await article(2);
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
      await act(async () => { await pause(30); });
      expect(page.mock.calls.map((c) => c[1])).toEqual([{ page: 1 }]);
    });

    test('a post written in the window is held behind the bar, as the thread\'s catch-up always has', async () => {
      const w = world(45);
      clock();
      await landed(w, { page: 3 }, [], async () => { w.fake.seed.post(w.thread, w.pipe, 'post 46'); });
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      expect(await screen.findByRole('button', { name: '1 new post' })).toBeInTheDocument();
      expect(document.getElementById('post-46')).toBeNull();
    });

    test('with joins held nothing is read until the join, and a card played after the mount and before it is caught up by the read the join starts', async () => {
      const w = world(3);
      w.fake.broadcast.holdJoins();
      const page = vi.spyOn(w.fake, 'threadPage');
      await landed(w, { page: 1 }, [], () => { page.mockClear(); });
      await article(2);
      /* Played after the document and after the screen drew, before its channels joined: no listener could hear it. */
      w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
      await act(async () => { await pause(30); });
      expect(page).not.toHaveBeenCalled();
      expect(within(post(2)).queryByRole('button', { name: mark })).toBeNull();
      await act(async () => { w.fake.broadcast.join(); });
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
      expect(page).toHaveBeenCalledTimes(1);
    });

    test('it waits for both channels: the thread\'s joined alone reads nothing', async () => {
      const w = world(3);
      const page = vi.spyOn(w.fake, 'threadPage');
      const reach = w.fake.subscribeReach.bind(w.fake);
      /* The reach channel never reports joined until released. */
      let release: (() => void) | undefined;
      /* Only the listener that asks to hear the join (the thread's) is gated: the player's own reach listener (onSettled) asks nothing of it. */
      w.fake.subscribeReach = (l) => {
        if (!l.onJoined) return reach(l);
        const gated = { ...l, onJoined: () => { release = () => l.onJoined?.(); } };
        return reach(gated);
      };
      await landed(w, { page: 1 }, [], () => { page.mockClear(); });
      await article(2);
      w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
      await act(async () => { await pause(30); });
      expect(page).not.toHaveBeenCalled();
      await act(async () => { release!(); });
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
      expect(page).toHaveBeenCalledTimes(1);
    });

    test('a rejoin reads the drawn pages again, and two rejoins during one run make one more run, not two', async () => {
      const w = world(3);
      const { read } = await landed(w, { page: 1 });
      await article(2);
      await act(async () => { await pause(30); });
      const real = w.fake.threadPage.bind(w.fake);
      let gate!: () => void;
      const held = new Promise<void>((r) => { gate = r; });
      const page = vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => { if (page.mock.calls.length === 1) await held; return real(...a); });
      w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
      await act(async () => { w.fake.broadcast.rejoin(); });
      expect(page).toHaveBeenCalledTimes(1);
      await act(async () => { w.fake.broadcast.rejoin(); w.fake.broadcast.rejoin(); });
      expect(page).toHaveBeenCalledTimes(1);
      await act(async () => { gate(); await pause(30); });
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
      await act(async () => { await pause(30); });
      expect(page).toHaveBeenCalledTimes(2);
      expect(read).toEqual([]);
    });

    /* The thread channel's listener, to tell it alone that it rejoined (the fake's `rejoin` tells every listener, the reach channel's too). */
    const threadChannel = (fake: Fake) => {
      const seen: ThreadListener[] = [];
      const real = fake.subscribeThread.bind(fake);
      fake.subscribeThread = (t, l) => { seen.push(l); return real(t, l); };
      return () => seen.at(-1)!;
    };

    test('a catch-up read that fails is asked again, and lands; after three failures nothing more is asked', async () => {
      const w = world(3);
      const channel = threadChannel(w.fake);
      clock();
      await landed(w, { page: 1 });
      await article(2);
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      const real = w.fake.threadPage.bind(w.fake);
      let failing = 2;
      const page = vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => { if (failing-- > 0) throw new Error('the network went'); return real(...a); });
      w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' });
      await act(async () => { channel().onJoined?.(); });
      expect(page).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(GAP_FILL_MS + 50); });
      expect(page).toHaveBeenCalledTimes(2);
      await act(async () => { await vi.advanceTimersByTimeAsync(GAP_FILL_MS * 2 + 50); });
      expect(page).toHaveBeenCalledTimes(3);
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
      /* Settled: nothing more is asked. */
      await act(async () => { await vi.advanceTimersByTimeAsync(GAP_RETRY_MAX_MS * 3); });
      expect(page).toHaveBeenCalledTimes(3);
    });

    test('three failures end the run quietly: nothing more is asked until the next join', async () => {
      const w = world(3);
      const channel = threadChannel(w.fake);
      clock();
      await landed(w, { page: 1 });
      await article(2);
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      const page = vi.spyOn(w.fake, 'threadPage').mockRejectedValue(new Error('the network went'));
      await act(async () => { channel().onJoined?.(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(GAP_RETRY_MAX_MS * 4); });
      expect(page).toHaveBeenCalledTimes(3);
      expect(screen.queryByRole('alert')).toBeNull();
      await act(async () => { channel().onJoined?.(); });
      expect(page).toHaveBeenCalledTimes(4);
    });

    test('a landed page makes exactly one threadPage read (the catch-up\'s) and no thread read, and the router\'s meter never shows for it', async () => {
      const w = world(3);
      const page = vi.spyOn(w.fake, 'threadPage');
      const summary = vi.spyOn(w.fake, 'thread');
      const tracking: number[] = [];
      function Meter() {
        tracking.push(useNavigation().tracking);
        return null;
      }
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
      page.mockClear();
      holdReads(w.fake, ['markRead', 'here', 'session', 'threadPage']);
      renderIn(w.fake, <><ThreadScreen thread={w.thread} doc={doc} /><Meter /></>, { path: `/t/${w.thread}?page=1`, boot });
      await article(2);
      await waitFor(() => expect(page).toHaveBeenCalledTimes(1));
      await act(async () => { await pause(30); });
      expect(page).toHaveBeenCalledTimes(1);
      expect(page.mock.calls[0]![1]).toEqual({ page: 1 });
      expect(summary).not.toHaveBeenCalled();
      expect(Math.max(...tracking)).toBe(0);
    });

    /* Reads of one page that are answered in an order other than the one they were asked in: each read's answer is taken when it is asked, and given when its gate opens. */
    const gated = (fake: Fake, gates: readonly Promise<void>[]) => {
      const real = fake.threadPage.bind(fake);
      return vi.spyOn(fake, 'threadPage').mockImplementation(async (...a) => {
        const at = gates[vi.mocked(fake.threadPage).mock.calls.length - 1];
        const answer = await real(...a);
        if (at) await at;
        return answer;
      });
    };
    const gate = () => { let open!: () => void; const promise = new Promise<void>((r) => { open = r; }); return { promise, open }; };

    test('an older read of a page that is answered after a newer one does not end a play the newer one held', async () => {
      const w = world(45);
      w.fake.seed.admin(w.me);
      const head = () => document.querySelector('.kb-thread-head') as HTMLElement;
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 2 }, 20, []))!;
      const first = gate();
      /* The catch-up's read of page 2 is asked first and answered last; the reads of pages 1 and 2 again are asked after it and answered at once. */
      gated(w.fake, [first.promise]);
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=2`, boot });
      await article(21);
      await waitFor(() => expect(vi.mocked(w.fake.threadPage)).toHaveBeenCalledTimes(1));
      w.fake.seed.reach(w.spritey, 'thread', w.thread, 'whoops', { ends: Date.now() + 86_400_000, message: 'between' });
      await userEvent.click(screen.getAllByRole('link', { name: 'Page 1' })[0]!);
      await article(1);
      await userEvent.click(screen.getAllByRole('link', { name: 'Page 2' })[0]!);
      await article(21);
      await act(async () => { await pause(50); });
      const beyond = /^Whoops!, 1 play\b.*Opens the cards on this thread\./u;
      expect(await within(head()).findByRole('button', { name: beyond })).toBeInTheDocument();
      await act(async () => { first.open(); await pause(30); });
      expect(within(head()).getByRole('button', { name: beyond })).toBeInTheDocument();
    });

    test('an origin carried by a read asked earlier, answered after a newer one, is not taken', async () => {
      const w = world(3);
      const spun = await w.fake.spin(w.ids[1]!, (await w.fake.myCharacters())[0]!.id, 'Spun off', 'Taking this elsewhere.');
      if (!spun.ok) throw new Error(spun.error);
      const thread = spun.value.thread.id;
      for (let i = 0; i < 30; i++) w.fake.seed.post(thread, w.pipe, `later ${i}`);
      const doc = (await w.fake.threadPage(thread, { page: 1 }, 20, []))!;
      const real = w.fake.threadPage.bind(w.fake);
      const first = gate();
      /* The catch-up's read of page 1 is asked first and answered last, carrying an origin that reads "stale words"; the read of page 1 again, asked after it, is answered at once. */
      const page = vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => {
        const mine = page.mock.calls.length;
        const got = await real(...a);
        if (mine !== 1) return got;
        await first.promise;
        return got?.origin?.act ? { ...got, origin: { ...got.origin, act: { ...got.origin.act, currentPayload: { body: 'stale words' } } } } : got;
      });
      renderIn(w.fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}?page=1` });
      await article(1);
      await waitFor(() => expect(page).toHaveBeenCalledTimes(1));
      await userEvent.click(screen.getAllByRole('link', { name: 'Page 2' })[0]!);
      await article(21);
      await userEvent.click(screen.getAllByRole('link', { name: 'Page 1' })[0]!);
      await article(1);
      await act(async () => { await pause(50); });
      const box = screen.getByRole('group', { name: 'Origin' });
      expect(box).toHaveTextContent('post 2');
      await act(async () => { first.open(); await pause(30); });
      expect(box).not.toHaveTextContent('stale words');
      expect(box).toHaveTextContent('post 2');
    });

    test('a page the reader continues to, read before the join and answered during the catch-up, is caught up too', async () => {
      const w = world(45);
      w.fake.broadcast.holdJoins();
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
      const onContinue = gate();
      const onCatchUp = gate();
      /* The continue's read (the first) is taken before the play; the catch-up's read of page 1 (the second) waits for it to land. */
      gated(w.fake, [onContinue.promise, onCatchUp.promise]);
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=1`, boot });
      await article(1);
      await userEvent.click(screen.getByRole('link', { name: 'Continue to page 2' }));
      await waitFor(() => expect(vi.mocked(w.fake.threadPage)).toHaveBeenCalledTimes(1));
      await act(async () => { await pause(10); });
      w.fake.seed.card(w.spritey, w.ids[21]!, 'whoops', { message: 'oops' });
      await act(async () => { w.fake.broadcast.join(); });
      await waitFor(() => expect(vi.mocked(w.fake.threadPage)).toHaveBeenCalledTimes(2));
      await act(async () => { onContinue.open(); await pause(30); });
      await article(21);
      await act(async () => { onCatchUp.open(); await pause(30); });
      expect(await within(post(22)).findByRole('button', { name: mark })).toBeInTheDocument();
    });

    test('a page read before the join and answered after its catch-up run has finished is caught up by one more run', async () => {
      const w = world(45);
      w.fake.broadcast.holdJoins();
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
      const onContinue = gate();
      /* The continue's read (the first) is answered before the play and given after the run; the catch-up's own read of page 1 is not held. */
      gated(w.fake, [onContinue.promise]);
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=1`, boot });
      await article(1);
      await userEvent.click(screen.getByRole('link', { name: 'Continue to page 2' }));
      await waitFor(() => expect(vi.mocked(w.fake.threadPage)).toHaveBeenCalledTimes(1));
      await act(async () => { await pause(10); });
      w.fake.seed.card(w.spritey, w.ids[21]!, 'whoops', { message: 'oops' });
      await act(async () => { w.fake.broadcast.join(); await pause(50); });
      /* The run read page 1 only (the drawn range then) and is over. */
      expect(vi.mocked(w.fake.threadPage)).toHaveBeenCalledTimes(2);
      await act(async () => { onContinue.open(); await pause(50); });
      await article(21);
      expect(await within(post(22)).findByRole('button', { name: mark })).toBeInTheDocument();
    });

    test('a continue with no join in between asks for no catch-up read', async () => {
      const w = world(45);
      const boot = await w.fake.boot();
      const doc = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
      const spy = vi.spyOn(w.fake, 'threadPage');
      renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}?page=1`, boot });
      await article(1);
      await act(async () => { await pause(50); });
      const start = spy.mock.calls.length;
      await userEvent.click(screen.getByRole('link', { name: 'Continue to page 2' }));
      await article(21);
      await act(async () => { await pause(50); });
      expect(spy.mock.calls.length - start).toBe(1);
    });

    test('it moves nothing the reader is looking at: no scroll, no focus change, no announcement of a post already announced', async () => {
      const w = world(3);
      await landed(w, { page: 1 }, [], () => { w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'oops' }); });
      await article(2);
      const scrolled = vi.mocked(Element.prototype.scrollIntoView).mock.calls.length;
      const focused = document.activeElement;
      expect(await within(post(2)).findByRole('button', { name: mark })).toBeInTheDocument();
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.calls.length).toBe(scrolled);
      expect(document.activeElement).toBe(focused);
      expect(announcer()).toHaveTextContent('');
    });
  });
});

/* ------------------------------------------------------------------------ a post that cannot be quoted ---- */
describe('a post under a no-quote card', () => {
  const stops = {
    ...testInstance,
    cards: testInstance.cards.map((c, i) => (i === 0 ? { ...c, key: 'stopper', name: 'Stopper', play: 'use' as const, gimmick: { kind: 'noQuote' as const }, lasts: { unit: 'day' as const, count: 7 } } : c)),
  };
  /* Post 2 is Spritey's and carries the card; posts 1 and 3 are quotable. */
  function stopped(over: { ends?: string; reversed?: boolean } = {}) {
    const w = world(3, undefined, stops);
    w.fake.seed.admin(w.me);
    w.fake.clock.advance(60_000);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'stopper', { ends: over.ends ?? new Date(Date.now() + 3_600_000).toISOString() });
    return { w, played };
  }
  const quoteOf = (seq: number) => within(post(seq)).queryByRole('button', { name: 'Quote' });
  const openStopped = (w: { fake: Fake; thread: Id }) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: stops });

  test('has no Quote button while the play is live, and its neighbors do', async () => {
    const { w } = stopped();
    openStopped(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    await within(post(2)).findByRole('button', { name: /^Stopper, 1 play\b/u });
    expect(quoteOf(2)).toBeNull();
    expect(quoteOf(1)).not.toBeNull();
    expect(quoteOf(3)).not.toBeNull();
  });

  test('a selection inside it shows no Quote, and one inside a neighbor does', async () => {
    const { w } = stopped();
    openStopped(w);
    await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^Stopper, 1 play\b/u });
    const select = (seq: number) => {
      const text = post(seq).querySelector('.kb-bb')!.firstChild!;
      const range = document.createRange();
      range.setStart(text, 0); range.setEnd(text, 4);
      const selection = window.getSelection()!;
      selection.removeAllRanges(); selection.addRange(range);
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
    };
    select(2);
    await pause(30);
    expect(screen.queryByRole('button', { name: 'Quote the selected text' })).toBeNull();
    select(3);
    expect(await screen.findByRole('button', { name: 'Quote the selected text' })).toBeInTheDocument();
  });

  test('the toolbar\'s Quote is absent when the last post shown is one, and there when it is not', async () => {
    const { w } = stopped();
    openStopped(w);
    await within(await screen.findByRole('article', { name: /^Post 3 /u })).findByRole('button', { name: 'Quote' });
    expect(screen.getByRole('button', { name: 'Quote the last post shown' })).toBeInTheDocument();
    /* A post under the card is the last one shown. */
    const t = world(2, undefined, stops);
    t.fake.clock.advance(60_000);
    t.fake.seed.card(t.spritey, t.ids[1]!, 'stopper', { ends: new Date(Date.now() + 3_600_000).toISOString() });
    cleanup();
    openStopped(t);
    await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^Stopper, 1 play\b/u });
    expect(screen.queryByRole('button', { name: 'Quote the last post shown' })).toBeNull();
  });

  test('with the play ended, or reversed, the button is there', async () => {
    const ended = stopped({ ends: new Date(Date.now() - 60_000).toISOString() });
    openStopped(ended.w);
    /* The mark stays on an ended play: it proves the plays were read before the button is asserted. */
    await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^Stopper, 1 play\b/u });
    expect(quoteOf(2)).not.toBeNull();
  });

  test('a play reversed by an admin leaves the Quote button', async () => {
    const { w, played } = stopped();
    expect((await w.fake.reverseCard(played)).ok).toBe(true);
    openStopped(w);
    /* The mark stays on an ended play: it proves the plays were read before the button is asserted. */
    await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByRole('button', { name: /^Stopper, 1 play\b/u });
    expect(quoteOf(2)).not.toBeNull();
  });
});

/* An admin's end of a card (supabase/migrations/0092_card_end.sql): its layer is off for everyone, whether the page read it ended or heard it end. */
describe('a card an admin ended', () => {
  test('draws no effect on its post, where the same card live beside it does, and its mark stays', async () => {
    const w = world(3);
    w.fake.seed.admin(w.me);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'live' });
    const ended = w.fake.seed.card(w.spritey, w.ids[2]!, 'whoops', { message: 'ended' });
    expect((await w.fake.reverseCard(ended)).ok).toBe(true);
    openWith(w, [fx('whoops')]);
    expect(await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByTestId('fx-whoops')).toHaveAttribute('data-plays', '1:live');
    const third = await screen.findByRole('article', { name: /^Post 3 /u });
    await within(third).findByRole('button', { name: /^Whoops!, 1 play\b/u });
    expect(within(third).queryByTestId('fx-whoops')).toBeNull();
  });

  test('heard on the thread\'s topic while the page is open, it takes the layer off at once', async () => {
    const w = world(3);
    w.fake.seed.admin(w.me);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'whoops', { message: 'live' });
    openWith(w, [fx('whoops')]);
    expect(await within(await screen.findByRole('article', { name: /^Post 2 /u })).findByTestId('fx-whoops')).toBeInTheDocument();
    /* The end comes from the admin's call, not the Lens: only the broadcast carries it to this page. */
    await act(async () => { expect((await w.fake.reverseCard(played)).ok).toBe(true); });
    await waitFor(() => expect(within(post(2)).queryByTestId('fx-whoops')).toBeNull());
  });
});

/* A card's author veil (card notes, Part 3): the post is drawn under the stand-in for every reader, and only its author's player is told it is theirs. */
describe('a post under an author veil', () => {
  const MIN = 60_000;
  const ok = <T,>(value: T) => ({ ok: true as const, value });
  const veiling: Instance = {
    ...testInstance,
    anonymous: { name: 'Nobody', tagline: 'Could be anyone.' },
    cards: [...testInstance.cards, {
      key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'minute', count: 10 }, veil: 'author',
      playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'whodunnit', reaches: ['post'] }, t, e, now),
    }],
  };
  /** Spritey's Whodunnit? on Pipewrench's post 2 (the signed-in player's own), with a third player in the world. */
  async function veiled() {
    const w = world(3, undefined, veiling);
    const third = w.fake.seed.account('third');
    const thirdFace = w.fake.seed.character(third, 'Thirdwheel', 'face');
    w.fake.seed.cards(w.other, { whodunnit: 1 });
    w.fake.signInAs(w.other);
    expect((await w.fake.playCard('whodunnit', w.spritey, w.ids[1]!, {}, '')).ok).toBe(true);
    return { ...w, third, thirdFace };
  }
  const openVeiled = (w: { fake: Fake; thread: Id }) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: veiling });

  test('its author\'s player has Edit and no React on it, though the post is drawn under the stand-in', async () => {
    const w = await veiled();
    w.fake.signInAs(w.me);
    openVeiled(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Nobody$/u });
    expect(await within(second).findByRole('button', { name: 'Edit' })).toBeInTheDocument();
    await within(post(3)).findByRole('button', { name: 'React' });
    expect(within(second).queryByRole('button', { name: 'React' })).toBeNull();
    expect(second).not.toHaveTextContent('Pipewrench');
  });

  test('a reader has neither Edit nor the author\'s name anywhere in the post\'s markup, and can react to it', async () => {
    const w = await veiled();
    w.fake.signInAs(w.third);
    openVeiled(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Nobody$/u });
    expect(await within(second).findByRole('button', { name: 'React' })).toBeInTheDocument();
    expect(within(second).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(second.innerHTML).not.toContain('Pipewrench');
    expect(second.innerHTML).toContain('Nobody');
  });

  test('the page is read again when a veil play arrives, and again at its end', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: world(1).fake.clock.now() });
    const w = world(3, undefined, veiling);
    w.fake.seed.cards(w.me, { whodunnit: 1 });
    vi.setSystemTime(w.fake.clock.now());
    const read = vi.spyOn(w.fake, 'threadPage');
    openVeiled(w);
    expect(await screen.findByRole('article', { name: /^Post 1 by Spritey$/u })).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    const settled = read.mock.calls.length;
    /* A play arrives on the thread's topic: the post is read again, and the stand-in takes its place. */
    await act(async () => { expect((await w.fake.playCard('whodunnit', w.pipe, w.ids[0]!, {}, '')).ok).toBe(true); });
    expect(await screen.findByRole('article', { name: /^Post 1 by Nobody$/u })).toBeInTheDocument();
    expect(read.mock.calls.length).toBeGreaterThan(settled);
    /* At its end the page reads again by itself, and the author shows. */
    const armed = read.mock.calls.length;
    await act(async () => { w.fake.clock.advance(10 * MIN + 1_000); await vi.advanceTimersByTimeAsync(10 * MIN + 2_000); });
    expect(await screen.findByRole('article', { name: /^Post 1 by Spritey$/u })).toBeInTheDocument();
    expect(read.mock.calls.length).toBeGreaterThan(armed);
  });
});

/* A surface on a post (0317): the page carries each surface's cells and live ids; its live Acts are read where a wall is near, and again, for that wall alone, when the channel says it changed. */
describe('a surface on a post', () => {
  const strokes = (input: unknown) => (typeof input === 'object' && input !== null && Array.isArray((input as { strokes?: unknown }).strokes)
    ? ok({ strokes: (input as { strokes: never[] }).strokes, payload: { strokes: (input as { strokes: unknown[] }).strokes } }) : refuse('a drawing holds its strokes as a list'));
  const slab: CardRules<unknown> = {
    key: 'slab', name: 'Slab', alignment: 'salty', rarity: 'common', stack: 1, reaches: ['post'], playPrice: () => 0,
    canApply: (target, effects, _config, now) => landsOn({ key: 'slab', reaches: ['post'] }, target, effects, now),
    validateConfig: (c) => ok(c), surface: { limitKey: 'slab.limit', mostLive: 48, coats: { line: 20, most: 40 }, validateDraw: strokes, validateWash: (input) => (typeof input === 'object' && input !== null && Array.isArray((input as { cuts?: unknown }).cuts) ? ok({ cuts: [], payload: { cuts: [] } }) : refuse('a wash holds its cuts as a list')) },
  };
  const surfaced: Instance = { ...testInstance, cards: [...testInstance.cards, slab as unknown as CardRules], settings: { ...testInstance.settings, cardSettings: { ...testInstance.settings.cardSettings, 'slab.limit': 40 } } };
  const near = new Set<Id>();
  const wallUi = (): CardUi => ({
    key: 'slab', art: { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' }, summary: 'slab', lasts: () => 'Until it ends', effect: () => 'slab',
    Effect: ({ plays, surface, children }) => {
      const play = plays[0]!.id;
      useEffect(() => { if (near.has(play)) surface?.near(); }, [play, surface]);
      return <div data-testid={`wall-${play}`} data-covered={surface?.covered} data-most={surface?.most} data-acts={surface?.acts === null ? 'unread' : surface?.acts?.map((a) => a.kind).join(',')}>{children}</div>;
    },
  });
  const dab = (x: number) => ({ strokes: [{ width: 0.04, aspect: 1, points: [[x, 0.5]] }] });
  function walls() {
    const w = world(4, undefined, surfaced);
    const a = w.fake.seed.card(w.spritey, w.ids[1]!, 'slab');
    const b = w.fake.seed.card(w.spritey, w.ids[2]!, 'slab');
    const c = w.fake.seed.card(w.spritey, w.ids[3]!, 'slab');
    near.clear();
    near.add(a); near.add(b);
    return { ...w, a, b, c };
  }
  const openWalls = (w: { fake: Fake; thread: Id }) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards: [wallUi()], instance: surfaced });

  test('the page\'s surfaces are in its document: a wall far from the viewport is read for its cells and nothing more, and the limit is the card\'s in cells', async () => {
    const w = walls();
    const reads = vi.spyOn(w.fake, 'surfaceActs');
    await w.fake.draw(w.c, w.pipe, dab(0.5));
    openWalls(w);
    const far = await screen.findByTestId(`wall-${w.c}`);
    await waitFor(() => expect(Number(far.getAttribute('data-covered'))).toBeGreaterThan(0));
    expect(far).toHaveAttribute('data-most', '4000');
    expect(far).toHaveAttribute('data-acts', 'unread');
    await waitFor(() => expect(screen.getByTestId(`wall-${w.a}`)).toHaveAttribute('data-acts', ''));
    expect(reads.mock.calls.map((c) => c[0]).sort()).toEqual([w.a, w.b].sort());
  });

  test('a surface broadcast reads that play\'s acts again and no other\'s', async () => {
    const w = walls();
    openWalls(w);
    await waitFor(() => expect(screen.getByTestId(`wall-${w.a}`)).toHaveAttribute('data-acts', ''));
    await waitFor(() => expect(screen.getByTestId(`wall-${w.b}`)).toHaveAttribute('data-acts', ''));
    const reads = vi.spyOn(w.fake, 'surfaceActs');
    reads.mockClear();
    await act(async () => { expect((await w.fake.draw(w.a, w.pipe, dab(0.5))).ok).toBe(true); });
    await waitFor(() => expect(screen.getByTestId(`wall-${w.a}`)).toHaveAttribute('data-acts', 'draw'));
    expect(reads.mock.calls.map((c) => c[0])).toEqual([w.a]);
    expect(screen.getByTestId(`wall-${w.b}`)).toHaveAttribute('data-acts', '');
  });

  test('a surface broadcast for a wall nobody asked to read moves its cells and reads nothing', async () => {
    const w = walls();
    openWalls(w);
    await waitFor(() => expect(screen.getByTestId(`wall-${w.a}`)).toHaveAttribute('data-acts', ''));
    const reads = vi.spyOn(w.fake, 'surfaceActs');
    reads.mockClear();
    await act(async () => { expect((await w.fake.draw(w.c, w.pipe, dab(0.5))).ok).toBe(true); });
    await waitFor(() => expect(Number(screen.getByTestId(`wall-${w.c}`).getAttribute('data-covered'))).toBeGreaterThan(0));
    expect(reads).not.toHaveBeenCalled();
    expect(screen.getByTestId(`wall-${w.c}`)).toHaveAttribute('data-acts', 'unread');
  });
});

describe('where glitter lands in a thread', () => {
  test('a mounted post is registered as a landing place, and one that unmounts lets go of it', async () => {
    const w = world(3);
    const shown = open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(landing.posts.has(second)).toBe(true));
    expect(landing.posts.size).toBe(3);
    shown.unmount();
    expect(landing.posts.size).toBe(0);
  });

  test('a post that comes live is registered, and the one before it keeps its registration', async () => {
    const w = world(2);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(landing.posts.size).toBe(2));
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(w.thread, 3, w.pipe)));
    await screen.findByRole('article', { name: /^Post 3 /u });
    await waitFor(() => expect(landing.posts.size).toBe(3));
    expect(landing.posts.has(post(1))).toBe(true);
  });

  /* Real glitter on the page and on a post cell: a sticky host far off lends flakes, a pointer move drops them where `elementFromPoint` says. */
  const tokens = tokensOf(readFileSync(join(process.cwd(), 'engine/ui/tokens.css'), 'utf8')).light;
  function seedGlitter(): { cell: HTMLElement; undo: () => void } {
    const cell = post(2).querySelector<HTMLElement>('.kb-act-main')!;
    for (const el of [document.body, ...Array.from(post(2).children).filter((c): c is HTMLElement => c instanceof HTMLElement)]) {
      for (const k of ['--kb-bg', ...POST_INK]) el.style.setProperty(k, tokens[k]!);
    }
    const rect = (l: number, t: number, w: number, h: number) => () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t, toJSON() {} });
    cell.getBoundingClientRect = rect(100, 130, 600, 300);
    const source = document.createElement('div');
    source.getBoundingClientRect = rect(5000, 0, 300, 300);
    document.body.append(source);
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
    const realCtx = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
    const realAt = document.elementFromPoint;
    let target: Element = source;
    document.elementFromPoint = () => target;
    vi.stubGlobal('devicePixelRatio', 1);
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const realMedia = window.matchMedia;
    vi.stubGlobal('matchMedia', (q: string) => ({ get matches() { return q.includes('hover: hover'); }, addEventListener() {}, removeEventListener() {} }));
    window.matchMedia = globalThis.matchMedia;
    const flakes = makeFlakes({ seed: 'lend', box: { w: 300, h: 300 }, inks: ['#ff3b4a', '#2fd6ff', '#dfe4ec'], holo: 7, density: 70, glint: '#ffffff' });
    landAll(flakes);
    const unreg = cling.register(source, { sticky: true, flakes });
    let t = 0;
    const pointer = (x: number, y: number, over: Element) => {
      const e = new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true });
      Object.defineProperty(e, 'pointerType', { value: 'mouse' });
      Object.defineProperty(e, 'timeStamp', { value: (t += 1) });
      Object.defineProperty(e, 'target', { value: over });
      return e as PointerEvent;
    };
    const move = (x: number, y: number, over: Element) => window.dispatchEvent(pointer(x, y, over));
    let swept = 0;
    const drop = (x: number, y: number, over: Element) => {
      target = source;
      /* All over the source, each move far from the last: a pickup takes real flakes, so one spot swept twice runs dry. */
      for (let i = 0; i < 400; i++) { const n = swept++, x0 = 5010 + ((n * 37) % 280), y0 = 20 + ((n * 53) % 260); cling.over(pointer(x0, y0, source)); move(x0, y0, source); }
      target = over;
      move(x, y, over);
      for (let ms = 0; (cling.falling() || cling.carried()) && ms < 12000; ms += 16) cling.tick(ms);
    };
    drop(300, 250, cell);
    drop(900, 300, document.body);
    return { cell, undo: () => { unreg(); source.remove(); HTMLCanvasElement.prototype.getContext = realCtx; document.elementFromPoint = realAt; window.matchMedia = realMedia; } };
  }

  test('the thread screen holds the page while it is on screen, and leaving sweeps it: no loose flake, no tile, no cell marked landed', async () => {
    const w = world(2);
    const shown = open(w);
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(landing.pages).toBe(1));
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const seeded = seedGlitter();
    try {
      const was = probe.landed();
      expect(was.cell).toBeGreaterThan(5);
      expect(was.page).toBeGreaterThan(5);
      expect(loose(seeded.cell).length).toBe(was.cell);
      expect(seeded.cell.hasAttribute('data-kb-landed')).toBe(true);
      expect(document.querySelectorAll('canvas[data-kb-landing]').length).toBeGreaterThan(1);
      shown.unmount();
      expect(landing.pages).toBe(0);
      expect(landing.posts.size).toBe(0);
      expect(probe.landed()).toEqual({ effect: 0, cell: 0, page: 0 });
      expect(document.querySelectorAll('canvas[data-kb-landing]')).toHaveLength(0);
      expect(document.querySelectorAll('[data-kb-landed]')).toHaveLength(0);
    } finally {
      seeded.undo();
      cling.reset();
      vi.unstubAllGlobals();
    }
  });

  /* A thread (or the front door) is swapped in the same tree: the page is held by one thread view at a time. */
  function Swap({ docs }: { readonly docs: Record<string, Awaited<ReturnType<Fake['threadPage']>> | typeof SIGNED_OUT_DOC>; }) {
    const [at, setAt] = useState(Object.keys(docs)[0]!);
    (Swap as unknown as { go: (k: string) => void }).go = setAt;
    const [thread] = at.split('|');
    return <ThreadScreen thread={thread!} doc={docs[at]! as never} />;
  }
  const swapTo = (k: string) => act(() => { (Swap as unknown as { go: (k: string) => void }).go(k); });

  test('switching threads releases the old thread\'s page and holds the new one: 1, 0, 1 and never 2', async () => {
    const w = world(2);
    const other = w.fake.seed.thread('general', w.spritey, 'Another thread', 'other 1').thread;
    const boot = await w.fake.boot();
    const a = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
    const b = (await w.fake.threadPage(other, { page: 1 }, 20, []))!;
    renderIn(w.fake, <Swap docs={{ [`${w.thread}|1`]: a, [`${other}|1`]: b }} />, { path: `/t/${w.thread}?page=1`, boot });
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(landing.pages).toBe(1));
    const calls = landing.pageCalls;
    await swapTo(`${other}|1`);
    await screen.findByText('other 1');
    expect(landing.pages).toBe(1);
    expect(landing.pageCalls).toBe(calls + 1);
    expect(screen.queryByRole('article', { name: /^Post 2 /u })).toBeNull();
  });

  test('a reader who signs out leaves the thread: the page is let go, and stays so', async () => {
    const w = world(2);
    const boot = await w.fake.boot();
    const a = (await w.fake.threadPage(w.thread, { page: 1 }, 20, []))!;
    renderIn(w.fake, <Swap docs={{ [`${w.thread}|in`]: a, [`${w.thread}|out`]: SIGNED_OUT_DOC }} />, { path: `/t/${w.thread}?page=1`, boot });
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(landing.pages).toBe(1));
    const calls = landing.pageCalls;
    await swapTo(`${w.thread}|out`);
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(landing.pages).toBe(0);
    expect(landing.posts.size).toBe(0);
    expect(landing.pageCalls).toBe(calls);
    expect(probe.landed()).toEqual({ effect: 0, cell: 0, page: 0 });
  });

  /* The cut line is a direct child of the article, outside the grid's `> *` background, so its own rule must give it the post's color. */
  test('thread.css (source-level guard): the reply cut line holds its own background from a --kb- token', () => {
    const css = readFileSync(join(process.cwd(), 'engine/ui/thread/thread.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const rules = [...css.matchAll(/(?:^|\})\s*\.kb-act-cutline\s*\{([^}]*)\}/gu)].map((m) => m[1]!);
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.some((r) => /background(-color)?:\s*var\(--kb-[a-z0-9-]+\)/u.test(r))).toBe(true);
  });

  /* Source-level guard: jsdom has no layout or stacking, so the stacking of a landed cell can only be asserted on the stylesheet's text. */
  test('thread.css (source-level guard): a landed meta cell keeps a positive stack level over the body, so its hung marks and cue are not trapped under it', () => {
    const css = readFileSync(join(process.cwd(), 'engine/ui/thread/thread.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const rule = /(^|\})\s*\.kb-act-grid\s*>\s*\.kb-act-meta\[data-kb-landed\]\s*\{([^}]*)\}/u.exec(css);
    expect(rule, 'a rule for .kb-act-grid > .kb-act-meta[data-kb-landed]').not.toBeNull();
    const z = /z-index:\s*(\d+)/u.exec(rule![2]!);
    expect(z, 'with a z-index').not.toBeNull();
    expect(Number(z![1])).toBeGreaterThan(0);
    /* Over the body's own level, which the body takes so a moment's glow covers the actions (and the postbit's gear is under it). */
    const main = [...css.matchAll(/(?:^|\})\s*\.kb-act-main\s*\{([^}]*)\}/gu)].map((m) => /z-index:\s*(-?\d+)/u.exec(m[1]!)?.[1]).find((v) => v !== undefined);
    expect(Number(z![1])).toBeGreaterThan(Number(main ?? 0));
  });
});

/* A reply a play in force draws under its post (Line Cutter, 0348): the reply keeps its own number, empty on its own page, and is drawn under the post it answers. */
describe('a reply cut in under its post', () => {
  const must = <T,>(a: { ok: true; value: T } | { ok: false; error: string }): T => {
    if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
    return a.value;
  };
  const replying: Instance = { ...testInstance, cards: [...testInstance.cards, testCutter], settings: { ...testInstance.settings, postMaxLength: 50 } };
  /** The thread of `acts` posts, `Pipewrench`'s cutter played on post 3 with the words given (none: not played yet), and an admin for ending it. */
  async function cutWorld(acts = 45, played: string | null = 'Excuse me.', perPage?: number) {
    const w = world(acts, undefined, replying);
    const root = w.fake.seed.account('root');
    w.fake.seed.admin(root);
    w.fake.seed.cards(w.me, { cutter: 3 });
    const cast = (parent: Id, body: string) => w.fake.playCard('cutter', w.pipe, parent, {}, '', undefined, undefined, undefined, { body });
    const play = played === null ? null : must(await cast(w.ids[2]!, played));
    return { ...w, root, cast, play, perPage, replyId: play ? (play.payload.reply as Id) : null };
  }
  const openCut = (w: { fake: Fake; thread: Id; perPage?: number | undefined }, hash = '', query = '') =>
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}${query}${hash}`, instance: replying, ...(w.perPage ? { settings: { postsPerPage: w.perPage } } : {}) });

  test('the 45-post thread draws the reply under post 3 with its line and its heading, and not on page 3', async () => {
    const w = await cutWorld();
    const { unmount } = openCut(w);
    const reply = await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    expect(reply).toBe(post(46));
    expect(reply).toBe(post(3).nextElementSibling);
    expect(reply).toHaveAttribute('data-kb-under', '');
    expect(reply).not.toHaveAttribute('data-kb-seq');
    expect(within(reply).getByText('Cut in line under post 3')).toBeInTheDocument();
    expect(within(reply).getByText('Excuse me.')).toBeInTheDocument();
    expect(within(reply).getByRole('link', { name: 'Permalink to post #46' })).toHaveAttribute('href', threadHref(w.thread, 1, 46));
    /* The same postbit, controls and reactions as any post. */
    expect(within(reply).getByRole('button', { name: 'Spin thread' })).toBeInTheDocument();
    expect(within(reply).getByRole('button', { name: 'Quote' })).toBeInTheDocument();
    /* The post it answers draws none of it. */
    expect(within(post(3)).queryByText(/Cut in line/u)).toBeNull();
    unmount();
    openCut(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 45 /u });
    expect(document.getElementById('post-46')).toBeNull();
    expect(post(41)).toBeInTheDocument();
  });

  test('a page whose every number is cut draws its pager and no post, without error', async () => {
    const w = await cutWorld(3, null, 1);
    must(await w.cast(w.ids[0]!, 'First!'));
    must(await w.cast(w.ids[1]!, 'Second.'));
    openCut(w, '', '?page=4');
    await screen.findByRole('navigation', { name: 'Pages, top' });
    expect(document.querySelectorAll('article.kb-act')).toHaveLength(0);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.kb-thread')).not.toHaveAttribute('aria-busy', 'true');
  });

  test('a reply cut in live nests under its post without ever appearing at the tail', async () => {
    const w = await cutWorld(10, null);
    openCut(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    const orderOf = () => [...document.querySelectorAll('.kb-acts > article.kb-act')].map((a) => a.id);
    expect(orderOf()).toHaveLength(10);
    const seen: string[][] = [];
    const watch = new MutationObserver(() => seen.push(orderOf()));
    watch.observe(document.querySelector('.kb-acts')!, { childList: true });
    await act(async () => { must(await w.cast(w.ids[2]!, 'Cut in.')); });
    const reply = await screen.findByRole('article', { name: 'Post 11 by Pipewrench, cut in under post 3' });
    watch.disconnect();
    expect(reply).toBe(post(3).nextElementSibling);
    expect(orderOf()).toEqual(['post-1', 'post-2', 'post-3', 'post-11', 'post-4', 'post-5', 'post-6', 'post-7', 'post-8', 'post-9', 'post-10']);
    /* Whenever it was in the table it was under post 3, never after post 10. */
    for (const order of seen) if (order.includes('post-11')) expect(order[order.indexOf('post-11') - 1]).toBe('post-3');
    expect(screen.queryByRole('button', { name: /new post/u })).toBeNull();
  });

  test('a tally on it and a card played on it reach it where it sits, and a card is a mark on it as on any post', async () => {
    const w = await cutWorld();
    const tapped = tapThread(w.fake);
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    deliver(() => tapped().onTally?.(w.replyId!, { fire: 2 }));
    /* Its own author's post, so the reaction is a figure and not a button. */
    await waitFor(() => expect(within(post(46)).getByText('Fire, 2')).toBeInTheDocument());
    expect(within(post(3)).queryByText(/^Fire, /u)).toBeNull();
    deliver(() => tapped().onAct?.(live(w.thread, null as unknown as number, w.pipe, { kind: 'card', seq: null, targetActId: w.replyId!, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' }, createdAt: '2026-10-29T21:16:00Z' })));
    expect(await within(post(46)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' })).toBeInTheDocument();
    expect(within(post(3)).queryByRole('button', { name: /^Whoops!, / })).toBeNull();
  });

  test('the end of its play drops the reply to its number when that page is shown, and an edit of it reaches it where it sits', async () => {
    const w = await cutWorld(45, 'Excuse me.', 50);
    const heard = tapThread(w.fake)();
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    expect(post(45).nextElementSibling).toBeNull();
    /* A live edit of the nested reply is the post again under its own id. */
    const edited = { ...(await w.fake.act(w.replyId!))!, currentPayload: { body: 'Excuse me, please.' }, editedAt: '2026-10-29T13:00:00Z' };
    deliver(() => heard.onAct!(edited));
    expect(await within(post(46)).findByText('Excuse me, please.')).toBeInTheDocument();
    expect(post(46)).toBe(post(3).nextElementSibling);
    w.fake.signInAs(w.root);
    await act(async () => { must(await w.fake.reverseCard(w.play!.id)); });
    await waitFor(() => expect(post(46)).toBe(post(45).nextElementSibling));
    expect(post(46)).not.toHaveAttribute('data-kb-under');
    expect(post(46)).toHaveAttribute('data-kb-seq', '46');
    expect(within(post(46)).queryByText(/Cut in line/u)).toBeNull();
    expect(post(3).nextElementSibling).toBe(post(4));
  });

  test('the end of its play on a page that is not showing its number only takes it from under the post', async () => {
    const w = await cutWorld();
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    w.fake.signInAs(w.root);
    await act(async () => { must(await w.fake.reverseCard(w.play!.id)); });
    await waitFor(() => expect(document.getElementById('post-46')).toBeNull());
    expect(post(3).nextElementSibling).toBe(post(4));
    /* The page holds its number again: a reload of page 3 shows it. */
    cleanup();
    openCut(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 46 /u });
  });

  test('a link to its number opens that number\'s page, then the page of the post it is under, at it, with it focused', async () => {
    const w = await cutWorld();
    openCut(w, '#post-46', '?page=3');
    const reply = await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await waitFor(() => expect(document.activeElement).toBe(reply));
    expect(window.location.search + window.location.hash).toBe('?page=1#post-46');
    expect(post(3)).toBeInTheDocument();
    expect(document.getElementById('post-41')).toBeNull();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1)).toBe(reply);
  });

  test('seeing it marks nothing read when the reader is behind it, and marks it when it is the next unread number', async () => {
    const w = await cutWorld();
    const spy = vi.spyOn(w.fake, 'markRead');
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await watched(post(46));
    clock();
    see(post(46));
    await debounced();
    expect(spy).not.toHaveBeenCalled();
    /* Posts 1 to 20 seen: the reader is at 20, and 46 is still forty-odd numbers away. */
    see(post(20));
    await debounced();
    see(post(46));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([20]);
    cleanup();
    /* A reader who has read to 45: 46 is the next number, and seeing it reads it. */
    await w.fake.markRead(w.thread, 45, null);
    spy.mockClear();
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await watched(post(46));
    see(post(46));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([46]);
  });

  /** The thread's `under` events, kept as they come and held back from the screen while `hold`, and delivered by hand: the order of a play's events is the test's. */
  function underTap(fake: Fake) {
    let listener: ThreadListener | undefined;
    let holding = false;
    /* The tap is of the broadcast's own order: the answer's echo of the reply (the adapter's) would deliver it first. */
    fake.broadcast.echoAnswers(false);
    const kept: Parameters<NonNullable<ThreadListener['onUnder']>>[] = [];
    let joined = false;
    const real = fake.subscribeThread.bind(fake);
    fake.subscribeThread = (t, l) => {
      listener = l;
      return real(t, { ...l, onJoined: () => { joined = true; l.onJoined?.(); }, onUnder: (...a) => { kept.push(a); if (!holding) l.onUnder?.(...a); } });
    };
    /* The screen subscribes in an effect and the fake's listener joins a microtask later, so an event sent before that is lost: a test waits for the join first (with joins held, it releases them). */
    const listening = async () => { await act(async () => { fake.broadcast.join(); }); await waitFor(() => expect(joined).toBe(true)); };
    return { kept, listening, hold: (on: boolean) => { holding = on; }, send: (a: Parameters<NonNullable<ThreadListener['onUnder']>>) => deliver(() => listener!.onUnder!(...a)) };
  }
  const order = () => [...document.querySelectorAll('.kb-acts > article.kb-act')].map((a) => a.id);

  test('a reply the reader saw while behind it is read when they read on to the last ordinary post, and the thread is not left "1 unread"', async () => {
    const w = await cutWorld(45, 'Excuse me.', 50);
    const spy = vi.spyOn(w.fake, 'markRead');
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await watched(post(46));
    clock();
    see(post(46));
    await debounced();
    expect(spy).not.toHaveBeenCalled();
    see(post(45));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([46]);
  });

  test('a reply the reader never saw is not read by reading the last ordinary post', async () => {
    const w = await cutWorld(45, 'Excuse me.', 50);
    const spy = vi.spyOn(w.fake, 'markRead');
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await watched(post(45));
    clock();
    see(post(45));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([45]);
  });

  test('a cut reply that was not seen is not stepped over by seeing the one after it', async () => {
    const w = await cutWorld(45, null, 50);
    must(await w.cast(w.ids[2]!, 'First.'));
    must(await w.cast(w.ids[4]!, 'Second.'));
    await w.fake.markRead(w.thread, 45, null);
    const spy = vi.spyOn(w.fake, 'markRead');
    openCut(w);
    await screen.findByRole('article', { name: 'Post 47 by Pipewrench, cut in under post 5' });
    await watched(post(47));
    clock();
    see(post(47));
    await debounced();
    expect(spy).not.toHaveBeenCalled();
    /* Seen after it, the first is the next number, and both are read. */
    see(post(46));
    await debounced();
    expect(spy.mock.calls.map((c) => c[1])).toEqual([47]);
  });

  test('a link to the first unread number, when that is a cut reply, goes through the hop to its parent\'s page and the reply', async () => {
    const w = await cutWorld();
    await w.fake.markRead(w.thread, 45, null);
    /* What the board\'s "first unread" link holds for a thread read to 45: number 46, on its own number\'s page. */
    openCut(w, '#post-46', `?page=${pageOf(46, 20)}`);
    const reply = await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await waitFor(() => expect(document.activeElement).toBe(reply));
  });

  test('?page=last, where the last post is cut in under another, opens the page of that post at the reply', async () => {
    const w = await cutWorld();
    openCut(w, '', '?page=last');
    const reply = await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await waitFor(() => expect(document.activeElement).toBe(reply));
    expect(window.location.search + window.location.hash).toBe('?page=1#post-46');
  });

  test('"Jump to latest" leads to the last number that is not cut in under a post', async () => {
    const w = await cutWorld(3, null, 1);
    must(await w.cast(w.ids[0]!, 'First!'));
    openCut(w);
    await screen.findByRole('navigation', { name: 'Pages, top' });
    expect(within(screen.getByRole('navigation', { name: 'Pages, top' })).getByRole('link', { name: 'Jump to latest' })).toHaveAttribute('href', threadHref(w.thread, 3, 3));
  });

  test('the last page, when every number on it is cut, draws its pager and no post', async () => {
    const w = await cutWorld(3, null, 1);
    must(await w.cast(w.ids[0]!, 'First!'));
    openCut(w, '', '?page=4');
    await screen.findByRole('navigation', { name: 'Pages, top' });
    expect(document.querySelectorAll('article.kb-act')).toHaveLength(0);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.kb-thread')).not.toHaveAttribute('aria-busy', 'true');
  });

  test('a page read asked before a play and answered after its live reply leaves the reply nested, never at the tail', async () => {
    const w = await cutWorld(10, null);
    openCut(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    /* The first read after the rejoin is answered with the page as it stood then, after the play and its reply have been heard. */
    const real = w.fake.threadPage.bind(w.fake);
    let gate: (() => void) | undefined;
    const asked = vi.fn();
    w.fake.threadPage = async (...a: Parameters<Fake['threadPage']>) => {
      /* No other read answers: what the stale one did is what stays. */
      w.fake.threadPage = () => new Promise(() => {});
      const snapshot = await real(...a);
      asked();
      await new Promise<void>((resolve) => { gate = resolve; });
      return snapshot;
    };
    await act(async () => { w.fake.broadcast.rejoin(); });
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await act(async () => { must(await w.cast(w.ids[2]!, 'Cut in.')); });
    await screen.findByRole('article', { name: 'Post 11 by Pipewrench, cut in under post 3' });
    await act(async () => { gate!(); await pause(50); });
    expect(post(3).nextElementSibling).toBe(post(11));
    expect(order()).toEqual(['post-1', 'post-2', 'post-3', 'post-11', 'post-4', 'post-5', 'post-6', 'post-7', 'post-8', 'post-9', 'post-10']);
    expect(screen.queryByRole('button', { name: /new post/u })).toBeNull();
  });

  test('a "Continue" read asked while the play was in force and answered after its end draws the reply at its number, not missing', async () => {
    const w = await cutWorld(45, 'Excuse me.');
    /* The reader is the admin who ends the play, so the screen is not reloaded for another account. */
    w.fake.signInAs(w.root);
    openCut(w);
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    await userEvent.click(screen.getAllByRole('link', { name: 'Continue to page 2' })[0]!);
    await screen.findByRole('article', { name: /^Post 40 /u });
    /* The read of page 3 is answered with the page as it stood while the play was in force: number 46 empty, the reply under post 3. */
    const real = w.fake.threadPage.bind(w.fake);
    let gate: (() => void) | undefined;
    const asked = vi.fn();
    w.fake.threadPage = async (...a: Parameters<Fake['threadPage']>) => {
      /* Only this one read is held, and no other read answers: what it does is what stays. */
      w.fake.threadPage = () => new Promise(() => {});
      const snapshot = await real(...a);
      asked();
      await new Promise<void>((resolve) => { gate = resolve; });
      return snapshot;
    };
    await userEvent.click(screen.getAllByRole('link', { name: 'Continue to page 3' })[0]!);
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await act(async () => { must(await w.fake.reverseCard(w.play!.id)); await pause(20); });
    await act(async () => { gate!(); await pause(50); });
    await screen.findByRole('article', { name: /^Post 45 /u });
    const reply = post(46);
    expect(reply).not.toBeNull();
    expect(reply).not.toHaveAttribute('data-kb-under');
    expect(reply.previousElementSibling).toBe(post(45));
  });

  test('an under event heard before the post\'s page is loaded nests the reply once when that page is', async () => {
    const w = await cutWorld(45, null);
    const heard = underTap(w.fake);
    w.fake.broadcast.holdJoins();
    openCut(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 45 /u });
    await heard.listening();
    await act(async () => { must(await w.cast(w.ids[2]!, 'Excuse me.')); });
    expect(heard.kept).toHaveLength(1);
    expect(document.getElementById('post-46')).toBeNull();
    await userEvent.click(within(screen.getAllByRole('navigation', { name: 'Pages, top' })[0]!).getByRole('link', { name: 'Page 1' }));
    await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    expect(document.querySelectorAll('#post-46')).toHaveLength(1);
    expect(post(3).nextElementSibling).toBe(post(46));
  });

  test('the caster\'s own reply nests from the play\'s answer alone, with the broadcast held back: under its post, never at the tail', async () => {
    const w = await cutWorld(10, null);
    openCut(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    w.fake.broadcast.hold();
    await act(async () => { must(await w.cast(w.ids[2]!, 'Cut in.')); await pause(20); });
    await screen.findByRole('article', { name: 'Post 11 by Pipewrench, cut in under post 3' });
    expect(post(3).nextElementSibling).toBe(post(11));
    expect(order().at(-1)).toBe('post-10');
    /* The held broadcast comes late and changes nothing. */
    await act(async () => { w.fake.broadcast.flush(); await pause(20); });
    expect(order().filter((id) => id === 'post-11')).toHaveLength(1);
    expect(post(3).nextElementSibling).toBe(post(11));
    expect(order().at(-1)).toBe('post-10');
  });

  test('an under event heard twice nests the reply once', async () => {
    const w = await cutWorld(10, null);
    const heard = underTap(w.fake);
    w.fake.broadcast.holdJoins();
    openCut(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await heard.listening();
    await act(async () => { must(await w.cast(w.ids[2]!, 'Cut in.')); });
    await screen.findByRole('article', { name: 'Post 11 by Pipewrench, cut in under post 3' });
    heard.send(heard.kept[0]!);
    heard.send(heard.kept[0]!);
    await act(async () => { await pause(20); });
    expect(document.querySelectorAll('#post-11')).toHaveLength(1);
    expect(order()).toEqual(['post-1', 'post-2', 'post-3', 'post-11', 'post-4', 'post-5', 'post-6', 'post-7', 'post-8', 'post-9', 'post-10']);
  });

  test('the end of a play heard before its under event keeps the reply out from under its post: it is at its number', async () => {
    const w = await cutWorld(10, null);
    const heard = underTap(w.fake);
    w.fake.broadcast.holdJoins();
    heard.hold(true);
    openCut(w);
    await screen.findByRole('article', { name: /^Post 10 /u });
    await heard.listening();
    const play = must(await w.cast(w.ids[2]!, 'Cut in.'));
    w.fake.signInAs(w.root);
    await act(async () => { must(await w.fake.reverseCard(play.id)); await pause(20); });
    expect(heard.kept).toHaveLength(1);
    heard.send(heard.kept[0]!);
    await act(async () => { await pause(20); });
    expect(post(11)).toBeNull();
    /* The reply is an Act at its number: the page read says so. */
    cleanup();
    openCut(w);
    await screen.findByRole('article', { name: /^Post 11 /u });
    expect(post(11)).not.toHaveAttribute('data-kb-under');
    expect(post(11).previousElementSibling).toBe(post(10));
  });

  test('a page\'s kept plays are taken into the plays store with the page\'s own: the mark is on the post', async () => {
    const w = world(5);
    const card = live(w.thread, null as unknown as number, w.pipe, { kind: 'card', seq: null, targetActId: w.ids[1]!, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' }, createdAt: '2026-10-29T21:16:00Z' });
    const real = w.fake.threadPage.bind(w.fake);
    w.fake.threadPage = async (...a: Parameters<Fake['threadPage']>) => {
      const page = await real(...a);
      return page && { ...page, kept: [...page.kept, { play: card.id, reach: 'thread' as const, target: w.thread, endsAt: '2026-10-29T21:20:00Z', act: card }] };
    };
    open(w);
    await screen.findByRole('article', { name: /^Post 5 /u });
    expect(await within(post(2)).findByRole('button', { name: 'Whoops!, 1 play. Opens the cards on this post.' })).toBeInTheDocument();
  });

  test('a selection inside the nested reply quotes that reply', async () => {
    const w = await cutWorld();
    openCut(w);
    const reply = await screen.findByRole('article', { name: 'Post 46 by Pipewrench, cut in under post 3' });
    const box = await screen.findByRole('textbox', { name: 'Your reply' });
    const body = reply.querySelector('[data-kb-cell="words"] .kb-bb')!;
    act(() => {
      window.getSelection()!.setBaseAndExtent(body.firstChild!, 0, body.firstChild!, 6);
      document.dispatchEvent(new Event('selectionchange'));
    });
    /* Wait for the offer by a cheap look, not a role query: a role query over this 46-post page is one long task under a slow start, which keeps the offer's settling timer from running before the query gives up. */
    await waitFor(() => expect(document.querySelector('.kb-selection-quote')).not.toBeNull(), { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Quote the selected text' }));
    expect(box).toHaveValue(`[quote=${w.replyId}]Excuse[/quote]\n`);
  });

  test('the end of a play whose reply is numbered below the page shown only lets the number go: the reply is not put above the page\'s first post', async () => {
    const w = await cutWorld(45, null);
    const heard = tapThread(w.fake)();
    openCut(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 45 /u });
    /* A reply numbered 12 drawn under post 42 (a number this page never holds), heard and then ended. */
    const reply = live(w.thread, 12, w.pipe);
    deliver(() => heard.onUnder!(w.ids[41]!, 'play-below', reply));
    await screen.findByRole('article', { name: 'Post 12 by Pipewrench, cut in under post 42' });
    deliver(() => heard.onAct!(live(w.thread, null as unknown as number, null, { kind: 'card_end', seq: null, targetActId: 'play-below', payload: {}, currentPayload: {} })));
    await waitFor(() => expect(document.getElementById('post-12')).toBeNull());
    expect(document.querySelector('.kb-acts > article.kb-act')).toBe(post(41));
  });

  test('a reply heard under a play a cutting card ended goes to the tail, as under a reversed play', async () => {
    const w = await cutWorld(45, null);
    const heard = tapThread(w.fake)();
    openCut(w, '', '?page=3');
    await screen.findByRole('article', { name: /^Post 45 /u });
    const at = '2026-10-29T21:16:00Z';
    const card = (payload: Record<string, unknown>) => live(w.thread, null as unknown as number, w.pipe, { kind: 'card', seq: null, targetActId: w.ids[41]!, payload, currentPayload: payload, createdAt: at });
    deliver(() => heard.onAct!(card({ card: 'whoops', layer: 1 })));
    const gimmick = card({ card: 'whoops', layer: 1 });
    deliver(() => heard.onAct!(gimmick));
    deliver(() => heard.onAct!(card({ card: 'whoops', instant: true, cut: { play: gimmick.id, card: 'whoops' } })));
    /* The plays are taken in once their casters are read. */
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const reply = live(w.thread, 12, w.pipe);
    deliver(() => heard.onUnder!(w.ids[41]!, gimmick.id, reply));
    /* A reply under a play still in force is nested, which also says the one before has been handled by then. */
    deliver(() => heard.onUnder!(w.ids[42]!, 'play-in-force', live(w.thread, 13, w.pipe)));
    await screen.findByRole('article', { name: 'Post 13 by Pipewrench, cut in under post 43' });
    expect(screen.queryByRole('article', { name: 'Post 12 by Pipewrench, cut in under post 42' })).toBeNull();
  });

  test('is axe clean, nested', async () => {
    /* Four posts, not 45: axe's first scan costs by the size of the whole page, and on 45 posts it ran past the test's limit in the mutation check (#2324). */
    const w = await cutWorld(4);
    openCut(w);
    const reply = await screen.findByRole('article', { name: 'Post 5 by Pipewrench, cut in under post 3' });
    const found = await axeViolations(reply);
    expect(describeViolations(found)).toBe('');
    expect(await axeViolations(post(3).parentElement!)).toEqual([]);
  });
});

/* A board card played in a thread (0438) is no post: its Act sits in the thread on no number, and the page carries it (`boardCards`) from its first Act to the next page's first, so a line in the log's words is drawn under the newest post before it. */
describe('a board card played in this thread', () => {
  const HOUR = 3_600_000;
  const quake: CardRules = { key: 'bcquake', name: 'Bc Quake', alignment: 'salty', rarity: 'legendary', reaches: ['board'], lasts: { unit: 'day', count: 1 }, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn(quake, t, e, now) };
  const instance: Instance = { ...testInstance, cards: [...testInstance.cards, quake] };
  /** Six posts an hour apart (3 to a page); cards after post 2 and post 4, and one after the last post. */
  async function cardWorld() {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const base = fake.clock.now() - 12 * HOUR;
    const { thread } = fake.seed.thread('general', spritey, 'A board card thread', 'post 1', { at: base + HOUR });
    for (let i = 2; i <= 6; i++) fake.seed.post(thread, i % 2 ? spritey : pipe, `post ${i}`, { at: base + (i + 1) * HOUR });
    const general = (await fake.boards()).find((b) => b.slug === 'general')!;
    const card = (hours: number) => fake.seed.reach(pipe, 'board', general.id, 'bcquake', { thread, at: base + hours * HOUR, ends: base + (hours + 1) * HOUR });
    const cards = [card(3.5), card(5.5), card(9.5)];
    fake.signInAs(me);
    return { fake, thread, cards, general };
  }
  const line = (card: Id) => document.querySelector(`[data-kb-boardcard="${card}"]`) as HTMLElement | null;

  test('the page of the posts a card was played among carries it, and the other pages do not', async () => {
    const w = await cardWorld();
    const one = await w.fake.threadPage(w.thread, { page: 1 }, 3, []);
    const two = await w.fake.threadPage(w.thread, { page: 2 }, 3, []);
    expect(one!.boardCards.map((c) => c.id)).toEqual([w.cards[0]]);
    expect(two!.boardCards.map((c) => c.id)).toEqual([w.cards[1], w.cards[2]]);
  });

  test('a line in the log\'s words stands right under the newest post before it, on the right page', async () => {
    const w = await cardWorld();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, settings: { postsPerPage: 3 } });
    const one = await screen.findByRole('article', { name: /^Post 2 /u });
    const card = line(w.cards[0]!);
    expect(card).not.toBeNull();
    expect(card).toHaveTextContent('Pipewrench played Bc Quake on General.');
    expect(one.nextElementSibling).toBe(card);
    expect(line(w.cards[1]!)).toBeNull();
    cleanup();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}?page=2`, instance, settings: { postsPerPage: 3 } });
    const four = await screen.findByRole('article', { name: /^Post 4 /u });
    expect(four.nextElementSibling).toBe(line(w.cards[1]!));
    const last = await screen.findByRole('article', { name: /^Post 6 /u });
    expect(last.nextElementSibling).toBe(line(w.cards[2]!));
    expect(line(w.cards[0]!)).toBeNull();
    /* Its reactions and a Spin come with the line. */
    expect(within(line(w.cards[1]!)!).getByRole('button', { name: 'Spin thread from Bc Quake on General' })).toBeInTheDocument();
  });

  test('paging to another page in one mount leaves the old page\'s lines behind, and paging back brings them back', async () => {
    const w = await cardWorld();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, settings: { postsPerPage: 3 } });
    await screen.findByRole('article', { name: /^Post 2 /u });
    expect(line(w.cards[0]!)).not.toBeNull();
    await userEvent.click(screen.getAllByRole('link', { name: 'Page 2' })[0]!);
    const four = await screen.findByRole('article', { name: /^Post 4 /u });
    expect(four.nextElementSibling).toBe(line(w.cards[1]!));
    /* Card 0 was played before every post this page shows: it is on page 1, and drawn under no post here. */
    expect(line(w.cards[0]!)).toBeNull();
    expect(document.querySelectorAll('[data-kb-boardcard]')).toHaveLength(2);
    await userEvent.click(screen.getAllByRole('link', { name: 'Page 1' })[0]!);
    const two = await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(two.nextElementSibling).toBe(line(w.cards[0]!)));
    expect(line(w.cards[1]!)).toBeNull();
  });
});

describe('the page\'s title', () => {
  test('a thread sets the document\'s title to its title as the heading shows it and the site\'s', async () => {
    document.title = 'before';
    const w = world(2);
    open(w);
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(document.title).toBe(`${heading.textContent} - Test`);
    expect(heading.textContent).toBe('A long thread');
  });
});

/* ------------------------------------------------------------ the debut band (docs/plans/2026-12-15-debut-band-plan.md, Task 7) ---- */
describe('the debut band', () => {
  const bands = () => [...document.querySelectorAll<HTMLElement>('[data-kb-debut]')];
  /** A character that has made no Act of its own, owned by the other account: a newcomer, which the page does not hold until an Act of theirs is heard. */
  const newcomer = (w: ReturnType<typeof world>, name = 'Newbie') => w.fake.seed.character(w.other, name, 'face');
  /** The Act a post the fake holds is, as a live listener hears it. */
  const heard = async (w: ReturnType<typeof world>, id: Id): Promise<Act> => (await w.fake.actsById([id]))[0]!;
  const playedBy = (w: ReturnType<typeof world>, who: Id): Act => live(w.thread, null as unknown as number, who, { kind: 'card', seq: null, targetActId: w.ids[0]!, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' }, createdAt: '2026-10-29T21:16:00Z' });

  test('a band stands before the post an author entered by, and none before their other posts', async () => {
    const w = world(3);
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(bands()).toHaveLength(2);
    for (const b of bands()) {
      expect(b).toHaveAttribute('data-kb-event', '');
      expect(b).toHaveClass('kb-act', 'kb-act-debut');
      expect(b.querySelector('.kb-event-window')).not.toBeNull();
      expect(b.tagName).not.toBe('ARTICLE');
    }
    expect(bands()[0]!.nextElementSibling).toBe(post(1));
    expect(bands()[1]!.nextElementSibling).toBe(post(2));
    expect(post(3).previousElementSibling).toBe(post(2));
  });

  test('a staff character\'s first post draws none', async () => {
    const w = world(1);
    const boss = w.fake.seed.staff('boss', 'The Boss', 'boss');
    const staffed = w.fake.seed.thread('announcements', null, 'Staff thread', 'The System opens.');
    w.fake.seed.staffPost(boss, staffed.thread, 'A word from the staff.');
    renderIn(w.fake, <LoadedThread thread={staffed.thread} />, { path: `/t/${staffed.thread}` });
    await screen.findByRole('article', { name: /^Post 2 by The Boss/u });
    expect(bands()).toHaveLength(0);
    expect(post(2).previousElementSibling).toBe(post(1));
  });

  test('a person whose entrance is no post (a reveal came first) has none before their post', async () => {
    const w = world(1);
    w.fake.seed.reveal(w.pipe, w.thread, { class: 'heel' });
    w.fake.seed.post(w.thread, w.pipe, 'after the reveal');
    open(w);
    await screen.findByRole('article', { name: /^Post 3 /u });
    expect(bands()).toHaveLength(1);
    expect(bands()[0]!.nextElementSibling).toBe(post(1));
    expect(post(3).previousElementSibling).toBe(post(2));
  });

  test('the band has no reactions and the post it stands before has its own', async () => {
    const w = world(1);
    w.fake.seed.tally(w.ids[0]!, { fire: 2 });
    open(w);
    const first = await screen.findByRole('article', { name: /^Post 1 /u });
    const band = bands()[0]!;
    expect(band.nextElementSibling).toBe(first);
    expect(band.querySelector('.kb-reactions, [data-kb-reaction]')).toBeNull();
    expect(within(band).queryByRole('button', { name: /Fire/u })).toBeNull();
    expect(within(first).getByRole('button', { name: /^Fire, 2/u })).toBeInTheDocument();
  });

  test('a band that is drawn again with its post (a live reaction on it) is the same element', async () => {
    const w = world(1);
    const tapped = tapThread(w.fake);
    open(w);
    await screen.findByRole('article', { name: /^Post 1 /u });
    const before = bands()[0]!;
    deliver(() => tapped().onTally?.(w.ids[0]!, { fire: 1 }));
    await waitFor(() => expect(within(post(1)).getByRole('button', { name: /^Fire, 1/u })).toBeInTheDocument());
    expect(bands()).toEqual([before]);
    expect(bands()[0]!.isConnected).toBe(true);
  });

  test('a first spin draws the band before it, as a first post does', async () => {
    const w = world(3);
    const spinner = w.fake.seed.character(w.me, 'Spinner', 'face');
    const spun = await w.fake.spin(w.ids[1]!, spinner, 'Spun off', 'Taking this elsewhere.');
    if (!spun.ok) throw new Error(spun.error);
    renderIn(w.fake, <LoadedThread thread={spun.value.thread.id} />, { path: `/t/${spun.value.thread.id}` });
    const first = await screen.findByRole('article', { name: /^Post 1 by Spinner/u });
    expect(bands()).toHaveLength(1);
    expect(first.previousElementSibling).toBe(bands()[0]);
  });

  describe('live', () => {
    test('a first post from an author the page holds as not entered draws the band before it, and their second post does not', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      const read = vi.spyOn(w.fake, 'entrances');
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      /* The page comes to hold the newcomer by a play of theirs, which is no entrance. */
      deliver(() => tapped().onAct?.(playedBy(w, newbie)));
      await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
      read.mockClear();
      const before = bands().length;
      deliver(() => tapped().onAct?.(live(w.thread, 3, newbie)));
      const first = await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      expect(bands()).toHaveLength(before + 1);
      expect(first.previousElementSibling).toBe(bands().at(-1));
      deliver(() => tapped().onAct?.(live(w.thread, 4, newbie)));
      const second = await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
      expect(second.previousElementSibling).toBe(first);
      expect(bands()).toHaveLength(before + 1);
      expect(read).not.toHaveBeenCalled();
    });

    test('a first post from an author the page did not hold, whose entrances read names it, draws the band', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      const before = bands().length;
      const written = w.fake.seed.post(w.thread, newbie, 'hello, I am new');
      const act = await heard(w, written);
      deliver(() => tapped().onAct?.(act));
      const first = await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      expect(bands()).toHaveLength(before + 1);
      expect(first.previousElementSibling).toBe(bands().at(-1));
    });

    test('an unmask from an author the page holds as not entered makes them entered, so their next post draws no band', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      const read = vi.spyOn(w.fake, 'entrances');
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      deliver(() => tapped().onAct?.(playedBy(w, newbie)));
      await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
      const before = bands().length;
      deliver(() => tapped().onAct?.(live(w.thread, 3, newbie, { kind: 'unmask', payload: { class: 'face' }, currentPayload: { class: 'face' } })));
      await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      deliver(() => tapped().onAct?.(live(w.thread, 4, newbie)));
      const next = await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
      expect(bands()).toHaveLength(before);
      expect(next.previousElementSibling).toBe(post(3));
    });

    test('two first posts from the same new author, close together and the later one first, draw one band, before the earlier', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      const before = bands().length;
      const a = await heard(w, w.fake.seed.post(w.thread, newbie, 'first'));
      const b = await heard(w, w.fake.seed.post(w.thread, newbie, 'second'));
      deliver(() => { tapped().onAct?.(b); tapped().onAct?.(a); });
      await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
      const earlier = await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      expect(bands()).toHaveLength(before + 1);
      expect(earlier.previousElementSibling).toBe(bands().at(-1));
      expect(post(4).previousElementSibling).toBe(earlier);
    });

    test('a first post that arrives while the read for its author is still in flight draws one band, before it, whatever that read said', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      /* The read was answered before the post was written: it says the newcomer has not entered. */
      vi.spyOn(w.fake, 'entrances').mockImplementationOnce(async (ids) => { await gate; return ids.map((character) => ({ character, entrance: null, entered: false, returns: [], returning: false })); });
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      const before = bands().length;
      deliver(() => tapped().onAct?.(playedBy(w, newbie)));
      const a = await heard(w, w.fake.seed.post(w.thread, newbie, 'first'));
      const b = await heard(w, w.fake.seed.post(w.thread, newbie, 'second'));
      deliver(() => { tapped().onAct?.(a); tapped().onAct?.(b); });
      release();
      await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
      const first = await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      expect(bands()).toHaveLength(before + 1);
      expect(first.previousElementSibling).toBe(bands().at(-1));
      expect(post(4).previousElementSibling).toBe(first);
    });

    test('two first posts heard the later one first, from an author the page holds as not entered, draw one band, before the earlier', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      const read = vi.spyOn(w.fake, 'entrances');
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      deliver(() => tapped().onAct?.(playedBy(w, newbie)));
      await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
      await act(async () => {});
      const before = bands().length;
      const a = await heard(w, w.fake.seed.post(w.thread, newbie, 'first'));
      const b = await heard(w, w.fake.seed.post(w.thread, newbie, 'second'));
      deliver(() => { tapped().onAct?.(b); tapped().onAct?.(a); });
      await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
      const earlier = await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      expect(bands()).toHaveLength(before + 1);
      expect(earlier.previousElementSibling).toBe(bands().at(-1));
      expect(post(4).previousElementSibling).toBe(earlier);
    });

    test('an author the entrances read does not name has entered: their first post draws no band', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      vi.spyOn(w.fake, 'entrances').mockResolvedValue([]);
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      const before = bands().length;
      deliver(() => tapped().onAct?.(live(w.thread, 3, newbie)));
      const first = await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
      expect(bands()).toHaveLength(before);
      expect(first.previousElementSibling).toBe(post(2));
    });

    test('a post from an author who could not be read is still drawn, with no band', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      const real = w.fake.characters.bind(w.fake);
      vi.spyOn(w.fake, 'characters').mockImplementation(async (ids) => real(ids.filter((id) => id !== newbie)));
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      const before = bands().length;
      deliver(() => tapped().onAct?.(live(w.thread, 3, newbie)));
      await screen.findByRole('article', { name: /^Post 3 /u });
      expect(bands()).toHaveLength(before);
    });

    test('an unmask from an author who entered by a post leaves their band where it was', async () => {
      const w = world(2);
      const tapped = tapThread(w.fake);
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      expect(bands()).toHaveLength(2);
      deliver(() => tapped().onAct?.(live(w.thread, 3, w.pipe, { kind: 'unmask', payload: { class: 'heel' }, currentPayload: { class: 'heel' } })));
      await screen.findByRole('article', { name: /^Post 3 by Pipewrench/u });
      expect(bands()).toHaveLength(2);
      expect(post(2).previousElementSibling).toBe(bands()[1]);
    });

    test('an Act that is neither a post, a spin, an unmask nor a Turn is no entrance', async () => {
      const w = world(2);
      const newbie = newcomer(w);
      const tapped = tapThread(w.fake);
      const read = vi.spyOn(w.fake, 'entrances');
      open(w);
      await screen.findByRole('article', { name: /^Post 2 /u });
      see(sentinel(), true);
      deliver(() => tapped().onAct?.(playedBy(w, newbie)));
      await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
      await act(async () => {});
      const before = bands().length;
      deliver(() => tapped().onAct?.(live(w.thread, 3, newbie, { kind: 'move' })));
      await act(async () => { await pause(50); });
      deliver(() => tapped().onAct?.(live(w.thread, 4, newbie)));
      await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
      expect(bands()).toHaveLength(before + 1);
      expect(post(4).previousElementSibling).toBe(bands().at(-1));
    });

    describe('against what a page read says', () => {
      const okAnswer = <T,>(value: T) => ({ ok: true as const, value });
      const veiling: Instance = {
        ...testInstance,
        anonymous: { name: 'Nobody', tagline: 'Could be anyone.' },
        cards: [...testInstance.cards, {
          key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'minute', count: 10 }, veil: 'author',
          playPrice: () => 0, validateConfig: (c) => okAnswer(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'whodunnit', reaches: ['post'] }, t, e, now),
        }],
      };
      const openVeiling = (w: { fake: Fake; thread: Id }) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: veiling });
      /** Plays a Whodunnit? as `owner` on `post`, then signs back in as the reader: the screen hears it on the thread's topic and reads the page again. */
      const veilOn = async (w: ReturnType<typeof world>, owner: Id, as: string, target: Id) => {
        w.fake.seed.cards(as, { whodunnit: 1 });
        w.fake.signInAs(as);
        expect((await w.fake.playCard('whodunnit', owner, target, {}, '')).ok).toBe(true);
        w.fake.signInAs(w.me);
      };

      test('a veil that goes up on the post an author entered by takes the entrance back, so their next post draws the band', async () => {
        const w = world(2, undefined, veiling);
        const newbie = newcomer(w);
        const tapped = tapThread(w.fake);
        const read = vi.spyOn(w.fake, 'entrances');
        openVeiling(w);
        await screen.findByRole('article', { name: /^Post 2 /u });
        see(sentinel(), true);
        deliver(() => tapped().onAct?.(playedBy(w, newbie)));
        await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
        const before = bands().length;
        const written = w.fake.seed.post(w.thread, newbie, 'hello, I am new');
        deliver(() => tapped().onAct?.(live(w.thread, 3, newbie, { id: written })));
        await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
        expect(bands()).toHaveLength(before + 1);
        /* A veil goes up on that post: it is the stand-in's in every read, and the author has not entered. */
        await act(async () => { await veilOn(w, newbie, w.other, written); });
        await screen.findByRole('article', { name: /^Post 3 by Nobody$/u });
        expect(bands()).toHaveLength(before);
        const next = await heard(w, w.fake.seed.post(w.thread, newbie, 'a second try'));
        deliver(() => tapped().onAct?.(next));
        const fourth = await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
        await waitFor(() => expect(bands()).toHaveLength(before + 1));
        expect(fourth.previousElementSibling).toBe(bands().at(-1));
      });

      test('a read answered stale after a live unmask does not make the author unentered again', async () => {
        const w = world(2, undefined, veiling);
        const newbie = newcomer(w);
        const tapped = tapThread(w.fake);
        const read = vi.spyOn(w.fake, 'entrances');
        openVeiling(w);
        await screen.findByRole('article', { name: /^Post 2 /u });
        see(sentinel(), true);
        deliver(() => tapped().onAct?.(playedBy(w, newbie)));
        await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
        const before = bands().length;
        deliver(() => tapped().onAct?.(live(w.thread, 3, newbie, { kind: 'unmask', payload: { class: 'face' }, currentPayload: { class: 'face' } })));
        await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
        /* The page is read again (a veil on another post), and the read was answered before the unmask: it says the newcomer has not entered. */
        const real = w.fake.threadPage.bind(w.fake);
        const [character] = await w.fake.characters([newbie]);
        const page = vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => {
          const doc = (await real(...a))!;
          return { ...doc, people: [...doc.people.filter((p) => p.character.id !== newbie), { character: character!, posts: 0, standing: 0, reveals: [], turns: [], placements: [], entrance: null, entered: false, returns: [], returning: false }] };
        });
        await act(async () => { await veilOn(w, w.spritey, w.other, w.ids[0]!); });
        await waitFor(() => expect(page).toHaveBeenCalled());
        await act(async () => {});
        deliver(() => tapped().onAct?.(live(w.thread, 4, newbie)));
        const next = await screen.findByRole('article', { name: /^Post 4 by Newbie/u });
        expect(next.previousElementSibling).toBe(post(3));
      });

      test('a page read that is stale about a post the author is shown on does not take back the entrance a live post gave', async () => {
        const w = world(2, undefined, veiling);
        const newbie = newcomer(w);
        const tapped = tapThread(w.fake);
        const read = vi.spyOn(w.fake, 'entrances');
        openVeiling(w);
        await screen.findByRole('article', { name: /^Post 2 /u });
        see(sentinel(), true);
        deliver(() => tapped().onAct?.(playedBy(w, newbie)));
        await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
        await act(async () => {});
        const before = bands().length;
        const written = w.fake.seed.post(w.thread, newbie, 'hello, I am new');
        deliver(() => tapped().onAct?.(live(w.thread, 3, newbie, { id: written })));
        await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
        expect(bands()).toHaveLength(before + 1);
        /* The page is read again (a veil on another post), and the read was answered before the post: it says the newcomer has not entered, though the post is on the page by them. */
        const real = w.fake.threadPage.bind(w.fake);
        const [character] = await w.fake.characters([newbie]);
        const page = vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => {
          const doc = (await real(...a))!;
          return { ...doc, people: [...doc.people.filter((p) => p.character.id !== newbie), { character: character!, posts: 0, standing: 0, reveals: [], turns: [], placements: [], entrance: null, entered: false, returns: [], returning: false }] };
        });
        await act(async () => { await veilOn(w, w.spritey, w.other, w.ids[0]!); });
        await waitFor(() => expect(page).toHaveBeenCalled());
        await act(async () => {});
        /* The veil takes the band of the first post (its author is shown as the stand-in there); the newcomer's stays. */
        expect(bands()).toHaveLength(before);
        expect(post(3).previousElementSibling).toBe(bands().at(-1));
      });

      test('an entrance taken back by a veil is read once: a page read again after it reads the author no more', async () => {
        const w = world(2, undefined, veiling);
        const newbie = newcomer(w);
        const tapped = tapThread(w.fake);
        const read = vi.spyOn(w.fake, 'entrances');
        openVeiling(w);
        await screen.findByRole('article', { name: /^Post 2 /u });
        see(sentinel(), true);
        deliver(() => tapped().onAct?.(playedBy(w, newbie)));
        await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(newbie))).toBe(true));
        await act(async () => {});
        const written = w.fake.seed.post(w.thread, newbie, 'hello, I am new');
        deliver(() => tapped().onAct?.(live(w.thread, 3, newbie, { id: written })));
        await screen.findByRole('article', { name: /^Post 3 by Newbie/u });
        const reads = () => read.mock.calls.filter(([ids]) => ids.includes(newbie)).length;
        const page = vi.spyOn(w.fake, 'threadPage');
        await act(async () => { await veilOn(w, newbie, w.other, written); });
        await screen.findByRole('article', { name: /^Post 3 by Nobody$/u });
        await waitFor(() => expect(page).toHaveBeenCalled());
        await act(async () => { await pause(50); });
        const once = reads();
        const pages = page.mock.calls.length;
        /* Another veil, on another post: the page is read again, and the author's entrance is not asked for again. */
        await act(async () => { await veilOn(w, w.spritey, w.other, w.ids[0]!); });
        await waitFor(() => expect(page.mock.calls.length).toBeGreaterThan(pages));
        await act(async () => { await pause(50); });
        expect(reads()).toBe(once);
      });
    });
  });
});

/* ------------------------------------------------------------ the re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 2) ---- */
describe('the re-debut', () => {
  const bands = () => [...document.querySelectorAll<HTMLElement>('[data-kb-debut]')];
  const eyebrow = (band: Element) => band.querySelector('.kb-event-kind')?.textContent;
  const redebuts = () => bands().filter((b) => eyebrow(b) === 'Re-debut');
  const okAnswer = <T,>(value: T) => ({ ok: true as const, value });
  const veiling: Instance = {
    ...adoptionInstance,
    anonymous: { name: 'Nobody', tagline: 'Could be anyone.' },
    cards: [...adoptionInstance.cards, {
      key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'minute', count: 10 }, veil: 'author',
      playPrice: () => 0, validateConfig: (c) => okAnswer(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'whodunnit', reaches: ['post'] }, t, e, now),
    }],
  };
  type World = ReturnType<typeof poundWorld>;
  /** `character` given up by `from` and placed with `to`, a month later than whatever came before; the viewer is signed in after. */
  async function adopt(w: World, character: Id = w.mask, from: string = w.giver, to: string = w.writer) {
    w.fake.clock.advance(30 * 86_400_000);
    w.fake.signInAs(from);
    const gave = await w.fake.giveUp(character);
    if (!gave.ok) throw new Error(gave.error);
    w.fake.signInAs(to);
    const wrote = await w.fake.writeLetter(character, 'face', 'Pick me.');
    if (!wrote.ok) throw new Error(wrote.error);
    w.fake.clock.advance(60_000);
    w.fake.closeFile(character, 'placed', to, 'Off you go.');
    w.fake.clock.advance(60_000);
    w.fake.signInAs(w.viewer);
    return gave.value.thread!;
  }
  const write = (w: World, text: string, who: Id = w.mask) => { w.fake.clock.advance(60_000); return w.fake.seed.post(w.thread, who, text, { at: w.fake.now() }); };
  const heard = async (w: World, id: Id): Promise<Act> => (await w.fake.actsById([id]))[0]!;
  const openPound = (w: World, instance: Instance = adoptionInstance) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance });
  const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
  /** Opens the thread and waits for its posts, at the bottom of it. */
  async function opened(w: World, seq: number, instance?: Instance) {
    openPound(w, instance);
    await article(seq);
    see(sentinel(), true);
  }
  const stale = { entrance: null, entered: true, returns: [], returning: true } as const;
  /**
   * The placement of an adoption from the Pound's thread, handed to the open one here in place of hearing it there. A placement is told only to the readers of the
   * thread it is in, so any other thread learns of an adoption from its next read. It has no number, which keeps it out of the feed, whose numbers are this thread's.
   */
  const placementHeard = async (w: World, pound: Id): Promise<Act> => ({ ...(await w.fake.acts(pound, 1, 20)).find((a) => a.kind === 'placement')!, seq: null });

  test('a page with a return draws a Re-debut before it, and none before the character\'s later post', async () => {
    const w = poundWorld();
    write(w, 'old self');
    await adopt(w);
    write(w, 'new hands');
    write(w, 'still here');
    openPound(w);
    await article(4);
    expect(redebuts()).toHaveLength(1);
    expect(redebuts()[0]!.nextElementSibling).toBe(post(3));
    expect(redebuts()[0]!.querySelector('.kb-event-said')).toHaveTextContent('Spritey re-debuts.');
    expect(post(4).previousElementSibling).toBe(post(3));
  });

  test('adopted twice in one thread: two bands, each before its own post', async () => {
    const w = poundWorld();
    write(w, 'old self');
    await adopt(w);
    write(w, 'new hands');
    await adopt(w, w.mask, w.writer, w.giver);
    write(w, 'home again');
    openPound(w);
    await article(4);
    expect(redebuts().map((b) => b.nextElementSibling)).toEqual([post(3), post(4)]);
  });

  describe('live', () => {
    test('a post from an author the page holds as returning draws the band before it, and their next post does not', async () => {
      const w = poundWorld();
      write(w, 'old self');
      await adopt(w);
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      expect(redebuts()).toHaveLength(0);
      const first = await heard(w, write(w, 'new hands'));
      deliver(() => tapped().onAct?.(first));
      const third = await article(3);
      expect(redebuts()).toEqual([third.previousElementSibling]);
      const next = await heard(w, write(w, 'still here'));
      deliver(() => tapped().onAct?.(next));
      const fourth = await article(4);
      expect(redebuts()).toHaveLength(1);
      expect(fourth.previousElementSibling).toBe(third);
    });

    test('a post from a returning author the page did not hold draws the band', async () => {
      const w = poundWorld();
      await adopt(w);
      const tapped = tapThread(w.fake);
      await opened(w, 1);
      const first = await heard(w, write(w, 'new hands'));
      deliver(() => tapped().onAct?.(first));
      const second = await article(2);
      await waitFor(() => expect(redebuts()).toEqual([second.previousElementSibling]));
    });

    test('a reveal or an announced Turn ends returning with no band', async () => {
      for (const how of ['unmask', 'announce'] as const) {
        const w = poundWorld();
        write(w, 'old self');
        await adopt(w);
        const tapped = tapThread(w.fake);
        await opened(w, 2);
        w.fake.clock.advance(60_000);
        const id = how === 'unmask' ? w.fake.seed.reveal(w.mask, w.thread, { at: w.fake.now() }) : w.fake.seed.announceTurn(w.mask, w.thread, { class: 'heel', at: w.fake.now() });
        const said = await heard(w, id);
        deliver(() => tapped().onAct?.(said));
        await article(3);
        const next = await heard(w, write(w, 'new hands'));
        deliver(() => tapped().onAct?.(next));
        await article(4);
        expect(redebuts(), how).toHaveLength(0);
        cleanup();
      }
    });

    test('an Act that is neither a post, a spin, a reveal nor a Turn is no return, so the next post draws the band', async () => {
      const w = poundWorld();
      write(w, 'old self');
      await adopt(w);
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      const other = await heard(w, write(w, 'stands in for the move'));
      deliver(() => tapped().onAct?.({ ...other, kind: 'move' }));
      await act(async () => {});
      const next = await heard(w, write(w, 'new hands'));
      deliver(() => tapped().onAct?.(next));
      const fourth = await article(4);
      await waitFor(() => expect(redebuts()).toEqual([fourth.previousElementSibling]));
    });

    test('a placement heard live makes its character returning, so their next post draws the band', async () => {
      const w = poundWorld();
      write(w, 'old self');
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      const pound = await adopt(w);
      const placement = await placementHeard(w, pound);
      deliver(() => tapped().onAct?.(placement));
      await act(async () => {});
      const first = await heard(w, write(w, 'new hands'));
      deliver(() => tapped().onAct?.(first));
      const third = await article(3);
      await waitFor(() => expect(redebuts()).toEqual([third.previousElementSibling]));
    });

    test('a placement that chose nobody does not', async () => {
      const w = poundWorld();
      write(w, 'old self');
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      w.fake.clock.advance(60_000);
      w.fake.signInAs(w.giver);
      const gave = await w.fake.giveUp(w.mask);
      if (!gave.ok) throw new Error(gave.error);
      w.fake.signInAs(w.writer);
      expect((await w.fake.writeLetter(w.mask, 'face', 'Pick me.')).ok).toBe(true);
      w.fake.clock.advance(60_000);
      w.fake.closeFile(w.mask, 'nobody', undefined, 'No.');
      w.fake.signInAs(w.giver);
      expect((await w.fake.reclaim(w.mask)).ok).toBe(true);
      w.fake.signInAs(w.viewer);
      const placement = await placementHeard(w, gave.value.thread!);
      deliver(() => tapped().onAct?.(placement));
      await act(async () => {});
      const next = await heard(w, write(w, 'back'));
      deliver(() => tapped().onAct?.(next));
      await article(3);
      await act(async () => {});
      expect(redebuts()).toHaveLength(0);
    });

    test('an adoption heard live of a character held here takes the class it had revealed off its post at once', async () => {
      const w = poundWorld();
      write(w, 'old self');
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      const shown = () => post(2).querySelector('.kb-group-bar[data-kb-class]');
      const placement = await placementHeard(w, await adopt(w));
      /* What the month gone by redraws is redrawn first, and the class is looked for as soon as the adoption is taken: a redraw for anything else would take it off too. */
      await act(async () => { await pause(50); });
      expect(shown()).not.toBeNull();
      await act(async () => { tapped().onAct?.(placement); });
      expect(shown()).toBeNull();
    });

    test('a first post whose veil ends is the entrance again, and the band already drawn on the next post says Re-debut', async () => {
      const w = poundWorld(veiling);
      const fresh = w.fake.seed.character(w.giver, 'Newbie', 'face', { at: w.fake.now() });
      const entrance = write(w, 'hello', fresh);
      await adopt(w, fresh);
      w.fake.seed.cards(w.writer, { whodunnit: 1 });
      w.fake.signInAs(w.writer);
      const played = await w.fake.playCard('whodunnit', fresh, entrance, {}, '');
      if (!played.ok) throw new Error(played.error);
      w.fake.signInAs(w.viewer);
      write(w, 'new hands', fresh);
      const tapped = tapThread(w.fake);
      await opened(w, 3, veiling);
      const band = () => post(3).previousElementSibling!;
      expect(eyebrow(band())).toBe('Debut');
      const ended = await heard(w, w.fake.seed.cardEnd(played.value.id));
      deliver(() => tapped().onAct?.(ended));
      await waitFor(() => expect(eyebrow(band())).toBe('Re-debut'));
      expect(band()).toHaveTextContent('Newbie re-debuts.');
    });

    test('a page read answered before the post and arriving after it leaves the one band on the first post', async () => {
      const w = poundWorld();
      write(w, 'old self');
      await adopt(w);
      let channel: ThreadListener | undefined;
      const subscribe = w.fake.subscribeThread.bind(w.fake);
      w.fake.subscribeThread = (t, l) => { channel = l; return subscribe(t, l); };
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      const first = await heard(w, write(w, 'new hands'));
      deliver(() => tapped().onAct?.(first));
      await article(3);
      const second = await heard(w, write(w, 'still here'));
      deliver(() => tapped().onAct?.(second));
      await article(4);
      const band = redebuts()[0]!;
      const real = w.fake.threadPage.bind(w.fake);
      let answered = false;
      vi.spyOn(w.fake, 'threadPage').mockImplementation(async (...a) => {
        const doc = (await real(...a))!;
        answered = true;
        return { ...doc, people: doc.people.map((p) => (p.character.id === w.mask ? { ...p, ...stale, posts: 0 } : p)) };
      });
      /* The channel joins again: the page is read again. */
      deliver(() => channel!.onJoined?.());
      await waitFor(() => expect(answered).toBe(true));
      await act(async () => { await pause(50); });
      /* Another character's post redraws the thread, so what the stale read put on the postbit is on the screen. */
      const other = await heard(w, write(w, 'meanwhile', w.other));
      deliver(() => tapped().onAct?.(other));
      await article(5);
      expect(redebuts()).toEqual([band]);
      expect(band.nextElementSibling).toBe(post(3));
    });

    test('an entrances read answered before the post and arriving after it draws one band, before the first post', async () => {
      const w = poundWorld();
      await adopt(w);
      const tapped = tapThread(w.fake);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      vi.spyOn(w.fake, 'entrances').mockImplementationOnce(async (ids) => { await gate; return ids.map((character) => ({ character, ...stale })); });
      await opened(w, 1);
      const a = await heard(w, write(w, 'new hands'));
      const b = await heard(w, write(w, 'still here'));
      deliver(() => { tapped().onAct?.(a); tapped().onAct?.(b); });
      release();
      await article(3);
      const second = await article(2);
      expect(redebuts()).toEqual([second.previousElementSibling]);
    });

    test('two posts heard the later one first settle the band on the earlier', async () => {
      const w = poundWorld();
      write(w, 'old self');
      await adopt(w);
      const tapped = tapThread(w.fake);
      await opened(w, 2);
      const a = await heard(w, write(w, 'new hands'));
      const b = await heard(w, write(w, 'still here'));
      deliver(() => tapped().onAct?.(b));
      await article(4);
      deliver(() => tapped().onAct?.(a));
      const third = await article(3);
      await waitFor(() => expect(redebuts()).toEqual([third.previousElementSibling]));
    });

    test('a veil that goes up on the return takes it back, and the next post draws the band', async () => {
      for (const held of [true, false]) {
        const w = poundWorld(veiling);
        if (held) write(w, 'old self');
        await adopt(w);
        const tapped = tapThread(w.fake);
        const read = vi.spyOn(w.fake, 'entrances');
        const n = held ? 2 : 1;
        await opened(w, n, veiling);
        const written = write(w, 'new hands');
        const first = await heard(w, written);
        deliver(() => tapped().onAct?.(first));
        await article(n + 1);
        await waitFor(() => expect(redebuts()).toHaveLength(1));
        w.fake.seed.cards(w.writer, { whodunnit: 1 });
        w.fake.signInAs(w.writer);
        const played = await w.fake.playCard('whodunnit', w.mask, written, {}, '');
        expect(played.ok).toBe(true);
        w.fake.signInAs(w.viewer);
        await screen.findByRole('article', { name: new RegExp(`^Post ${n + 1} by Nobody$`, 'u') });
        await act(async () => { await pause(50); });
        expect(redebuts(), `held: ${held}`).toHaveLength(0);
        /* An author the page names has what the server gives them from the page itself, and is not read again. */
        if (held) expect(read.mock.calls.filter(([ids]) => ids.includes(w.mask))).toHaveLength(0);
        const next = await heard(w, write(w, 'a second try'));
        deliver(() => tapped().onAct?.(next));
        const second = await article(n + 2);
        await waitFor(() => expect(redebuts(), `held: ${held}`).toEqual([second.previousElementSibling]));
        cleanup();
      }
    });

    const cutting: Instance = { ...adoptionInstance, cards: [...adoptionInstance.cards, testCutter] };
    /** `who`, played by `owner`, cuts a reply in under post 1: the reply is `who`'s post, heard on `under` alone. The reader stays signed in as `owner`. */
    async function cutIn(w: World, who: Id, owner: string) {
      w.fake.seed.cards(owner, { cutter: 1 });
      w.fake.clock.advance(60_000);
      const first = (await w.fake.acts(w.thread, 1, 5))[0]!;
      await act(async () => {
        const played = await w.fake.playCard('cutter', who, first.id, {}, '', undefined, undefined, undefined, { body: 'Excuse me.' });
        if (!played.ok) throw new Error(played.error);
      });
      await screen.findByRole('article', { name: /cut in under post 1$/u });
    }

    test('a return that is a reply cut in under a post ends returning, so the next post draws no band', async () => {
      const w = poundWorld(cutting);
      write(w, 'old self');
      await adopt(w);
      w.fake.signInAs(w.writer);
      const tapped = tapThread(w.fake);
      await opened(w, 2, cutting);
      await cutIn(w, w.mask, w.writer);
      const next = await heard(w, write(w, 'still here'));
      deliver(() => tapped().onAct?.(next));
      await article(4);
      await act(async () => {});
      expect(redebuts()).toHaveLength(0);
    });

    test('a first post that is a reply cut in under a post is the entrance, so the next post draws no debut band', async () => {
      const w = poundWorld(cutting);
      const fresh = w.fake.seed.character(w.writer, 'Newbie', 'face', { at: w.fake.now() });
      const tapped = tapThread(w.fake);
      const read = vi.spyOn(w.fake, 'entrances');
      w.fake.signInAs(w.writer);
      await opened(w, 1, cutting);
      /* Held as not entered before the reply is written, by a play of theirs, which is no entrance. */
      const played = live(w.thread, null as unknown as number, fresh, { kind: 'card', seq: null, targetActId: (await w.fake.acts(w.thread, 1, 5))[0]!.id, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' } });
      deliver(() => tapped().onAct?.(played));
      await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(fresh))).toBe(true));
      await act(async () => {});
      await cutIn(w, fresh, w.writer);
      const before = bands().length;
      const next = await heard(w, write(w, 'again', fresh));
      deliver(() => tapped().onAct?.(next));
      const third = await article(3);
      await act(async () => {});
      expect(bands()).toHaveLength(before);
      expect(third.previousElementSibling).not.toHaveAttribute('data-kb-debut');
    });

    test('a veil on a return the page was read with, its author no longer on the page, is read again, and the next post draws the band', async () => {
      for (const which of ['return', 'entrance'] as const) {
        const w = poundWorld(veiling);
        const who = which === 'return' ? w.mask : w.fake.seed.character(w.writer, 'Newbie', 'face', { at: w.fake.now() });
        if (which === 'return') await adopt(w);
        const written = write(w, 'first here', who);
        const tapped = tapThread(w.fake);
        const read = vi.spyOn(w.fake, 'entrances');
        await opened(w, 2, veiling);
        expect(bands().at(-1)!.nextElementSibling).toBe(post(2));
        const veil = async (owner: Id, target: Id) => {
          w.fake.seed.cards(w.writer, { whodunnit: 1 });
          w.fake.signInAs(w.writer);
          expect((await w.fake.playCard('whodunnit', owner, target, {}, '')).ok).toBe(true);
          w.fake.signInAs(w.viewer);
        };
        await act(async () => { await veil(who, written); });
        await screen.findByRole('article', { name: /^Post 2 by Nobody$/u });
        await act(async () => { await pause(50); });
        const next = await heard(w, write(w, 'a second try', who));
        deliver(() => tapped().onAct?.(next));
        const third = await article(3);
        await waitFor(() => expect(third.previousElementSibling, which).toHaveAttribute('data-kb-debut'));
        expect(eyebrow(third.previousElementSibling!), which).toBe(which === 'return' ? 'Re-debut' : 'Debut');
        expect(read.mock.calls.filter(([ids]) => ids.includes(who)), which).toHaveLength(1);
        cleanup();
        vi.restoreAllMocks();
      }
    });

    test('the reader\'s own reply from a returning character draws one band, and hearing the same Act live does not double it', async () => {
      const w = poundWorld();
      write(w, 'old self');
      await adopt(w);
      w.fake.signInAs(w.writer);
      /* The channel is never joined, so the reply's answer is what the screen hears of it first. */
      w.fake.broadcast.holdJoins();
      const tapped = tapThread(w.fake);
      openPound(w);
      await article(2);
      see(sentinel(), true);
      fireEvent.change(await screen.findByRole('textbox', { name: 'Your reply' }), { target: { value: 'mine now' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      const third = await article(3);
      await waitFor(() => expect(redebuts()).toEqual([third.previousElementSibling]));
      const said = (await w.fake.acts(w.thread, 1, 20)).find((a) => a.seq === 3)!;
      deliver(() => tapped().onAct?.(said));
      await act(async () => {});
      expect(redebuts()).toEqual([third.previousElementSibling]);
      expect(bands().filter((b) => b.nextElementSibling === third)).toHaveLength(1);
    });

    test('a character that had not entered when adopted debuts with its first post, and never re-debuts', async () => {
      const w = poundWorld();
      const fresh = w.fake.seed.character(w.giver, 'Newbie', 'face', { at: w.fake.now() });
      const tapped = tapThread(w.fake);
      const read = vi.spyOn(w.fake, 'entrances');
      await opened(w, 1);
      /* The page comes to hold them by a play of theirs, which is no entrance: they are given up and placed after that read. */
      const played = live(w.thread, null as unknown as number, fresh, { kind: 'card', seq: null, targetActId: (await w.fake.acts(w.thread, 1, 5))[0]!.id, payload: { card: 'whoops', layer: 1, message: 'oops' }, currentPayload: { card: 'whoops', layer: 1, message: 'oops' } });
      deliver(() => tapped().onAct?.(played));
      await waitFor(() => expect(read.mock.calls.some(([ids]) => ids.includes(fresh))).toBe(true));
      await act(async () => {});
      const pound = await adopt(w, fresh);
      const placement = await placementHeard(w, pound);
      deliver(() => tapped().onAct?.(placement));
      await act(async () => {});
      const first = await heard(w, write(w, 'hello', fresh));
      deliver(() => tapped().onAct?.(first));
      const second = await article(2);
      const next = await heard(w, write(w, 'again', fresh));
      deliver(() => tapped().onAct?.(next));
      await article(3);
      await act(async () => {});
      expect(second.previousElementSibling).toBe(bands().at(-1));
      expect(eyebrow(bands().at(-1)!)).toBe('Debut');
      expect(redebuts()).toHaveLength(0);
    });
  });
});

/* ------------------------------------------------------------ the move band (docs/plans/2026-12-17-move-band-plan.md, Task 8) ---- */
describe('the move band', () => {
  const moveBands = () => [...document.querySelectorAll<HTMLElement>('[data-kb-move]')];
  const strips = () => [...document.querySelectorAll<HTMLElement>('[data-kb-strip]')];
  /** A Boss's move in a thread of The System's board, with the world signed in as a reader. */
  function moved() {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const boss = fake.seed.staff('boss', 'The Boss', 'boss');
    fake.signInAs(me);
    const move = fake.seed.move('boss', { board: 'general', name: 'Pointless Toast Palace', body: 'Behold the new name.' });
    return { fake, boss, move };
  }
  const threadOf = async (fake: Fake, act: Id) => (await fake.actsById([act]))[0]!.thread;
  const openMove = async (w: ReturnType<typeof moved>) => {
    const thread = await threadOf(w.fake, w.move);
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    return thread;
  };
  /** An Act of the move's thread as a live listener hears it: its end or its keep. */
  const heardEnd = (thread: Id, move: Id, seq: number, over: Partial<Act> = {}): Act => live(thread, seq, null, { kind: 'move_end', targetActId: move, payload: { why: 'expired', by: 'tick' }, currentPayload: { why: 'expired', by: 'tick' }, createdAt: '2026-10-29T13:00:00Z', ...over });

  test('a page with a move draws one band before its post, and the post has no tag', async () => {
    const w = moved();
    await openMove(w);
    const first = await screen.findByRole('article', { name: /^Post 1 /u });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    const band = moveBands()[0]!;
    expect(band).toHaveClass('kb-act', 'kb-act-move');
    expect(band).toHaveAttribute('data-kb-event', '');
    expect(band.tagName).not.toBe('ARTICLE');
    expect(band.querySelector('.kb-event-window')).not.toBeNull();
    expect(band.nextElementSibling).toBe(first);
    expect(band).toHaveTextContent('Pointless Toast Palace');
    expect(first.querySelector('.kb-move-tag')).toBeNull();
    expect(first).toHaveTextContent('Behold the new name.');
    expect(strips()).toHaveLength(0);
  });

  test('a move that ended on the page draws a strip at its end, and the band its ended look', async () => {
    const w = moved();
    w.fake.seed.endMove(w.move, { why: 'expired' });
    await openMove(w);
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull();
    expect(strips()).toHaveLength(1);
    expect(strips()[0]).toHaveAttribute('data-kb-strip', 'ended');
    expect(strips()[0]).toHaveTextContent('Pointless Toast Palace');
    const article = post(2);
    expect(article.querySelector('.kb-postbit, .kb-postbit-system, .kb-act-meta')).toBeNull();
    expect(article).toContainElement(strips()[0]!);
    const up = within(strips()[0]!).getByRole('link', { name: /The move/u });
    expect(up).toHaveAttribute('href', threadHref(await threadOf(w.fake, w.move), 1, 1));
  });

  test('an end on a later page draws its strip with the move\'s sentence, and its band is not on that page', async () => {
    const w = moved();
    const thread = await threadOf(w.fake, w.move);
    for (let i = 0; i < 25; i++) w.fake.seed.post(thread, null, `staff note ${i}`);
    w.fake.seed.endMove(w.move, { why: 'met' });
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}?page=2` });
    await screen.findByRole('article', { name: /^Post 27 /u });
    await waitFor(() => expect(strips()).toHaveLength(1));
    expect(moveBands()).toHaveLength(0);
    expect(strips()[0]).toHaveTextContent('Pointless Toast Palace');
    const up = within(strips()[0]!).getByRole('link', { name: /The move/u });
    expect(up).toHaveAttribute('href', threadHref(thread, 1, 1));
  });

  test('a live end turns the band over and adds the strip', async () => {
    const w = moved();
    const tapped = tapThread(w.fake);
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const thread = await openMove(w);
    await screen.findByRole('article', { name: /^Post 1 /u });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    see(sentinel(), true);
    const band = moveBands()[0]!;
    expect(band.querySelector('[data-kb-move-state="force"]')).not.toBeNull();
    deliver(() => tapped().onAct?.(heardEnd(thread, w.move, 2)));
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull());
    expect(moveBands()).toEqual([band]);
    expect(strips()).toHaveLength(1);
    expect(strips()[0]).toHaveAttribute('data-kb-strip', 'ended');
  });

  test('a live keep swaps the band\'s star for the keeper\'s', async () => {
    const w = moved();
    const successor = w.fake.seed.staff('boss2', 'The New Boss', 'boss');
    const tapped = tapThread(w.fake);
    const thread = await openMove(w);
    await screen.findByRole('article', { name: /^Post 1 /u });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    see(sentinel(), true);
    deliver(() => tapped().onAct?.(live(thread, 2, successor, { kind: 'move_keep', targetActId: w.move, payload: {}, currentPayload: {}, createdAt: '2026-10-29T13:00:00Z' })));
    await waitFor(() => expect(moveBands()[0]).toHaveTextContent('The New Boss kept it'));
    /* The band names the keeper as soon as the keeper is read; the Act's own strip is drawn when its author is read too, which can come after. */
    await waitFor(() => expect(strips().map((s) => s.getAttribute('data-kb-strip'))).toEqual(['kept']));
    expect(strips()[0]).toHaveTextContent('Kept by The New Boss');
  });

  test('a page read that answers after a live end it does not hold does not undo it', async () => {
    const w = moved();
    const thread = await threadOf(w.fake, w.move);
    for (let i = 0; i < 25; i++) w.fake.seed.post(thread, null, `staff note ${i}`);
    const tapped = tapThread(w.fake);
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    /* The next page is read as the server read it before the end: it still has the move in force. */
    const real = w.fake.threadPage.bind(w.fake);
    const before = (await real(thread, { page: 1 }, null, []))!.moves;
    expect(before[0]!.end).toBeNull();
    w.fake.threadPage = async (...args) => { const page = (await real(...args))!; return { ...page, moves: before }; };
    deliver(() => tapped().onAct?.(heardEnd(thread, w.move, 28)));
    await waitFor(() => expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull());
    await userEvent.click(screen.getAllByRole('link', { name: 'Continue to page 2' })[0]!);
    await screen.findByRole('article', { name: /^Post 26 /u });
    expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull();
  });

  test('a page whose moves lacks a move draws its post with its tag and no band', async () => {
    const w = moved();
    const thread = await threadOf(w.fake, w.move);
    const real = w.fake.threadPage.bind(w.fake);
    w.fake.threadPage = async (...args) => ({ ...(await real(...args))!, moves: [] });
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    const first = await screen.findByRole('article', { name: /^Post 1 /u });
    expect(moveBands()).toHaveLength(0);
    expect(first.querySelector('.kb-move-tag')).not.toBeNull();
  });
});

describe('the move band, the rest of its live path', () => {
  const moveBands = () => [...document.querySelectorAll<HTMLElement>('[data-kb-move]')];
  const strips = () => [...document.querySelectorAll<HTMLElement>('[data-kb-strip]')];
  function moved(demand = false) {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    fake.seed.staff('boss', 'The Boss', 'boss');
    fake.signInAs(me);
    const move = fake.seed.move('boss', { board: 'general', name: 'Pointless Toast Palace', body: 'Behold.', ...(demand ? { demand: { kind: 'distinctCharactersOnBoard', params: { board: 'general', count: 5 } } } : {}) });
    return { fake, move };
  }
  const threadOf = async (fake: Fake, act: Id) => (await fake.actsById([act]))[0]!.thread;
  const heardEnd = (thread: Id, move: Id, seq: number, payload: Record<string, unknown> = { why: 'expired', by: 'tick' }): Act =>
    live(thread, seq, null, { kind: 'move_end', targetActId: move, payload, currentPayload: payload, createdAt: '2026-10-29T13:00:00Z' });
  const start = async (w: ReturnType<typeof moved>) => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const tapped = tapThread(w.fake);
    const thread = await threadOf(w.fake, w.move);
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await screen.findByRole('article', { name: /^Post 1 /u });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    see(sentinel(), true);
    return { tapped, thread };
  };

  test('a read of the boards\' names that failed is asked again, and the sentence then links its board', async () => {
    const w = moved();
    const real = w.fake.boardNames.bind(w.fake);
    const read = vi.spyOn(w.fake, 'boardNames').mockRejectedValueOnce(new Error('offline')).mockImplementation(real);
    await start(w);
    expect(moveBands()[0]!.querySelector('.kb-event-line a')).toBeNull();
    await waitFor(() => expect(moveBands()[0]!.querySelector('.kb-event-line a')).not.toBeNull(), { timeout: 4000 });
    expect(read).toHaveBeenCalledTimes(2);
  });

  test('the boards\' names the server refuses are asked for three times and no more, and the sentence shows no id', async () => {
    const w = moved();
    const [board] = (await w.fake.boardNames()).filter((b) => b.slug === 'general');
    const read = vi.spyOn(w.fake, 'boardNames').mockRejectedValue(new ReadFailure('server'));
    clock();
    await start(w);
    await longWait();
    expect(read).toHaveBeenCalledTimes(3);
    expect(moveBands()[0]!.textContent).toContain('Renamed a board to Pointless Toast Palace');
    expect(moveBands()[0]!.textContent).not.toContain(board!.id);
  });

  test('the boards\' names left unread are asked for again when the channels join again, and the sentence then links its board (#2990)', async () => {
    const w = moved();
    const read = vi.spyOn(w.fake, 'boardNames').mockRejectedValue(new ReadFailure('server'));
    clock();
    await start(w);
    await longWait();
    expect(read).toHaveBeenCalledTimes(3);
    read.mockRestore();
    await act(async () => { w.fake.broadcast.rejoin(); });
    await advance(50);
    expect(moveBands()[0]!.querySelector('.kb-event-line a')).not.toBeNull();
  });

  test.each(['silent', 'offline'] as const)('the boards\' names whose read never reached the server (%s) are asked for until it does', async (kind) => {
    const w = moved();
    const read = vi.spyOn(w.fake, 'boardNames').mockRejectedValue(new ReadFailure(kind));
    clock();
    await start(w);
    await longWait();
    expect(read.mock.calls.length).toBeGreaterThan(8);
    read.mockRestore();
    await advance(GAP_RETRY_MAX_MS + 50);
    expect(moveBands()[0]!.querySelector('.kb-event-line a')).not.toBeNull();
  });

  test('the links to the move and from it name the move, and the arrow is not read', async () => {
    const w = moved();
    w.fake.seed.endMove(w.move, { why: 'expired' });
    const thread = await threadOf(w.fake, w.move);
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    const down = within(moveBands()[0]!).getByRole('link', { name: /^How it ended: .+/u });
    expect(down).toHaveTextContent(/^How it ended/u);
    expect(down).toHaveAttribute('href', threadHref(thread, 1, 2));
    const up = within(strips()[0]!).getByRole('link', { name: /^The move: .+/u });
    expect(up.textContent).toMatch(/^↑ The move/u);
    expect(up.querySelector('[aria-hidden="true"]')).toHaveTextContent('↑');
    expect(up).toHaveAttribute('href', threadHref(thread, 1, 1));
  });

  test('a live end for a move the page lacks reads the move once, and draws its strip with the move\'s sentence', async () => {
    const w = moved();
    const thread = await threadOf(w.fake, w.move);
    const real = w.fake.threadPage.bind(w.fake);
    w.fake.threadPage = async (...args) => { const page = (await real(...args))!; return { ...page, moves: [] }; };
    const asked = vi.spyOn(w.fake, 'movesNow');
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const tapped = tapThread(w.fake);
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await screen.findByRole('article', { name: /^Post 1 /u });
    see(sentinel(), true);
    expect(moveBands()).toHaveLength(0);
    deliver(() => { tapped().onAct?.(heardEnd(thread, w.move, 2)); tapped().onAct?.(heardEnd(thread, w.move, 2, { why: 'expired', by: 'tick' })); });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull();
    expect(asked.mock.calls.filter(([ids]) => ids.includes(w.move))).toHaveLength(1);
  });

  test('a live keep for a move the page lacks is kept when the read of that move answers without it', async () => {
    const w = moved();
    const successor = w.fake.seed.staff('boss2', 'The New Boss', 'boss');
    const thread = await threadOf(w.fake, w.move);
    const real = w.fake.threadPage.bind(w.fake);
    w.fake.threadPage = async (...args) => { const page = (await real(...args))!; return { ...page, moves: [] }; };
    const asked = vi.spyOn(w.fake, 'movesNow');
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const tapped = tapThread(w.fake);
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await screen.findByRole('article', { name: /^Post 1 /u });
    see(sentinel(), true);
    expect(moveBands()).toHaveLength(0);
    deliver(() => tapped().onAct?.(live(thread, 2, successor, { kind: 'move_keep', targetActId: w.move, payload: {}, currentPayload: {}, createdAt: '2026-10-29T13:00:00Z' })));
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    expect(asked.mock.calls.filter(([ids]) => ids.includes(w.move))).toHaveLength(1);
    await waitFor(() => expect(moveBands()[0]).toHaveTextContent('The New Boss kept it'));
  });

  test('a live move that arrives twice before its read is answered is read once', async () => {
    const w = moved();
    const second = w.fake.seed.move('boss', { board: 'general', name: 'Second Spot' });
    const { tapped, thread } = await start(w);
    const asked = vi.spyOn(w.fake, 'movesNow');
    const act = (await w.fake.actsById([second]))[0]!;
    deliver(() => { tapped().onAct?.({ ...act, thread }); tapped().onAct?.({ ...act, thread }); });
    await waitFor(() => expect(asked).toHaveBeenCalled());
    expect(asked.mock.calls.filter(([ids]) => ids.includes(second))).toHaveLength(1);
  });

  test('an end\'s count is read only when it is whole; a malformed one is none', async () => {
    const w = moved(true);
    const { tapped, thread } = await start(w);
    deliver(() => tapped().onAct?.(heardEnd(thread, w.move, 2, { why: 'expired', by: 'tick', progress: { done: 'two', of: 5, met: false } })));
    await waitFor(() => expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull());
    expect(moveBands()[0]).toHaveTextContent('NOT RECORDED');
  });

  test('an end whose payload count is null (none was recorded) still turns the band over and draws the strip', async () => {
    const w = moved(true);
    const { tapped, thread } = await start(w);
    deliver(() => tapped().onAct?.(heardEnd(thread, w.move, 2, { why: 'expired', by: 'tick', progress: null })));
    await waitFor(() => expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull());
    expect(moveBands()[0]).toHaveTextContent('NOT RECORDED');
    await waitFor(() => expect(strips()).toHaveLength(1));
  });

  test('a whole count on an end is shown', async () => {
    const w = moved(true);
    const { tapped, thread } = await start(w);
    deliver(() => tapped().onAct?.(heardEnd(thread, w.move, 2, { why: 'expired', by: 'tick', progress: { done: 2, of: 5, met: false, checkedAt: '2026-10-29T12:30:00Z' } })));
    await waitFor(() => expect(moveBands()[0]).toHaveTextContent(/2 OF 5/u));
  });

  test('a keep with no character is ignored', async () => {
    const w = moved();
    const { tapped, thread } = await start(w);
    deliver(() => tapped().onAct?.(live(thread, 2, null, { kind: 'move_keep', targetActId: w.move, payload: {}, currentPayload: {}, createdAt: '2026-10-29T13:00:00Z' })));
    await pause(50);
    expect(moveBands()[0]).not.toHaveTextContent(/kept/iu);
  });

  test('a read that holds the live end (or a later one) takes over from it; an older one does not', async () => {
    const w = moved();
    const thread = await threadOf(w.fake, w.move);
    for (let i = 0; i < 25; i++) w.fake.seed.post(thread, null, `staff note ${i}`);
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const tapped = tapThread(w.fake);
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await waitFor(() => expect(moveBands()).toHaveLength(1));
    /* The server's end is later than the heard one (a reversal after it): page 2's read, which holds it, wins. */
    w.fake.seed.endMove(w.move, { why: 'reversed', by: 'admin', at: Date.parse('2026-10-29T14:00:00Z') });
    deliver(() => tapped().onAct?.(heardEnd(thread, w.move, 40)));
    await waitFor(() => expect(moveBands()[0]!.querySelector('[data-kb-move-state="ended"]')).not.toBeNull());
    await userEvent.click(screen.getAllByRole('link', { name: 'Continue to page 2' })[0]!);
    await screen.findByRole('article', { name: /^Post 27 /u });
    await waitFor(() => expect(moveBands()[0]).toHaveTextContent(/reversed/iu));
  });

  test('a strip whose move the page lacks links to the move by its id, with no line', async () => {
    const w = moved();
    w.fake.seed.endMove(w.move, { why: 'expired' });
    const thread = await threadOf(w.fake, w.move);
    const real = w.fake.threadPage.bind(w.fake);
    w.fake.threadPage = async (...args) => { const page = (await real(...args))!; return { ...page, moves: [] }; };
    renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(within(strips()[0]!).getByRole('link', { name: /The move/u })).toHaveAttribute('href', threadHref(thread, 1, 1)));
    expect(strips()[0]!.querySelector('.kb-move-strip-line')).toBeEmptyDOMElement();
  });
});

describe('the board\'s click on a post\'s actions', () => {
  afterEach(() => resetSound());

  test('Quote and Edit each click once, and still open what they open', async () => {
    const click = boardClick();
    const w = world(2);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { ...click.world, path: `/t/${w.thread}` });
    const mine = await screen.findByRole('article', { name: /^Post 2 /u });
    await userEvent.click(await within(mine).findByRole('button', { name: 'Quote' }));
    await waitFor(() => expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your reply' }).value).toContain('[quote'));
    expect(await click.heard()).toBe(1);
    await userEvent.click(within(mine).getByRole('button', { name: 'Edit' }));
    expect(await within(mine).findByRole('form', { name: /^Edit post/u })).toBeInTheDocument();
    expect(await click.heard()).toBe(2);
  });
});
