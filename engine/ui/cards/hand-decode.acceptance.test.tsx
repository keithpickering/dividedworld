/**
 * Acceptance, Task 5: the hand decodes its art while its drawer is still hidden, once the page is idle, so the cards do
 * not pop in when it first opens (docs/plans/2026-12-19-art-copies-plan.md). Written from the spec alone.
 *
 * `HTMLImageElement.prototype.decode` and `requestIdleCallback` are browser APIs jsdom lacks, so they are stood in here:
 * every decode is recorded with the image it was called on, and an idle callback waits in a queue until the test runs it.
 */
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Hand } from './Hand.tsx';

/** A card's face, as the Hand takes it. */
type CardFace = Parameters<typeof Hand>[0]['faces'][number];
const face = (key: string, canvas: string): CardFace => ({
  key, name: `Card ${key}`, alignment: 'sweet', tag: 'Sweet', extra: 0, stack: 1,
  art: { color: 'red', ink: 'black', canvas }, tagline: '', summary: `Card ${key} in a sentence.`, says: `Card ${key}, in words.`,
  rarity: 'common', play: 'cast', kind: 'Cast',
});
const faces = [face('a', 'a.webp'), face('b', 'b.webp'), face('c', 'c.webp')];
const two = [{ card: 'a', held: 1 }, { card: 'b', held: 1 }];
const three = [...two, { card: 'c', held: 1 }];
const STARTER = { starter: { name: 'Starter Pack', art: { color: 'gold', ink: 'black', picture: 'p.webp', mark: 'm.svg', credit: 'Test' } } };
const sealedStarter = [{ pack: 'p1', kind: 'starter', at: '2026-12-19T00:00:00Z' }];

/** Every decode() call, with the image it was called on; `reject` makes the decode of that src reject. */
let decodes: HTMLImageElement[] = [];
let reject = new Set<string>();
const decodedSrcs = () => decodes.map((img) => img.getAttribute('src'));
const countOf = (src: string) => decodedSrcs().filter((s) => s === src).length;

/** The idle callbacks asked for and not yet run or cancelled, and every request's arguments. */
let idle: Map<number, () => void>;
let idleCalls: unknown[][];
let nextId = 1;
const requestIdle = vi.fn((cb: () => void, opts?: unknown) => {
  idleCalls.push([cb, opts]);
  const id = nextId++;
  idle.set(id, cb);
  return id;
});
const cancelIdle = vi.fn((id: number) => { idle.delete(id); });

const flush = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
/** Run every idle callback waiting, and any it asks for in turn, letting each decode settle between. */
async function drainIdle() {
  for (let round = 0; round < 20 && idle.size > 0; round++) {
    const waiting = [...idle.entries()];
    idle.clear();
    await act(async () => { for (const [, cb] of waiting) cb(); });
    await flush();
  }
  await flush();
}

let saved: PropertyDescriptor | undefined;
beforeEach(() => {
  decodes = [];
  reject = new Set();
  idle = new Map();
  idleCalls = [];
  requestIdle.mockClear();
  cancelIdle.mockClear();
  saved = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
  Object.defineProperty(HTMLImageElement.prototype, 'decode', {
    configurable: true, writable: true,
    value: function decode(this: HTMLImageElement) {
      decodes.push(this);
      return reject.has(this.getAttribute('src') ?? '') ? Promise.reject(new Error('EncodingError: decode failed')) : Promise.resolve();
    },
  });
  vi.stubGlobal('requestIdleCallback', requestIdle);
  vi.stubGlobal('cancelIdleCallback', cancelIdle);
});
afterEach(() => {
  if (saved) Object.defineProperty(HTMLImageElement.prototype, 'decode', saved);
  else delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).decode;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const hand = (held: readonly { card: string; held: number }[], open: boolean, extra: Partial<Parameters<typeof Hand>[0]> = {}) =>
  <Hand held={held} faces={faces} vendingHref="/vending" onClose={() => {}} open={open} {...extra} />;
const cardImgs = () => [...document.querySelectorAll<HTMLImageElement>('ul.kb-hand-cards img.kb-postcard-art')];

describe('the hand decodes its art ahead of its first open', () => {
  test('closed: nothing is decoded until the idle callback, asked for with a 2000ms timeout; then each card\'s art once', async () => {
    renderIn(buildWorld(), hand(two, false));
    await flush();
    expect(cardImgs()).toHaveLength(2);
    expect(decodes).toHaveLength(0);
    expect(requestIdle).toHaveBeenCalled();
    expect(idleCalls[0]![1]).toEqual({ timeout: 2000 });
    await drainIdle();
    for (const img of cardImgs()) expect(decodes.filter((d) => d === img), img.getAttribute('src') ?? '').toHaveLength(1);
    expect(countOf('a.webp')).toBe(1);
    expect(countOf('b.webp')).toBe(1);
  });

  test('where there is no requestIdleCallback, the callback is a 200ms timeout', async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.stubGlobal('cancelIdleCallback', undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    renderIn(buildWorld(), hand(two, false));
    await act(async () => { vi.advanceTimersByTime(199); });
    expect(decodes).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(1); });
    for (let i = 0; i < 20; i++) await act(async () => { await Promise.resolve(); vi.advanceTimersByTime(0); });
    expect(countOf('a.webp')).toBe(1);
    expect(countOf('b.webp')).toBe(1);
  });

  test('a sealed pack\'s picture in the hand is decoded the same way', async () => {
    renderIn(buildWorld(), hand(two, false, { sealed: sealedStarter as never }), { packs: STARTER as never });
    await flush();
    const picture = document.querySelector<HTMLImageElement>('ul.kb-hand-cards img.kb-pack-picture');
    expect(picture).not.toBeNull();
    expect(decodes).toHaveLength(0);
    await drainIdle();
    expect(decodes.filter((d) => d === picture)).toHaveLength(1);
    expect(countOf('p.webp')).toBe(1);
  });

  test('a card that joins while the hand stays closed is decoded after the next callback, and the first two are not decoded again', async () => {
    let setHeld: (h: typeof three) => void = () => {};
    const Host = () => {
      const [held, set] = useState<typeof three>(two);
      setHeld = set;
      return hand(held, false);
    };
    renderIn(buildWorld(), <Host />);
    await flush();
    await drainIdle();
    expect(countOf('a.webp')).toBe(1);
    expect(countOf('b.webp')).toBe(1);
    await act(async () => { setHeld(three); });
    await flush();
    await drainIdle();
    expect(countOf('c.webp')).toBe(1);
    expect(countOf('a.webp')).toBe(1);
    expect(countOf('b.webp')).toBe(1);
  });

  test('[holds] open from the mount: nothing is decoded and no callback is asked for', async () => {
    renderIn(buildWorld(), hand(two, true));
    await flush();
    await drainIdle();
    expect(requestIdle).not.toHaveBeenCalled();
    expect(decodes).toHaveLength(0);
  });

  test('unmounted before the callback runs: nothing is decoded', async () => {
    const { unmount } = renderIn(buildWorld(), hand(two, false));
    await flush();
    expect(requestIdle).toHaveBeenCalled();
    unmount();
    await drainIdle();
    expect(decodes).toHaveLength(0);
  });

  test('a decode that rejects throws nothing and logs nothing, and the next card is still decoded', async () => {
    reject.add('a.webp');
    renderIn(buildWorld(), hand(two, false));
    await flush();
    const logs = (['error', 'warn', 'log', 'info', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    await drainIdle();
    expect(countOf('a.webp')).toBe(1);
    expect(countOf('b.webp')).toBe(1);
    for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  });
});
