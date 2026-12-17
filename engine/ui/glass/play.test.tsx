/**
 * The hand drawer's plays (play.ts): each returns a stop; a stopped run neither clears the element nor calls `end` when its animation settles,
 * so a reopen during the exit keeps the entrance's values. `animate` is stubbed (jsdom has no WAAPI).
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

interface Fake { settle: () => void; stop: ReturnType<typeof vi.fn> }
const fakes: Fake[] = [];
vi.mock('motion/react', () => ({
  animate: () => {
    let done: () => void = () => {};
    const p = new Promise<void>((r) => { done = r; });
    const fake = { settle: done, stop: vi.fn() };
    fakes.push(fake);
    return Object.assign(p, { stop: fake.stop });
  },
}));
const { playIn, playOut } = await import('./play.ts');
const { DEFAULT_FEELS, FEELS, overlay } = await import('./motion.ts');

const el = document.createElement('div');
/* A settled entrance clears on the next animation frame; the frame is a microtask here, so one turn of the event loop lets every pending one run, whatever the machine's speed. */
beforeEach(() => { vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queueMicrotask(() => cb(0)); return 0; }); });
afterEach(() => { fakes.length = 0; el.removeAttribute('style'); vi.unstubAllGlobals(); });
const flush = () => new Promise((r) => setTimeout(r, 0));
/* Holds animation frames until the test says the next one has come, standing for the browser's frame in which Motion writes a run's final values. */
function heldFrames() {
  const waiting: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { waiting.push(cb); return waiting.length; });
  return () => { for (const cb of waiting.splice(0)) cb(0); };
}

describe('the drawer plays', () => {
  test('a reopen during the exit: the exit\'s completion does not clear the entrance or end the close', async () => {
    const end = vi.fn();
    const stopOut = playOut(el, { exit: { opacity: 0, transition: { duration: 1 } } } as never, end);
    stopOut();
    el.style.opacity = '0.5';
    playIn(el, { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 1 } } } as never);
    fakes[0]!.settle();
    await flush();
    expect(el.style.opacity).toBe('0.5');
    expect(end).not.toHaveBeenCalled();
  });
  test('a stop stops the running animation', () => {
    const stop = playIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 } } as never);
    stop();
    expect(fakes[0]!.stop).toHaveBeenCalledTimes(1);
  });
  test('an entrance calls its end when it lands, after clearing, and not when it was stopped', async () => {
    const end = vi.fn();
    el.style.opacity = '0.2';
    playIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 } } as never, end);
    expect(end).not.toHaveBeenCalled();
    fakes[0]!.settle();
    await flush();
    expect(end).toHaveBeenCalledTimes(1);
    expect(el.style.opacity).toBe('');
    const again = vi.fn();
    const stop = playIn(el, { initial: { opacity: 0 }, animate: { opacity: 1 } } as never, again);
    stop();
    fakes[1]!.settle();
    await flush();
    expect(again).not.toHaveBeenCalled();
  });
  test('an entrance that turns (rotate) leaves no inline transform behind, so the stylesheet\'s pose and its lift apply', async () => {
    el.setAttribute('style', 'transform: rotate(-11deg)');
    playIn(el, { initial: { rotate: 0 }, animate: { rotate: -11 } } as never);
    fakes[0]!.settle();
    await flush();
    expect(el.style.transform).toBe('');
  });
  test('an exit that runs to its end clears and ends', async () => {
    const end = vi.fn();
    el.style.opacity = '0.2';
    playOut(el, { exit: { opacity: 0 } } as never, end);
    fakes[0]!.settle();
    await flush();
    expect(end).toHaveBeenCalledTimes(1);
    expect(el.style.opacity).toBe('');
  });
  /*
   * The drawer's fan stands far past the drawer's own box, so a mask left on it after the entrance cuts the cards off at the box's top
   * (Snappy's wipe rests at 101%, which still clips everything outside the box). Every property the hand's entrance writes, under every feel,
   * is gone when it lands, by its css name: a camelCase key handed to removeProperty removes nothing.
   */
  for (const name of FEELS) {
    test(`under ${name}, the hand's entrance leaves nothing it animated on the drawer`, async () => {
      const p = overlay({ ...DEFAULT_FEELS[name], name }, { x: 10, y: 10 });
      const keys = Object.keys(p.animate as Record<string, unknown>).filter((k) => k !== 'transition' && k !== 'transitionEnd');
      playIn(el, p);
      /* What the real animation leaves inline as it lands (the fake writes nothing), each property by its css name, written by hand here. */
      const css: Record<string, string> = { y: 'transform', scale: 'transform', opacity: 'opacity', filter: 'filter', transformOrigin: 'transform-origin', maskImage: 'mask-image', WebkitMaskImage: '-webkit-mask-image' };
      const rest: Record<string, string> = { transform: 'none', opacity: '1', filter: 'none', 'transform-origin': '10px 10px', 'mask-image': 'linear-gradient(#000, #000)', '-webkit-mask-image': 'linear-gradient(#000, #000)' };
      for (const k of keys) { expect(css[k], `the test knows ${k}'s css name`).toBeDefined(); el.style.setProperty(css[k]!, rest[css[k]!]!); }
      expect(el.getAttribute('style')).not.toBe('');
      fakes[0]!.settle();
      await flush();
      expect(el.getAttribute('style') ?? '').toBe('');
    });
  }
  /*
   * In a browser Motion writes a run's final values inline on its render after the run's promise resolves, so a clear made at the promise
   * is undone (Smooth's entrance left `filter: blur(0px)` on the drawer, the containing block the header warns of). An exit is the same run:
   * it clears, and only then ends, on the frame after it settles.
   */
  test('an exit clears and ends on the frame after it settles, once Motion has written its final values', async () => {
    const frame = heldFrames();
    const end = vi.fn();
    playOut(el, { exit: { opacity: 0, filter: 'blur(6px)' } } as never, end);
    fakes[0]!.settle();
    await flush();
    el.style.opacity = '0';
    el.style.filter = 'blur(6px)';
    expect(end).not.toHaveBeenCalled();
    frame();
    expect(el.getAttribute('style') ?? '').toBe('');
    expect(end).toHaveBeenCalledTimes(1);
  });
  /*
   * A hand card's gather is held: a card that is in before the last stays where its gather left it, at the button and unseen, until the drawer hides
   * (#1870). Cleared, it rested on its slot's stylesheet again, whose eased transform flew it back to its slot while the last cards still gathered.
   */
  test('a held exit ends on the frame after it settles and leaves its final values on the element', async () => {
    const frame = heldFrames();
    const end = vi.fn();
    playOut(el, { exit: { opacity: 0, x: 40 } } as never, end, { hold: true });
    fakes[0]!.settle();
    await flush();
    el.style.opacity = '0';
    el.style.transform = 'translateX(40px)';
    frame();
    expect(end).toHaveBeenCalledTimes(1);
    expect(el.style.opacity).toBe('0');
    expect(el.style.transform).toBe('translateX(40px)');
  });
  test('a run stopped between its settle and that frame clears nothing and ends nothing', async () => {
    const frame = heldFrames();
    const end = vi.fn();
    const stop = playOut(el, { exit: { opacity: 0 } } as never, end);
    fakes[0]!.settle();
    await flush();
    el.style.opacity = '0.5';
    stop();
    frame();
    expect(el.style.opacity).toBe('0.5');
    expect(end).not.toHaveBeenCalled();
  });
});
