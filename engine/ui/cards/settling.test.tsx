/**
 * The settling store (settling.ts): which of a post's cards are busy, and the mark on the content area it is drawn in. The store is pure; `markArea` is the one place that sets an attribute.
 */
import { describe, expect, test, vi } from 'vitest';
import { createSettling, LOAD_PREFIX, LOADING_MARK, markArea, markAreaIn, SETTLING_MARK } from './settling.ts';

describe('the store', () => {
  test('no card busy: not busy', () => {
    expect(createSettling().busy()).toBe(false);
  });

  test('one busy is busy; two busy then one done is still busy; both done is not', () => {
    const s = createSettling();
    s.set('a', true); s.set('b', true);
    expect(s.busy()).toBe(true);
    s.set('a', false);
    expect(s.busy()).toBe(true);
    s.set('b', false);
    expect(s.busy()).toBe(false);
  });

  test('tells listeners only when busy() changes: the same answer again, and a second card busy, are no change', () => {
    const s = createSettling();
    const heard = vi.fn();
    s.subscribe(heard);
    s.set('a', true); s.set('a', true); s.set('b', true);
    expect(heard).toHaveBeenCalledTimes(1);
    s.set('a', false); s.set('b', false); s.set('b', false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  test('a card that says done without ever saying busy is no change', () => {
    const s = createSettling();
    const heard = vi.fn();
    s.subscribe(heard);
    s.set('a', false);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('markArea', () => {
  test('the area carries the mark while the store is busy, and not otherwise', () => {
    const area = document.createElement('div');
    const s = createSettling();
    const stop = markArea(area, s);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
    s.set('a', true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    s.set('a', false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
    stop();
  });

  test('a store busy before the area is marked marks it at once', () => {
    const area = document.createElement('div');
    const s = createSettling();
    s.set('a', true);
    markArea(area, s);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
  });

  test('two stores on one area: marked while either is busy', () => {
    const area = document.createElement('div');
    const post = createSettling(); const moment = createSettling();
    markArea(area, post); markArea(area, moment);
    post.set('a', true); moment.set('b', true);
    post.set('a', false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    moment.set('b', false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
  });

  test('stopping while busy clears this store\'s part of the mark, and the store no longer moves it', () => {
    const area = document.createElement('div');
    const s = createSettling();
    const stop = markArea(area, s);
    s.set('a', true);
    stop();
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
    s.set('b', true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
  });
});

describe('markAreaIn: the area is found when the mark is set, never before', () => {
  const grid = () => { const g = document.createElement('div'); document.body.append(g); return g; };
  const area = () => { const a = document.createElement('div'); a.setAttribute('data-kb-content-area', ''); return a; };
  const tick = () => new Promise<void>((done) => setTimeout(done, 0));

  test('an area that is not in the grid yet is marked when it arrives, and the grid itself is never marked', async () => {
    const g = grid(); const s = createSettling();
    const stop = markAreaIn(g, s);
    s.set('a', true);
    expect(g.hasAttribute(SETTLING_MARK)).toBe(false);
    const a = area(); g.append(a);
    await tick();
    expect(a.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(g.hasAttribute(SETTLING_MARK)).toBe(false);
    s.set('a', false);
    expect(a.hasAttribute(SETTLING_MARK)).toBe(false);
    stop();
  });

  test('an area that is replaced while busy takes the mark with it and leaves none behind', async () => {
    const g = grid(); const s = createSettling();
    const first = area(); g.append(first);
    const stop = markAreaIn(g, s);
    s.set('a', true);
    expect(first.hasAttribute(SETTLING_MARK)).toBe(true);
    first.remove();
    const second = area(); g.append(second);
    await tick();
    expect(first.hasAttribute(SETTLING_MARK)).toBe(false);
    expect(second.hasAttribute(SETTLING_MARK)).toBe(true);
    stop();
    expect(second.hasAttribute(SETTLING_MARK)).toBe(false);
  });

  test('an area deeper than the grid\'s own child (a nested ORIGIN box\'s) is never marked, even where it comes first', async () => {
    const g = grid(); const s = createSettling();
    const wrap = document.createElement('div'); const deep = area(); wrap.append(deep); g.append(wrap);
    const stop = markAreaIn(g, s);
    s.set('a', true);
    await tick();
    expect(deep.hasAttribute(SETTLING_MARK)).toBe(false);
    const own = area(); g.append(own);
    await tick();
    expect(own.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(deep.hasAttribute(SETTLING_MARK)).toBe(false);
    stop();
  });

  test('an ORIGIN box\'s row (a byline, then the area, as Origin.tsx draws it) has its area marked, and a thread post\'s row marks its own .kb-act-main, not the ORIGIN box\'s area inside it', async () => {
    const s = createSettling();
    const origin = document.createElement('div'); document.body.append(origin);
    origin.innerHTML = '<p class="kb-origin-head"></p><div class="kb-origin-row" data-kb-post-row><p class="kb-origin-byline"></p><div class="kb-origin-area" data-kb-content-area></div></div>';
    const row = origin.querySelector<HTMLElement>('.kb-origin-row')!;
    const stopOrigin = markAreaIn(row, s);
    const post = document.createElement('div'); document.body.append(post);
    post.innerHTML = '<div class="kb-act-grid" data-kb-post-row><div class="kb-postbit"></div><div class="kb-act-main" data-kb-content-area><div class="kb-origin"><div class="kb-origin-row"><div class="kb-origin-area" data-kb-content-area></div></div></div></div></div>';
    const stopPost = markAreaIn(post.querySelector<HTMLElement>('.kb-act-grid')!, s);
    s.set('a', true);
    await tick();
    expect(origin.querySelector('.kb-origin-area')!.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(post.querySelector('.kb-act-main')!.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(post.querySelector('.kb-origin-area')!.hasAttribute(SETTLING_MARK)).toBe(false);
    stopOrigin(); stopPost();
  });
});

describe('the store: loading', () => {
  test('loading() is true while any busy key begins with LOAD_PREFIX', () => {
    const s = createSettling();
    expect(LOAD_PREFIX).toBe('load:');
    expect(s.loading()).toBe(false);
    s.set('post:x', true);
    expect(s.loading()).toBe(false);
    s.set('load:a', true); s.set('load:b', true); s.set('load:a', false);
    expect(s.loading()).toBe(true);
    s.set('load:b', false);
    expect(s.loading()).toBe(false);
    expect(s.busy()).toBe(true);
  });

  test('listeners hear a change in loading() alone, and a set that changes neither tells no one', () => {
    const s = createSettling();
    const heard = vi.fn();
    s.subscribe(heard);
    s.set('post:x', true);
    s.set('load:y', true);
    expect(heard).toHaveBeenCalledTimes(2);
    s.set('load:z', true);
    s.set('load:y', false);
    s.set('load:y', false);
    expect(heard).toHaveBeenCalledTimes(2);
    s.set('load:z', false);
    expect(heard).toHaveBeenCalledTimes(3);
  });

  test('an ordinary busy key that clears leaves the load count alone, so a later load still says loading', () => {
    const s = createSettling();
    s.set('post:x', true); s.set('post:x', false);
    s.set('load:y', true);
    expect(s.loading()).toBe(true);
    s.set('load:y', false);
    expect(s.loading()).toBe(false);
  });

  test('a loading key cleared that was never set, or set twice and cleared once, keeps loading() true to the busy keys', () => {
    const s = createSettling();
    const heard = vi.fn();
    s.subscribe(heard);
    s.set('load:q', false);
    expect(s.loading()).toBe(false);
    expect(heard).not.toHaveBeenCalled();
    s.set('load:q', true);
    expect(s.loading()).toBe(true);
    s.set('load:q', true); s.set('load:q', false);
    expect(s.loading()).toBe(false);
    expect(s.busy()).toBe(false);
  });
});

describe('markArea: loading', () => {
  test('the area carries the loading mark while a loading key is busy, at once on each change', () => {
    const area = document.createElement('div');
    const s = createSettling();
    markArea(area, s);
    s.set('post:x', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    s.set('load:y', true);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    s.set('load:y', false);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
  });

  test('a store already loading marks the area when markArea starts', () => {
    const area = document.createElement('div');
    const s = createSettling();
    s.set('load:y', true);
    markArea(area, s);
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
  });

  test('two stores: the mark stays while either loads; stopping one takes only its part of both marks', () => {
    const area = document.createElement('div');
    const a = createSettling(); const b = createSettling();
    const stopA = markArea(area, a); const stopB = markArea(area, b);
    a.set('load:x', true); b.set('load:y', true);
    stopA();
    expect(area.hasAttribute(LOADING_MARK)).toBe(true);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(true);
    a.set('post:z', true);
    b.set('load:y', false);
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
    expect(area.hasAttribute(SETTLING_MARK)).toBe(false);
    b.set('load:y', true);
    stopB();
    expect(area.hasAttribute(LOADING_MARK)).toBe(false);
  });

  test('markAreaIn marks the content area loading while the store loads, and clears it on stop', () => {
    const g = document.createElement('div'); document.body.append(g);
    const a = document.createElement('div'); a.setAttribute('data-kb-content-area', ''); g.append(a);
    const s = createSettling();
    const stop = markAreaIn(g, s);
    s.set('load:y', true);
    expect(a.hasAttribute(LOADING_MARK)).toBe(true);
    s.set('load:y', false);
    expect(a.hasAttribute(LOADING_MARK)).toBe(false);
    s.set('load:y', true);
    stop();
    expect(a.hasAttribute(LOADING_MARK)).toBe(false);
  });

  test('markAreaIn on a post already busy: a loading-only change marks and unmarks the content area', () => {
    const g = document.createElement('div'); document.body.append(g);
    const a = document.createElement('div'); a.setAttribute('data-kb-content-area', ''); g.append(a);
    const s = createSettling();
    markAreaIn(g, s);
    s.set('post:x', true);
    expect(a.hasAttribute(SETTLING_MARK)).toBe(true);
    expect(a.hasAttribute(LOADING_MARK)).toBe(false);
    s.set('load:y', true);
    expect(a.hasAttribute(LOADING_MARK)).toBe(true);
    s.set('load:y', false);
    expect(a.hasAttribute(LOADING_MARK)).toBe(false);
    expect(a.hasAttribute(SETTLING_MARK)).toBe(true);
  });
});
