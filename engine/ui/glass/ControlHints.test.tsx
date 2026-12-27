/**
 * The control hints' own tests (docs/plans/2026-12-26-control-hints-plan.md, Task 1), beside the acceptance tests: what is ignored, what
 * clears, that nothing is left listening, that the page still gets its keys, and `useCoarse` following its query.
 * That an arrow was pressed is kept for the life of the page, so each test takes fresh modules.
 */
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ControlHint } from './ControlHints.tsx';

let ControlHints: typeof import('./ControlHints.tsx')['ControlHints'];
let useCoarse: typeof import('../media.ts')['useCoarse'];

beforeEach(async () => {
  vi.resetModules();
  ({ ControlHints } = await import('./ControlHints.tsx'));
  ({ useCoarse } = await import('../media.ts'));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const HINTS: readonly ControlHint[] = [
  { keys: ['arrows'], label: 'Move' },
  { keys: ['enter'], label: 'React' },
  { keys: [{ key: '+', cap: '+', name: 'Plus' }], label: 'Grow' },
];

/** A device whose `(pointer: coarse)` answers `coarse` until `change` says otherwise. */
function device(coarse: boolean) {
  let value = coarse;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    get matches() { return media === '(pointer: coarse)' && value; },
    addEventListener: (_: string, l: () => void) => { listeners.add(l); },
    removeEventListener: (_: string, l: () => void) => { listeners.delete(l); },
  }));
  return { change(next: boolean) { value = next; act(() => { for (const l of [...listeners]) l(); }); } };
}

const lit = (el: ParentNode) => [...el.querySelectorAll('[data-kb-down]')].map((k) => k.getAttribute('data-kb-key')).sort();
const down = (key: string, more: object = {}) => fireEvent.keyDown(document.body, { key, ...more });
const up = (key: string, more: object = {}) => fireEvent.keyUp(document.body, { key, ...more });

describe('ignored keys', () => {
  test('an auto-repeat and a key typed into an IME show nothing and light nothing', () => {
    device(true);
    const { container } = render(<ControlHints hints={HINTS} />);
    down('ArrowUp', { repeat: true });
    down('ArrowUp', { isComposing: true });
    expect(container.childNodes).toHaveLength(0);
    down('ArrowDown');
    expect(lit(container)).toEqual(['ArrowDown']);
    down('Enter', { repeat: true });
    down('Enter', { isComposing: true });
    expect(lit(container)).toEqual(['ArrowDown']);
  });
});

describe('clearing', () => {
  test('a keydown of Meta clears every lit key', () => {
    const { container } = render(<ControlHints hints={HINTS} />);
    down('ArrowUp');
    down('Enter');
    expect(lit(container)).toEqual(['ArrowUp', 'Enter']);
    down('Meta', { metaKey: true, code: 'MetaLeft' });
    expect(lit(container)).toEqual([]);
  });

  test('a key let go under another name, Shift released first, goes out by its code', () => {
    const { container } = render(<ControlHints hints={HINTS} />);
    down('+', { shiftKey: true, code: 'Equal' });
    expect(lit(container)).toEqual(['+']);
    up('Shift', { code: 'ShiftLeft' });
    up('=', { code: 'Equal' });
    expect(lit(container)).toEqual([]);
  });

  test('a keyup with no code clears only the key it names', () => {
    const { container } = render(<ControlHints hints={HINTS} />);
    down('ArrowUp');
    down('Enter');
    up('ArrowUp');
    expect(lit(container)).toEqual(['Enter']);
  });
});

describe('the drawing', () => {
  test('each arrow points its own way', () => {
    const { container } = render(<ControlHints hints={HINTS} />);
    const turn = (key: string) => container.querySelector(`[data-kb-key='${key}'] .kb-key-glyph path`)!.getAttribute('transform');
    expect(['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].map(turn)).toEqual(['rotate(0 7 7)', 'rotate(90 7 7)', 'rotate(180 7 7)', 'rotate(270 7 7)']);
  });
});

describe('the page', () => {
  test('the listeners are gone after unmount', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<ControlHints hints={HINTS} />);
    const ours = added.mock.calls.filter(([type]) => ['keydown', 'keyup', 'blur'].includes(type));
    expect(ours.map(([type]) => type).sort()).toEqual(['blur', 'keydown', 'keyup']);
    unmount();
    /* The capture flag too: a listener is removed only by the flag it was added with. */
    for (const [type, listener, capture] of ours) expect(removed.mock.calls.some(([t, l, c]) => t === type && l === listener && Boolean(c) === Boolean(capture)), type).toBe(true);
  });

  test('a key pressed stays unprevented and reaches the page\'s own handler', () => {
    const heard: boolean[] = [];
    const { container } = render(<><div role="presentation" onKeyDown={(e) => heard.push(e.defaultPrevented)}><button type="button">b</button></div><ControlHints hints={HINTS} /></>);
    expect(fireEvent.keyDown(container.querySelector('button')!, { key: 'ArrowRight' })).toBe(true);
    expect(lit(container)).toEqual(['ArrowRight']);
    expect(heard).toEqual([false]);
  });

  test('two mounted hints appear together on one arrow', () => {
    device(true);
    const one = render(<ControlHints hints={HINTS} />);
    const two = render(<ControlHints hints={HINTS} />);
    down('ArrowUp');
    expect(one.container.querySelector('.kb-control-hints')).not.toBeNull();
    expect(two.container.querySelector('.kb-control-hints')).not.toBeNull();
  });
});

describe('useCoarse', () => {
  test('follows a change of the query', () => {
    const pointer = device(false);
    const { result } = renderHook(() => useCoarse());
    expect(result.current).toBe(false);
    pointer.change(true);
    expect(result.current).toBe(true);
    pointer.change(false);
    expect(result.current).toBe(false);
  });

  test('a screen with no matchMedia is not coarse', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(renderHook(() => useCoarse()).result.current).toBe(false);
  });
});
