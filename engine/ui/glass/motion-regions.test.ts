import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRegionBook, MAX_REGIONS } from './motion-regions.ts';
import type { MotionRegion } from './motion-gl.ts';

const rect = (x: number) => ({ x, y: 0, width: 10, height: 10 });
const region = (id: string, x = 0): MotionRegion => ({ id, rect: rect(x), window: rect(0), colors: [{ color: '#fff', opacity: 0.5 }] });

describe('the regions a haze canvas draws', () => {
  it('lists a registered region, and tells the canvas', () => {
    const book = createRegionBook();
    let told = 0;
    book.subscribe(() => { told++; });
    assert.equal(book.set(region('page')), true);
    assert.deepEqual(book.list().map((r) => r.id), ['page']);
    assert.equal(told, 1);
  });
  it('replaces a region whose rect changed, in its place, and says nothing for one that did not', () => {
    const book = createRegionBook();
    book.set(region('a')); book.set(region('b'));
    let told = 0;
    book.subscribe(() => { told++; });
    book.set(region('a', 5));
    assert.deepEqual(book.list().map((r) => [r.id, r.rect.x]), [['a', 5], ['b', 0]]);
    book.set(region('a', 5));
    assert.equal(told, 1);
  });
  it('takes a region away, and a removed id is not drawn', () => {
    const book = createRegionBook();
    book.set(region('a')); book.set(region('b'));
    assert.equal(book.remove('a'), true);
    assert.equal(book.remove('a'), false);
    assert.deepEqual(book.list().map((r) => r.id), ['b']);
    book.remove('b');
    assert.deepEqual(book.list(), []);
  });
  it('refuses a fifth region and leaves the four as they were', () => {
    const book = createRegionBook();
    for (let i = 0; i < MAX_REGIONS; i++) assert.equal(book.set(region(`r${i}`)), true);
    assert.equal(book.set(region('extra')), false);
    assert.equal(book.list().length, MAX_REGIONS);
    assert.equal(book.set(region('r0', 3)), true);
    book.remove('r1');
    assert.equal(book.set(region('extra')), true);
  });
  it('answers true for a region equal to the one held, and tells nobody', () => {
    const book = createRegionBook();
    book.set(region('a'));
    let told = 0;
    book.subscribe(() => { told++; });
    assert.equal(book.set(region('a')), true);
    assert.equal(told, 0);
  });
  it('tells the canvas when a region is taken away, and not when there was none', () => {
    const book = createRegionBook();
    book.set(region('a'));
    let told = 0;
    book.subscribe(() => { told++; });
    book.remove('nope');
    assert.equal(told, 0);
    book.remove('a');
    assert.equal(told, 1);
  });
  it('stops telling a listener that let go, and the others go on hearing', () => {
    const book = createRegionBook();
    let gone = 0; let kept = 0;
    const stop = book.subscribe(() => { gone++; });
    book.subscribe(() => { kept++; });
    book.set(region('a'));
    stop();
    book.set(region('b'));
    assert.equal(gone, 1);
    assert.equal(kept, 2);
  });
});
