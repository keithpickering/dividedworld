/**
 * A thread playing a post's stamp (the press-and-landing-sounds plan, Task 6; `use-stamp.ts`): a post that slides in at the foot is shown at
 * the stamp's moment and no sooner, posts close together share one stamp, and nothing waits where nothing would be heard or shown. The clock
 * is faked once the page is up, so a moment before the stamp is told from the stamp.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { keyedSound, TEST_LEAD_MS } from '../audio/test-sound.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { NavClick } from '../frame/NavClick.tsx';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, tapThread } from '../test-world.tsx';
import type { Act, Id } from '../data/api.ts';
import { GAP_FILL_MS } from './Thread.tsx';

const LEAD = TEST_LEAD_MS;

class MockObserver {
  static all: MockObserver[] = [];
  readonly els = new Set<Element>();
  constructor(readonly cb: IntersectionObserverCallback) { MockObserver.all.push(this); }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  takeRecords() { return []; }
}
/** The reader reaches the foot of the page, or leaves it. */
function foot(visible: boolean) {
  const el = document.querySelector('[data-kb-end]')!;
  act(() => {
    for (const o of MockObserver.all) if (o.els.has(el)) o.cb([{ target: el, isIntersecting: visible } as IntersectionObserverEntry], o as unknown as IntersectionObserver);
  });
}

beforeEach(() => {
  MockObserver.all = [];
  vi.stubGlobal('IntersectionObserver', MockObserver);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.removeAttribute('data-kb-motion');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); resetSound(); document.documentElement.removeAttribute('data-kb-motion'); });

/** The server answers after a moment, as a real one does: the press's mark is gone by then, so only `clicked` keeps the move quiet. */
const SERVER_MS = 30;
function slow<K extends 'post'>(fake: ReturnType<typeof world>['fake'], name: K) {
  const real = fake[name].bind(fake);
  fake[name] = (async (...args: Parameters<typeof real>) => { await new Promise<void>((resolve) => setTimeout(resolve, SERVER_MS)); return real(...args); }) as typeof real;
}

/** A thread of `posts` posts, the player's character and another's; the reader at the foot of the page opened, the page's sound unlocked, the clock faked. */
async function setup(o: { posts?: number; page?: number; on?: boolean; named?: boolean; locked?: boolean; before?: (w: ReturnType<typeof world>) => void } = {}) {
  const sound = keyedSound(o);
  const w = world(o.posts ?? 3);
  o.before?.(w);
  const tapped = tapThread(w.fake);
  const page = o.page ?? 1;
  const view = renderIn(w.fake, <><NavClick isGlass={() => false} /><LoadedThread thread={w.thread} /></>, { ...sound.world, path: `/t/${w.thread}?page=${page}` });
  await screen.findByRole('article', { name: new RegExp(`^Post ${Math.min(o.posts ?? 3, page * 20)} `, 'u') });
  foot(true);
  if (!o.locked) await sound.unlock();
  sound.heard.length = 0;
  vi.useFakeTimers();
  return { ...w, ...sound, tapped, view };
}

function world(posts: number) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A long thread', 'post 1');
  for (let i = 2; i <= posts; i++) fake.seed.post(thread, i % 2 ? spritey : pipe, `post ${i}`);
  fake.signInAs(me);
  return { fake, thread, pipe, spritey };
}

let counter = 0;
const live = (thread: Id, seq: number, character: Id): Act => ({
  id: `99999999-0000-4000-8000-${String(++counter).padStart(12, '0')}`, character, kind: 'post', thread, targetActId: null, seq,
  createdAt: '2026-10-29T12:00:00Z', payload: { body: `live ${seq}` }, currentPayload: { body: `live ${seq}` }, editedAt: null, shownEditedAt: null,
});

const post = (seq: number) => document.getElementById(`post-${seq}`);
const at = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
type World = Awaited<ReturnType<typeof setup>>;
const hear = async (w: World, seq: number) => { await act(async () => { w.tapped().onAct?.(live(w.thread, seq, w.spritey)); }); await at(0); };
/** A reveal's Act and an announced Turn's, each drawn as a band with sounds of its own. */
const BANDS = {
  reveal: (thread: Id, seq: number, by: Id): Act => { const payload = { class: 'heel', message: 'It was me.', via: 'act' }; return { ...live(thread, seq, by), kind: 'unmask', payload, currentPayload: payload }; },
  Turn: (thread: Id, seq: number, by: Id): Act => { const payload = { what: 'turn' }; return { ...live(thread, seq, by), kind: 'announce', payload, currentPayload: payload }; },
};
const hearAct = async (w: World, a: Act) => { await act(async () => { w.tapped().onAct?.(a); }); await at(0); };
const bar = () => screen.queryByRole('button', { name: /new posts?$/u });

describe('a live post at the foot', () => {
  test('plays the full stamp at once and is in the page only at its moment, sliding', async () => {
    const w = await setup();
    await hear(w, 4);
    expect(w.heard).toEqual(['board.land']);
    expect(post(4)).toBeNull();
    expect(bar()).toBeNull();
    await at(LEAD - 1);
    expect(post(4)).toBeNull();
    await at(1);
    expect(post(4)).toHaveAttribute('data-kb-arrived', 'slide');
    expect(w.heard).toEqual(['board.land']);
  });

  test('two posts 100 ms apart share one stamp and appear together', async () => {
    const w = await setup();
    await hear(w, 4);
    await at(100);
    await hear(w, 5);
    await at(LEAD - 101);
    expect(post(4)).toBeNull();
    expect(post(5)).toBeNull();
    await at(1);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    await at(LEAD * 2);
    expect(w.heard).toEqual(['board.land']);
  });

  test('a release whose timer is late is made with the next post, with no new sound', async () => {
    const w = await setup();
    await hear(w, 4);
    const late = performance.now() + LEAD + 50;
    vi.spyOn(performance, 'now').mockReturnValue(late);
    await hear(w, 5);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    expect(w.heard).toEqual(['board.land']);
  });

  test.each([['with motion', false], ['under reduced motion', true]])('in a hidden tab, %s: shown at once with no sound, and coming back plays no backlog', async (_, reduced) => {
    if (reduced) document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = await setup();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    for (const seq of [4, 5, 6]) {
      await hear(w, seq);
      expect(post(seq)).not.toBeNull();
      await at(1000);
    }
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await at(LEAD * 2);
    expect(w.heard).toEqual([]);
    /* In view again, the next post has its stamp. */
    await hear(w, 7);
    expect(w.heard).toEqual([reduced ? 'board.land-still' : 'board.land']);
  });

  test('before the page\'s first gesture: shown at once with no sound; after it, the next post has its stamp', async () => {
    const w = await setup({ locked: true });
    await hear(w, 4);
    expect(post(4)).not.toBeNull();
    expect(w.heard).toEqual([]);
    vi.useRealTimers();
    await w.unlock();
    vi.useFakeTimers();
    await hear(w, 5);
    expect(post(5)).toBeNull();
    expect(w.heard).toEqual(['board.land']);
  });

  test('a tab hidden during a wait: the next post brings both at once, with no second sound', async () => {
    const w = await setup();
    await hear(w, 4);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await hear(w, 5);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    await at(LEAD * 2);
    expect(w.heard).toEqual(['board.land']);
  });

  test('under reduced motion, plays the still stamp and is shown at once', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = await setup();
    await hear(w, 4);
    expect(post(4)).not.toBeNull();
    expect(post(4)).not.toHaveAttribute('data-kb-arrived');
    expect(w.heard).toEqual(['board.land-still']);
  });

  test('with Interface sounds off, plays nothing and is shown at once', async () => {
    const w = await setup({ on: false });
    await hear(w, 4);
    expect(post(4)).not.toBeNull();
    expect(w.heard).toEqual([]);
  });

  test('where the instance names no stamp, plays nothing and is shown at once', async () => {
    const w = await setup({ named: false });
    await hear(w, 4);
    expect(post(4)).not.toBeNull();
    expect(w.heard).toEqual([]);
  });

  test('sounds turned off during a wait: the next post brings both at once, with no sound', async () => {
    const w = await setup();
    await hear(w, 4);
    act(() => setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' }));
    await hear(w, 5);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    expect(w.heard).toEqual(['board.land']);
  });

  test('held behind a gap, plays nothing until the gap fills; then one stamp', async () => {
    const w = await setup();
    await hear(w, 5);
    await at(LEAD * 2);
    expect(w.heard).toEqual([]);
    expect(post(5)).toBeNull();
    await hear(w, 4);
    expect(w.heard).toEqual(['board.land']);
    await at(LEAD);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    expect(w.heard).toEqual(['board.land']);
  });

  test('a clock set back an hour after a stamp does not hold a later post', async () => {
    const w = await setup();
    await hear(w, 4);
    await at(LEAD);
    vi.setSystemTime(Date.now() - 3_600_000);
    await at(LEAD);
    await hear(w, 5);
    await at(LEAD);
    expect(post(5)).not.toBeNull();
    expect(w.heard).toEqual(['board.land', 'board.land']);
  });

  test('the stamps are fetched before anything plays', async () => {
    const w = await setup();
    expect(w.fetched).toContain('board.land');
    expect(w.fetched).toContain('board.land-still');
    expect(w.heard).toEqual([]);
  });

  test('with Interface sounds off, the stamps are not fetched', async () => {
    const w = await setup({ on: false });
    expect(w.fetched).toEqual([]);
  });
});

describe('a release that waits', () => {
  test('the reader scrolls away: no bar flashes, and the post appears once at its moment', async () => {
    const w = await setup();
    await hear(w, 4);
    foot(false);
    expect(bar()).toBeNull();
    await at(LEAD);
    expect(document.querySelectorAll('#post-4')).toHaveLength(1);
    expect(bar()).toBeNull();
  });

  test('Jump to latest shows the posts at once and plays nothing more', async () => {
    const w = await setup({ posts: 22, page: 2 });
    await hear(w, 23);
    fireEvent.click(screen.getAllByRole('link', { name: 'Jump to latest' })[0]!);
    await at(0);
    expect(post(23)).not.toBeNull();
    await at(LEAD * 2);
    expect(document.querySelectorAll('#post-23')).toHaveLength(1);
    expect(w.heard.filter((k) => k !== 'board.navigate')).toEqual(['board.land']);
  });

  test('away from the foot, the bar comes up silent, and pressing it stamps nothing', async () => {
    const w = await setup();
    foot(false);
    await hear(w, 4);
    expect(bar()).not.toBeNull();
    expect(w.heard).toEqual([]);
    fireEvent.click(bar()!);
    await at(LEAD * 2);
    expect(post(4)).not.toBeNull();
    expect(w.heard).toEqual(['board.navigate']);
  });

  test('the bar pressed at the foot, over a gap it reads first: the posts come in with no stamp', async () => {
    const w = await setup();
    const ids = [w.fake.seed.post(w.thread, w.spritey, 'post 4'), w.fake.seed.post(w.thread, w.spritey, 'post 5')];
    const [, fifth] = await w.fake.actsById(ids);
    /* The gap's own read fails until the bar is pressed, so the bar offers the post after it. */
    const read = vi.spyOn(w.fake, 'threadPage').mockRejectedValue(new Error('no answer'));
    await act(async () => { w.tapped().onAct?.(fifth!); });
    await at(GAP_FILL_MS);
    expect(bar()).not.toBeNull();
    read.mockRestore();
    fireEvent.click(bar()!);
    await at(0);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    await at(LEAD * 2);
    expect(w.heard).toEqual(['board.navigate']);
  });

  test('a page moved to during the wait: nothing shown twice or lost', async () => {
    const w = await setup({ posts: 22, page: 2 });
    /* The post is in the backend too, so the pages read later hold it. */
    const id = w.fake.seed.post(w.thread, w.spritey, 'post 23');
    const [made] = await w.fake.actsById([id]);
    await act(async () => { w.tapped().onAct?.(made!); });
    await at(0);
    expect(w.heard).toEqual(['board.land']);
    fireEvent.click(screen.getAllByRole('link', { name: 'Page 1' })[0]!);
    await at(0);
    expect(post(1)).not.toBeNull();
    expect(screen.getByRole('link', { name: '1 new post on page 2' })).toBeInTheDocument();
    await at(LEAD * 2);
    expect(post(23)).toBeNull();
    fireEvent.click(screen.getAllByRole('link', { name: 'Page 2' })[0]!);
    await at(0);
    expect(document.querySelectorAll('#post-23')).toHaveLength(1);
    expect(w.heard.filter((k) => k !== 'board.navigate')).toEqual(['board.land']);
  });

  test('the thread left during the wait: no timer stays and nothing fails', async () => {
    const errors = vi.spyOn(console, 'error');
    const w = await setup();
    await hear(w, 4);
    const cleared = vi.spyOn(window, 'clearTimeout');
    const set = vi.spyOn(window, 'setTimeout');
    await hear(w, 5);
    expect(set.mock.calls.filter(([, ms]) => ms === LEAD)).toHaveLength(0);
    const before = vi.getTimerCount();
    w.view.unmount();
    expect(cleared).toHaveBeenCalled();
    expect(before - vi.getTimerCount()).toBeGreaterThan(0);
    await at(LEAD * 2);
    expect(vi.getTimerCount()).toBe(0);
    expect(errors).not.toHaveBeenCalled();
  });
});

describe.each(['reveal', 'Turn'] as const)('a %s\'s band at the foot', (kind) => {
  const band = (w: World, seq: number) => BANDS[kind](w.thread, seq, w.spritey);

  test('shows at once, with no stamp', async () => {
    const w = await setup();
    await hearAct(w, band(w, 4));
    expect(post(4)).not.toBeNull();
    await at(LEAD * 2);
    expect(w.heard).toEqual([]);
  });

  test('a post landing just after it has its own stamp', async () => {
    const w = await setup();
    await hearAct(w, band(w, 4));
    await hear(w, 5);
    expect(post(4)).not.toBeNull();
    expect(post(5)).toBeNull();
    expect(w.heard).toEqual(['board.land']);
    await at(LEAD);
    expect(post(5)).not.toBeNull();
  });

  test('with a later post still held behind a missing number: it shows at once, with no stamp', async () => {
    const w = await setup();
    await hear(w, 6);
    await hearAct(w, band(w, 4));
    expect(post(4)).not.toBeNull();
    expect(post(6)).toBeNull();
    expect(w.heard).toEqual([]);
  });

  test('landing while a post before it waits: it comes in after that post, at its stamp', async () => {
    const w = await setup();
    await hear(w, 4);
    await hearAct(w, band(w, 5));
    expect(post(4)).toBeNull();
    expect(post(5)).toBeNull();
    await at(LEAD);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
    expect(w.heard).toEqual(['board.land']);
  });

  test.each([['before', 4, 5], ['after', 5, 4]])('coming in together with a post, the band %s it: one stamp', async (_, bandSeq, postSeq) => {
    const w = await setup();
    /* The later number lands first and is held behind the other. */
    const acts = [band(w, bandSeq), live(w.thread, postSeq, w.spritey)].sort((a, b) => b.seq! - a.seq!);
    await hearAct(w, acts[0]!);
    expect(w.heard).toEqual([]);
    await hearAct(w, acts[1]!);
    expect(w.heard).toEqual(['board.land']);
    expect(post(postSeq)).toBeNull();
    await at(LEAD);
    expect(post(4)).not.toBeNull();
    expect(post(5)).not.toBeNull();
  });
});

describe('a reply of the reader\'s own', () => {
  const write = async (words: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Your reply' }), { target: { value: words } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await at(0);
  };

  test('echoed live before the answer: one click, one stamp; said at once; focus goes to it when it appears', async () => {
    const w = await setup();
    await write('mine');
    expect(w.heard).toEqual(['board.navigate', 'board.land']);
    expect(screen.getByText('Reply posted')).toBeInTheDocument();
    expect(post(4)).toBeNull();
    expect(bar()).toBeNull();
    await at(LEAD);
    expect(post(4)).toHaveFocus();
    expect(w.heard).toEqual(['board.navigate', 'board.land']);
  });

  test('echoed live after the answer: one stamp, and no second when the echo comes', async () => {
    const w = await setup();
    w.fake.broadcast.hold();
    await write('mine');
    expect(w.heard).toEqual(['board.navigate', 'board.land']);
    await at(LEAD);
    expect(post(4)).toHaveFocus();
    await act(async () => { w.fake.broadcast.flush(); });
    await at(LEAD * 2);
    expect(w.heard).toEqual(['board.navigate', 'board.land']);
    expect(document.querySelectorAll('#post-4')).toHaveLength(1);
  });

  test('sent from away from the foot: no bar flashes, and focus goes to it', async () => {
    const w = await setup();
    foot(false);
    await write('mine');
    expect(bar()).toBeNull();
    await at(LEAD);
    expect(post(4)).toHaveFocus();
    expect(bar()).toBeNull();
    expect(w.heard).toEqual(['board.navigate', 'board.land']);
  });

  test('while another post waits, with a number missing between them: the reply comes in at the same stamp', async () => {
    const w = await setup();
    w.fake.broadcast.hold();
    const ids = [w.fake.seed.post(w.thread, w.spritey, 'post 4'), w.fake.seed.post(w.thread, w.spritey, 'post 5')];
    const [fourth] = await w.fake.actsById(ids);
    await act(async () => { w.tapped().onAct?.(fourth!); });
    await at(0);
    expect(w.heard).toEqual(['board.land']);
    await write('mine');
    expect(post(6)).toBeNull();
    await at(LEAD);
    expect(post(4)).not.toBeNull();
    expect(post(6)).toHaveFocus();
    expect(w.heard).toEqual(['board.land', 'board.navigate']);
  });

  test('past missing numbers, its timer late: the next post to land brings it in, over the gap that is left', async () => {
    const w = await setup();
    w.fake.broadcast.hold();
    const ids = [w.fake.seed.post(w.thread, w.spritey, 'post 4'), w.fake.seed.post(w.thread, w.spritey, 'post 5')];
    const [fourth] = await w.fake.actsById(ids);
    await write('mine');
    expect(post(6)).toBeNull();
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + LEAD + 50);
    await act(async () => { w.tapped().onAct?.(fourth!); });
    await at(0);
    expect(post(4)).not.toBeNull();
    expect(post(6)).toHaveFocus();
    expect(w.heard).toEqual(['board.navigate', 'board.land']);
  });

  test('answered after the reader has left the thread: no stamp, and no timer', async () => {
    const w = await setup();
    slow(w.fake, 'post');
    w.fake.broadcast.hold();
    await write('mine');
    w.view.unmount();
    await at(SERVER_MS);
    await at(LEAD * 2);
    expect(w.heard).toEqual(['board.navigate']);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('refused: no stamp', async () => {
    const w = await setup({ before: (x) => { vi.spyOn(x.fake, 'post').mockResolvedValue({ ok: false, error: 'not today' }); } });
    await write('mine');
    await at(LEAD * 2);
    expect(screen.getByText("Not today.")).toBeInTheDocument();
    expect(w.heard).toEqual(['board.navigate']);
  });

  test('on a page not loaded: the Send press is the one click, and the still stamp plays when the page shows', async () => {
    const w = await setup({ posts: 45 });
    slow(w.fake, 'post');
    await write('mine');
    await at(SERVER_MS);
    await at(LEAD);
    expect(post(46)).not.toBeNull();
    expect(w.heard).toEqual(['board.navigate', 'board.land-still']);
  });

  test('on a page not loaded, with another page opened first: that page plays nothing, and the reply\'s own page plays the still stamp', async () => {
    const w = await setup({ posts: 45 });
    /* The read of the reply's page does not answer before the reader has moved on. */
    const read = w.fake.threadPage.bind(w.fake);
    const held = vi.spyOn(w.fake, 'threadPage').mockImplementationOnce(() => new Promise(() => { /* never */ }));
    await write('mine');
    expect(held).toHaveBeenCalledTimes(1);
    held.mockImplementation(read);
    fireEvent.click(screen.getAllByRole('link', { name: 'Page 2' })[0]!);
    await at(LEAD);
    expect(post(21)).not.toBeNull();
    expect(w.heard).not.toContain('board.land-still');
    fireEvent.click(screen.getAllByRole('link', { name: 'Page 3' })[0]!);
    await at(LEAD);
    expect(post(46)).not.toBeNull();
    expect(w.heard.filter((k) => k !== 'board.navigate')).toEqual(['board.land-still']);
  });

  test('on a page not loaded, the thread left before that page shows: opening the thread again soon after plays nothing', async () => {
    const w = await setup({ posts: 45 });
    const read = w.fake.threadPage.bind(w.fake);
    const held = vi.spyOn(w.fake, 'threadPage').mockImplementationOnce(() => new Promise(() => { /* never */ }));
    await write('mine');
    expect(held).toHaveBeenCalledTimes(1);
    held.mockImplementation(read);
    w.view.unmount();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { ...w.world, path: `/t/${w.thread}?page=1` });
    await at(LEAD);
    expect(post(1)).not.toBeNull();
    expect(post(46)).toBeNull();
    expect(w.heard).toEqual(['board.navigate']);
  });

  test('on a page not loaded, sent by Ctrl+Enter: the move clicks once', async () => {
    const w = await setup({ posts: 45 });
    slow(w.fake, 'post');
    const box = screen.getByRole('textbox', { name: 'Your reply' });
    fireEvent.change(box, { target: { value: 'mine' } });
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    await at(SERVER_MS);
    await at(LEAD);
    expect(post(46)).not.toBeNull();
    expect(w.heard).toEqual(['board.navigate', 'board.land-still']);
  });
});
