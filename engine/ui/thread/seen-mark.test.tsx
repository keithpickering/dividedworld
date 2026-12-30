/**
 * The eye itself (the summoned staff plan, Task 6): how it opens its tooltip under a press and under a mouse, and what it holds before then.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TOOLTIP_MS } from '../glass/Tooltip.tsx';
import { renderInWorld } from '../test-world.tsx';
import { SeenMark } from './SeenMark.tsx';

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

const draw = () => {
  renderInWorld(<div data-testid="host"><SeenMark names={['ONTOPIC 5.0']} /></div>);
  return screen.getByRole('button', { name: 'Seen by ONTOPIC 5.0' });
};
const tip = () => screen.queryByRole('tooltip');
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** React reads a pointer's enter and leave from `over` and `out`; jsdom's event holds no pointerType of its own. */
const pointer = (el: Element, type: 'over' | 'out', pointerType: string) => {
  const e = new MouseEvent(`pointer${type}`, { bubbles: true });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  fireEvent(el, e);
};

describe('the seen eye', () => {
  test('is an aria-hidden drawing in a button of type button, and holds no words of the tooltip until it is first opened', () => {
    const button = draw();
    expect(button.getAttribute('type')).toBe('button');
    expect(button.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByTestId('host').textContent).toBe('');
  });
  test('a press while the tooltip is open gives it a fresh 3 seconds and never closes it', () => {
    const button = draw();
    fireEvent.click(button);
    wait(TOOLTIP_MS - 500);
    fireEvent.click(button);
    wait(TOOLTIP_MS - 500);
    expect(tip()).not.toBeNull();
    wait(1000);
    expect(tip()).toBeNull();
  });
  test('a mouse resting on it opens it, and leaving closes it', () => {
    const button = draw();
    pointer(button, 'over', 'mouse');
    expect(tip()!.textContent).toContain('Seen by ONTOPIC 5.0');
    pointer(button, 'out', 'mouse');
    expect(tip()).toBeNull();
  });
  test('a touch\'s emulated hover does nothing, and a tap opens it', () => {
    const button = draw();
    pointer(button, 'over', 'touch');
    expect(tip()).toBeNull();
    fireEvent.click(button);
    pointer(button, 'out', 'touch');
    expect(tip()).not.toBeNull();
  });
  test('a press on a hovered eye keeps it open after the mouse leaves, until its time is up; the next hover is a hover again', () => {
    const button = draw();
    pointer(button, 'over', 'mouse');
    fireEvent.click(button);
    pointer(button, 'out', 'mouse');
    expect(tip()).not.toBeNull();
    wait(TOOLTIP_MS + 100);
    expect(tip()).toBeNull();
    pointer(button, 'over', 'mouse');
    pointer(button, 'out', 'mouse');
    expect(tip()).toBeNull();
  });
  test('a mouse resting on it holds it open past the 3 seconds; a press then gives it its time once the mouse leaves', () => {
    const button = draw();
    pointer(button, 'over', 'mouse');
    wait(TOOLTIP_MS * 2);
    expect(tip()).not.toBeNull();
    fireEvent.click(button);
    wait(TOOLTIP_MS * 2);
    expect(tip()).not.toBeNull();
    pointer(button, 'out', 'mouse');
    wait(TOOLTIP_MS - 500);
    expect(tip()).not.toBeNull();
    wait(1000);
    expect(tip()).toBeNull();
  });
  test('Esc closes it under a resting mouse', () => {
    const button = draw();
    pointer(button, 'over', 'mouse');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(tip()).toBeNull();
    pointer(button, 'out', 'mouse');
    pointer(button, 'over', 'mouse');
    expect(tip()).not.toBeNull();
  });
});
