/**
 * How far a post's marks reach over the content area under them (`--kb-marks-reach`, marks-reach.ts): what an effect that hangs over the area's top border reads to stand clear of them. jsdom lays nothing
 * out, so the boxes are given by class: every area is 300px wide with a 2px border, 40px from the screen's left, and a strip's left edge is set by each test.
 */
import fs from 'node:fs';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Id } from '../data/api.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import type { CardUi } from './types.ts';

const KEYS = ['k1', 'k2'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const cardUi = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art: { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' }, ...extra });

/** A watcher that tells only what it watches, as a browser's does, when the test says a size changed. */
class Watcher {
  static all = new Set<Watcher>();
  readonly on = new Set<Element>();
  constructor(readonly cb: (entries: ResizeObserverEntry[]) => void) { Watcher.all.add(this); }
  observe(el: Element) { this.on.add(el); }
  unobserve(el: Element) { this.on.delete(el); }
  disconnect() { this.on.clear(); Watcher.all.delete(this); }
}
/** Every watcher of any of `els` is told of those it watches, in one call. */
const resized = (...els: Element[]) => act(() => {
  for (const w of [...Watcher.all]) { const mine = els.filter((e) => w.on.has(e)); if (mine.length > 0) w.cb(mine.map((target) => ({ target }) as unknown as ResizeObserverEntry)); }
});

let areaWidth = 300;
/** A strip's left edge, by the strip: a strip with no entry is empty. */
let lefts: (strip: Element) => number | null = () => null;
let reads = 0;
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  Watcher.all.clear();
  areaWidth = 300;
  lefts = () => null;
  reads = 0;
  vi.stubGlobal('ResizeObserver', Watcher);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.hasAttribute('data-kb-content-area')) { reads++; return new DOMRect(40, 100, areaWidth, 80); }
    const left = this.classList.contains('kb-marks') ? lefts(this) : null;
    return left === null ? new DOMRect(320, 70, 0, 36) : new DOMRect(left, 70, 320 - left, 36);
  });
  vi.spyOn(HTMLElement.prototype, 'clientLeft', 'get').mockReturnValue(2);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => Math.max(0, areaWidth - 4));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const { thread } = fake.seed.thread('general', pipe, 'A thread', 'post 1');
  const second = fake.seed.post(thread, pipe, 'post 2');
  fake.signInAs(me);
  const play = (kind: string, on: Id = second) => { fake.clock.advance(60_000); return fake.seed.card(pipe, on, kind, { message: '' }); };
  return { fake, pipe, thread, second, play };
}
type World = ReturnType<typeof world>;
const open = (w: World, cards: readonly CardUi[] = KEYS.map((k) => cardUi(k)), thread: Id = w.thread) => renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards });
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const areaOf = (post: Element) => post.querySelector<HTMLElement>('.kb-act-main')!;
const stripOf = (post: Element) => post.querySelector<HTMLElement>('.kb-marks')!;
const reach = (area: HTMLElement) => area.style.getPropertyValue('--kb-marks-reach');

describe('how far the marks reach over a post\'s area', () => {
  test('it is the px from the area\'s right edge, inside its border, to the strip\'s left edge, and again when the strip or the area changes size', async () => {
    const w = world();
    w.play('k1');
    lefts = () => 270.5;
    open(w);
    const post = await article(2);
    await waitFor(() => expect(post.querySelector('.kb-mark')).not.toBeNull());
    /* The area's inside right edge is 40 + 2 + 296 = 338, and 338 - 270.5 is 67.5. */
    resized(stripOf(post));
    expect(reach(areaOf(post))).toBe('68px');
    lefts = () => 200;
    resized(stripOf(post));
    expect(reach(areaOf(post))).toBe('138px');
    areaWidth = 330;
    resized(areaOf(post));
    expect(reach(areaOf(post))).toBe('168px');
  });

  test('a post with no marks has 0, and so has one whose area is not drawn', async () => {
    const w = world();
    w.play('k1');
    lefts = (strip) => (strip.childElementCount > 0 ? 270 : null);
    open(w);
    const post = await article(2);
    const bare = await article(1);
    await waitFor(() => expect(post.querySelector('.kb-mark')).not.toBeNull());
    resized(stripOf(post), areaOf(post), stripOf(bare));
    expect(reach(areaOf(post))).toBe('68px');
    expect(reach(areaOf(bare))).toBe('0px');
    areaWidth = 0;
    resized(areaOf(post));
    expect(reach(areaOf(post))).toBe('0px');
  });

  test('posts told together are each measured once, and all are read before any is written', async () => {
    const w = world();
    w.play('k1'); w.play('k2', (await w.fake.acts(w.thread, 1, 1))[0]!.id);
    lefts = () => 270;
    open(w);
    const [one, two] = [await article(1), await article(2)];
    await waitFor(() => expect(document.querySelectorAll('.kb-mark')).toHaveLength(2));
    const order: string[] = [];
    reads = 0;
    const set = CSSStyleDeclaration.prototype.setProperty;
    vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (this: CSSStyleDeclaration, name: string, value: string | null, p?: string) { if (name === '--kb-marks-reach') order.push(`write after ${reads}`); set.call(this, name, value, p); });
    resized(stripOf(one), areaOf(one), stripOf(two), areaOf(two));
    expect(order).toEqual(['write after 2', 'write after 2']);
    /* Told again with nothing moved, nothing is written: a write would have every effect in the area styled again. */
    resized(stripOf(one), areaOf(one));
    expect(order).toHaveLength(2);
  });

  test('a post whose row folds has its marks in the bar and not over its area, so it is 0 while it folds', async () => {
    const w = world();
    w.play('k1');
    lefts = () => 270;
    open(w, [cardUi('k1'), cardUi('k2', { foldsRow: true })]);
    const post = await article(2);
    await waitFor(() => expect(post.querySelector('.kb-mark')).not.toBeNull());
    resized(stripOf(post));
    expect(reach(areaOf(post))).toBe('68px');
    act(() => { w.fake.seed.card(w.pipe, w.second, 'k2', { live: true }); });
    await waitFor(() => expect(post.querySelector('.kb-fold-bar .kb-marks')).not.toBeNull());
    expect(reach(areaOf(post))).toBe('');
    resized(stripOf(post), areaOf(post));
    expect(reach(areaOf(post))).toBe('');
  });

  test('an ORIGIN box\'s area has its own, from the strip on the box\'s head, and the post around it keeps its own', async () => {
    const w = world();
    w.play('k1');
    const made = await w.fake.spin(w.second, w.pipe, 'Spun off', 'Taking this elsewhere.');
    if (!made.ok) throw new Error('the spin was refused');
    lefts = (strip) => (strip.closest('.kb-origin-head') ? 210 : strip.childElementCount > 0 ? 270 : null);
    open(w, undefined, made.value.thread.id);
    await waitFor(() => expect(document.querySelector('.kb-origin-head .kb-mark')).not.toBeNull());
    const box = document.querySelector<HTMLElement>('.kb-origin-area')!;
    const post = await article(1);
    resized(...document.querySelectorAll('.kb-marks'), box, areaOf(post));
    expect(reach(box)).toBe('128px');
    expect(reach(areaOf(post))).toBe('0px');
  });

  test('of two strips on one head the leftmost counts, and when one goes the other is measured where it stands then', async () => {
    const { areaUnder, watchReach } = await import('./marks-reach.ts');
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<p class="kb-origin-head"><span class="kb-marks-anchor"><span class="kb-marks" id="one"></span></span><span class="kb-marks-anchor"><span class="kb-marks" id="two"></span></span></p><div data-kb-post-row><div data-kb-content-area></div></div>';
    const [one, two] = [...host.querySelectorAll<HTMLElement>('.kb-marks')] as [HTMLElement, HTMLElement];
    const area = areaUnder(one)!;
    expect(area).toBe(host.querySelector('[data-kb-content-area]'));
    /* The first strip stands left of the second while the second is there, and moves right into its room as it goes. */
    lefts = (strip) => (strip === two ? 280 : two.isConnected ? 220 : 270);
    const stops = [watchReach(one, area), watchReach(two, area)];
    resized(area);
    expect(reach(area)).toBe('118px');
    stops[1]!();
    two.parentElement!.remove();
    await Promise.resolve();
    expect(reach(area)).toBe('68px');
    stops[0]!();
    expect(reach(area)).toBe('');
    expect(Watcher.all.size).toBe(0);
    host.remove();
  });

  test('a view that lifts a post out of its area has the reach on what it marks as standing under the strip\'s row', async () => {
    const { areaUnder } = await import('./marks-reach.ts');
    const host = document.createElement('div');
    host.innerHTML = '<header><span class="kb-marks-anchor"><span class="kb-marks"></span></span></header><div data-kb-marks-under></div><header><span class="kb-marks-anchor"><span class="kb-marks"></span></span></header><div></div>';
    const [marked, bare] = [...host.querySelectorAll<HTMLElement>('.kb-marks')] as [HTMLElement, HTMLElement];
    expect(areaUnder(marked)).toBe(host.querySelector('[data-kb-marks-under]'));
    expect(areaUnder(bare)).toBeNull();
    /* A strip taken out of every row (its anchor stands in none) is over no area. */
    const loose = document.createElement('span');
    loose.append(document.createElement('span'));
    expect(areaUnder(loose.firstElementChild!)).toBeNull();
  });

  test('an area drawn at another size than it is laid out at (a dialog scaling in) is told the reach in the layout\'s own px', async () => {
    const { areaUnder, watchReach } = await import('./marks-reach.ts');
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<header><span class="kb-marks-anchor"><span class="kb-marks"></span></span></header><div data-kb-content-area data-kb-marks-under></div>';
    const strip = host.querySelector<HTMLElement>('.kb-marks')!;
    /* Laid out 300px wide with no border and drawn at half of that: the strip, drawn 40px in from the area's right edge, stands 80px in from it. */
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'clientLeft', 'get').mockReturnValue(0);
    areaWidth = 150;
    lefts = () => 150;
    const area = areaUnder(strip)!;
    const stop = watchReach(strip, area);
    resized(area);
    expect(reach(area)).toBe('80px');
    /* With no laid-out width to read there is no scale to take off. */
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(0);
    resized(area);
    expect(reach(area)).toBe('190px');
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
    stop();
    /* A thread's own area never scales: one whose box is another width is turned (a camera's roll), and is read as it is drawn. */
    area.removeAttribute('data-kb-marks-under');
    const again = watchReach(strip, area);
    resized(area);
    expect(reach(area)).toBe('190px');
    again();
    host.remove();
  });

  test('an area drawn a hair under its size (the last of a dialog\'s scaling in) is told the reach it has at rest', async () => {
    const { areaUnder, watchReach } = await import('./marks-reach.ts');
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<header><span class="kb-marks-anchor"><span class="kb-marks"></span></span></header><div data-kb-content-area data-kb-marks-under></div>';
    const strip = host.querySelector<HTMLElement>('.kb-marks')!;
    /* Laid out 300px wide, the strip standing 103.77px in (issue #2655). At 0.9951 the area is drawn 1.5px narrower, which must not count whole toward the reach. */
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, 'clientLeft', 'get').mockReturnValue(0);
    const area = areaUnder(strip)!;
    const stop = watchReach(strip, area);
    for (const scale of [0.98, 0.9951, 0.9974, 0.9999, 1]) {
      areaWidth = 300 * scale;
      lefts = () => 40 + (300 - 103.765625) * scale;
      resized(area);
      expect(reach(area), `drawn at ${scale}`).toBe('104px');
    }
    stop();
    host.remove();
  });

  test('every area starts at 0, so a box inside a post never inherits the post\'s', () => {
    const css = fs.readFileSync('engine/ui/thread/thread.css', 'utf8');
    expect(/\n\[data-kb-content-area\] \{([^}]*)\}/u.exec(css)![1]).toContain('--kb-marks-reach: 0px;');
  });
});
