/**
 * Where the cue stands against its mark (`PlacedCue`, Cue.tsx): left of the mark when it fits, clear of the date and of the marks before it, else above the
 * mark with its tail on it. jsdom lays nothing out, so each box's rectangle is given by the test (`data-rect`), and the cue's width by `data-width`.
 */
import { act, render } from '@testing-library/react';
import { createRef, type RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PlacedCue } from './Cue.tsx';

type R = readonly [left: number, right: number];
const rect = ([left, right]: R) => ({ left, right, top: 0, bottom: 20, width: right - left, height: 20, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

let observers: Array<{ watched: Element[]; disconnected: boolean; fit: () => void }> = [];
beforeEach(() => {
  observers = [];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const r = this.dataset.rect;
    return rect(r ? (JSON.parse(r) as R) : [0, 0]);
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return Number(this.dataset.width ?? 0); } });
  vi.stubGlobal('ResizeObserver', class {
    readonly o = { watched: [] as Element[], disconnected: false, fit: () => {} };
    constructor(fit: () => void) { this.o.fit = fit; observers.push(this.o); }
    observe(el: Element) { this.o.watched.push(el); }
    unobserve() {}
    disconnect() { this.o.disconnected = true; }
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (HTMLElement.prototype as { offsetWidth?: unknown }).offsetWidth; });

interface Layout { readonly post: R; readonly date: R; readonly before?: R; readonly mark: R; readonly strip: R; readonly width: number }
/** A post's date row as the thread draws it, around the cue under test. */
function row(l: Layout, mark: RefObject<HTMLElement | null>) {
  return (
    <article data-rect={JSON.stringify(l.post)}>
      <header className="kb-act-meta">
        <time data-rect={JSON.stringify(l.date)} />
        <span className="kb-marks-anchor">
          <span className="kb-marks" data-rect={JSON.stringify(l.strip)}>
            {l.before && <button type="button" className="kb-mark" data-rect={JSON.stringify(l.before)} />}
            <button type="button" className="kb-mark" ref={mark as RefObject<HTMLButtonElement>} data-rect={JSON.stringify(l.mark)} />
            <PlacedCue id="w" words="Words" gesture="tap" onClose={() => {}} mark={mark} />
          </span>
        </span>
      </header>
    </article>
  );
}
/** The cue's width is read from its own box: set it once the cue is in the DOM, then let the layout effect measure again through the resize observer. */
function draw(l: Layout) {
  const mark = createRef<HTMLElement>();
  const view = render(row(l, mark));
  const cue = () => view.container.querySelector<HTMLElement>('.kb-cue')!;
  cue().dataset.width = String(l.width);
  act(() => { observers[0]?.fit(); });
  return { view, cue, mark };
}
const base: Layout = { post: [0, 800], date: [10, 150], mark: [600, 624], strip: [560, 700], width: 200 };

describe('the cue\'s place', () => {
  test('with room it stands left of the mark, its right edge a gap off the mark and the strip\'s right edge as the origin of the offset', () => {
    const { cue } = draw(base);
    expect(cue().dataset.kbSide).toBe('left');
    /* end 700 - mark.left 600 + GAP 8 */
    expect(cue().style.getPropertyValue('--kb-cue-x')).toBe('108px');
    expect(cue().style.getPropertyValue('--kb-cue-tail')).toBe('');
  });

  test('with no room before the date it stands above the mark, centered and kept inside the window, its tail on the mark', () => {
    vi.stubGlobal('innerWidth', 800);
    const { cue } = draw({ ...base, date: [10, 500], mark: [560, 584], strip: [540, 700] });
    expect(cue().dataset.kbSide).toBe('above');
    /* centre 572; edge = clamp(572 - 100, 8, 800 - 8 - 200) = 472; x = 700 - (472 + 200) = 28; tail = 572 - 472 = 100 */
    expect(cue().style.getPropertyValue('--kb-cue-x')).toBe('28px');
    expect(cue().style.getPropertyValue('--kb-cue-tail')).toBe('100px');
  });

  test('above, a mark at the window\'s edge keeps the cue inside it and the tail inside the cue', () => {
    vi.stubGlobal('innerWidth', 400);
    const { cue } = draw({ post: [0, 400], date: [10, 300], mark: [372, 396], strip: [352, 396], width: 200 });
    expect(cue().dataset.kbSide).toBe('above');
    /* edge = min(max(384 - 100, 8), 400 - 8 - 200 = 192) = 192; x = 396 - 392 = 4; tail = clamp(384 - 192 = 192, 14, 186) = 186 */
    expect(cue().style.getPropertyValue('--kb-cue-x')).toBe('4px');
    expect(cue().style.getPropertyValue('--kb-cue-tail')).toBe('186px');
  });

  test('it does not stand over an earlier mark of the strip: it goes above where the marks before it leave no room', () => {
    /* date ends 150 so the left floor alone would allow 600 - 8 - 200 = 392; the mark before ends at 480, so the floor is 488 and 392 < 488. */
    const { cue } = draw({ ...base, before: [440, 480] });
    expect(cue().dataset.kbSide).toBe('above');
  });

  test('it stands left when it clears the earlier mark', () => {
    const { cue } = draw({ ...base, before: [300, 340] });
    expect(cue().dataset.kbSide).toBe('left');
  });

  test('nothing is laid out (a cue with no width): the place stands as it was', () => {
    const { cue } = draw({ ...base, width: 0 });
    expect(cue().dataset.kbSide).toBe('left');
    expect(cue().style.getPropertyValue('--kb-cue-x')).toBe('8px');
  });
});

describe('what it listens to', () => {
  test('a window resize measures again and can flip the side', () => {
    const { cue, mark } = draw(base);
    expect(cue().dataset.kbSide).toBe('left');
    /* The date grows over the cue's place. */
    mark.current!.closest('header')!.querySelector<HTMLElement>('time')!.dataset.rect = JSON.stringify([10, 500]);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(cue().dataset.kbSide).toBe('above');
  });

  test('the resize observer watches the cue, the strip and the row, and lets go on unmount, with the window listener', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { view } = draw(base);
    expect(observers).toHaveLength(1);
    const names = observers[0]!.watched.map((e) => e.className || e.tagName.toLowerCase());
    expect(names).toEqual(['kb-cue', 'kb-marks', 'kb-act-meta']);
    view.unmount();
    expect(observers[0]!.disconnected).toBe(true);
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
  });
});
