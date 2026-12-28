/**
 * Cut to Pieces, Task 4: the effect, alone and mounted with its cover for one play. The page lays nothing out, so every face is blank. A piece n belongs at spot n.
 */
import { useEffect, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CardView, EffectProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { CutToPiecesCover } from './Cover.tsx';
import { CutToPiecesEffect } from './Effect.tsx';
import { type Kept } from './puzzle.ts';
import { press, START, type Face, type Key, type Walk } from './words.ts';

const ENDS = 'Ends when you put the last piece in place.';
const BLANK: Face = { reads: [], shows: [], covered: false, panel: false };
const DOM_KEY: Record<Key, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', go: 'Enter', back: 'Escape' };

let plays = 0;
const playOf = (pieces = 12): CardPlay => ({ id: `cut-effect-${++plays}`, card: 'cut-to-pieces', layer: 1, caster: 'c1', message: '', config: { pieces }, playedAt: '2026-12-28T10:00:00.000Z', post: 'p1' });
const row = (shut: number) => ({ shut, total: 1, open: vi.fn(), encore: vi.fn() }) satisfies RowCover;
const props = (play: CardPlay, over: Partial<EffectProps> = {}): EffectProps => ({
  covered: false, post: { id: 'p1' } as never, plays: [play], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
  show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, holdScreen: () => {}, holdLandings: () => {}, ink: {} as EffectProps['ink'], marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
  children: <p>the words</p>, ...over,
});
/* jsdom has no PointerEvent: a MouseEvent carrying the pointer's own fields stands in for it. */
class StandInPointer extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType = 'mouse';
  readonly isPrimary = true;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}
const tick = (ms = 50) => { act(() => { vi.advanceTimersByTime(ms); }); };
type Show = ReturnType<typeof vi.fn<(v: CardView | null) => void>>;
const lastView = (show: Show) => show.mock.calls.at(-1)?.[0];

/** The effect around the post's words and the cover beside them, for one play, as a row draws them. */
function together(play: CardPlay, over: { readonly moment?: boolean; readonly coverFirst?: boolean } = {}) {
  const show: Show = vi.fn<(v: CardView | null) => void>();
  const followed = vi.fn();
  const cover = row(1);
  const effect = (
    <CutToPiecesEffect key="effect" {...props(play, { cover, show, followed, moment: over.moment ? { at: 0 } : null })} />
  );
  const lid: ReactNode = (
    <div key="cover" className="kb-row-cover">
      <CutToPiecesCover plays={[play]} cover={cover} post="p1" released={new Set()} release={async (p) => ({ ok: true, value: { play: p, releasedAt: '2026-12-28T10:01:00.000Z' } })} settling={() => {}} {...(over.moment ? { moment: true } : {})} />
    </div>
  );
  const view = renderInWorld(<div className="kb-act-grid" data-kb-post-row="">{over.coverFirst ? [lid, effect] : [effect, lid]}</div>);
  tick();
  const host = view.container.querySelector<HTMLElement>('.kb-row-cover')!;
  const app = () => within(host).getByRole('application', { name: 'This post, in pieces' });
  const tap = (key: string) => { act(() => { fireEvent.keyDown(app(), { key }); }); tick(); };
  const said = () => within(host).getByRole('status').textContent ?? '';
  return { ...view, show, followed, host, app, tap, said };
}

/** Puts pieces in place by keys, beside `press`, reading what is loose from what the cover keeps. */
function walker(m: ReturnType<typeof together>, id: string) {
  let kept = JSON.parse(localStorage.getItem(`kb-reader:${id}`)!) as Kept;
  let walk: Walk = START;
  const faces = kept.at.map(() => BLANK);
  const key = (k: Key) => {
    const r = press(kept, walk, k, faces);
    m.tap(DOM_KEY[k]);
    expect(m.said()).toBe(r.said);
    kept = r.kept;
    walk = r.walk;
    return r;
  };
  return {
    key,
    get walk() { return walk; },
    place() {
      if (walk.at === null || kept.at[walk.at] === null) key('right');
      const n = walk.at!;
      key('go');
      const { cols } = kept;
      while (walk.spot! % cols < n % cols) key('right');
      while (walk.spot! % cols > n % cols) key('left');
      while (Math.floor(walk.spot! / cols) < Math.floor(n / cols)) key('down');
      while (Math.floor(walk.spot! / cols) > Math.floor(n / cols)) key('up');
      expect(['clicked', 'solved']).toContain(key('go').did);
    },
  };
}

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('what the Lens is told', () => {
  test('before the cover says a number: "In pieces" at 0, the way out, the reader\'s to do, and no controls', () => {
    const show: Show = vi.fn<(v: CardView | null) => void>();
    renderInWorld(<CutToPiecesEffect {...props(playOf(), { cover: row(1), show })} />);
    tick();
    expect(lastView(show)).toEqual({ progress: 0, state: 'In pieces', ends: ENDS, yours: true, controls: [], notes: {} });
  });

  for (const coverFirst of [false, true]) {
    test(`with its cover mounted ${coverFirst ? 'before' : 'after'} it: none of 24 in place`, () => {
      const m = together(playOf(24), { coverFirst });
      expect(lastView(m.show)).toEqual({ progress: 0, state: '0 of 24 in place', ends: ENDS, yours: true, controls: [], notes: {} });
    });
  }

  test('a piece put in place changes the state and the progress', () => {
    const play = playOf(24);
    const m = together(play);
    const w = walker(m, play.id);
    for (let k = 1; k <= 3; k++) {
      w.place();
      expect(lastView(m.show)).toEqual({ progress: k / 24, state: `${k} of 24 in place`, ends: ENDS, yours: true, controls: [], notes: {} });
    }
  });

  for (const [what, shut, released] of [['released', 1, true], ['the row open (shut 0)', 0, false]] as const) {
    test(`${what}: back together at 1, nothing of the reader's to do and no way out to say`, () => {
      const show: Show = vi.fn<(v: CardView | null) => void>();
      const play = playOf();
      renderInWorld(<CutToPiecesEffect {...props(play, { cover: row(shut), released: new Set(released ? [play.id] : []), show })} />);
      tick();
      const view = lastView(show)!;
      expect(view).toMatchObject({ progress: 1, state: 'Back together', yours: false });
      expect(view.ends).toBeUndefined();
    });
  }
});

describe('followed', () => {
  test('once, at the first piece picked up: not on the mount, not for going through the heap, and not again', () => {
    const play = playOf();
    const m = together(play);
    const w = walker(m, play.id);
    w.key('right');
    w.key('right');
    w.key('down');
    expect(m.followed).not.toHaveBeenCalled();
    w.key('go');
    expect(m.followed).toHaveBeenCalledTimes(1);
    w.key('back');
    w.key('go');
    w.key('back');
    w.place();
    w.place();
    expect(m.followed).toHaveBeenCalledTimes(1);
  });

  test('once, at the first piece picked up by hand, and the state keeps up', () => {
    vi.stubGlobal('PointerEvent', StandInPointer);
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto['setPointerCapture'] ??= () => {};
    proto['releasePointerCapture'] ??= () => {};
    proto['hasPointerCapture'] ??= () => false;
    const play = playOf();
    const kept: Kept = { cols: 4, rows: 3, seed: 11, at: Array.from({ length: 12 }, () => [0.4, 0.4] as const) };
    localStorage.setItem(`kb-reader:${play.id}`, JSON.stringify(kept));
    const m = together(play);
    expect(m.followed).not.toHaveBeenCalled();
    /* Piece n of 4 by 3 belongs at (150 × column, 100 × row), and each lies at (240, 120). */
    for (const n of [6, 1]) {
      const hit = m.host.querySelector<HTMLElement>(`[data-dw-piece="${n}"] [data-dw-hit]`)!;
      expect(hit).not.toBeNull();
      const [dx, dy] = [(n % 4) * 150 - 240, Math.floor(n / 4) * 100 - 120];
      for (const [type, x, y] of [['pointerdown', 0, 0], ['pointermove', dx, dy], ['pointerup', dx, dy]] as const) {
        act(() => { fireEvent(hit, new StandInPointer(type, { clientX: 300 + x, clientY: 150 + y, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true })); });
      }
      tick();
    }
    expect(lastView(m.show)).toEqual({ progress: 2 / 12, state: '2 of 12 in place', ends: ENDS, yours: true, controls: [], notes: {} });
    expect(m.followed).toHaveBeenCalledTimes(1);
  });

  test('never in a moment', () => {
    const m = together(playOf(), { moment: true });
    m.tap('ArrowRight');
    m.tap('Enter');
    expect(m.said()).toMatch(/^Picked up\. /);
    expect(m.followed).not.toHaveBeenCalled();
  });
});

describe('the words the effect draws', () => {
  function Mounted({ mounts }: { readonly mounts: () => void }) {
    useEffect(() => { mounts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as it mounts
    return <p>the words</p>;
  }

  test('with no cover they stand alone, and no view is said', () => {
    const show: Show = vi.fn<(v: CardView | null) => void>();
    const { container } = renderInWorld(<CutToPiecesEffect {...props(playOf(), { show })} />);
    tick();
    expect(container.innerHTML).toBe('<p>the words</p>');
    expect(show.mock.calls.filter(([v]) => v !== null)).toEqual([]);
  });

  test('are drawn once, and the same element stays mounted when the cover comes or goes', () => {
    const mounts = vi.fn();
    const play = playOf();
    const children = <Mounted mounts={mounts} />;
    const { container, rerender } = render(<CutToPiecesEffect {...props(play, { children })} />);
    const words = container.querySelector('p');
    expect(words).not.toBeNull();
    for (const cover of [row(1), row(0), undefined, row(1)]) {
      rerender(<CutToPiecesEffect {...props(play, { children, ...(cover ? { cover } : {}) })} />);
      tick();
      expect(container.querySelectorAll('p')).toHaveLength(1);
      expect(container.querySelector('p')).toBe(words);
    }
    expect(mounts).toHaveBeenCalledTimes(1);
  });
});
