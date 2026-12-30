/**
 * The cover in a row of its own, for this folder's builder tests. jsdom lays nothing out and has no IntersectionObserver, so the picture is 600 by 300 and there is no cut; `watched` stands an
 * IntersectionObserver in, which a case fires by hand, and `pointers` the PointerEvent jsdom lacks.
 */
import { act, fireEvent, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { vi } from 'vitest';
import type { CardPlay, CoverProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { CoveredCtx } from '../../../../engine/ui/thread/cover.tsx';
import { CutToPiecesCover } from './Cover.tsx';
import type { Kept } from './puzzle.ts';

let plays = 0;
/* In steps, so that what one timer's render arms can run within the same wait. */
export const tick = (ms = 50) => { for (let left = ms; left > 0; left -= 50) act(() => { vi.advanceTimersByTime(Math.min(50, left)); }); };

export interface Over { readonly id?: string; readonly pieces?: number; readonly released?: boolean; readonly moment?: boolean; readonly covered?: boolean; readonly words?: ReactNode }
export function mount(over: Over = {}) {
  const id = over.id ?? `cut-own-${++plays}`;
  const play: CardPlay = { id, card: 'cut-to-pieces', layer: 1, caster: 'c1', message: '', config: { pieces: over.pieces ?? 12 }, playedAt: '2026-12-28T10:00:00.000Z', post: 'p1' };
  const cover = { shut: 1, total: 1, open: vi.fn(), encore: vi.fn() } satisfies RowCover;
  const release = vi.fn<NonNullable<CoverProps['release']>>(async (p) => ({ ok: true as const, value: { play: p, releasedAt: '2026-12-28T10:01:00.000Z' } }));
  const settling = vi.fn<(busy: boolean) => void>();
  const tree = (now: Over) => (
    <div className="kb-act-grid" data-kb-post-row="">
      {now.words ?? <p data-kb-content-area="">The words of the post</p>}
      <div className="kb-row-cover">
        <CoveredCtx.Provider value={now.covered === true}>
          <CutToPiecesCover plays={[play]} cover={cover} post="p1" released={new Set(now.released ? [id] : [])} release={release} settling={settling} {...(now.moment ? { moment: true } : {})} />
        </CoveredCtx.Provider>
      </div>
    </div>
  );
  /* The tree stands in a holder of its own, so a case can change what it is given: the test world's providers stay around it. */
  let change = (_: Over) => {};
  function Holder() { const [now, set] = useState(over); change = set; return tree(now); }
  const view = renderInWorld(<Holder />);
  tick();
  const host = view.container.querySelector<HTMLElement>('.kb-row-cover')!;
  const row = view.container.querySelector<HTMLElement>('[data-kb-post-row]')!;
  const app = () => within(host).getByRole('application');
  return {
    ...view, id, cover, release, settling, host, row, app,
    rerenderWith: (more: Over) => { act(() => { change({ ...over, ...more }); }); },
    said: () => within(host).getByRole('status').textContent ?? '',
    tap: (key: string) => { act(() => { fireEvent.keyDown(app(), { key }); }); tick(); },
    pieces: () => [...host.querySelectorAll<HTMLElement>('[data-dw-piece]')],
    piece: (n: number) => host.querySelector<HTMLElement>(`[data-dw-piece="${n}"]`)!,
    phase: () => host.querySelector<HTMLElement>('.dw-cut')!.getAttribute('data-phase'),
    stored: () => JSON.parse(localStorage.getItem(`kb-reader:${id}`) ?? 'null') as Kept | null,
  };
}

/** Every IntersectionObserver made, fired by hand: `seen` reaches those that ask what shows, `near` the one that asks what is within a screen. */
export function watched() {
  const all: { cb: IntersectionObserverCallback; margin: string | undefined; live: boolean }[] = [];
  vi.stubGlobal('IntersectionObserver', class {
    private readonly own;
    constructor(cb: IntersectionObserverCallback, how?: IntersectionObserverInit) { this.own = { cb, margin: how?.rootMargin, live: true }; all.push(this.own); }
    observe() {}
    unobserve() {}
    disconnect() { this.own.live = false; }
  });
  const fire = (margin: boolean, entry: Record<string, unknown>) => {
    act(() => { for (const o of all) if (o.live && Boolean(o.margin) === margin) o.cb([entry as unknown as IntersectionObserverEntry], {} as IntersectionObserver); });
  };
  const near = (is: boolean) => { fire(true, { isIntersecting: is, intersectionRatio: is ? 1 : 0 }); tick(); };
  return {
    /* What shows is near too, and its picture has the time to be made. */
    seen: (ratio: number, shows = ratio * 300, window = 800) => { if (ratio > 0) { near(true); tick(150); } fire(false, { isIntersecting: ratio > 0, intersectionRatio: ratio, intersectionRect: { height: shows }, rootBounds: { height: window } }); tick(); },
    near,
  };
}

class StandInPointer extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType = 'mouse';
  readonly isPrimary = true;
  constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; }
}
export function pointers() {
  vi.stubGlobal('PointerEvent', StandInPointer);
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto['setPointerCapture'] ??= () => {};
}
export function report(el: Element, type: string, x = 0, y = 0, pointerId = 1) {
  act(() => { fireEvent(el, new StandInPointer(type, { clientX: 300 + x, clientY: 150 + y, pointerId, button: 0, bubbles: true, cancelable: true })); });
}
