/**
 * The desktop (Desktop.tsx; the board-window design, section 4): the glass's haze drawn behind the board's window. It is mounted only
 * while the board is windowed, says nothing to a screen reader, and its smoke is the `desktop` surface on the page's layer (so a modal's
 * hold, which holds the page's canvas, holds it too).
 */
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { PAGE_LAYER } from '../glass/smoke-hold.ts';
import { Desktop } from './Desktop.tsx';

/* The smoke is Smoke.test.tsx's concern; here it is a stand-in that says what it is asked to draw. */
const asked = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('../glass/Smoke.tsx', async () => {
  const { createElement } = await import('react');
  return {
    Smoke: (props: { surface: string }) => {
      asked.push(props as unknown as Record<string, unknown>);
      return createElement('div', { className: 'kb-smoke', 'data-kb-surface': props.surface });
    },
  };
});

let windowed = true;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
beforeEach(() => {
  windowed = true;
  listeners.clear();
  asked.length = 0;
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return windowed; },
    addEventListener: (_: string, f: () => void) => { listeners.add(f); },
    removeEventListener: (_: string, f: () => void) => { listeners.delete(f); },
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Desktop', () => {
  test('it is mounted while windowed and gone when the board is maximized', () => {
    const { container } = renderInWorld(<Desktop />);
    expect(container.querySelector('.kb-desktop'), 'windowed').not.toBeNull();
    act(() => { windowed = false; changed(); });
    expect(container.querySelector('.kb-desktop'), 'maximized').toBeNull();
    act(() => { windowed = true; changed(); });
    expect(container.querySelector('.kb-desktop'), 'windowed again').not.toBeNull();
  });

  test('it draws nothing at all where the board is not windowed to begin with', () => {
    windowed = false;
    const { container } = renderInWorld(<Desktop />);
    expect(container.querySelector('.kb-desktop')).toBeNull();
    expect(container.querySelector('.kb-smoke')).toBeNull();
  });

  test('it is hidden from the accessibility tree and holds no tab stop', () => {
    const { container } = renderInWorld(<Desktop />);
    const desktop = container.querySelector('.kb-desktop') as HTMLElement;
    expect(desktop.getAttribute('aria-hidden')).toBe('true');
    expect(desktop.querySelector('a, button, input, [tabindex]')).toBeNull();
  });

  test('its smoke is the desktop surface, and it plays its loop on the page layer', () => {
    const { container } = renderInWorld(<Desktop />);
    expect(container.querySelector('.kb-desktop > .kb-smoke')?.getAttribute('data-kb-surface')).toBe('desktop');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((p) => p.surface === 'desktop' && p.loop === true && p.layer === PAGE_LAYER)).toBe(true);
  });
});
