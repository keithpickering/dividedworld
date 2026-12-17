/** The document's scroll source (scroll-source.ts), against a fake window. Run under node's own runner: `node --experimental-strip-types --test <this file>`. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { documentSource } from './scroll-source.ts';

function fakeWindow() {
  const listeners = new Map<string, Set<() => void>>();
  const scrolled: unknown[] = [];
  const observers: { cb: () => void; observed: unknown[]; disconnected: boolean }[] = [];
  const doc = { documentElement: { scrollHeight: 5000 }, body: { tag: 'body' } };
  class FakeObserver {
    rec = { cb: () => {}, observed: [] as unknown[], disconnected: false };
    constructor(cb: () => void) { this.rec.cb = cb; observers.push(this.rec); }
    observe(el: unknown) { this.rec.observed.push(el); }
    disconnect() { this.rec.disconnected = true; }
  }
  const win = {
    innerHeight: 800, scrollY: 120, document: doc, ResizeObserver: FakeObserver,
    addEventListener(t: string, f: () => void) { (listeners.get(t) ?? listeners.set(t, new Set()).get(t)!).add(f); },
    removeEventListener(t: string, f: () => void) { listeners.get(t)?.delete(f); },
    scrollTo(o: unknown) { scrolled.push(o); },
  };
  const fire = (t: string) => listeners.get(t)?.forEach((f) => f());
  return { win: win as unknown as Window, listeners, scrolled, observers, doc, fire };
}

describe('documentSource', () => {
  test('reads the viewport, the root\'s scroll height and the scroll', () => {
    const f = fakeWindow();
    assert.deepEqual(documentSource(f.win).read(), { view: 800, content: 5000, scroll: 120 });
  });
  test('scrolls without easing', () => {
    const f = fakeWindow();
    documentSource(f.win).scrollTo(300);
    assert.deepEqual(f.scrolled, [{ top: 300, behavior: 'instant' }]);
  });
  test('notifies on scroll, resize and a size change of the root and of the body', () => {
    const f = fakeWindow();
    let n = 0;
    documentSource(f.win).subscribe(() => { n++; });
    f.fire('scroll'); f.fire('resize');
    assert.equal(n, 2);
    assert.deepEqual(f.observers[0]!.observed, [f.doc.documentElement, f.doc.body]);
    f.observers[0]!.cb();
    assert.equal(n, 3);
  });
  test('the unsubscribe stops every one of them', () => {
    const f = fakeWindow();
    let n = 0;
    documentSource(f.win).subscribe(() => { n++; })();
    f.fire('scroll'); f.fire('resize');
    assert.equal(n, 0);
    assert.equal(f.observers[0]!.disconnected, true);
  });
});
