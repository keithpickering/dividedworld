/**
 * The head's reach (#1497): the room a wide window leaves at the column's left, measured where the column stands and written on the column. jsdom lays nothing out, so
 * the boxes are given.
 */
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { headReach, useHeadReach } from './headReach.ts';

const at = (el: Element, left: number, width = 100) => vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left, right: left + width, width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) } as DOMRect);

function Column() {
  const ref = useRef<HTMLElement>(null);
  useHeadReach(ref);
  return <div data-testid="page"><main ref={ref} data-testid="column" /></div>;
}

afterEach(() => { vi.restoreAllMocks(); });

describe('headReach', () => {
  test('is how far the column stands from its parent\'s left edge', () => {
    const page = document.createElement('div');
    const column = document.createElement('main');
    page.append(column);
    at(page, 0, 1920);
    at(column, 240, 1440);
    expect(headReach(column)).toBe(240);
  });

  test('is in the column\'s own pixels: a zoomed column\'s edge is divided by its zoom', () => {
    const page = document.createElement('div');
    const column = document.createElement('main');
    column.style.zoom = '0.5';
    page.append(column);
    document.body.append(page);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ zoom: '0.5' } as CSSStyleDeclaration);
    at(page, 0, 1920);
    at(column, 100, 1000);
    expect(headReach(column)).toBe(200);
    page.remove();
  });

  test('is nothing where the column starts at its parent\'s edge, and never less', () => {
    const page = document.createElement('div');
    const column = document.createElement('main');
    page.append(column);
    at(page, 0, 1300);
    at(column, 0, 1300);
    expect(headReach(column)).toBe(0);
    at(column, -4, 1300);
    expect(headReach(column)).toBe(0);
  });
});

describe('useHeadReach', () => {
  test('writes the reach on the column as it mounts, again when the window resizes, and clears it when the column goes', () => {
    const left = { v: 240 };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const l = this.tagName === 'MAIN' ? left.v : 0;
      return { left: l, right: l + 100, width: 100, top: 0, bottom: 0, height: 0, x: l, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const { getByTestId, unmount } = render(<Column />);
    const column = getByTestId('column');
    expect(column.style.getPropertyValue('--kb-head-reach')).toBe('240px');
    left.v = 560;
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(column.style.getPropertyValue('--kb-head-reach')).toBe('560px');
    unmount();
    expect(column.style.getPropertyValue('--kb-head-reach')).toBe('');
  });
});
