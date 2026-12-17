/**
 * What a player hears from a Tune It Out moment: a thread spun from the play shows the post as it landed in its ORIGIN box, with the set over it, and the set's hiss starts once the
 * post is in view (and is let go as it leaves). A moment's set is not silent. Drawn through the real instance's cards and the engine's spin screen, with the sound hub as a stand-in, so
 * it holds wherever the engine draws the set.
 */
import { act, cleanup, getConfig, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { threadWorld } from '../../../../engine/ui/composer/support.tsx';
import { renderIn } from '../../../../engine/ui/test-world.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx, cards/moment-landing.test.tsx). Here none joins, so a play a moment lands is drawn at once: this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('../../../../engine/ui/cards/Landing.tsx', () => ({ Landing: () => null }));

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
/* Told each time an observer is given a target, so a test can wait on the watching itself. */
const onObserve: (() => void)[] = [];
class FakeObserver {
  constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) { observers.push(this.io = { cb, margin: o?.rootMargin, targets: [] }); }
  io: FakeIO;
  observe(el: Element) { this.io.targets.push(el); for (const told of onObserve.splice(0)) told(); } unobserve() {} disconnect() {} takeRecords() { return []; }
}
/** The view's observer watching the set, once there is one. */
const watchingSet = () => observers.filter((x) => x.margin === undefined).flatMap((o) => o.targets).find((t) => t.matches('[data-dw-tune]'));
/** The view's observers of what stands in the ORIGIN box (the page's own observers watch its posts and are left alone). */
const ratio = (box: Element, r: number) => act(() => { for (const o of observers.filter((x) => x.margin === undefined)) for (const target of o.targets.filter((t) => box.contains(t))) o.cb([{ target, intersectionRatio: r, isIntersecting: r > 0 } as unknown as IntersectionObserverEntry], {} as IntersectionObserver); });

beforeEach(() => {
  localStorage.clear();
  observers.length = 0;
  onObserve.length = 0;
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
    renderIn(w.fake, <LoadedThread thread={spun} />, { path: `/t/${spun}`, instance, cards: instanceUi.cards, settings: { cardSettings: { 'tuneItOut.channels': 0 } } as never });
    /* The set is drawn in one frame and watches the view in that frame's passive effects, which run a task later when React's scheduler yields
       (on a loaded machine): a wait for the drawn set could end between the two, and the view below then reached no observer. So the test waits
       for the watching itself, however long the screen and the card's lazy chunks (cards/tune-it-out/ui.ts) take, and never on a clock. It waits as findBy does (Testing Library's async wrapper,
       outside act), since the screen's renders while it loads are React's own to schedule. */
    await getConfig().asyncWrapper(async () => { while (!watchingSet()) await new Promise<void>((told) => { onObserve.push(told); }); });
    const box = screen.getByRole('group', { name: 'Origin' });
    expect(box.querySelector('[data-dw-tune]'), 'the moment draws the set in the ORIGIN box').toBe(watchingSet());
    expect(hiss(), 'nothing sounds before the post is in view').toHaveLength(0);
    ratio(box, 1);
    expect(hiss(), 'the moment\'s set hisses once the post is in view').toHaveLength(1);
    ratio(box, 0);
    expect(hiss()[0]!.stop).toHaveBeenCalled();
  });
});
