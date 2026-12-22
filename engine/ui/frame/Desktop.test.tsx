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
import { WindowCtx, type WindowStore } from './window.tsx';
import { fireEvent, screen } from '@testing-library/react';
import type { WindowState, WindowEvent } from './window-state.ts';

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

  test('while the window is open its paint is hidden from the accessibility tree and holds no tab stop, and there are no buttons', () => {
    const { container } = renderInWorld(<Desktop />);
    const desktop = container.querySelector('.kb-desktop') as HTMLElement;
    expect(desktop.querySelector('[aria-hidden="true"] .kb-smoke, [aria-hidden="true"].kb-smoke')).not.toBeNull();
    expect(desktop.querySelector('a, button, input, [tabindex]')).toBeNull();
  });

  test('its smoke is the desktop surface, and it plays its loop on the page layer', () => {
    const { container } = renderInWorld(<Desktop />);
    expect(container.querySelector('.kb-desktop .kb-smoke')?.getAttribute('data-kb-surface')).toBe('desktop');
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((p) => p.surface === 'desktop' && p.loop === true && p.layer === PAGE_LAYER)).toBe(true);
  });
});

describe('Desktop while the window is away', () => {
  let state: WindowState;
  let sent: WindowEvent[];
  const world = () => renderInWorld(
    <WindowCtx.Provider value={{ state, send: (e) => { sent.push(e); } } as WindowStore}><Desktop /><p data-testid="elsewhere">elsewhere</p></WindowCtx.Provider>,
  );
  beforeEach(() => { state = 'minimized'; sent = []; document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/icon.png">'); });
  afterEach(() => { document.head.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove()); });

  test('it is drawn on a phone too (not windowed), with the icon named for the site, and the item only while minimized', () => {
    windowed = false;
    const { container } = world();
    expect(container.querySelector('.kb-desktop')).not.toBeNull();
    expect(container.querySelector('button.kb-desktop-icon')).not.toBeNull();
    expect(container.querySelector('button.kb-desktop-icon img')?.getAttribute('src')).toBe('/icon.png');
    expect(container.querySelector('button.kb-taskbar-item')).not.toBeNull();
  });

  test('closed: the icon alone', () => {
    state = 'closed';
    const { container } = world();
    expect(container.querySelector('button.kb-desktop-icon')).not.toBeNull();
    expect(container.querySelector('button.kb-taskbar-item')).toBeNull();
  });

  test('the icon on Close and the item on Minimize take focus without scrolling the page', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      state = 'closed';
      const closed = world();
      expect(focus.mock.contexts.at(-1)).toBe(closed.container.querySelector('button.kb-desktop-icon'));
      expect(focus.mock.calls.at(-1)).toEqual([{ preventScroll: true }]);
      closed.unmount();
      state = 'minimized';
      const minimized = world();
      expect(focus.mock.contexts.at(-1)).toBe(minimized.container.querySelector('button.kb-taskbar-item'));
      expect(focus.mock.calls.at(-1)).toEqual([{ preventScroll: true }]);
    } finally { focus.mockRestore(); }
  });

  test('open and not windowed: nothing at all', () => {
    state = 'open';
    windowed = false;
    const { container } = world();
    expect(container.querySelector('.kb-desktop')).toBeNull();
  });

  test('the item is named as the document\'s title and a press sends open', () => {
    const { container } = world();
    const item = container.querySelector('button.kb-taskbar-item') as HTMLElement;
    expect(item).toHaveAccessibleName(item.textContent!);
    expect(item.textContent).not.toBe('');
    fireEvent.click(item);
    expect(sent).toEqual([{ type: 'open' }]);
  });

  test('a mouse click selects the icon and opens nothing; a double click opens', () => {
    const { container } = world();
    const icon = container.querySelector('button.kb-desktop-icon') as HTMLElement;
    fireEvent.pointerDown(icon, { pointerType: 'mouse' });
    fireEvent.click(icon, { detail: 1 });
    expect(icon.hasAttribute('data-kb-selected')).toBe(true);
    expect(sent).toEqual([]);
    fireEvent.doubleClick(icon);
    expect(sent).toEqual([{ type: 'open' }]);
  });

  test('a touch click, a pen click and a keyboard click (detail 0) open at once', () => {
    const { container } = world();
    const icon = container.querySelector('button.kb-desktop-icon') as HTMLElement;
    fireEvent.pointerDown(icon, { pointerType: 'touch' });
    fireEvent.click(icon, { detail: 1 });
    fireEvent.pointerDown(icon, { pointerType: 'pen' });
    fireEvent.click(icon, { detail: 1 });
    fireEvent.click(icon, { detail: 0 });
    expect(sent).toEqual([{ type: 'open' }, { type: 'open' }, { type: 'open' }]);
    expect(icon.hasAttribute('data-kb-selected')).toBe(false);
  });

  test('a click that no mouse made (no pointer type, a stale mouse press before it) opens', () => {
    const { container } = world();
    const icon = container.querySelector('button.kb-desktop-icon') as HTMLElement;
    fireEvent.click(icon, { detail: 1 });
    expect(sent).toEqual([{ type: 'open' }]);
    fireEvent.pointerDown(icon, { pointerType: 'mouse' });
    fireEvent.click(icon, { detail: 1 });
    fireEvent.click(icon, { detail: 1 });
    expect(sent).toEqual([{ type: 'open' }, { type: 'open' }]);
  });

  test('the item shows the document\'s icon beside its title', () => {
    const { container } = world();
    expect(container.querySelector('button.kb-taskbar-item img')?.getAttribute('src')).toBe('/icon.png');
  });

  test('a keyboard click (detail 0) opens even after a mouse press on the icon', () => {
    const { container } = world();
    const icon = container.querySelector('button.kb-desktop-icon') as HTMLElement;
    fireEvent.pointerDown(icon, { pointerType: 'mouse' });
    fireEvent.click(icon, { detail: 0 });
    expect(sent).toEqual([{ type: 'open' }]);
  });

  test('a press elsewhere clears the selection even where that press stops on its way', () => {
    const { container } = world();
    const icon = container.querySelector('button.kb-desktop-icon') as HTMLElement;
    fireEvent.pointerDown(icon, { pointerType: 'mouse' });
    fireEvent.click(icon, { detail: 1 });
    expect(icon.hasAttribute('data-kb-selected')).toBe(true);
    const elsewhere = screen.getByTestId('elsewhere');
    elsewhere.addEventListener('pointerdown', (e) => e.stopPropagation());
    fireEvent.pointerDown(elsewhere, { pointerType: 'mouse' });
    expect(icon.hasAttribute('data-kb-selected')).toBe(false);
  });

  test('a press anywhere else clears the selection; a press on the icon keeps it', () => {
    const { container } = world();
    const icon = container.querySelector('button.kb-desktop-icon') as HTMLElement;
    fireEvent.pointerDown(icon, { pointerType: 'mouse' });
    fireEvent.click(icon, { detail: 1 });
    expect(icon.hasAttribute('data-kb-selected')).toBe(true);
    fireEvent.pointerDown(icon, { pointerType: 'mouse' });
    expect(icon.hasAttribute('data-kb-selected')).toBe(true);
    fireEvent.pointerDown(screen.getByTestId('elsewhere'), { pointerType: 'mouse' });
    expect(icon.hasAttribute('data-kb-selected')).toBe(false);
  });
});
