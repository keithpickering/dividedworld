import { act, cleanup, render } from '@testing-library/react';
import { AnimatePresence } from 'motion/react';
import { forwardRef, StrictMode, type ReactElement } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Leaving } from './Held.tsx';
import { feelTokens, screen as screenMotion, type ActiveFeel } from './motion.ts';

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

/*
 * The cut-off mark (cutoff.ts; docs/plans/2026-12-17-glass-stand-in-design.md, section 1.4): a tree with motion props wears it from Motion's start
 * to its complete. The tag is a fake that keeps the props Motion would be given, so the callbacks are driven by hand, not by timers.
 */
let seen: Record<string, unknown> = {};
const Probe = forwardRef<HTMLDivElement, Record<string, unknown>>(function Probe(props, ref) {
  seen = props;
  return <div ref={ref} data-testid="probe" />;
});
const smooth: ActiveFeel = { name: 'smooth', ...feelTokens('smooth') };
const start = () => act(() => { (seen.onAnimationStart as ((d: unknown) => void) | undefined)?.('enter'); });
const complete = () => act(() => { (seen.onAnimationComplete as ((d: unknown) => void) | undefined)?.('center'); });
const worn = (el: HTMLElement) => el.hasAttribute('data-kb-cut-off');

for (const strict of [false, true]) {
  const wrap = (node: ReactElement) => (strict ? <StrictMode>{node}</StrictMode> : node);
  const sfx = strict ? ' (StrictMode)' : '';
  test(`a Leaving with the screen's motion wears the cut-off mark from Motion's start to its complete${sfx}`, () => {
    const { getByTestId } = render(wrap(<Leaving tag={Probe} {...screenMotion(smooth)}>x</Leaving>));
    const el = getByTestId('probe');
    expect(worn(el)).toBe(false);
    start();
    expect(worn(el)).toBe(true);
    complete();
    expect(worn(el)).toBe(false);
  });

  test(`a Leaving unmounted while it holds lets go${sfx}`, () => {
    const { getByTestId, unmount } = render(wrap(<Leaving tag={Probe} {...screenMotion(smooth)}>x</Leaving>));
    const el = getByTestId('probe');
    start();
    expect(worn(el)).toBe(true);
    unmount();
    expect(worn(el)).toBe(false);
  });
}

test('a second start before a complete holds once: the one complete lets go', () => {
  const { getByTestId } = render(<Leaving tag={Probe} {...screenMotion(smooth)}>x</Leaving>);
  const el = getByTestId('probe');
  start();
  start();
  complete();
  expect(worn(el)).toBe(false);
  complete();
  expect(worn(el)).toBe(false);
});

test('a Leaving with no motion props (Off) never wears the mark, even if the callbacks fire', () => {
  const { getByTestId } = render(<Leaving tag={Probe} {...screenMotion(null)}>x</Leaving>);
  const el = getByTestId('probe');
  if (typeof seen.onAnimationStart === 'function') start();
  expect(worn(el)).toBe(false);
});

test('a Leaving with no motion props whose caller passes its own callbacks calls them and never wears the mark', () => {
  const a = vi.fn();
  const b = vi.fn();
  const { getByTestId } = render(<Leaving tag={Probe} onAnimationStart={a} onAnimationComplete={b}>x</Leaving>);
  const el = getByTestId('probe');
  start();
  expect(a).toHaveBeenCalledWith('enter');
  expect(worn(el)).toBe(false);
  complete();
  expect(b).toHaveBeenCalledWith('center');
  expect(worn(el)).toBe(false);
});

test('a Leaving whose element is not there holds nothing and does not throw', () => {
  const NoRef = (props: Record<string, unknown>) => { seen = props; return <div data-testid="probe" />; };
  const { getByTestId } = render(<Leaving tag={NoRef} {...screenMotion(smooth)}>x</Leaving>);
  expect(start).not.toThrow();
  expect(worn(getByTestId('probe'))).toBe(false);
});

test('the caller\'s own onAnimationStart and onAnimationComplete are still called', () => {
  const a = vi.fn();
  const b = vi.fn();
  render(<Leaving tag={Probe} {...screenMotion(smooth)} onAnimationStart={a} onAnimationComplete={b}>x</Leaving>);
  start();
  complete();
  expect(a).toHaveBeenCalledWith('enter');
  expect(b).toHaveBeenCalledWith('center');
});
