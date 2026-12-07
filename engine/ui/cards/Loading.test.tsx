/**
 * Loading (Loading.tsx) with the frame stubbed: the key it sets stays set until the frame after the fallback goes, a fallback drawn again before the frame takes the pending clear back, and an unmount before
 * the frame leaves nothing set once the frame runs.
 */
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Loading } from './Loading.tsx';
import { createSettling } from './settling.ts';

let frames: Map<number, () => void>;
let next: number;
const runFrames = () => { const due = [...frames.values()]; frames.clear(); for (const f of due) f(); };

beforeEach(() => {
  frames = new Map(); next = 1;
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { const id = next++; frames.set(id, f); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Loading', () => {
  test('the key is set while the fallback is drawn, and stays set after it goes until the frame runs, then clears', () => {
    const s = createSettling();
    const view = render(<Loading settles={s} id="fx">x</Loading>);
    expect(s.busy()).toBe(true);
    view.rerender(<></>);
    expect(s.busy()).toBe(true);
    runFrames();
    expect(s.busy()).toBe(false);
  });

  test('a fallback drawn again before the frame cancels the pending clear', () => {
    const s = createSettling();
    const view = render(<Loading settles={s} id="fx">x</Loading>);
    view.rerender(<></>);
    view.rerender(<Loading settles={s} id="fx">x</Loading>);
    runFrames();
    expect(s.busy()).toBe(true);
  });

  test('unmounted before the frame, nothing is left set once the frame runs', () => {
    const s = createSettling();
    const view = render(<Loading settles={s} id="fx">x</Loading>);
    view.unmount();
    runFrames();
    expect(s.busy()).toBe(false);
  });

  test('where there are no frames the key clears at once', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const s = createSettling();
    const view = render(<Loading settles={s} id="fx">x</Loading>);
    view.unmount();
    expect(s.busy()).toBe(false);
  });
});
