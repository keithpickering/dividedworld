/**
 * What a player hears from a Tune It Out moment: a thread spun from the play shows the post as it landed in its ORIGIN box, with the set over it, and the set's hiss starts once the
 * post is in view (and is let go as it leaves). A moment's set is not silent. Drawn through the real instance's cards and the engine's spin screen, with the sound hub as a stand-in, so
 * it holds wherever the engine draws the set.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { threadWorld } from '../../../../engine/ui/composer/support.tsx';
import { renderIn } from '../../../../engine/ui/test-world.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';

const hub = vi.hoisted(() => ({ handles: [] as { key: string; id: string; setGain: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  const loop = (key: string, o: { id: string }) => {
    const h = { key, id: o.id, setGain: vi.fn(), stop: vi.fn() };
    hub.handles.push(h);
    return h;
  };
  const element = (_el: unknown, o: { id: string }) => {
    const h = { key: 'element', id: o.id, setGain: vi.fn(), stop: vi.fn() };
    hub.handles.push(h);
    return h;
  };
  return { ...actual, useSound: () => ({ play: vi.fn(async () => null), loop, element, caption: vi.fn() }) };
});

interface FakeIO { cb: IntersectionObserverCallback; margin: string | undefined; targets: Element[] }
const observers: FakeIO[] = [];
class FakeObserver {
  constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) { observers.push(this.io = { cb, margin: o?.rootMargin, targets: [] }); }
  io: FakeIO;
  observe(el: Element) { this.io.targets.push(el); } unobserve() {} disconnect() {} takeRecords() { return []; }
}
/** The view's observers of what stands in the ORIGIN box (the page's own observers watch its posts and are left alone). */
const ratio = (box: Element, r: number) => act(() => { for (const o of observers.filter((x) => x.margin === undefined)) for (const target of o.targets.filter((t) => box.contains(t))) o.cb([{ target, intersectionRatio: r, isIntersecting: r > 0 } as unknown as IntersectionObserverEntry], {} as IntersectionObserver); });

beforeEach(() => {
  localStorage.clear();
  observers.length = 0;
  hub.handles.length = 0;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() {}, drawImage() {}, clearRect() {}, fillRect() {}, fillText() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, ellipse() {}, fillStyle: '' })) as never;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const hiss = () => hub.handles.filter((h) => h.key === 'tuneItOut.hiss');

describe('a Tune It Out moment in a spun thread\'s ORIGIN box', () => {
  test('the moment\'s hiss starts once in view, and is let go as it leaves', async () => {
    const w = threadWorld(3);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'tune-it-out', { message: '' });
    const made = await w.fake.spin(played, w.zed, 'About that set', 'Taking this elsewhere.');
    if (!made.ok) throw new Error(made.error);
    const spun = made.value.thread.id;
    /* The card's effect and cover are lazy chunks (cards/tune-it-out/ui.ts): a cold import (a transform) under load outlasts the waits below, so the chunks are loaded before the screen asks for them. */
    await Promise.all([import('./Effect.tsx'), import('./Cover.tsx')]);
    renderIn(w.fake, <LoadedThread thread={spun} />, { path: `/t/${spun}`, instance, cards: instanceUi.cards, settings: { cardSettings: { 'tuneItOut.channels': 0 } } as never });
    const box = await screen.findByRole('group', { name: 'Origin' });
    await vi.waitFor(() => expect(box.querySelector('[data-dw-tune]'), 'the moment draws the set').not.toBeNull());
    expect(hiss(), 'nothing sounds before the post is in view').toHaveLength(0);
    ratio(box, 1);
    expect(hiss(), 'the moment\'s set hisses once the post is in view').toHaveLength(1);
    ratio(box, 0);
    expect(hiss()[0]!.stop).toHaveBeenCalled();
  });
});
