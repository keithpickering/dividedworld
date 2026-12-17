import { act, cleanup, render } from '@testing-library/react';
import { AnimatePresence } from 'motion/react';
import { StrictMode, type ReactElement } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Leaving } from './Held.tsx';

/*
 * A pinned tree that leaves is held where the window was scrolled as it was last drawn (#1836). The window here behaves as a browser's does once
 * the tree is lifted out of the layout (shell.css, .kb-world[data-kb-exiting]): the document is only as tall as the tree arriving, so the
 * scroll the window reports is cut down to what that tree allows, here nothing, from the commit that marks the exit of the tree it was scrolled
 * in (`a`). A scroll to the top moves it, as the arriving page's own does (Page.tsx).
 */
let drawnAt = 0;
const lifted = () => document.querySelector('[data-testid="a"][data-kb-exiting]');
beforeEach(() => {
  drawnAt = 300;
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => (lifted() ? 0 : drawnAt));
  vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, y: number) => { drawnAt = y; }) as typeof window.scrollTo);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/* The exit is held until the test lets it go, so the leaving tree is still in the page to be read. */
const hold = () => () => {};
const worlds = (at: 'a' | 'b', strict = false): ReactElement => {
  const tree = (
    <AnimatePresence initial={false}>
      {at === 'a'
        ? <Leaving key="a" pin holdUntil={hold} data-testid="a">a</Leaving>
        : <Leaving key="b" pin holdUntil={hold} data-testid="b">b</Leaving>}
    </AnimatePresence>
  );
  return strict ? <StrictMode>{tree}</StrictMode> : tree;
};

for (const strict of [false, true]) {
  test(`a pinned tree that leaves is held at the scroll it was drawn at, not the scroll the window keeps once it is lifted out${strict ? ' (StrictMode)' : ''}`, () => {
    const { rerender, getByTestId } = render(worlds('a', strict));
    act(() => { rerender(worlds('b', strict)); });
    const a = getByTestId('a');
    expect(a).toHaveAttribute('data-kb-exiting');
    expect(a.style.top).toBe('-300px');
  });
}

test('a pinned tree keeps the scroll it read as its exit started through later renders, after the page arriving has scrolled to its top', () => {
  const { rerender, getByTestId } = render(worlds('a'));
  act(() => { rerender(worlds('b')); });
  act(() => { window.scrollTo(0, 0); });
  act(() => { rerender(worlds('b')); });
  expect(getByTestId('a').style.top).toBe('-300px');
});

test('a pinned tree present again is in the layout again, and pinned afresh at its next exit', () => {
  const { rerender, getByTestId } = render(worlds('a'));
  act(() => { rerender(worlds('b')); });
  act(() => { rerender(worlds('a')); });
  const a = getByTestId('a');
  expect(a).not.toHaveAttribute('data-kb-exiting');
  expect(a.style.top).toBe('');
  drawnAt = 120;
  act(() => { rerender(worlds('b')); });
  expect(a.style.top).toBe('-120px');
});

test('the tree that is present is never offset', () => {
  const { rerender, getByTestId } = render(worlds('a'));
  act(() => { rerender(worlds('b')); });
  expect(getByTestId('b').style.top).toBe('');
});
