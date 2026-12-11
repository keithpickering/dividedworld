/**
 * The haze's loop, as a window reads it (the haze in motion plan, Task 6): what `HazeLoop` asks the page's controller for and when it asks again, and what
 * `useHazeMotionState` says before a browser has told it anything. The controller is a stand-in that notes what it is asked.
 */
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { FieldMotion } from '../types.ts';
import { NARROW_QUERY } from './field.ts';
import type { HazeMotion, HazeMotionStatus } from './haze-motion.ts';
import { HazeLoop, HazeMotionContext, useHazeMotionState } from './haze-motion-react.tsx';

const loop: FieldMotion = { sources: [{ src: '/wide.webm', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 24, fps: 24, width: 1080, height: 1500, view: { width: 1024, height: 768 }, layers: [] };
const layer = { kind: 'soft', lit: 'floor', scale: [1, 2], seed: 1, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.5, drift: { seconds: 28, travel: 120 } };

let asks: [unknown, string][];
let narrow: boolean;
let narrowListeners: (() => void)[];

function stand(status: HazeMotionStatus = 'still') {
  return {
    request: (m: unknown, level: string) => { asks.push([m, level]); },
    status: () => status,
    onStatus: () => () => {},
    video: () => null, motion: () => null, subscribe: () => () => {}, dispose: () => {},
  } as unknown as HazeMotion;
}

const world = (field: Record<string, unknown>) => ({ ui: { glass: { smoke: { field } } } }) as unknown as Kayfa;
const rig = (field: Record<string, unknown>, node: ReactNode = <HazeLoop />, c: HazeMotion = stand()) => (
  <KayfaProvider value={world(field)}><HazeMotionContext.Provider value={c}>{node}</HazeMotionContext.Provider></KayfaProvider>
);
const settle = () => act(async () => { await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const turn = (to: boolean) => act(() => { narrow = to; for (const f of [...narrowListeners]) f(); });

beforeEach(() => {
  asks = []; narrow = false; narrowListeners = [];
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() { return q === NARROW_QUERY && narrow; }, media: q,
    addEventListener: (_: string, f: () => void) => { if (q === NARROW_QUERY) narrowListeners.push(f); },
    removeEventListener: (_: string, f: () => void) => { narrowListeners = narrowListeners.filter((x) => x !== f); },
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-kb-motion');
  document.documentElement.removeAttribute('data-kb-smoke-level');
});

describe('useHazeMotionState', () => {
  function Probe() { return <p>{useHazeMotionState()}</p>; }

  it('says `still` where there is no browser to ask, whatever the controller will say once there is', () => {
    expect(renderToString(rig({}, <Probe />, stand('ready')))).toBe('<p>still</p>');
  });

  it('follows the controller\'s status in the browser', () => {
    const { container } = render(rig({}, <Probe />, stand('ready')));
    expect(container.textContent).toBe('ready');
  });
});

describe('HazeLoop', () => {
  const field = { layers: [layer], narrow: [layer], motion: { wide: loop } };

  it('asks for the field\'s loop at the player\'s smoke level, and renders nothing', async () => {
    document.documentElement.setAttribute('data-kb-smoke-level', 'low');
    const { container } = render(rig(field));
    await settle();
    expect(asks).toEqual([[{ wide: loop }, 'low']]);
    expect(container.innerHTML).toBe('');
  });

  it('asks for no loop of a field with no layers, which has nothing to draw one over', async () => {
    render(rig({ layers: [], motion: { wide: loop } }));
    await settle();
    expect(asks).toEqual([[undefined, 'full']]);
  });

  it('asks again when the player switches Motion, and when the device does', async () => {
    /* The module is read afresh for this test: the counter of Motion changes and the way it is watched are made when the module is, and a mutation of them is only seen by a module made while the test runs. */
    // @ts-expect-error the query suffix gives a fresh module instance; the type checker cannot resolve it
    const fresh = await import('./haze-motion-react.tsx?motion') as typeof import('./haze-motion-react.tsx');
    render(<KayfaProvider value={world(field)}><fresh.HazeMotionContext.Provider value={stand()}><fresh.HazeLoop /></fresh.HazeMotionContext.Provider></KayfaProvider>);
    await settle();
    expect(asks).toHaveLength(1);
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
    expect(asks).toHaveLength(2);
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'full'); await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
    expect(asks).toHaveLength(3);
  });

  it('asks once for a page that was drawn on the server and then made live: the epoch it read there is the one it reads here', async () => {
    const tree = rig(field);
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree);
    document.body.append(container);
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => { root = hydrateRoot(container, tree); });
    await settle();
    expect(asks).toHaveLength(1);
    act(() => { root?.unmount(); });
    container.remove();
  });

  it('asks again when the window changes its size class, for a field that has narrow layers', async () => {
    render(rig(field));
    await settle();
    expect(asks).toHaveLength(1);
    await turn(true);
    await settle();
    expect(asks).toHaveLength(2);
    await turn(false);
    await settle();
    expect(asks).toHaveLength(3);
  });

  it('does not ask again for a size class its field has no layers for: none at all, or none in it', async () => {
    const none = render(rig({ layers: [layer], motion: { wide: loop } }));
    await settle();
    await turn(true);
    await settle();
    expect(asks, 'no narrow layers').toHaveLength(1);
    none.unmount();
    await turn(false);
    asks.length = 0;
    render(rig({ layers: [layer], narrow: [], motion: { wide: loop } }));
    await settle();
    await turn(true);
    await settle();
    expect(asks, 'an empty narrow set').toHaveLength(1);
  });

  it('asks the controller the page has when no provider hands it one', async () => {
    const request = vi.fn();
    const page = await import('./haze-motion.ts');
    const spy = vi.spyOn(page, 'hazeMotion');
    spy.mockReturnValue({ ...stand(), request } as unknown as HazeMotion);
    render(<KayfaProvider value={world(field)}><HazeLoop /></KayfaProvider>);
    await settle();
    expect(request).toHaveBeenCalledWith({ wide: loop }, 'full');
    spy.mockRestore();
  });
});
