/**
 * Acceptance: two fingers on the row (docs/plans/2026-12-31-hand-swipe-plan.md, Task 4): `useSwipeTouch` in a row of the test's own.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useSwipeTouch } from './swipeRow.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function mount() {
  const settle = vi.fn();
  let swipe!: ReturnType<typeof useSwipeTouch>;
  function Row() {
    const list = useRef<HTMLUListElement>(null);
    swipe = useSwipeTouch(list, settle);
    return <ul ref={list} onTouchStart={swipe.onTouchStart} onTouchMove={swipe.onTouchMove} onTouchEnd={swipe.onTouchEnd} />;
  }
  const row = render(<Row />).container.querySelector('ul')!;
  /* jsdom has no layout, so the row's scroll is a plain number the test moves. */
  Object.defineProperty(row, 'scrollLeft', { configurable: true, writable: true, value: 0 });
  return { row, settle, swipe: () => swipe };
}

const finger = (identifier: number, clientX: number) => ({ identifier, clientX });
const wait = () => act(() => { vi.advanceTimersByTime(500); });

test('while a second finger stays on the row it stays touched, with no flick and no settle, until the last one lifts', () => {
  const { row, settle, swipe } = mount();
  fireEvent.touchStart(row, { touches: [finger(1, 300), finger(2, 340)], changedTouches: [finger(1, 300), finger(2, 340)] });
  fireEvent.touchMove(row, { touches: [finger(1, 100), finger(2, 340)], changedTouches: [finger(1, 100)] });
  row.scrollLeft = 200;
  fireEvent.touchEnd(row, { touches: [finger(2, 340)], changedTouches: [finger(1, 100)] });
  wait();
  expect(swipe().touching.current, 'the row, one finger still on it').toBe(true);
  expect(swipe().flick.current, 'the flick').toBe(0);
  expect(settle).not.toHaveBeenCalled();
  fireEvent.touchEnd(row, { touches: [], changedTouches: [finger(2, 340)] });
  wait();
  expect(swipe().touching.current, 'the row, no finger on it').toBe(false);
  expect(settle).toHaveBeenCalled();
});

test('one finger down and up leaves the row untouched, and it settles [holds]', () => {
  const { row, settle, swipe } = mount();
  fireEvent.touchStart(row, { touches: [finger(1, 300)], changedTouches: [finger(1, 300)] });
  fireEvent.touchEnd(row, { touches: [], changedTouches: [finger(1, 300)] });
  wait();
  expect(swipe().touching.current).toBe(false);
  expect(settle).toHaveBeenCalled();
});
