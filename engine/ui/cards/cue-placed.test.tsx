/**
 * Where the cue stands against its mark (`PlacedCue`, Cue.tsx): left of the mark when it fits, clear of the date and of the marks before it, else above the
 * mark with its tail on it. jsdom lays nothing out, so each box's rectangle is given by the test (`data-rect`), and the cue's width by `data-width`.
 */
import { act, render } from '@testing-library/react';
import { createRef, Profiler, type JSX, type RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PlacedCue } from './Cue.tsx';

type R = readonly [left: number, right: number];
const rect = ([left, right]: R) => ({ left, right, top: 0, bottom: 20, width: right - left, height: 20, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

let frames: Array<() => void> = [];
let observers: Array<{ watched: Element[]; disconnected: boolean; fit: () => void }> = [];
beforeEach(() => {
  observers = [];
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const r = this.dataset.rect;
    return rect(r ? (JSON.parse(r) as R) : [0, 0]);
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return Number(this.dataset.width ?? 0); } });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return Number(this.dataset.height ?? 0); } });
  vi.stubGlobal('ResizeObserver', class {
    readonly o = { watched: [] as Element[], disconnected: false, fit: () => {} };
    constructor(fit: () => void) { this.o.fit = fit; observers.push(this.o); }
    observe(el: Element) { this.o.watched.push(el); }
    unobserve() {}
    disconnect() { this.o.disconnected = true; }
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (HTMLElement.prototype as { offsetWidth?: unknown }).offsetWidth; delete (HTMLElement.prototype as { offsetHeight?: unknown }).offsetHeight; delete (document as { elementFromPoint?: unknown }).elementFromPoint; });

/** The next animation frames run. */
const flush = () => act(() => { for (const f of frames.splice(0)) f(); });

interface Layout { readonly row?: boolean; readonly post: R; readonly date: R; readonly before?: R; readonly mark: R; readonly strip: R; readonly width: number }
/** A post's date row as the thread draws it, around the cue under test. */
function row(l: Layout, mark: RefObject<HTMLElement | null>) {
  return (
    <article data-rect={JSON.stringify(l.post)} {...(l.row ? { 'data-kb-post-row': '' } : {})}>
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
function draw(l: Layout, wrap?: (el: JSX.Element) => JSX.Element) {
  const mark = createRef<HTMLElement>();
  const view = render(wrap ? wrap(row(l, mark)) : row(l, mark));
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

/**
 * A cover drawn over the post's whole row paints over the mark, and the mark stays under it as the effect draws it. The cue then stands untailed and over the cover
 * (effect-cues design, section 6), found by what is topmost at the mark's center: covered when it is in the post's own row and is neither the mark, nor in the cue,
 * nor an ancestor of the mark. Page chrome (a sticky masthead, a toast) over the mark is never a cover. The cue's box lives in a slot (`data-kb-cue-slot`,
 * display: contents) that moves between the mark's strip and the row, so the cue is one element for its whole life.
 */
describe('a mark under a cover', () => {
  const stub = (top: () => Element | null) => { (document as { elementFromPoint?: unknown }).elementFromPoint = vi.fn(top); };
  const covered = { ...base, row: true };
  const inRow = (cue: HTMLElement) => cue.closest('[data-kb-cue-slot]')!.parentElement!;

  test('the topmost thing at the mark\'s center is another thing in the row: the cue says it is over, and the attribute is not the engine\'s covered-words one', () => {
    const cover = document.createElement('div');
    stub(() => cover);
    const mark = createRef<HTMLElement>();
    const view = render(row(covered, mark));
    view.container.querySelector('[data-kb-post-row]')!.append(cover);
    const cue = view.container.querySelector<HTMLElement>('.kb-cue')!;
    cue.dataset.width = '200';
    act(() => { observers[0]?.fit(); });
    expect(cue.dataset.kbOver).toBe('');
    expect(cue.matches('[data-kb-covered]')).toBe(false);
    expect(cue.dataset.kbSide).toBe('left');
    expect(cue.querySelector('.kb-cue-tail')).toBeNull();
  });

  test('the mark itself, a thing inside it, the cue and an ancestor of the mark (the row, the header) are not covers', () => {
    let at: (m: HTMLElement) => Element | null = (m) => m;
    const mark = createRef<HTMLElement>();
    stub(() => at(mark.current!));
    const view = render(row(covered, mark));
    const cue = () => view.container.querySelector<HTMLElement>('.kb-cue')!;
    const icon = document.createElement('i');
    mark.current!.append(icon);
    for (const pick of [(m: HTMLElement) => m, () => icon, () => cue().querySelector('.kb-cue-close'), (m: HTMLElement) => m.closest('header'), (m: HTMLElement) => m.closest('[data-kb-post-row]')]) {
      at = pick;
      cue().dataset.width = String(base.width);
      act(() => { window.dispatchEvent(new Event('resize')); });
      expect(cue().dataset.kbOver).toBeUndefined();
    }
  });

  test('page chrome over the mark (outside the post\'s row) is never a cover', () => {
    const masthead = document.createElement('div');
    document.body.append(masthead);
    stub(() => masthead);
    const { cue } = draw(covered);
    expect(cue().dataset.kbOver).toBeUndefined();
    masthead.remove();
  });

  test('a mark with no row around it (a fold bar\'s) is never covered, whatever is over it', () => {
    stub(() => document.createElement('div'));
    expect(draw(base).cue().dataset.kbOver).toBeUndefined();
  });

  test('no element at that point (the mark is off the window) or no elementFromPoint at all is not covered', () => {
    stub(() => null);
    expect(draw(covered).cue().dataset.kbOver).toBeUndefined();
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    expect(draw(covered).cue().dataset.kbOver).toBeUndefined();
  });

  /** A row whose cover is drawn: a child of the row, topmost at the mark. */
  function coveredRow(l: Layout = covered) {
    const cover = document.createElement('div');
    cover.style.zIndex = '112';
    stub(() => cover);
    const mark = createRef<HTMLElement>();
    const view = render(row(l, mark));
    const host = view.container.querySelector<HTMLElement>('[data-kb-post-row]')!;
    host.append(cover);
    const cue = () => view.container.querySelector<HTMLElement>('.kb-cue')!;
    cue().dataset.width = '200';
    cue().dataset.height = '30';
    act(() => { observers.at(-1)!.fit(); });
    return { view, host, cover, cue, mark };
  }

  test('the covered cue is the same element, in a slot right after the row\'s header, left of the mark and centered on it, over the cover, with no tail', () => {
    const w = draw(covered);
    const before = w.cue();
    const cover = document.createElement('div');
    cover.style.zIndex = '112';
    stub(() => cover);
    w.view.container.querySelector('[data-kb-post-row]')!.append(cover);
    before.dataset.height = '30';
    act(() => { window.dispatchEvent(new Event('resize')); });
    const cue = w.cue();
    expect(cue, 'no remount: the entrance does not replay and focus is kept').toBe(before);
    const header = w.view.container.querySelector('header')!;
    expect(header.nextElementSibling).toBe(cue.closest('[data-kb-cue-slot]'));
    expect(inRow(cue)).toBe(w.view.container.querySelector('[data-kb-post-row]'));
    /* mark.left 600 - GAP 8 - width 200 = 392 from the row's left (0); the mark is 20 tall from 0, the cue 30: top = 10 - 15 */
    expect(cue.style.getPropertyValue('--kb-cue-left')).toBe('392px');
    expect(cue.style.getPropertyValue('--kb-cue-top')).toBe('-5px');
    expect(cue.style.getPropertyValue('--kb-cue-z')).toBe('113');
  });

  test('above the mark, the covered cue keeps its place over the mark and the window', () => {
    vi.stubGlobal('innerWidth', 800);
    const { cue } = coveredRow({ ...covered, date: [10, 500], mark: [560, 584], strip: [540, 700] });
    expect(cue().dataset.kbSide).toBe('above');
    /* edge 472; the cue's bottom is 10 above the mark's top (0): top = 0 - 10 - 30 */
    expect(cue().style.getPropertyValue('--kb-cue-left')).toBe('472px');
    expect(cue().style.getPropertyValue('--kb-cue-top')).toBe('-40px');
  });

  test('over() is one over the topmost child, counts an auto level as zero and a level of 5 as 5, and leaves its own slot out', () => {
    const { host, cue } = coveredRow();
    for (const c of [...host.children]) if ((c as HTMLElement).style.zIndex === '112') (c as HTMLElement).style.zIndex = '';
    const auto = document.createElement('div'); auto.style.zIndex = 'auto';
    const five = document.createElement('div'); five.style.zIndex = '5';
    host.append(auto, five);
    /* the cue's own slot stands in the row at a level of 50: it is not counted */
    host.querySelector<HTMLElement>('[data-kb-cue-slot]')!.style.zIndex = '50';
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(cue().style.getPropertyValue('--kb-cue-z')).toBe('6');
  });

  test('the ✕ describes itself by the words while covered (the mark is inert, so its own description is never read), and not otherwise', () => {
    const plain = draw(covered);
    expect(plain.cue().querySelector('.kb-cue-close')).not.toHaveAttribute('aria-describedby');
    plain.view.unmount();
    const { cue } = coveredRow();
    expect(cue().querySelector('.kb-cue-close')).toHaveAccessibleDescription('Words');
  });

  test('going over the cover keeps focus on the ✕ that had it', () => {
    const w = draw(covered);
    const close = w.cue().querySelector<HTMLElement>('.kb-cue-close')!;
    close.focus();
    expect(document.activeElement).toBe(close);
    const cover = document.createElement('div');
    stub(() => cover);
    w.view.container.querySelector('[data-kb-post-row]')!.append(cover);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(w.cue().dataset.kbOver).toBe('');
    expect(document.activeElement).toBe(close);
  });

  test('a resize measures again: covered when a cover comes over the mark, back in the strip when it goes', () => {
    const cover = document.createElement('div');
    let top: Element | null = null;
    const mark = createRef<HTMLElement>();
    stub(() => top ?? mark.current);
    const view = render(row(covered, mark));
    view.container.querySelector('[data-kb-post-row]')!.append(cover);
    const cue = () => view.container.querySelector<HTMLElement>('.kb-cue')!;
    cue().dataset.width = '200';
    act(() => { observers[0]?.fit(); });
    expect(cue().dataset.kbOver).toBeUndefined();
    expect(cue().closest('[data-kb-cue-slot]')!.parentElement).toBe(mark.current!.parentElement);
    top = cover;
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(cue().dataset.kbOver).toBe('');
    top = null;
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(cue().dataset.kbOver).toBeUndefined();
    expect(cue().closest('[data-kb-cue-slot]')!.parentElement).toBe(mark.current!.parentElement);
    expect(cue().style.getPropertyValue('--kb-cue-left')).toBe('');
  });

  test('a scroll measures again after the frame, and the listener goes with the cue', () => {
    let top: Element | null = null;
    const mark = createRef<HTMLElement>();
    stub(() => top ?? mark.current);
    const view = render(row(covered, mark));
    const cover = document.createElement('div');
    view.container.querySelector('[data-kb-post-row]')!.append(cover);
    const cue = () => view.container.querySelector<HTMLElement>('.kb-cue')!;
    cue().dataset.width = '200';
    act(() => { observers[0]?.fit(); });
    top = cover;
    act(() => { window.dispatchEvent(new Event('scroll')); window.dispatchEvent(new Event('scroll')); });
    expect(cue().dataset.kbOver, 'not before the frame').toBeUndefined();
    expect(frames, 'one frame for two scrolls').toHaveLength(1);
    flush();
    expect(cue().dataset.kbOver).toBe('');
    const remove = vi.spyOn(window, 'removeEventListener');
    view.unmount();
    expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function));
  });

  test('a cover drawn into the row, and a layer\'s style, class or inert changing, measure again with no resize; the watch goes with the cue', async () => {
    let top: Element | null = null;
    const mark = createRef<HTMLElement>();
    stub(() => top ?? mark.current);
    const view = render(row(covered, mark));
    const host = view.container.querySelector<HTMLElement>('[data-kb-post-row]')!;
    const cue = () => view.container.querySelector<HTMLElement>('.kb-cue')!;
    cue().dataset.width = '200';
    act(() => { observers[0]?.fit(); });
    const layer = document.createElement('div');
    top = layer;
    await act(async () => { host.append(layer); await Promise.resolve(); });
    flush();
    expect(cue().dataset.kbOver, 'a child gained').toBe('');
    top = null;
    for (const [attr, value] of [['style', 'z-index: 9'], ['class', 'raised'], ['inert', '']] as const) {
      top = layer;
      layer.removeAttribute(attr);
      await act(async () => { await Promise.resolve(); });
      flush();
      top = null;
      await act(async () => { layer.setAttribute(attr, value); await Promise.resolve(); });
      flush();
      expect(cue().dataset.kbOver, `${attr} changed: the hit is the mark again`).toBeUndefined();
      top = layer;
      await act(async () => { layer.setAttribute(attr, `${value} `); await Promise.resolve(); });
      flush();
      expect(cue().dataset.kbOver, `${attr} changed again`).toBe('');
    }
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    view.unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  test('a repeat measure with the same input draws nothing again', () => {
    let renders = 0;
    const mark = createRef<HTMLElement>();
    const view = render(<Profiler id="p" onRender={() => { renders += 1; }}>{row(covered, mark)}</Profiler>);
    view.container.querySelector<HTMLElement>('.kb-cue')!.dataset.width = '200';
    act(() => { observers[0]?.fit(); });
    /* React may take one more look at a state it has just set before it knows the same value is no change. */
    act(() => { observers[0]?.fit(); });
    const seen = renders;
    act(() => { observers[0]?.fit(); window.dispatchEvent(new Event('resize')); });
    expect(renders).toBe(seen);
  });

  test('the entrance is over once it has played: the cue says so, so a move between strip and row does not play it again', () => {
    const { cue } = draw(covered);
    expect(cue().dataset.kbShown).toBeUndefined();
    act(() => { cue().dispatchEvent(new Event('animationend', { bubbles: false })); });
    expect(cue().dataset.kbShown).toBe('');
  });
});

describe('the cue\'s place in the Tab order', () => {
  test('beside its own mark, not at the end of the strip: with marks A, B and C the order is A, its ✕, B, C, uncovered or over a cover', () => {
    const mark = createRef<HTMLElement>();
    const view = render(
      <article data-rect="[0,800]" data-kb-post-row="">
        <header className="kb-act-meta">
          <time data-rect="[10,150]" />
          <span className="kb-marks-anchor">
            <span className="kb-marks" data-rect="[560,700]">
              <button type="button" className="kb-mark" id="a" ref={mark as RefObject<HTMLButtonElement>} data-rect="[600,624]" />
              <button type="button" className="kb-mark" id="b" data-rect="[630,654]" />
              <button type="button" className="kb-mark" id="c" data-rect="[660,684]" />
              <PlacedCue id="w" words="Words" gesture="tap" onClose={() => {}} mark={mark} />
            </span>
          </span>
        </header>
      </article>,
    );
    const order = () => [...view.container.querySelectorAll('.kb-mark, .kb-cue-close')].map((e) => e.id || e.className);
    expect(order()).toEqual(['a', 'kb-cue-close', 'b', 'c']);
    const cover = document.createElement('div');
    (document as { elementFromPoint?: unknown }).elementFromPoint = vi.fn(() => cover);
    view.container.querySelector('article')!.append(cover);
    view.container.querySelector<HTMLElement>('.kb-cue')!.dataset.width = '200';
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(view.container.querySelector<HTMLElement>('.kb-cue')!.dataset.kbOver).toBe('');
    (document as { elementFromPoint?: unknown }).elementFromPoint = vi.fn(() => mark.current);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(view.container.querySelector<HTMLElement>('.kb-cue')!.dataset.kbOver).toBeUndefined();
    expect(order()).toEqual(['a', 'kb-cue-close', 'b', 'c']);
  });
});
