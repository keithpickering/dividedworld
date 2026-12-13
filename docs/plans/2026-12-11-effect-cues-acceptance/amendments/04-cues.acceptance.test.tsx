/**
 * The cue store: which cue shows, and when (the effect-cues plan, Task 3). Driven through createCueStore with fake timers and
 * real elements in the document, so document order is the page's.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCueStore, CUE_DELAY_MS, CUE_LESSON, type CueHandlers, type CueMemory, type CueStore } from './cues.ts';

const ACCOUNT: CueMemory = { kind: 'account', closed: [], followed: [] };
const PAGE: CueMemory = { kind: 'page' };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

/** A store with recording handlers; `memory` is read at once and the tips are open (the store's default). */
function setup(memory: CueMemory | null = ACCOUNT, overrides: Partial<CueHandlers> = {}) {
  const close = vi.fn(async (_card: string) => undefined);
  const follow = vi.fn(async (_card: string) => undefined);
  const shown = vi.fn();
  const store = createCueStore({ close, follow, shown, ...overrides });
  store.setMemory(memory);
  return { store, close, follow, shown };
}
/** An element appended to the body, so a later one is later in document order. */
const mount = (): Element => { const el = document.createElement('div'); document.body.appendChild(el); return el; };
/** A mark registered and in view, as the page does it. */
function mark(store: CueStore, id: string, card: string, el: Element = mount()) {
  const withdraw = store.register(id, card, el);
  store.setInView(id, true);
  return withdraw;
}
const wait = (ms: number) => { vi.advanceTimersByTime(ms); };

describe('constants', () => {
  test('[holds] the lesson is two cards and the delay a second and a half', () => {
    expect(CUE_LESSON).toBe(2);
    expect(CUE_DELAY_MS).toBe(1500);
  });
});

describe('due', () => {
  test('with no memory read, no card is due and nothing shows', () => {
    const { store } = setup(null);
    expect(store.due('whoops')).toBe(false);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBeNull();
  });

  test('a card in neither list is due; a closed or followed one is not', () => {
    const { store } = setup({ kind: 'account', closed: ['autocorrect'], followed: ['adflock'] });
    expect(store.due('whoops')).toBe(true);
    expect(store.due('autocorrect')).toBe(false);
    expect(store.due('adflock')).toBe(false);
  });

  test('with CUE_LESSON cards followed on the account, no card is due', () => {
    const { store } = setup({ kind: 'account', closed: [], followed: ['adflock', 'graffiti'] });
    expect(store.due('whoops')).toBe(false);
  });

  test('followed cards on the account and followed through the store count together toward the lesson', () => {
    const { store } = setup({ kind: 'account', closed: [], followed: ['adflock'] });
    expect(store.due('whoops')).toBe(true);
    store.followed('whoops');
    expect(store.due('autocorrect')).toBe(false);
  });

  test('closed cards do not count toward the lesson', () => {
    const { store } = setup({ kind: 'account', closed: ['adflock', 'graffiti', 'whoops'], followed: [] });
    expect(store.due('autocorrect')).toBe(true);
  });

  /* Amendment 04: page memory has no lesson (the owner's call, 2026-12-13): the front door shows each card's cue until that card is closed or followed. */
  test('page memory counts only what was closed and followed through this store, and has no lesson', () => {
    const { store } = setup(PAGE);
    expect(store.due('whoops')).toBe(true);
    store.close('whoops');
    expect(store.due('whoops')).toBe(false);
    expect(store.due('autocorrect')).toBe(true);
    store.followed('autocorrect');
    expect(store.due('autocorrect')).toBe(false);
    expect(store.due('adflock')).toBe(true);
    store.followed('adflock');
    expect(store.due('adflock')).toBe(false);
    expect(store.due('graffiti')).toBe(true);
  });

  test('hide does not change due', () => {
    const { store } = setup();
    store.hide('whoops');
    expect(store.due('whoops')).toBe(true);
  });
});

describe('showing', () => {
  test('a mark in view shows CUE_DELAY_MS after entering view, and not a millisecond before', () => {
    const { store, shown } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    expect(shown).not.toHaveBeenCalled();
    wait(1);
    expect(store.showing()).toBe('a');
    expect(shown).toHaveBeenCalledTimes(1);
  });

  test('a mark starts out of view, and shows when it is put in view', () => {
    const { store } = setup();
    store.register('a', 'whoops', mount());
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
    store.setInView('a', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
  });

  test('leaving view before the delay resets the clock: re-entering needs the full delay again', () => {
    const { store } = setup();
    store.register('a', 'whoops', mount());
    store.setInView('a', true);
    wait(CUE_DELAY_MS - 100);
    store.setInView('a', false);
    wait(500);
    store.setInView('a', true);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('a');
  });

  test('of several marks whose clocks have run, the earliest in document order shows, one at a time', () => {
    const { store, shown } = setup();
    const first = mount();
    const second = mount();
    const third = mount();
    /* Registered and put in view out of document order. */
    store.register('c', 'adflock', third);
    store.register('b', 'autocorrect', second);
    store.register('a', 'whoops', first);
    store.setInView('c', true);
    store.setInView('b', true);
    store.setInView('a', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    expect(shown).toHaveBeenCalledTimes(1);
  });

  test('when the showing mark stops, the next eligible one shows CUE_DELAY_MS after that moment', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    mark(store, 'b', 'autocorrect');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    wait(4000);
    store.close('whoops');
    expect(store.showing()).toBeNull();
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('b');
  });

  test('the next mark waits for its own entry into view when that is later than the showing one stopping', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    store.register('b', 'autocorrect', mount());
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    wait(1000);
    store.setInView('b', true);
    wait(200);
    store.setInView('a', false);
    expect(store.showing()).toBeNull();
    /* b entered 200ms before a stopped; it shows CUE_DELAY_MS after the later of its entry and a's stop: the stop. */
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('b');
  });

  test('a mark that enters view after the showing one stopped shows CUE_DELAY_MS after its own entry', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    store.register('b', 'autocorrect', mount());
    wait(CUE_DELAY_MS);
    store.setInView('a', false);
    wait(3000);
    store.setInView('b', true);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('b');
  });

  test('the showing mark leaving view stops it without closing or following its card', () => {
    const { store, close, follow } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.setInView('a', false);
    expect(store.showing()).toBeNull();
    expect(store.due('whoops')).toBe(true);
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
    store.setInView('a', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
  });

  test('the showing mark withdrawn stops it, and calls no handler', () => {
    const { store, close, follow } = setup();
    const withdraw = mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    withdraw();
    expect(store.showing()).toBeNull();
    expect(store.due('whoops')).toBe(true);
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });

  test('a withdrawn mark that never showed never shows', () => {
    const { store } = setup();
    const withdraw = mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS - 10);
    withdraw();
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBeNull();
  });

  test('hiding the showing mark\'s card stops it, for good on this page, and calls no handler', () => {
    const { store, close, follow } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.hide('whoops');
    expect(store.showing()).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
    store.setInView('a', false);
    store.setInView('a', true);
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('closing the store stops the showing mark; reopening shows a mark still in view CUE_DELAY_MS later', () => {
    const { store, close, follow } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.setOpen(false);
    expect(store.showing()).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
    store.setOpen(true);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('a');
  });

  test('nothing shows while the store is closed, however long a mark has been in view', () => {
    const { store } = setup();
    store.setOpen(false);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('shown is called once each time a mark starts showing', () => {
    const { store, shown } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    expect(shown).toHaveBeenCalledTimes(1);
    store.setInView('a', false);
    store.setInView('a', true);
    wait(CUE_DELAY_MS);
    expect(shown).toHaveBeenCalledTimes(2);
  });

  test('every listener is called on each change of showing(), and not otherwise', () => {
    const { store } = setup();
    const one = vi.fn();
    const two = vi.fn();
    store.subscribe(one);
    const unsubscribe = store.subscribe(two);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS - 1);
    expect(one).not.toHaveBeenCalled();
    wait(1);
    expect(one).toHaveBeenCalledTimes(1);
    expect(two).toHaveBeenCalledTimes(1);
    store.setOpen(true);
    store.setInView('a', true);
    expect(one).toHaveBeenCalledTimes(1);
    store.setInView('a', false);
    expect(one).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.setInView('a', true);
    wait(CUE_DELAY_MS);
    expect(one).toHaveBeenCalledTimes(3);
    expect(two).toHaveBeenCalledTimes(2);
  });
});

describe('close', () => {
  test('closing a card ends its cue, calls the account handler once, and never again for that card', () => {
    const { store, close, follow } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.close('whoops');
    expect(store.showing()).toBeNull();
    expect(store.due('whoops')).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith('whoops');
    expect(follow).not.toHaveBeenCalled();
    store.close('whoops');
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('with page memory no handler is called', () => {
    const { store, close, follow } = setup(PAGE);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    store.close('whoops');
    expect(store.showing()).toBeNull();
    expect(store.due('whoops')).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });

  test('a card not due is no call and no change', () => {
    const { store, close } = setup({ kind: 'account', closed: ['whoops'], followed: [] });
    store.close('whoops');
    expect(close).not.toHaveBeenCalled();
    const none = setup(null);
    none.store.close('whoops');
    expect(none.close).not.toHaveBeenCalled();
  });

  test('another mark of a closed card never shows', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.close('whoops');
    mark(store, 'b', 'whoops');
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });
});

describe('followed', () => {
  test('following a due card ends it, stops its showing mark, and calls the account handler once', () => {
    const { store, close, follow } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.followed('whoops');
    expect(store.showing()).toBeNull();
    expect(store.due('whoops')).toBe(false);
    expect(follow).toHaveBeenCalledTimes(1);
    expect(follow).toHaveBeenCalledWith('whoops');
    expect(close).not.toHaveBeenCalled();
    store.followed('whoops');
    expect(follow).toHaveBeenCalledTimes(1);
  });

  test('a card followed before its cue showed is counted all the same', () => {
    const { store, follow } = setup();
    store.followed('autocorrect');
    expect(follow).toHaveBeenCalledWith('autocorrect');
    expect(store.due('autocorrect')).toBe(false);
    mark(store, 'a', 'autocorrect');
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('with page memory no handler is called', () => {
    const { store, follow } = setup(PAGE);
    store.followed('whoops');
    expect(store.due('whoops')).toBe(false);
    expect(follow).not.toHaveBeenCalled();
  });

  test('a card not due is no call and no change: closed, followed, no memory, or the lesson done', () => {
    const closed = setup({ kind: 'account', closed: ['whoops'], followed: [] });
    closed.store.followed('whoops');
    expect(closed.follow).not.toHaveBeenCalled();
    const done = setup({ kind: 'account', closed: [], followed: ['adflock', 'graffiti'] });
    done.store.followed('whoops');
    expect(done.follow).not.toHaveBeenCalled();
    const none = setup(null);
    none.store.followed('whoops');
    expect(none.follow).not.toHaveBeenCalled();
    const twice = setup();
    twice.store.followed('whoops');
    twice.store.followed('whoops');
    expect(twice.follow).toHaveBeenCalledTimes(1);
  });

  test('once CUE_LESSON different cards are followed, nothing shows, whatever is registered', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    mark(store, 'b', 'autocorrect');
    mark(store, 'c', 'adflock');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    store.followed('whoops');
    expect(store.showing()).toBeNull();
    store.followed('autocorrect');
    expect(store.due('adflock')).toBe(false);
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('one followed is not the lesson: the next card still shows', () => {
    const { store } = setup();
    store.followed('whoops');
    mark(store, 'b', 'autocorrect');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('b');
  });
});

describe('handlers and memory', () => {
  test('a handler\'s rejected promise is swallowed, and the store behaves as if it had succeeded', async () => {
    const rejecting = { close: vi.fn(() => Promise.reject(new Error('offline'))), follow: vi.fn(() => Promise.reject(new Error('offline'))) };
    const { store } = setup(ACCOUNT, rejecting);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      store.close('whoops');
      store.followed('autocorrect');
      await vi.advanceTimersByTimeAsync(10);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
    expect(rejecting.close).toHaveBeenCalledTimes(1);
    expect(rejecting.follow).toHaveBeenCalledTimes(1);
    expect(store.due('whoops')).toBe(false);
    expect(store.due('autocorrect')).toBe(false);
  });

  test('setMemory with new lists keeps what was closed and followed through this store', () => {
    const { store } = setup();
    store.close('whoops');
    store.followed('autocorrect');
    store.setMemory({ kind: 'account', closed: [], followed: [] });
    expect(store.due('whoops')).toBe(false);
    expect(store.due('autocorrect')).toBe(false);
    expect(store.due('adflock')).toBe(true);
    store.setMemory({ kind: 'account', closed: ['graffiti'], followed: [] });
    expect(store.due('graffiti')).toBe(false);
    expect(store.due('whoops')).toBe(false);
  });
});
