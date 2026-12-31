/**
 * Acceptance tests for how an overlay's read ends (Task 9): `usePrepared` gives up after 20 seconds, and Escape cancels a
 * read only when it is not meant for something else.
 * Boundary: engine/ui/glass/prepared.ts, engine/ui/router.tsx.
 */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOAD_LIMIT_MS } from '../router.tsx';
import { usePrepared } from './prepared.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.innerHTML = ''; });

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

/** The hook over a read the test answers; `asks` holds each read's signal and its answer. */
function prepared() {
  const asks: { readonly signal: AbortSignal; readonly land: (v: string) => void }[] = [];
  const read = vi.fn((signal: AbortSignal) => new Promise<string>((land) => { asks.push({ signal, land }); }));
  const { result } = renderHook(() => usePrepared(read));
  /** Presses the trigger; `gave` is what `open`'s promise came to, 'out' until it does. */
  const open = async () => {
    const out = { gave: 'out' as string | null };
    await act(async () => { void result.current.open(undefined).then((v) => { out.gave = v; }); });
    return out;
  };
  return { asks, read, result, open };
}

describe('a read that never settles', () => {
  test('ends 20 seconds after the open: failed, aborted and null; a late answer changes nothing; the next open reads afresh', async () => {
    const p = prepared();
    const first = await p.open();
    await wait(LOAD_LIMIT_MS - 1);
    expect(p.result.current.busy).toBe(true);
    await wait(1);
    expect(p.result.current.busy).toBe(false);
    expect(p.result.current.failed).toBe(true);
    expect(p.asks[0]!.signal.aborted).toBe(true);
    expect(first.gave).toBeNull();
    await act(async () => { p.asks[0]!.land('late'); });
    expect(p.result.current.data).toBeNull();
    expect(p.result.current.failed).toBe(true);
    const second = await p.open();
    expect(p.result.current.failed).toBe(false);
    expect(p.result.current.busy).toBe(true);
    expect(p.read).toHaveBeenCalledTimes(2);
    await act(async () => { p.asks[1]!.land('fresh'); });
    expect(p.result.current.data).toBe('fresh');
    expect(second.gave).toBe('fresh');
  });

  test('an open that joins a read early() began has its own 20 seconds', async () => {
    const p = prepared();
    await act(async () => { p.result.current.early(undefined); });
    await wait(15_000);
    const out = await p.open();
    expect(p.read).toHaveBeenCalledTimes(1);
    await wait(LOAD_LIMIT_MS - 1);
    expect(p.result.current.busy).toBe(true);
    expect(p.result.current.failed).toBe(false);
    await wait(1);
    expect(p.result.current.busy).toBe(false);
    expect(p.result.current.failed).toBe(true);
    expect(out.gave).toBeNull();
  });
});

test('an open that lands at 19 seconds stands, and nothing changes at 20 [holds]', async () => {
  const p = prepared();
  const out = await p.open();
  await wait(19_000);
  await act(async () => { p.asks[0]!.land('here'); });
  await wait(2_000);
  expect(out.gave).toBe('here');
  expect(p.result.current.data).toBe('here');
  expect(p.result.current.busy).toBe(false);
  expect(p.result.current.failed).toBe(false);
  expect(p.asks[0]!.signal.aborted).toBe(false);
});

/** Puts `html` on the page and gives the element marked `data-at`. */
function place(html: string): HTMLElement {
  document.body.insertAdjacentHTML('beforeend', html);
  const all = document.querySelectorAll<HTMLElement>('[data-at]');
  return all[all.length - 1]!;
}
/** Presses Escape at `at`, and says whether a listener on the document heard it and whether it was prevented. */
async function escape(at: Element, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  const heard = vi.fn();
  document.addEventListener('keydown', heard);
  await act(async () => { at.dispatchEvent(event); });
  document.removeEventListener('keydown', heard);
  return { heard: heard.mock.calls.length, prevented: event.defaultPrevented };
}

describe('Escape while busy', () => {
  test.each([
    ['on the page', '<div data-at tabindex="-1">page</div>'],
    ['on the trigger', '<button data-at>Open</button>'],
    ['on a trigger inside a modal dialog', '<div role="dialog" aria-modal="true"><button data-at>Open</button></div>'],
  ])('%s cancels, and the key goes no further [holds]', async (_name, html) => {
    const p = prepared();
    const at = place(html);
    at.focus();
    const out = await p.open();
    const key = await escape(at);
    expect(p.result.current.busy).toBe(false);
    expect(p.asks[0]!.signal.aborted).toBe(true);
    expect(key).toEqual({ heard: 0, prevented: true });
    await act(async () => { p.asks[0]!.land('late'); });
    expect(out.gave).toBeNull();
  });

  test.each([
    ['typed in a text field', '<input data-at type="text">', {}],
    ['repeated by a held key', '<button data-at>Open</button>', { repeat: true }],
    ['ending an IME composition', '<button data-at>Open</button>', { isComposing: true }],
  ])('%s is left alone', async (_name, html, init) => {
    const p = prepared();
    const at = place(html);
    at.focus();
    await p.open();
    const key = await escape(at, init);
    expect(p.result.current.busy).toBe(true);
    expect(p.asks[0]!.signal.aborted).toBe(false);
    expect(key).toEqual({ heard: 1, prevented: false });
  });

  test('inside a modal dialog that does not hold what had focus as the read began is left alone', async () => {
    const p = prepared();
    place('<button data-at>Open</button>').focus();
    await p.open();
    const inside = place('<div role="dialog" aria-modal="true"><button data-at>Close</button></div>');
    inside.focus();
    const key = await escape(inside);
    expect(p.result.current.busy).toBe(true);
    expect(p.asks[0]!.signal.aborted).toBe(false);
    expect(key).toEqual({ heard: 1, prevented: false });
  });
});
