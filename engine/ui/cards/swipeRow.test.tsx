/**
 * The swipe row's finger (`useSwipeTouch`, cards/swipeRow.ts) on its own, as the Hand and the Cards page's phone row both use it: the flick a finger
 * gives is read from where it touched and where it lifted, with or without a move between.
 */
import { cleanup, createEvent, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { useSwipeTouch } from './swipeRow.ts';

afterEach(cleanup);

function Row({ api }: { readonly api: { current: ReturnType<typeof useSwipeTouch> | null } }) {
  const list = useRef<HTMLUListElement>(null);
  const touch = useSwipeTouch(list, () => {});
  api.current = touch;
  return <ul ref={list} data-testid="row" onTouchStart={touch.onTouchStart} onTouchMove={touch.onTouchMove} onTouchEnd={touch.onTouchEnd} />;
}

function setup() {
  const api: { current: ReturnType<typeof useSwipeTouch> | null } = { current: null };
  const row = render(<Row api={api} />).getByTestId('row');
  /* A finger's event at a time (ms) and a place (none, for a touch list with no finger in it), with the row where that leaves it. */
  const touch = (kind: 'touchStart' | 'touchMove' | 'touchEnd', t: number, x: number | null, left: number) => {
    row.scrollLeft = left;
    const point = x === null ? [] : [{ clientX: x, clientY: 400 }];
    const e = createEvent[kind](row, kind === 'touchEnd' ? { touches: [], changedTouches: point } : { touches: point, changedTouches: point });
    Object.defineProperty(e, 'timeStamp', { value: t });
    fireEvent(row, e);
  };
  return { api, touch };
}

describe('the flick a finger gives', () => {
  test('a quick touch and lift with no move between them is a flick the way the finger went', () => {
    const { api, touch } = setup();
    touch('touchStart', 1000, 300, 0);
    touch('touchEnd', 1010, 270, 20);
    expect(api.current!.flick.current).toBe(1);
  });

  test('a touch the browser gave no place for has no start to measure from, so its lift alone is no flick', () => {
    const { api, touch } = setup();
    touch('touchStart', 1000, null, 100);
    touch('touchEnd', 1010, 270, 80);
    expect(api.current!.flick.current).toBe(0);
  });
});
