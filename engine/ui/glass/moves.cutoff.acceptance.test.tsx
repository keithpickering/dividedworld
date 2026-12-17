/**
 * Acceptance (the glass stand-in plan, Task 2): `play` holds the cut-off mark on the element it plays a move on while
 * the move runs, when the move's keyframes cut the element off from the smoke, and releases it once when the move
 * finishes or is cancelled. Under Vitest with jsdom; each div's `animate` is replaced with a fake whose `finished` the
 * test settles.
 */
import { describe, expect, test } from 'vitest';
import { cutsOff, holdCutOff } from './cutoff.ts';
import { CLEAR, MOVE_NAMES, move, play, type MoveName } from './moves.ts';

const feel = { ease: 'cubic-bezier(0.2, 0, 0, 1)' };
const MARK = 'data-kb-cut-off';

interface Fake {
  readonly calls: { keyframes: unknown; options: Record<string, unknown> }[];
  cancels: number;
  resolve(): void;
  reject(): void;
}

/** A jsdom div whose animate returns a fake Animation; each call gets its own `finished`. */
function animated(): { el: HTMLDivElement; fakes: Fake[] } {
  const el = document.createElement('div');
  const fakes: Fake[] = [];
  (el as unknown as { animate: unknown }).animate = (keyframes: unknown, options: Record<string, unknown>) => {
    let resolve!: () => void;
    let reject!: () => void;
    const finished = new Promise<void>((res, rej) => { resolve = () => res(); reject = () => rej(new DOMException('cancelled', 'AbortError')); });
    const fake: Fake = { calls: [{ keyframes, options }], cancels: 0, resolve, reject };
    fakes.push(fake);
    return { finished, cancel: () => { fake.cancels++; } } as unknown as Animation;
  };
  return { el, fakes };
}

/** Lets every promise callback already queued run, and the ones they queue. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('play holds the mark while a cut-off move runs', () => {
  test('wipe holds the mark from before play returns, through its delay, until finished resolves, then removes it', async () => {
    const { el, fakes } = animated();
    play(el, 'wipe', 300, 200, feel);
    expect(el.getAttribute(MARK)).toBe('');
    await settle();
    expect(el.getAttribute(MARK)).toBe('');
    fakes[0]!.resolve();
    await settle();
    expect(fakes[0]!.cancels).toBe(1);
    expect(el.hasAttribute(MARK)).toBe(false);
  });

  test('fade holds the mark until finished rejects (a cancel from outside), then removes it', async () => {
    const { el, fakes } = animated();
    play(el, 'fade', 300, 0, feel);
    expect(el.getAttribute(MARK)).toBe('');
    fakes[0]!.reject();
    await settle();
    expect(el.hasAttribute(MARK)).toBe(false);
  });

  test('two wipes on one element keep the mark until both have settled', async () => {
    const { el, fakes } = animated();
    play(el, 'wipe', 300, 0, feel);
    play(el, 'wipe', 300, 100, feel);
    fakes[0]!.resolve();
    await settle();
    expect(el.getAttribute(MARK)).toBe('');
    fakes[1]!.reject();
    await settle();
    expect(el.hasAttribute(MARK)).toBe(false);
  });

  test('a move releases its hold once: an outside hold on the same element keeps the mark after the move settles, until it is released', async () => {
    const { el, fakes } = animated();
    const outside = holdCutOff(el);
    play(el, 'wipe', 300, 0, feel);
    fakes[0]!.resolve();
    await settle();
    expect(el.getAttribute(MARK)).toBe('');
    outside();
    expect(el.hasAttribute(MARK)).toBe(false);
  });
});

describe('play marks exactly the moves whose keyframes cut off', () => {
  test('a move of translate alone (ram, rise) never sets the mark, while wipe does', async () => {
    const wiped = animated();
    play(wiped.el, 'wipe', 300, 0, feel);
    expect(wiped.el.getAttribute(MARK)).toBe('');
    for (const name of ['ram', 'rise'] as const) {
      const { el, fakes } = animated();
      play(el, name, 300, 100, feel);
      expect(el.hasAttribute(MARK), name).toBe(false);
      fakes[0]!.resolve();
      await settle();
      expect(el.hasAttribute(MARK), name).toBe(false);
    }
  });

  test('every move sets the mark while it runs exactly when cutsOff says its keyframes cut off', () => {
    expect(cutsOff(move('wipe', 300, feel).keyframes as readonly Record<string, unknown>[])).toBe(true);
    for (const name of MOVE_NAMES) {
      const { el } = animated();
      play(el, name, 300, 0, feel);
      const cuts = cutsOff(move(name, 300, feel).keyframes as readonly Record<string, unknown>[]);
      expect(el.hasAttribute(MARK), name).toBe(cuts);
    }
  });
});

describe('play as on main', () => {
  test('[holds] cancels the animation once when it finishes, and passes the delay and the move\'s options to animate', async () => {
    const { el, fakes } = animated();
    const animation = play(el, 'rise', 420, 150, feel);
    expect(fakes).toHaveLength(1);
    expect(fakes[0]!.calls[0]!.keyframes).toEqual(move('rise', 420, feel).keyframes);
    expect(fakes[0]!.calls[0]!.options).toEqual({ ...move('rise', 420, feel).options, delay: 150 });
    expect(animation).toBeDefined();
    fakes[0]!.resolve();
    await settle();
    expect(fakes[0]!.cancels).toBe(1);
  });

  test('[holds] a cancel from outside is not cancelled again', async () => {
    const { el, fakes } = animated();
    play(el, 'wipe', 300, 0, feel);
    fakes[0]!.reject();
    await settle();
    expect(fakes[0]!.cancels).toBe(0);
  });

  test('[holds] move keeps its keyframes and options', () => {
    expect(move('wipe' as MoveName, 300, feel)).toEqual({
      keyframes: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: CLEAR }],
      options: { duration: 300, easing: feel.ease, fill: 'backwards' },
    });
    expect(move('punch', 200, feel).options.fill).toBe('none');
  });
});
