/**
 * The loop's canvas as a window mounts it (the haze in motion plan, Tasks 7 and 8; the fix round after the first review): a canvas of its own for each run of its
 * effect, no context made while the window has no size, one draw for a resize, a repaint at once when a lost context is restored, and a window that cannot draw
 * left on its still masks. jsdom has no WebGL: the context is `fake-gl.ts`'s, which counts what the code asks of it, and the box's size and the resize observer
 * are the test's.
 */
import { act, render } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldLayer, FieldMotion } from '../types.ts';
import { makeFakeGl, type FakeGl } from './fake-gl.ts';
import type { HazeMotion } from './haze-motion.ts';
import { HazeMotionContext } from './haze-motion-react.tsx';
import { MotionCanvas } from './MotionCanvas.tsx';

const motion: FieldMotion = {
  src: 'x', seconds: 1, fps: 1, width: 8, height: 4, view: { width: 8, height: 2 },
  layers: [0, 1].map((i) => ({ rect: { x: 0, y: i * 2, width: 8, height: 2 }, view: { y: 0, height: 2 } })),
};
const layers: Pick<FieldLayer, 'max' | 'lit'>[] = [{ max: 0.5, lit: 'floor' }, { max: 0.6, lit: 'top' }];
const colors = [{ color: '#ff0000', opacity: 1 }, { color: '#00ff00', opacity: 0.5 }];
const at = { x: 0, y: 0, zoom: 1 };
const view = { width: 8, height: 2 };

let fakes: FakeGl[];
let box: { width: number; height: number };
let observers: { cb: () => void }[];
let lostOnMake: boolean;
let announce: ((frame: number) => void)[];
let holding: ((held: boolean) => void)[];

const controller = {
  request: () => {}, status: () => 'ready', onStatus: () => () => {},
  video: () => ({ videoWidth: 8, videoHeight: 4 }), motion: () => motion,
  subscribe: (_layer: string, cb: (frame: number) => void, onHold?: (held: boolean) => void) => { announce.push(cb); if (onHold) holding.push(onHold); return () => { announce = announce.filter((a) => a !== cb); if (onHold) holding = holding.filter((h) => h !== onHold); }; },
  dispose: () => {},
} as unknown as HazeMotion;

beforeEach(() => {
  fakes = []; observers = []; announce = []; holding = []; lostOnMake = false;
  box = { width: 200, height: 100 };
  const made = new WeakMap<HTMLCanvasElement, FakeGl>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind !== 'webgl') return null;
    let f = made.get(this);
    if (!f) {
      f = makeFakeGl(this, () => ({ width: this.width, height: this.height }));
      made.set(this, f);
      fakes.push(f);
      if (lostOnMake) f.lost = true;
    }
    return f.gl as unknown as RenderingContext;
  } as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => box.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => box.height);
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { observers.push({ cb }); } observe() {} disconnect() {} unobserve() {} });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const draws = () => fakes.reduce((n, f) => n + f.counts.draws, 0);
const live = () => fakes.filter((f) => !f.lost).length;
const resize = (w: number, h: number) => act(() => { box = { width: w, height: h }; for (const o of observers) o.cb(); });
const hold = (held: boolean) => act(() => { for (const h of [...holding]) h(held); });
const tell = (frame = 0) => act(() => { for (const a of [...announce]) a(frame); });

function canvas(props: Partial<Parameters<typeof MotionCanvas>[0]> = {}): ReactNode {
  return (
    <HazeMotionContext.Provider value={controller}>
      <MotionCanvas surface="settings" colors={colors} layers={layers} at={at} view={view} {...props} />
    </HazeMotionContext.Provider>
  );
}

describe('a held canvas is hidden, and fades in again when it is let go', () => {
  it('marks its window held while the controller says it is held, and unmarked when it is let go, and the canvas stays (its context and size are kept)', () => {
    const r = render(canvas());
    const win = r.container.querySelector('.kb-smoke-motion')!;
    expect(win.hasAttribute('data-kb-held'), 'before any hold').toBe(false);
    hold(true);
    expect(win.hasAttribute('data-kb-held'), 'held').toBe(true);
    expect(live(), 'the context is kept while held').toBe(1);
    hold(false);
    expect(win.hasAttribute('data-kb-held'), 'let go').toBe(false);
  });
});

describe('a canvas for each run of the window\'s effect', () => {
  it('survives StrictMode\'s second run: no throw, one live context, one canvas', () => {
    let r!: ReturnType<typeof render>;
    expect(() => { r = render(<StrictMode>{canvas()}</StrictMode>); }).not.toThrow();
    expect(live(), 'live contexts').toBe(1);
    expect(r.container.querySelectorAll('canvas'), 'canvases').toHaveLength(1);
  });

  it('draws on a fresh canvas when the modal layer it is in changes, and lets the old context go', () => {
    const r = render(canvas({ layer: 'a' }));
    expect(() => r.rerender(canvas({ layer: 'b' }))).not.toThrow();
    expect(live(), 'live contexts after a layer change').toBe(1);
    expect(fakes.length, 'contexts made').toBe(2);
    expect(r.container.querySelectorAll('canvas')).toHaveLength(1);
  });

  it('leaves the window on its still masks where the canvas cannot be built, and throws nothing', () => {
    lostOnMake = true;
    const onLive = vi.fn();
    expect(() => render(canvas({ onLive }))).not.toThrow();
    expect(onLive).toHaveBeenLastCalledWith(false);
  });

  it('lets a window go back to its still masks while its context is lost, and repaints at once when it is restored, with no new frame announced', () => {
    const onLive = vi.fn();
    render(canvas({ onLive }));
    tell(3);
    const f = fakes[0]!;
    const before = f.counts.draws;
    act(() => { f.lose(); });
    expect(onLive, 'told the loss').toHaveBeenLastCalledWith(false);
    act(() => { f.restore(); });
    expect(f.counts.draws, 'draws after the restore, no frame announced').toBe(before + 1);
    expect(onLive, 'told the restore').toHaveBeenLastCalledWith(true);
  });
});

describe('what a canvas draws, and when', () => {
  it('draws once for a resize, not once for the resize and once more for the new region', () => {
    const r = render(canvas());
    tell(0);
    const before = draws();
    resize(300, 150);
    expect(draws() - before, 'draws for one resize').toBe(1);
    expect(r.container.querySelector('canvas')!.width).toBe(300);
  });

  it('repaints when the layers change and the colors do not, and not when nothing it draws has changed', () => {
    const r = render(canvas());
    tell(0);
    const before = draws();
    r.rerender(canvas({ colors: colors.map((c) => ({ ...c })) }));
    expect(draws() - before, 'draws for colors that are equal').toBe(0);
    r.rerender(canvas({ layers: [{ max: 0.4, lit: 'floor' }, { max: 0.6, lit: 'top' }] }));
    expect(draws() - before, 'draws for a new cap').toBe(1);
  });
});

describe('the frame a canvas says it drew', () => {
  it('is the frame it drew on a mount into a held layer, where no frame is announced: the video\'s own, from its time', () => {
    const clip: FieldMotion = { ...motion, seconds: 2, fps: 10 };
    const held = { ...controller, motion: () => clip, video: () => ({ videoWidth: 8, videoHeight: 4, currentTime: 0.75 }) } as unknown as HazeMotion;
    const r = render(<HazeMotionContext.Provider value={held}><MotionCanvas surface="settings" colors={colors} layers={layers} at={at} view={view} layer="held" /></HazeMotionContext.Provider>);
    expect(r.container.querySelector('canvas')!.getAttribute('data-kb-motion-frame'), 'frame of a first paint').toBe('7');
    /* A resize paints too, and says the frame it painted. */
    resize(300, 150);
    expect(r.container.querySelector('canvas')!.getAttribute('data-kb-motion-frame'), 'frame of a resize').toBe('7');
  });
});

describe('no context without a size', () => {
  it('makes none for a window that has no size, makes one when it has, and lets it go when it has none again', () => {
    box = { width: 0, height: 0 };
    const r = render(canvas());
    expect(fakes, 'contexts made at no size').toHaveLength(0);
    expect(r.container.querySelectorAll('canvas')).toHaveLength(0);
    resize(200, 100);
    expect(fakes, 'contexts made at a size').toHaveLength(1);
    expect(r.container.querySelectorAll('canvas')).toHaveLength(1);
    resize(0, 0);
    expect(live(), 'live contexts at no size again').toBe(0);
    expect(r.container.querySelectorAll('canvas')).toHaveLength(0);
    resize(200, 100);
    expect(live(), 'live contexts when it has a size again').toBe(1);
  });
});
