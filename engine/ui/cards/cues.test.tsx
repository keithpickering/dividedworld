/**
 * The cue store's own edges (the acceptance pack, cues.acceptance.test.tsx, holds its contract): what leaves a cue up or
 * takes it down when memory, the tips and the marks change under it, and that the store does no work it need not.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCueStore, CUE_DELAY_MS, type CueMemory, type CueStore } from './cues.ts';

const ACCOUNT: CueMemory = { kind: 'account', closed: [], followed: [] };
const PAGE: CueMemory = { kind: 'page' };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

function setup(memory: CueMemory | null = ACCOUNT) {
  const close = vi.fn(async (_card: string) => undefined);
  const follow = vi.fn(async (_card: string) => undefined);
  const shown = vi.fn();
  const store = createCueStore({ close, follow, shown });
  store.setMemory(memory);
  return { store, close, follow, shown };
}
const mount = (): Element => { const el = document.createElement('div'); document.body.appendChild(el); return el; };
const mark = (store: CueStore, id: string, card: string, el: Element = mount()) => {
  const withdraw = store.register(id, card, el);
  store.setInView(id, true);
  return withdraw;
};
const wait = (ms: number) => { vi.advanceTimersByTime(ms); };

describe('what takes a showing cue down', () => {
  test('memory read back as null stops it, and no handler is called', () => {
    const { store, close, follow } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    store.setMemory(null);
    expect(store.showing()).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });

  test('a new read that lists the card as closed stops it', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.setMemory({ kind: 'account', closed: ['whoops'], followed: [] });
    expect(store.showing()).toBeNull();
  });

  test('following another card does not stop it, and another card closing does not either', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.followed('autocorrect');
    store.close('adflock');
    store.hide('graffiti');
    expect(store.showing()).toBe('a');
  });

  test('the second card followed ends the showing cue of a third card', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    store.followed('autocorrect');
    store.followed('adflock');
    expect(store.showing()).toBeNull();
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('closing the cue of the showing card starts the clock for the next one from that moment', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    mark(store, 'b', 'autocorrect');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    wait(700);
    store.close('whoops');
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('b');
  });
});

describe('the clock', () => {
  test('putting a mark in view again while it is in view does not restart its clock', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    wait(1000);
    store.setInView('a', true);
    wait(CUE_DELAY_MS - 1000);
    expect(store.showing()).toBe('a');
  });

  test('leaving view again while out of view changes nothing', () => {
    const { store } = setup();
    store.register('a', 'whoops', mount());
    store.setInView('a', false);
    store.setInView('a', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
  });

  test('an id never registered, or already withdrawn, is ignored', () => {
    const { store } = setup();
    store.setInView('nobody', true);
    const withdraw = mark(store, 'a', 'whoops');
    withdraw();
    store.setInView('a', true);
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBeNull();
  });

  test('a later mark entering while an earlier one waits out the gap shows after the gap, and the earlier in document order first', () => {
    const { store } = setup();
    const e1 = mount();
    const e2 = mount();
    mark(store, 'late', 'autocorrect', e2);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('late');
    store.setInView('late', false);
    wait(500);
    mark(store, 'early', 'whoops', e1);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('early');
  });

  test('document order, not registration order, picks among marks whose clocks ran together', () => {
    const { store } = setup();
    const first = mount();
    const second = mount();
    const third = mount();
    mark(store, 'c', 'adflock', third);
    mark(store, 'a', 'whoops', first);
    mark(store, 'b', 'autocorrect', second);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    store.close('whoops');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('b');
  });

  test('a mark entering view a moment after another does not take the cue from it by being earlier in the page', () => {
    const { store } = setup();
    const first = mount();
    const second = mount();
    mark(store, 'second', 'autocorrect', second);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('second');
    mark(store, 'first', 'whoops', first);
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBe('second');
  });

  test('a mark of a card hidden on the page waits for nobody: the next shows after the gap', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    mark(store, 'b', 'autocorrect');
    store.hide('whoops');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('b');
  });
});

describe('the tips', () => {
  test('setOpen to the state it is in changes nothing', () => {
    const { store, shown } = setup();
    mark(store, 'a', 'whoops');
    store.setOpen(true);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('a');
    store.setOpen(true);
    expect(store.showing()).toBe('a');
    expect(shown).toHaveBeenCalledTimes(1);
  });

  test('reopening shows a mark that has been in view since before the close CUE_DELAY_MS after the reopening, not before', () => {
    const { store, shown } = setup();
    store.setOpen(false);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS * 4);
    store.setOpen(true);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('a');
    expect(shown).toHaveBeenCalledTimes(1);
  });

  test('closing and reopening while nothing showed leaves the cue to show after the later of the two clocks', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    wait(1000);
    store.setOpen(false);
    store.setOpen(true);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('a');
  });
});

describe('memory and the lesson', () => {
  test('page memory: the lesson counts what was followed through the store', () => {
    const { store, follow } = setup(PAGE);
    store.followed('whoops');
    expect(store.due('autocorrect')).toBe(true);
    store.followed('autocorrect');
    expect(store.due('adflock')).toBe(false);
    expect(follow).not.toHaveBeenCalled();
  });

  test('a card followed through the store and listed on the account counts once toward the lesson', () => {
    const { store } = setup({ kind: 'account', closed: [], followed: ['whoops'] });
    store.followed('whoops');
    expect(store.due('autocorrect')).toBe(true);
  });

  test('closed cards, listed or not, do not count toward the lesson', () => {
    const { store } = setup({ kind: 'account', closed: ['a', 'b', 'c'], followed: [] });
    store.close('d');
    store.close('e');
    expect(store.due('whoops')).toBe(true);
  });

  test('closing a card the account already closed is no write', () => {
    const { store, close } = setup({ kind: 'account', closed: ['whoops'], followed: [] });
    store.close('whoops');
    expect(close).not.toHaveBeenCalled();
  });

  test('a card followed on the account is not followed again', () => {
    const { store, follow } = setup({ kind: 'account', closed: [], followed: ['whoops'] });
    store.followed('whoops');
    expect(follow).not.toHaveBeenCalled();
  });

  test('close and follow each write once for the card they name, with the card', () => {
    const { store, close, follow } = setup();
    store.close('whoops');
    store.followed('autocorrect');
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith('whoops');
    expect(follow).toHaveBeenCalledTimes(1);
    expect(follow).toHaveBeenCalledWith('autocorrect');
  });

  test('a close before the account is read is no change: the card is still due when it is read', () => {
    const { store, close } = setup(null);
    store.close('whoops');
    expect(close).not.toHaveBeenCalled();
    store.setMemory(ACCOUNT);
    expect(store.due('whoops')).toBe(true);
  });

  test('a handler that throws at once is swallowed, and the card is closed all the same', () => {
    const store = createCueStore({
      close: () => { throw new Error('offline'); },
      follow: () => { throw new Error('offline'); },
    });
    store.setMemory(ACCOUNT);
    expect(() => store.close('whoops')).not.toThrow();
    expect(() => store.followed('autocorrect')).not.toThrow();
    expect(store.due('whoops')).toBe(false);
    expect(store.due('autocorrect')).toBe(false);
  });

  test('a store with no shown handler shows all the same', () => {
    const store = createCueStore({ close: async () => undefined, follow: async () => undefined });
    store.setMemory(ACCOUNT);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
  });
});

describe('listeners and timers', () => {
  test('an unsubscribed listener is not called, and the others still are', () => {
    const { store } = setup();
    const gone = vi.fn();
    const kept = vi.fn();
    const off = store.subscribe(gone);
    store.subscribe(kept);
    off();
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS);
    expect(gone).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  test('withdrawing a mark that is not showing leaves the showing one and wakes nobody', () => {
    const { store } = setup();
    mark(store, 'a', 'whoops');
    const withdrawB = mark(store, 'b', 'autocorrect');
    wait(CUE_DELAY_MS);
    const listener = vi.fn();
    store.subscribe(listener);
    withdrawB();
    expect(store.showing()).toBe('a');
    expect(listener).not.toHaveBeenCalled();
  });

  test('withdrawing the only mark in view leaves no timer running', () => {
    const { store } = setup();
    const withdraw = mark(store, 'a', 'whoops');
    withdraw();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a showing cue has no timer running, and a mark out of view has none either', () => {
    const { store } = setup();
    store.register('out', 'autocorrect', mount());
    expect(vi.getTimerCount()).toBe(0);
    mark(store, 'a', 'whoops');
    expect(vi.getTimerCount()).toBe(1);
    wait(CUE_DELAY_MS);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('registering a mark whose card is not due is harmless, and it never shows', () => {
    const { store } = setup({ kind: 'account', closed: ['whoops'], followed: [] });
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a mark registered before memory is read shows once it is, CUE_DELAY_MS after it entered view', () => {
    const { store } = setup(null);
    mark(store, 'a', 'whoops');
    wait(CUE_DELAY_MS * 2);
    store.setMemory(ACCOUNT);
    expect(store.showing()).toBeNull();
    vi.advanceTimersByTime(0);
    expect(store.showing()).toBe('a');
  });
});
