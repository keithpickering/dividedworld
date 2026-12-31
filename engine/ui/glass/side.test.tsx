/**
 * The side HUD's rule as a component reads it (engine/ui/glass/side.ts): kept current with the window and the text size, one
 * subscription behind every caller, and dark in a deployed build.
 */
import { act, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Where } from '../../flags.ts';
import { sideHudHere, useSideHud } from './side.ts';

const build = vi.hoisted(() => ({ where: 'dev' }));
vi.mock('../where.ts', () => ({ get WHERE() { return build.where as Where; } }));

const root = document.documentElement;
function size(width: number, height: number) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
}
const resize = (width: number, height: number) => act(() => { size(width, height); globalThis.dispatchEvent(new Event('resize')); });
const textSize = (s: string | null) => act(async () => {
  if (s === null) root.removeAttribute('data-kb-text-size');
  else root.setAttribute('data-kb-text-size', s);
  await Promise.resolve();
});

function Probe() {
  return <p>{String(useSideHud())}</p>;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  root.removeAttribute('data-kb-text-size');
  build.where = 'dev';
});

describe('useSideHud', () => {
  test('follows a resize', () => {
    size(844, 390);
    const view = render(<Probe />);
    expect(view.container.textContent).toBe('true');
    resize(390, 844);
    expect(view.container.textContent).toBe('false');
    resize(844, 390);
    expect(view.container.textContent).toBe('true');
    view.unmount();
  });

  test('follows a change of text size', async () => {
    size(844, 560);
    const view = render(<Probe />);
    expect(view.container.textContent).toBe('false');
    await textSize('200');
    expect(view.container.textContent).toBe('true');
    await textSize(null);
    expect(view.container.textContent).toBe('false');
    view.unmount();
  });

  test('many callers share one resize listener and one watch of the text size, dropped at the last unmount', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const resizes = (spy: typeof add | typeof remove) => spy.mock.calls.filter(([type]) => type === 'resize').map(([, f]) => f);
    const views = [render(<Probe />), render(<Probe />), render(<Probe />)];
    expect(resizes(add)).toHaveLength(1);
    expect(observe).toHaveBeenCalledTimes(1);
    views[0]!.unmount();
    views[1]!.unmount();
    expect(resizes(remove)).toHaveLength(0);
    expect(disconnect).not.toHaveBeenCalled();
    views[2]!.unmount();
    expect(resizes(remove)).toEqual(resizes(add));
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});

describe('useSideHud, without a browser\'s parts', () => {
  test('where there is no MutationObserver it still follows a resize, and unmounts cleanly', () => {
    vi.stubGlobal('MutationObserver', undefined);
    size(390, 844);
    const view = render(<Probe />);
    resize(844, 390);
    expect(view.container.textContent).toBe('true');
    view.unmount();
  });

  test('a render with no page to read says false', () => {
    size(844, 390);
    expect(renderToString(<Probe />)).toBe('<p>false</p>');
  });
});

describe('sideHudHere', () => {
  test('is false in a deployed build, whatever the window', () => {
    size(844, 390);
    expect(sideHudHere(100)).toBe(true);
    build.where = 'deployed';
    expect(sideHudHere(100)).toBe(false);
    expect(sideHudHere(200)).toBe(false);
  });

  test('is false where there is no window', () => {
    size(844, 390);
    vi.stubGlobal('window', undefined);
    expect(sideHudHere(100)).toBe(false);
  });
});
