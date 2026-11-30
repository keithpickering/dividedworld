/**
 * The press gate (press-gate.ts) against a stub cover, in jsdom, which has no layout: the points are whatever the test dispatches. A press is a `pointerdown`, then (as a browser does)
 * `mousedown`, `pointerup`, `mouseup` and `click`; jsdom's `click()` helpers do not carry coordinates, so every event is built by hand.
 */
import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createCovers, pressCovered, type Covers } from './obscure.ts';
import { usePressGate } from './press-gate.ts';
import type { Obscured } from './types.ts';

const COVERED = { x: 10, y: 10 };
const OPEN = { x: 90, y: 90 };

function Box({ covers, onClick }: { readonly covers: Covers; readonly onClick: () => void }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  usePressGate(box, covers);
  return (
    <div data-testid="outer">
      <div data-kb-words-box ref={setBox} data-testid="box">
        <a href="#nowhere" data-testid="link" onClick={onClick}>link</a>
        <span data-kb-over-ink=""><button data-testid="lifted" onClick={onClick}>lifted</button></span>
      </div>
    </div>
  );
}

/** A cover at the top-left corner (x and y under 50). */
function corner(seen: number[] = []): Obscured {
  return { at: (x, y, press) => { seen.push(press ?? -1); return x < 50 && y < 50; }, version: 0 };
}

/** One whole press at a point, as a mouse makes it. Returns the events, whose `defaultPrevented` the test reads. */
function press(target: Element, at: { x: number; y: number }) {
  const init = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y };
  const down = new MouseEvent('pointerdown', init);
  const mousedown = new MouseEvent('mousedown', { ...init, detail: 1 });
  const up = new MouseEvent('pointerup', init);
  const mouseup = new MouseEvent('mouseup', { ...init, detail: 1 });
  const click = new MouseEvent('click', { ...init, detail: 1 });
  for (const e of [down, mousedown, up, mouseup, click]) fireEvent(target, e);
  return { down, mousedown, click };
}

afterEach(() => { vi.useRealTimers(); });

describe('usePressGate', () => {
  test('a press at a covered point: its click does nothing, its pointer-down still reaches an ancestor', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    const heard: Event[] = [];
    getByTestId('outer').addEventListener('pointerdown', (e) => heard.push(e));
    const { down, mousedown, click } = press(getByTestId('link'), COVERED);
    expect(heard).toEqual([down]);
    expect(down.defaultPrevented).toBe(false);
    expect(pressCovered(down)).toBe(true);
    expect(pressCovered(mousedown)).toBe(true);
    expect(pressCovered(click)).toBe(true);
    expect(mousedown.defaultPrevented).toBe(true);
    expect(click.defaultPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('a covered press also swallows auxclick and selectstart', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onAux = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={() => {}} />);
    getByTestId('link').addEventListener('auxclick', onAux);
    fireEvent(getByTestId('link'), new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    const sel = new Event('selectstart', { bubbles: true, cancelable: true });
    const aux = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    fireEvent(getByTestId('link'), sel);
    fireEvent(getByTestId('link'), aux);
    expect(sel.defaultPrevented).toBe(true);
    expect(aux.defaultPrevented).toBe(true);
    expect(onAux).not.toHaveBeenCalled();
  });

  test('a press at an open point: the click and the onClick run', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    const { down, mousedown, click } = press(getByTestId('link'), OPEN);
    expect(pressCovered(down)).toBe(false);
    expect(mousedown.defaultPrevented).toBe(false);
    expect(click.defaultPrevented).toBe(false); // the link's own default is the browser's; the gate adds none
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a press on an element inside [data-kb-over-ink] at a covered point is never swallowed', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    const { down, click } = press(getByTestId('lifted'), COVERED);
    expect(pressCovered(down)).toBe(false);
    expect(click.defaultPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('at is given the press\'s timeStamp', () => {
    const covers = createCovers();
    const seen: number[] = [];
    covers.set('a', corner(seen));
    const { getByTestId } = render(<Box covers={covers} onClick={() => {}} />);
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
    fireEvent(getByTestId('link'), down);
    expect(seen).toEqual([down.timeStamp]);
  });

  test('a covered press followed by an open press: the second press\'s click runs', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    /* The first press never clicks (the pointer went elsewhere), so its swallowing is still waiting when the next press begins. */
    fireEvent(getByTestId('link'), new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    const second = press(getByTestId('link'), OPEN);
    expect(second.mousedown.defaultPrevented).toBe(false);
    expect(second.click.defaultPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('the swallowing ends after a second', () => {
    vi.useFakeTimers();
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    fireEvent(getByTestId('link'), new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    vi.advanceTimersByTime(1100);
    fireEvent(getByTestId('link'), new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a covered press\'s own click ends its swallowing: a later click runs', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    press(getByTestId('link'), COVERED);
    const later = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    fireEvent(getByTestId('link'), later);
    expect(later.defaultPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a cancelled covered press ends its swallowing', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    fireEvent(getByTestId('link'), new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    fireEvent(getByTestId('link'), new MouseEvent('pointercancel', { bubbles: true }));
    fireEvent(getByTestId('link'), new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a click no pointer made (Enter on a link) is never swallowed, even mid-press', () => {
    const covers = createCovers();
    covers.set('a', corner());
    const onClick = vi.fn();
    const { getByTestId } = render(<Box covers={covers} onClick={onClick} />);
    fireEvent(getByTestId('link'), new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    fireEvent(getByTestId('link'), new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('a cover registered after the words are drawn puts the listener on', () => {
    const covers = createCovers();
    const seen: number[] = [];
    const { getByTestId } = render(<Box covers={covers} onClick={() => {}} />);
    press(getByTestId('link'), COVERED);
    expect(seen).toEqual([]);
    act(() => covers.set('a', corner(seen)));
    press(getByTestId('link'), COVERED);
    expect(seen.length).toBe(1);
  });

  test('with the cover set to null the listener is gone: at is never asked', () => {
    const covers = createCovers();
    const seen: number[] = [];
    covers.set('a', corner(seen));
    const { getByTestId } = render(<Box covers={covers} onClick={() => {}} />);
    covers.set('a', null);
    press(getByTestId('link'), COVERED);
    expect(seen).toEqual([]);
  });
});
