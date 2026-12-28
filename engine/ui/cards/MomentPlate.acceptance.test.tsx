/**
 * Acceptance (docs/plans/2026-12-19-moment-plate-plan.md, Task 2): the plate and what it renders. The plate is drawn alone, with only its props: the root, its label, time, status,
 * Reset, back button and note, what it says out loud when a moment is reset, the ink it carries, and the page scroll it keeps when it comes and goes. jsdom has no layout, so the
 * test gives `offsetHeight` to `HTMLElement.prototype` and spies on `window.scrollBy`.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MomentPlate } from './MomentPlate.tsx';
import { when } from '../thread/lines.tsx';

const AT = '2026-11-02T15:04:00.000Z';
const NBSP = '\u00a0';
const root = (container: HTMLElement) => container.querySelector<HTMLElement>('div.kb-moment-plate')!;
const said = (container: HTMLElement) => container.querySelector<HTMLElement>('[role="status"].kb-visually-hidden')!;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('what the plate renders', () => {
  test('Root: one div.kb-moment-plate, a group named by the label alone, or by the label and the time', () => {
    const a = render(<MomentPlate label="As it landed" />);
    expect(a.container.querySelectorAll('div.kb-moment-plate')).toHaveLength(1);
    expect(root(a.container).getAttribute('role')).toBe('group');
    expect(root(a.container).getAttribute('aria-label')).toBe('As it landed');
    expect(screen.getByRole('group', { name: 'As it landed' })).toBe(root(a.container));
    a.unmount();
    const b = render(<MomentPlate label="As it was spun" at={AT} />);
    expect(root(b.container).getAttribute('aria-label')).toBe(`As it was spun, ${when(AT)}`);
  });

  test('Label: the text label, in an element with class kb-moment-plate-label', () => {
    const { container } = render(<MomentPlate label="The present" />);
    const label = container.querySelector('.kb-moment-plate-label')!;
    expect(label.textContent).toBe('The present');
  });

  test('Time: with at, a time element with dateTime and the text when(at); without, none', () => {
    const a = render(<MomentPlate label="As it landed" at={AT} />);
    const time = a.container.querySelector('time')!;
    expect(time.getAttribute('datetime')).toBe(AT);
    expect(time.textContent).toBe(when(AT));
    a.unmount();
    const b = render(<MomentPlate label="As it landed" />);
    expect(b.container.querySelector('time')).toBeNull();
  });

  test('Status: with a non-null status, that text; else nothing', () => {
    const a = render(<MomentPlate label="As it landed" status="Loading the moment…" />);
    expect(screen.getByText('Loading the moment…')).toBeTruthy();
    a.unmount();
    const b = render(<MomentPlate label="As it landed" status={null} />);
    expect(root(b.container).textContent).toBe('As it landed');
    b.unmount();
    const c = render(<MomentPlate label="As it landed" />);
    expect(root(c.container).textContent).toBe('As it landed');
  });

  test('Reset: with reset, a button named Reset; a press focuses the button, then calls reset once', () => {
    let focusedWhenCalled: Element | null = null;
    const reset = vi.fn(() => { focusedWhenCalled = document.activeElement; });
    render(<MomentPlate label="As it landed" reset={reset} />);
    const button = screen.getByRole('button', { name: 'Reset' });
    /* fireEvent does not move focus by itself: the plate must. */
    fireEvent.click(button);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(focusedWhenCalled).toBe(button);
    expect(document.activeElement).toBe(button);
  });

  test('Back: with back, a button named backLabel; a press calls back once with that button', () => {
    const back = vi.fn();
    render(<MomentPlate label="As it landed" back={back} />);
    const button = screen.getByRole('button', { name: 'Back to now' });
    fireEvent.click(button);
    expect(back).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledWith(button);
  });

  test('Back: a given backLabel names the button, and "Back to now" is then not there', () => {
    render(<MomentPlate label="The present" back={() => undefined} backLabel="Back to the rewind" />);
    expect(screen.getByRole('button', { name: 'Back to the rewind' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back to now' })).toBeNull();
  });

  test('Note: with note, a p whose text is exactly "Nothing you do here is saved."; else none', () => {
    const a = render(<MomentPlate label="As it landed" note />);
    const p = [...a.container.querySelectorAll('p')].filter((e) => e.textContent === 'Nothing you do here is saved.');
    expect(p).toHaveLength(1);
    a.unmount();
    const b = render(<MomentPlate label="As it landed" />);
    expect(b.container.querySelector('p')).toBeNull();
    expect(root(b.container).textContent).not.toContain('Nothing you do here is saved.');
    b.unmount();
    const c = render(<MomentPlate label="As it landed" note={false} />);
    expect(c.container.querySelector('p')).toBeNull();
  });

  test('Said: one status element, kb-visually-hidden, empty at run 0', () => {
    const { container } = render(<MomentPlate label="As it landed" />);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(said(container).textContent).toBe('');
    expect(said(container).classList.contains('kb-visually-hidden')).toBe(true);
  });

  test.each([1, 3, 5])('Said: "As it landed again." at the odd run %i', (run) => {
    const { container } = render(<MomentPlate label="As it landed" run={run} />);
    expect(said(container).textContent).toBe('As it landed again.');
  });

  test.each([2, 4, 6])('Said: "As it landed again." and one no-break space at the even run %i above 0', (run) => {
    const { container } = render(<MomentPlate label="As it landed" run={run} />);
    expect(said(container).textContent).toBe(`As it landed again.${NBSP}`);
  });

  test('Ink: with ink, the root\'s inline --kb-moment-ink is ink', () => {
    const { container } = render(<MomentPlate label="As it landed" ink="rgb(12, 34, 56)" />);
    expect(root(container).style.getPropertyValue('--kb-moment-ink')).toBe('rgb(12, 34, 56)');
  });

  test('Ink: with no ink, the root sets no --kb-moment-ink inline', () => {
    const { container } = render(<MomentPlate label="As it landed" />);
    expect(root(container).style.getPropertyValue('--kb-moment-ink')).toBe('');
  });

  test('Order: in the document, label, time, status, Reset, back, note', () => {
    const { container } = render(<MomentPlate label="As it landed" at={AT} status="Loading the moment…" reset={() => undefined} back={() => undefined} note />);
    const parts = [
      container.querySelector('.kb-moment-plate-label')!,
      container.querySelector('time')!,
      screen.getByText('Loading the moment…'),
      screen.getByRole('button', { name: 'Reset' }),
      screen.getByRole('button', { name: 'Back to now' }),
      screen.getByText('Nothing you do here is saved.'),
    ];
    parts.slice(1).forEach((el, i) => {
      expect(parts[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING, `part ${i + 1} follows part ${i}`).toBeTruthy();
    });
  });
});

describe('what the plate leaves out', () => {
  test('With no reset there is no button named Reset; with no back, no second button', () => {
    const a = render(<MomentPlate label="As it landed" back={() => undefined} />);
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    a.unmount();
    const b = render(<MomentPlate label="As it landed" reset={() => undefined} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Reset' })).toBeTruthy();
    b.unmount();
    render(<MomentPlate label="As it landed" />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('the scroll the plate keeps', () => {
  let height = 48;
  let scrollBy: ReturnType<typeof vi.spyOn>;
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

  beforeEach(() => {
    height = 48;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => height });
    scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
  });
  afterEach(() => {
    if (original) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original);
    else delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
  });

  test('keep, at mount, with a height h above 0: scrollBy once with { top: h, behavior: "instant" }', () => {
    render(<MomentPlate label="As it landed" keep />);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith({ top: 48, behavior: 'instant' });
  });

  test('keep, at unmount: once with { top: -h, behavior: "instant" }, h the last height it scrolled for', () => {
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    scrollBy.mockClear();
    height = 80;
    unmount();
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith({ top: -48, behavior: 'instant' });
  });

  test('with keep false, scrollBy is never called, at mount or at unmount', () => {
    const { unmount } = render(<MomentPlate label="As it landed" keep={false} />);
    unmount();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  test('with keep left out, scrollBy is never called', () => {
    const { unmount } = render(<MomentPlate label="As it landed" />);
    unmount();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  test('with a height of 0, scrollBy is never called, at mount or at unmount', () => {
    height = 0;
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    unmount();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  test('rerendering with a new run or status does not call scrollBy', () => {
    const { rerender } = render(<MomentPlate label="As it landed" keep />);
    scrollBy.mockClear();
    act(() => { rerender(<MomentPlate label="As it landed" keep run={1} />); });
    act(() => { rerender(<MomentPlate label="As it landed" keep run={2} status="Loading the moment…" />); });
    act(() => { rerender(<MomentPlate label="As it landed" keep run={2} status="The moment did not load." />); });
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
