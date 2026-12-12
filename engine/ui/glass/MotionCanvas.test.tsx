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
import { HELD_MARK, MotionCanvas } from './MotionCanvas.tsx';

const motion: FieldMotion = {
  sources: [{ src: 'x', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 1, fps: 1, width: 8, height: 4, view: { width: 8, height: 2 },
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
/** Every call the draw made on a context, in order: the stand-in records what it was asked, so a test can say what a canvas was given. */
let calls: { name: string; args: unknown[] }[];
let throwOnDraw: boolean;
let noContext: boolean;
let getContextCalls: number;
let watched: unknown[];
let disconnected: number;

const controller = {
  request: () => {}, status: () => 'ready', onStatus: () => () => {},
  video: () => ({ videoWidth: 8, videoHeight: 4 }), motion: () => motion,
  subscribe: (_layer: string, cb: (frame: number) => void, onHold?: (held: boolean) => void) => { announce.push(cb); if (onHold) holding.push(onHold); return () => { announce = announce.filter((a) => a !== cb); if (onHold) holding = holding.filter((h) => h !== onHold); }; },
  dispose: () => {},
} as unknown as HazeMotion;

/** The context, with every method it is called through noted; a draw can be made to throw. */
const recording = (gl: WebGLRenderingContext): WebGLRenderingContext => new Proxy(gl, {
  get(target, prop) {
    const v = (target as unknown as Record<string | symbol, unknown>)[prop];
    if (typeof v !== 'function' || typeof prop !== 'string') return v;
    return (...args: unknown[]) => {
      calls.push({ name: prop, args });
      if (prop === 'drawArrays' && throwOnDraw) throw new Error('the draw failed');
      return (v as (...a: unknown[]) => unknown)(...args);
    };
  },
});

beforeEach(() => {
  fakes = []; observers = []; announce = []; holding = []; lostOnMake = false;
  calls = []; throwOnDraw = false; noContext = false; getContextCalls = 0; watched = []; disconnected = 0;
  box = { width: 200, height: 100 };
  const made = new WeakMap<HTMLCanvasElement, FakeGl>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind !== 'webgl') return null;
    getContextCalls++;
    if (noContext) return null;
    let f = made.get(this);
    if (!f) {
      f = makeFakeGl(this, () => ({ width: this.width, height: this.height }));
      made.set(this, f);
      fakes.push(f);
      if (lostOnMake) f.lost = true;
    }
    return recording(f.gl) as unknown as RenderingContext;
  } as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => box.width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => box.height);
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { observers.push({ cb }); } observe(el: unknown) { watched.push(el); } disconnect() { disconnected++; } unobserve() {} });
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

/** What the draw was given for a uniform: each call's values, by the uniform's name. */
const given = (fn: string, name: string) => calls.filter((c) => c.name === fn && (c.args[0] as { name: string } | null)?.name === name).map((c) => c.args.slice(1));
const lastGiven = (fn: string, name: string) => given(fn, name).at(-1);
const scissors = () => calls.filter((c) => c.name === 'scissor').map((c) => c.args);

function controllerWith(over: Partial<Record<'video' | 'motion', () => unknown>>): HazeMotion {
  return { ...controller, ...over } as unknown as HazeMotion;
}
const withController = (c: HazeMotion, props: Partial<Parameters<typeof MotionCanvas>[0]> = {}): ReactNode => (
  <HazeMotionContext.Provider value={c}>
    <MotionCanvas surface="settings" colors={colors} layers={layers} at={at} view={view} {...props} />
  </HazeMotionContext.Provider>
);

describe('the region a canvas draws', () => {
  it('draws once on a mount, the field\'s window in this smoke\'s place and zoom, over all of the canvas', () => {
    render(canvas({ at: { x: 30, y: 10, zoom: 2 }, view: { width: 800, height: 600 } }));
    expect(draws(), 'draws on a mount').toBe(1);
    expect(lastGiven('uniform4f', 'u_win')).toEqual([-30, -10, 400, 300]);
    expect(scissors().at(-1)).toEqual([0, 0, 200, 100]);
  });

  it('hands the top light over where the smoke has one, and none where it has none', () => {
    render(canvas({ top: { at: 0.5, spread: 0.4 } }));
    expect(lastGiven('uniform2f', 'u_top')).toEqual([0.5, 0.4]);
    render(canvas());
    expect(lastGiven('uniform2f', 'u_top')).toEqual([0, 1]);
  });

  it('draws again, in the new place, when the smoke moves, and again for new colors; and the same place and colors draw nothing', () => {
    const r = render(canvas());
    const before = draws();
    r.rerender(canvas({ at: { x: 5, y: 7, zoom: 1 } }));
    expect(draws() - before, 'draws for a move').toBe(1);
    expect(lastGiven('uniform4f', 'u_win')).toEqual([-5, -7, 8, 2]);
    r.rerender(canvas({ at: { x: 5, y: 7, zoom: 1 }, colors: [{ color: '#0000ff', opacity: 1 }, colors[1]!] }));
    expect(draws() - before, 'draws for new colors').toBe(2);
    r.rerender(canvas({ at: { x: 5, y: 7, zoom: 1 }, colors: [{ color: '#0000ff', opacity: 1 }, colors[1]!] }));
    expect(draws() - before, 'draws for nothing').toBe(2);
    r.rerender(canvas({ at: { x: 5, y: 7, zoom: 1 }, view: { width: 16, height: 4 }, colors: [{ color: '#0000ff', opacity: 1 }, colors[1]!] }));
    expect(lastGiven('uniform4f', 'u_win')).toEqual([-5, -7, 16, 4]);
  });

  it('draws the new size for a resize, over all of the new canvas, and sizes each side by itself', () => {
    const r = render(canvas());
    const el = r.container.querySelector('canvas')!;
    resize(300, 150);
    expect(scissors().at(-1)).toEqual([0, 0, 300, 150]);
    resize(300, 120);
    expect([el.width, el.height], 'height alone').toEqual([300, 120]);
    resize(250, 120);
    expect([el.width, el.height], 'width alone').toEqual([250, 120]);
  });

  it('leaves the canvas\'s size alone, and draws it again, when the observer fires for a size it already has', () => {
    const r = render(canvas());
    const el = r.container.querySelector('canvas')!;
    const widths = vi.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
    const heights = vi.spyOn(HTMLCanvasElement.prototype, 'height', 'set');
    const before = draws();
    resize(200, 100);
    expect(widths, 'width assigned').not.toHaveBeenCalled();
    expect(heights, 'height assigned').not.toHaveBeenCalled();
    expect(draws() - before, 'draws for a resize with no change of size').toBe(1);
    expect(el.width).toBe(200);
  });

  it('classes the canvas it makes, and says the frame it is announced', () => {
    const r = render(canvas());
    const el = r.container.querySelector('canvas')!;
    expect(el.className).toBe('kb-smoke-motion-canvas');
    const before = draws();
    tell(3);
    expect(draws() - before, 'a draw for an announced frame').toBe(1);
    expect(el.getAttribute('data-kb-motion-frame')).toBe('3');
  });
});

describe('what a canvas watches', () => {
  it('watches its window, and lets go of it when the effect ends', () => {
    const r = render(canvas());
    expect(watched).toEqual([r.container.querySelector('.kb-smoke-motion')]);
    expect(disconnected).toBe(0);
    r.unmount();
    expect(disconnected).toBe(1);
  });

  it('draws and ends without a resize observer, where the browser has none', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    let r!: ReturnType<typeof render>;
    expect(() => { r = render(canvas()); }).not.toThrow();
    expect(r.container.querySelectorAll('canvas')).toHaveLength(1);
    expect(() => r.unmount()).not.toThrow();
  });

  it('writes the video\'s picture into its texture once for the paints between two announced frames (a mount, a resize, a move), and again for each frame announced (#1556)', () => {
    const video = { videoWidth: 8, videoHeight: 4, currentTime: 0 };
    const c = controllerWith({ video: () => video });
    const writes = () => fakes.reduce((n, f) => n + f.counts.texImage2D + f.counts.texSubImage2D, 0);
    const r = render(withController(c));
    expect([draws(), writes()], 'a mount: draws, writes').toEqual([1, 1]);
    resize(300, 150);
    r.rerender(withController(c, { at: { x: 5, y: 7, zoom: 1 } }));
    expect([draws(), writes()], 'and a resize and a move before the next frame').toEqual([3, 1]);
    tell(0);
    expect([draws(), writes()], 'a frame announced').toEqual([4, 2]);
    resize(200, 100);
    expect([draws(), writes()], 'a resize after it').toEqual([5, 2]);
    /* The index of the video's time is not its picture: a seek to where it stood, or a frame presented before its time moves on, is announced at the same index. */
    tell(0);
    expect([draws(), writes()], 'another frame announced at the same index').toEqual([6, 3]);
  });

  it('draws again for a new loop, and not for a render that changed nothing', () => {
    let m = motion;
    const c = controllerWith({ motion: () => m });
    const r = render(withController(c));
    const before = draws();
    r.rerender(withController(c));
    expect(draws() - before, 'draws for nothing').toBe(0);
    m = { ...motion };
    r.rerender(withController(c));
    expect(draws() - before, 'draws for a new loop').toBe(1);
  });

  it('draws nothing for a render before the loop has anything to draw, then draws what is announced', () => {
    let ready = false;
    const c = controllerWith({ video: () => (ready ? { videoWidth: 8, videoHeight: 4 } : null) });
    const onLive = vi.fn();
    const r = render(withController(c, { onLive }));
    expect(draws(), 'no video').toBe(0);
    ready = true;
    r.rerender(withController(c, { onLive }));
    expect(draws(), 'a render with nothing changed draws nothing').toBe(0);
    tell(0);
    expect(draws()).toBe(1);
    expect(onLive.mock.calls, 'a canvas with no frame yet is not a canvas that cannot draw').toEqual([[true]]);
  });

  it('draws nothing, and does not give up the canvas, while the loop is not there', () => {
    const onLive = vi.fn();
    const noVideo = render(withController(controllerWith({ video: () => null }), { onLive }));
    expect(draws()).toBe(0);
    expect(noVideo.container.querySelectorAll('canvas')).toHaveLength(1);
    noVideo.unmount();
    const noMotion = render(withController(controllerWith({ motion: () => null }), { onLive }));
    expect(draws()).toBe(0);
    expect(noMotion.container.querySelectorAll('canvas')).toHaveLength(1);
    expect(onLive.mock.calls).toEqual([[true], [true]]);
  });
});

describe('a fade between colors', () => {
  let rafs: Map<number, () => void>;
  let cancels: unknown[];
  beforeEach(() => {
    rafs = new Map(); cancels = [];
    let n = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => { rafs.set(++n, cb); return n; });
    vi.stubGlobal('cancelAnimationFrame', (id: unknown) => { cancels.push(id); rafs.delete(id as number); });
  });
  const blue = [{ color: '#0000ff', opacity: 1 }, colors[1]!];
  const runFrame = () => act(() => { const [id, cb] = [...rafs][0]!; rafs.delete(id); cb(); });

  it('asks for no frame of its own while nothing fades, and draws one frame at a time while colors cross', () => {
    const r = render(canvas());
    expect(rafs.size, 'no fade at a mount').toBe(0);
    const before = draws();
    r.rerender(canvas({ colors: blue }));
    expect(rafs.size, 'a frame asked for').toBe(1);
    runFrame();
    expect(draws() - before, 'a draw for the colors and one for the frame').toBe(2);
    expect(rafs.size, 'still crossing').toBe(1);
  });

  it('lets go of the frame it asked for when its context is lost', () => {
    const r = render(canvas());
    r.rerender(canvas({ colors: blue }));
    const asked = [...rafs.keys()];
    act(() => { fakes[0]!.lose(); });
    expect(cancels, 'lost mid-fade').toEqual(asked);
    expect(rafs.size).toBe(0);
  });

  it('lets go of the frame it asked for when its window loses its size, and when it ends, and has none to let go of otherwise', () => {
    const r = render(canvas());
    r.rerender(canvas({ colors: blue }));
    const asked = [...rafs.keys()];
    expect(asked).toHaveLength(1);
    resize(0, 0);
    expect(cancels, 'a window with no size').toEqual(asked);
    cancels = [];
    resize(200, 100);
    expect(rafs.size, 'a new canvas, no fade').toBe(0);
    r.unmount();
    expect(cancels, 'nothing was fading').toEqual([]);
  });
});

describe('a window that cannot draw', () => {
  it('says it can draw once it has a context, and says nothing more for a loss told twice', () => {
    const onLive = vi.fn();
    const r = render(canvas({ onLive }));
    expect(onLive.mock.calls).toEqual([[true]]);
    const el = r.container.querySelector('canvas')!;
    act(() => { el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); });
    act(() => { el.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); });
    expect(onLive.mock.calls).toEqual([[true], [false]]);
  });

  it('lets the canvas go and tries no more, where the browser gives no context', () => {
    noContext = true;
    const onLive = vi.fn();
    const r = render(canvas({ onLive }));
    expect(onLive.mock.calls).toEqual([[false]]);
    expect(r.container.querySelectorAll('canvas'), 'canvases left').toHaveLength(0);
    expect(getContextCalls).toBe(1);
    resize(300, 150);
    resize(0, 0);
    resize(200, 100);
    expect(getContextCalls, 'asked again').toBe(1);
  });

  it('lets the canvas go, says so and tries no more, where a draw throws', () => {
    throwOnDraw = true;
    const onLive = vi.fn();
    const r = render(canvas({ onLive }));
    expect(onLive).toHaveBeenLastCalledWith(false);
    expect(r.container.querySelectorAll('canvas'), 'canvases left').toHaveLength(0);
    expect(live(), 'live contexts').toBe(0);
    resize(300, 150);
    expect(fakes, 'contexts made after the failure').toHaveLength(1);
  });
});

describe('a window with half a size', () => {
  it('makes no canvas for a window with a width and no height, nor a height and no width', () => {
    box = { width: 200, height: 0 };
    const r = render(canvas());
    expect(fakes).toHaveLength(0);
    resize(0, 100);
    expect(fakes).toHaveLength(0);
    expect(r.container.querySelectorAll('canvas')).toHaveLength(0);
    resize(200, 100);
    expect(fakes).toHaveLength(1);
    resize(200, 0);
    expect(r.container.querySelectorAll('canvas'), 'a window that lost its height').toHaveLength(0);
  });

  it('names the mark base.css hides a held window by', () => {
    expect(HELD_MARK).toBe('data-kb-held');
  });

  it('is drawn at the size it comes back to, over all of the new canvas, when it had none for a while', () => {
    const r = render(canvas());
    resize(0, 0);
    resize(300, 150);
    expect(r.container.querySelectorAll('canvas')).toHaveLength(1);
    expect(scissors().at(-1), 'the first draw of the new canvas').toEqual([0, 0, 300, 150]);
  });

  it('is no longer held once it loses its canvas', () => {
    const r = render(canvas());
    const win = r.container.querySelector('.kb-smoke-motion')!;
    hold(true);
    expect(win.hasAttribute('data-kb-held')).toBe(true);
    resize(0, 0);
    expect(win.hasAttribute('data-kb-held'), 'held with no canvas').toBe(false);
  });
});
