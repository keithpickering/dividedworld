/**
 * What the wait tests of the glass's buttons share (the glass-loading plan, Task 6): a backend call held until the test answers it, and
 * the exact attributes a button carries at each state, so a case says all of them and not just the one it expects.
 */
import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** Holds every call of `name`: `answer` gives the oldest one the backend's own answer or a refusal, `fail` rejects it. */
export function hold<T extends object>(target: T, name: keyof T & string) {
  const real = (target[name] as (...a: unknown[]) => Promise<unknown>).bind(target);
  const waiting: { readonly resolve: (v: unknown) => void; readonly reject: (e: unknown) => void; readonly args: unknown[] }[] = [];
  const spy = vi.spyOn(target as Record<string, (...a: unknown[]) => unknown>, name).mockImplementation((...args) => new Promise((resolve, reject) => waiting.push({ resolve, reject, args })));
  return {
    spy,
    answer: async (value?: unknown) => {
      const first = waiting.shift()!;
      await act(async () => { first.resolve(value === undefined ? await real(...first.args) : value); });
    },
    fail: async () => { const first = waiting.shift()!; await act(async () => { first.reject(new Error('offline')); }); },
  };
}

/** What a button says of its wait, and of being dead: every attribute, `null` where it has none. */
export const attrs = (b: Element) => ({
  busy: b.getAttribute('aria-busy'), dim: b.getAttribute('aria-disabled'), held: b.getAttribute('data-kb-wait-held'), disabled: b.hasAttribute('disabled'),
});
export const REST = { busy: null, dim: null, held: null, disabled: false };
export const BUSY = { busy: 'true', dim: null, held: null, disabled: false };
export const HELD = { busy: null, dim: 'true', held: '', disabled: false };
export const DEAD = { busy: null, dim: null, held: null, disabled: true };
