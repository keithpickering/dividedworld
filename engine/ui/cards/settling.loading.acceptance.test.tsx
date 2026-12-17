/**
 * A content area says while a card's code is loading (docs/plans/2026-12-17-sweep-settle-plan.md, Task 2): the store's `loading()`, the mark `markArea` and `markAreaIn` put on an area, and
 * `Loading`'s mount and unmount. Frames are the test's own where one is faked.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LOADING_MARK, LOAD_PREFIX, SETTLING_MARK, createSettling, markArea, markAreaIn } from './settling.ts';
import { Loading } from './Loading.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Call = readonly [key: string, busy: boolean];
/** A fresh store with a listener counting what it is told, the calls made in order, and what it says after them. */
function run(calls: readonly Call[]) {
  const store = createSettling();
  const told = vi.fn();
  store.subscribe(told);
  for (const [key, busy] of calls) store.set(key, busy);
  return { store, told: told.mock.calls.length, busy: store.busy(), loading: store.loading() };
}

describe('the settling store says when a card is loading', () => {
  test('[holds] the prefix is the one Loading\'s callers write', () => {
    expect(LOAD_PREFIX).toBe('load:');
    expect(LOADING_MARK).toBe('data-kb-loading');
  });

  test('[holds] no calls: not busy, not loading, no one told', () => {
    expect(run([])).toMatchObject({ busy: false, loading: false, told: 0 });
  });

  test('a loading key busy: busy and loading, told once', () => {
    expect(run([['load:post:x', true]])).toMatchObject({ busy: true, loading: true, told: 1 });
  });

  test('then the same key not busy: neither, told once more', () => {
    expect(run([['load:post:x', true]]).loading, 'it was loading in between').toBe(true);
    expect(run([['load:post:x', true], ['load:post:x', false]])).toMatchObject({ busy: false, loading: false, told: 2 });
  });

  test('[holds] a key that is not a loading key: busy, not loading, told once', () => {
    expect(run([['post:x', true]])).toMatchObject({ busy: true, loading: false, told: 1 });
  });

  test('a busy key and then a loading key: busy and loading, told twice (the second changes loading() only)', () => {
    expect(run([['post:x', true], ['load:post:y', true]])).toMatchObject({ busy: true, loading: true, told: 2 });
  });

  test('then the loading key clears: still busy, not loading, told three times', () => {
    expect(run([['post:x', true], ['load:post:y', true], ['load:post:y', false]])).toMatchObject({ busy: true, loading: false, told: 3 });
  });

  test('then the loading key clears again: no change, no one told', () => {
    expect(run([['post:x', true], ['load:post:y', true], ['load:post:y', false], ['load:post:y', false]])).toMatchObject({ busy: true, loading: false, told: 3 });
  });

  test('two loading keys and one clears: busy and loading, told once (only the first changed either)', () => {
    expect(run([['load:a', true], ['load:b', true], ['load:a', false]])).toMatchObject({ busy: true, loading: true, told: 1 });
  });

  test('[holds] a listener that has stopped is told no more', () => {
    const store = createSettling();
    const told = vi.fn();
    const stop = store.subscribe(told);
    store.set('load:a', true);
    stop();
    store.set('load:a', false);
    expect(told).toHaveBeenCalledTimes(1);
  });
});

describe('markArea marks the area while a store is loading', () => {
  test('[holds] a store busy with a key that is not a loading key marks the area as settling and no more', () => {
    const area = document.createElement('div');
    const store = createSettling();
    markArea(area, store);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
    store.set('post:x', true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    store.set('post:x', false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
  });

  test('a loading key marks the area as loading and settling, at once, and clearing it takes both away', () => {
    const area = document.createElement('div');
    const store = createSettling();
    markArea(area, store);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    store.set('load:post:x', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    store.set('load:post:x', false);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
  });

  test('a store already loading when it marks the area marks it from the start', () => {
    const area = document.createElement('div');
    const store = createSettling();
    store.set('load:post:x', true);
    markArea(area, store);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
  });

  test('a store that goes from loading to busy with another key drops the loading mark and keeps the settling one', () => {
    const area = document.createElement('div');
    const store = createSettling();
    markArea(area, store);
    store.set('post:x', true);
    store.set('load:post:y', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    store.set('load:post:y', false);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
  });

  test('two stores on one area: the loading mark stays while either is loading, and stopping one takes only its part away', () => {
    const area = document.createElement('div');
    const a = createSettling();
    const b = createSettling();
    const stopA = markArea(area, a);
    const stopB = markArea(area, b);
    a.set('load:post:x', true);
    b.set('load:post:y', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    a.set('load:post:x', false);
    expect(area.hasAttribute(LOADING_MARK), 'b still loads').toBe(true);
    a.set('load:post:x', true);
    stopA();
    expect(area.hasAttribute(LOADING_MARK), 'stopping a leaves b\'s part').toBe(true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    stopB();
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
  });

  test('two stores on one area: one busy but not loading and one loading: stopping the loading one keeps settling and drops loading', () => {
    const area = document.createElement('div');
    const busy = createSettling();
    const loading = createSettling();
    markArea(area, busy);
    const stopLoading = markArea(area, loading);
    busy.set('post:x', true);
    loading.set('load:post:y', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    stopLoading();
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
  });

  test('once stopped, a store marks the area no more', () => {
    const area = document.createElement('div');
    const store = createSettling();
    const stop = markArea(area, store);
    store.set('load:post:x', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    stop();
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    store.set('load:post:x', false);
    store.set('load:post:x', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
  });
});

describe('markAreaIn marks the content area under a root with the loading mark too', () => {
  function rootWithArea() {
    const root = document.createElement('div');
    const area = document.createElement('div');
    area.setAttribute('data-kb-content-area', '');
    root.append(area);
    document.body.append(root);
    return { root, area };
  }

  test('[holds] a busy key that is not a loading key marks the area as settling, never the root', () => {
    const { root, area } = rootWithArea();
    const store = createSettling();
    markAreaIn(root, store);
    store.set('post:x', true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(root.hasAttribute(SETTLING_MARK)).toBe(false);
    root.remove();
  });

  test('a loading key marks the area as loading and settling, never the root, and clearing it takes both away', () => {
    const { root, area } = rootWithArea();
    const store = createSettling();
    const stop = markAreaIn(root, store);
    store.set('load:post:x', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(root.hasAttribute(LOADING_MARK)).toBe(false);
    store.set('load:post:x', false);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
    store.set('load:post:x', true);
    stop();
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    root.remove();
  });
});

describe('Loading says its store is loading while its fallback is drawn', () => {
  test('[holds] an id that does not begin with the prefix makes the store busy and not loading', () => {
    const store = createSettling();
    render(<Loading settles={store} id="post:x">words</Loading>);
    expect(store.busy()).toBe(true);
    expect(store.loading()).toBe(false);
  });

  test('an id with the prefix makes the store busy and loading, and the children are drawn', () => {
    const store = createSettling();
    const { container } = render(<Loading settles={store} id={`${LOAD_PREFIX}post:x`}>words</Loading>);
    expect(container.textContent).toBe('words');
    expect(store.busy()).toBe(true);
    expect(store.loading()).toBe(true);
  });

  test('on unmount the key is cleared one animation frame later, not before', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const store = createSettling();
    const { unmount } = render(<Loading settles={store} id="load:post:x">words</Loading>);
    expect(store.loading()).toBe(true);
    unmount();
    expect(store.busy(), 'still busy before the frame').toBe(true);
    expect(store.loading(), 'still loading before the frame').toBe(true);
    expect(frames).toHaveLength(1);
    frames[0]!(0);
    expect(store.busy()).toBe(false);
    expect(store.loading()).toBe(false);
  });

  test('where there is no requestAnimationFrame the key is cleared at once', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const store = createSettling();
    const { unmount } = render(<Loading settles={store} id="load:post:x">words</Loading>);
    expect(store.loading()).toBe(true);
    unmount();
    expect(store.busy()).toBe(false);
    expect(store.loading()).toBe(false);
  });
});
