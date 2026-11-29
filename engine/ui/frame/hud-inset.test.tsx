/**
 * The HUD's height as the window's bottom inset (hud-inset.ts): read from the property the HUD publishes, and told to every listener
 * through one watch of the root's style, however many listen.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { hudInset, onHudInset } from './hud-inset.ts';

const root = document.documentElement;
const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => { root.style.removeProperty('--kb-hud-measured'); vi.restoreAllMocks(); });

describe('the HUD inset', () => {
  test('is the published height in pixels, and 0 with no HUD', () => {
    expect(hudInset()).toBe(0);
    root.style.setProperty('--kb-hud-measured', '142px');
    expect(hudInset()).toBe(142);
  });

  test('tells each listener a change of height, and nothing for another property', async () => {
    const a = vi.fn(); const b = vi.fn();
    const offA = onHudInset(a); const offB = onHudInset(b);
    root.style.setProperty('--kb-hud-measured', '120px');
    await flush();
    expect(a).toHaveBeenCalledWith(120); expect(b).toHaveBeenCalledWith(120);
    root.style.setProperty('--kb-something-else', '3px');
    await flush();
    expect(a).toHaveBeenCalledTimes(1);
    offA();
    root.style.removeProperty('--kb-hud-measured');
    await flush();
    expect(a).toHaveBeenCalledTimes(1); expect(b).toHaveBeenLastCalledWith(0);
    offB();
    root.style.removeProperty('--kb-something-else');
  });

  test('is one watch of the root for every listener, dropped with the last', () => {
    const made = vi.spyOn(globalThis, 'MutationObserver');
    const offs = Array.from({ length: 50 }, () => onHudInset(() => {}));
    expect(made).toHaveBeenCalledTimes(1);
    for (const off of offs) off();
    onHudInset(() => {})();
    expect(made).toHaveBeenCalledTimes(2);
  });
});
