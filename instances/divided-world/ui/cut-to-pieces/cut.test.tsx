/** The builder's tests of the cut's stages (cut.ts); its start conditions are Cover.test.tsx's, on the cover. */
import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useCut, type Cut } from './cut.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function Stages({ said, ...how }: Omit<Cut, 'board'> & { said: (p: string) => void }) {
  const board = useRef<HTMLDivElement>(null);
  said(useCut({ board, ...how }));
  return <div ref={board} />;
}
const stand = () => vi.stubGlobal('IntersectionObserver', class {
  constructor(private readonly cb: (e: unknown[]) => void) {}
  observe() { this.cb([{ isIntersecting: true, intersectionRatio: 1, intersectionRect: { height: 300 }, rootBounds: { height: 800 } }]); }
  disconnect() {}
});

describe('the cut\'s stages', () => {
  test('with no cut to play it is the heap at once', () => {
    const said = vi.fn();
    render(<Stages cuts={false} covered={false} asked={false} ready made onStart={() => {}} said={said} />);
    expect(said).toHaveBeenLastCalledWith('heap');
  });

  test('it starts only once the puzzle is dealt, and slices only once the picture is made', () => {
    stand();
    const said = vi.fn();
    const onStart = vi.fn();
    const how = { cuts: true, covered: false, asked: false, onStart, said };
    const view = render(<Stages {...how} ready={false} made={false} />);
    expect(onStart).not.toHaveBeenCalled();
    view.rerender(<Stages {...how} ready made={false} />);
    expect(onStart).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(said).toHaveBeenLastCalledWith('glimpse');
    view.rerender(<Stages {...how} ready made />);
    expect(said).toHaveBeenLastCalledWith('slice');
    act(() => { vi.advanceTimersByTime(800); });
    expect(said).toHaveBeenLastCalledWith('burst');
    act(() => { vi.advanceTimersByTime(800); });
    expect(said).toHaveBeenLastCalledWith('heap');
  });
});
