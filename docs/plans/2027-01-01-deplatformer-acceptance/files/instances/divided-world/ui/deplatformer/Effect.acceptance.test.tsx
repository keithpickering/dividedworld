/**
 * Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 8): the effect, alone and mounted with its cover for one play, and "Played again". The page lays
 * nothing out and draws no 3D, so the tower is climbed in words, each press chosen by a climb of the test's own (`climbInWords`).
 */
import { useEffect, useState, type ReactElement } from 'react';
import { act, cleanup, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CardView, CoverProps, EffectProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import type { ReactionDeck } from '../../../../engine/ui/reactions/deck.ts';
import { renderInWorld, testInstance } from '../../../../engine/ui/test-world.tsx';
import { DeplatformerCover } from './Cover.tsx';
import { DeplatformerEffect } from './Effect.tsx';
import { dealt } from './deal.ts';
import { platformsFor } from './tower.ts';
import { climbInWords, HOP, LEAP, type Around, type Gap } from './words.ts';

const WORDS = 'OK here is the castle';
const norm = (s: string | null | undefined) => (s ?? '').replace(/’/g, '\'').replace(/\s+/g, ' ').trim();
const LABEL = { hop: 'Hop', leap: 'Leap', wait: 'Wait' } as const;

/* Dealing a tower runs its bot, so each is dealt once. */
const towers = new Map<number, ReturnType<typeof dealt>>();
const towerOf = (length: number) => towers.get(length) ?? towers.set(length, dealt(1, length)).get(length)!;

/** The climb the cover should be making where there are only the words: no reaction can be taken. */
function climbOf(length = WORDS.length, said = WORDS) {
  const around: Around = {
    at: () => ({ said, item: null, ad: null, wet: { landing: false, any: false }, tape: null }),
    can: () => false, held: () => [], take: () => {}, letGo: () => {}, wash: () => {}, shut: () => {}, peel: () => {}, chairs: 0,
  };
  const climb = climbInWords(towerOf(length), around);
  const fits = (g: Gap, most: Gap) => g.off <= most.off && g.up <= most.up;
  return { climb, next: (): keyof typeof LABEL => { const g = climb.comes(); return fits(g, HOP) ? 'hop' : fits(g, LEAP) ? 'leap' : 'wait'; } };
}

let plays = 0;
const playOf = (): CardPlay => ({ id: `dw-effect-${++plays}`, card: 'deplatformer', layer: 1, caster: 'c1', message: '', config: { seed: 1 }, playedAt: '2027-01-01T10:00:00.000Z', post: 'p1' });
const row = (shut: number) => ({ shut, total: 1, open: vi.fn<() => void>(), encore: vi.fn() }) satisfies RowCover;
const props = (play: CardPlay, over: Partial<EffectProps> = {}): EffectProps => ({
  covered: false, post: { id: 'p1', currentPayload: { body: WORDS } } as never, body: WORDS, plays: [play], states: {}, released: new Set(), written: new Map(), tally: null,
  reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
  show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, holdScreen: () => {}, holdLandings: () => {}, ink: {} as EffectProps['ink'], marks: null,
  save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
  children: <p>the words</p>, ...over,
});
const tick = (ms = 50) => { act(() => { vi.advanceTimersByTime(ms); }); };
const fiveSeconds = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(5000); }); };
const click = (el: HTMLElement) => { act(() => { fireEvent.click(el); }); };
type Show = ReturnType<typeof vi.fn<(v: CardView | null) => void>>;
const lastView = (show: Show) => show.mock.calls.at(-1)?.[0];
const keyOf = (id: string) => `kb-reader:${id}`;
const keep = (id: string, value: unknown) => localStorage.setItem(keyOf(id), JSON.stringify(value));
const kept = (id: string) => JSON.parse(localStorage.getItem(keyOf(id)) ?? 'null') as { best?: number | null } | null;

interface Page { readonly effect: boolean; readonly cover: boolean; readonly shut: number }
interface Over { readonly play?: CardPlay; readonly released?: boolean; readonly moment?: boolean; readonly body?: string; readonly deck?: boolean; readonly page?: Partial<Page> }

/** The effect around the post's words and the cover beside them, for one play, as a row draws them; either may be taken away or brought. */
function mount(over: Over = {}) {
  const play = over.play ?? playOf();
  const show: Show = vi.fn<(v: CardView | null) => void>();
  const followed = vi.fn<() => void>();
  const open = vi.fn<() => void>();
  const encore = vi.fn();
  const release = vi.fn<NonNullable<CoverProps['release']>>(async (p) => ({ ok: true, value: { play: p, releasedAt: '2027-01-01T10:01:00.000Z' } }));
  const press = vi.fn<(kind: string) => 'held'>(() => 'held');
  const released = new Set(over.released ? [play.id] : []);
  const moment = over.moment ? { moment: { at: 0 } } : {};
  const words = over.body ?? WORDS;
  const reactions: ReactionDeck = {
    chips: testInstance.reactions.map((r) => ({ key: r.key, name: r.key, emoji: r.emoji, quadrant: r.quadrant, count: null, open: true, pending: null, local: false, retired: false })),
    own: [], pending: [], canReact: true, press, undo: () => {}, refusal: null, landed: null, picker: { isOpen: false, open: () => {}, close: () => {} },
  };
  let set: (change: (p: Page) => Page) => void = () => {};
  function Row(): ReactElement {
    const [page, setPage] = useState<Page>({ effect: true, cover: true, shut: 1, ...over.page });
    set = setPage;
    const cover: RowCover = { shut: page.shut, total: 1, open, encore };
    return (
      <div className="kb-act-grid" data-kb-post-row="">
        {page.effect && <DeplatformerEffect {...props(play, { cover, show, followed, released, body: words, post: { id: 'p1', currentPayload: { body: words } } as never, ...moment })} />}
        <div data-kb-words-box=""><p>{WORDS}</p></div>
        {page.cover && (
          <div className="kb-row-cover">
            <DeplatformerCover
              plays={[play]} cover={cover} post="p1" released={released} release={release} settling={() => {}}
              {...(over.moment ? { moment: true } : {})} {...({ wearing: [], ...(over.deck ? { reactions } : {}) } as object)}
            />
          </div>
        )}
      </div>
    );
  }
  const view = renderInWorld(<Row />);
  tick(3000);
  const host = () => view.container.querySelector<HTMLElement>('.kb-row-cover')!;
  const change = (to: Partial<Page>) => { act(() => { set((p) => ({ ...p, ...to })); }); tick(3000); };
  const group = () => within(host()).getByRole('group', { name: 'Climb in words' });
  const title = () => within(host()).queryByRole('group', { name: 'This post is a tower' });
  const button = (name: string) => within(group()).getByRole('button', { name });
  const begin = () => { click(within(title()!).getByRole('button', { name: 'Climb in words' })); tick(); };
  const status = () => norm(within(group()).getByRole('status').textContent);
  /** Climbs to the star, each press beside the test's climb; no timer is run after the last. */
  const climbUp = () => {
    const c = climbOf();
    begin();
    expect(status()).toBe(norm(c.climb.start()));
    for (let n = 0; n < 200; n++) {
      const k = c.next();
      const said = norm(c.climb.press(k));
      click(button(LABEL[k]));
      if (c.climb.state().won) return;
      tick();
      expect(status(), `press ${n}, ${k}`).toBe(said);
    }
    throw new Error('the test climb never reached the star');
  };
  return { ...view, play, show, followed, open, encore, release, press, host, change, group, title, button, begin, status, climbUp };
}

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('what the Lens is told', () => {
  test('while the row is shut: "Deplatformed" at 0, the way out, the reader\'s to do, and no controls', () => {
    const m = mount();
    expect(lastView(m.show)).toEqual({ progress: 0, state: 'Deplatformed', ends: 'Ends when you reach the star.', yours: true, controls: [], notes: {} });
  });

  for (const [best, state] of [[102.9, 'Climbed in 1:42'], [5, 'Climbed in 0:05'], [600, 'Climbed in 10:00'], [null, 'Climbed']] as const) {
    test(`once it is open, with a best of ${best}: "${state}", with "Play again"`, () => {
      const play = playOf();
      keep(play.id, { met: true, best });
      const m = mount({ play, released: true, page: { cover: false, shut: 0 } });
      const view = lastView(m.show)!;
      expect(view).toMatchObject({ progress: 1, state, yours: false });
      expect(view.ends).toBeUndefined();
      expect(view.controls).toHaveLength(1);
      expect(view.controls[0]).toMatchObject({ kind: 'press', label: 'Play again' });
    });
  }

  test('in a moment there is no "Play again"', () => {
    const m = mount({ released: true, moment: true, page: { cover: false, shut: 0 } });
    const view = lastView(m.show)!;
    expect(view).toMatchObject({ progress: 1, yours: false });
    expect(view.controls.map((c) => c.label)).not.toContain('Play again');
  });
});

describe('followed', () => {
  test('once, at the first climb begun: not on the mount, and not at a second climb', () => {
    const m = mount();
    expect(m.followed).not.toHaveBeenCalled();
    m.begin();
    expect(m.followed).toHaveBeenCalledTimes(1);
    click(m.button('Leave'));
    tick();
    m.begin();
    expect(m.followed).toHaveBeenCalledTimes(1);
  });

  test('never in a moment', () => {
    const m = mount({ moment: true });
    m.begin();
    expect(m.group()).toBeInTheDocument();
    expect(m.followed).not.toHaveBeenCalled();
  });
});

describe('how tall the tower is', () => {
  test('with the effect mounted for the same play, as tall as the post\'s body makes it', () => {
    const body = 'abcdefghij '.repeat(88).trim();
    const count = platformsFor(body.length);
    expect(count).toBe(19);
    const m = mount({ body });
    m.begin();
    expect(m.status()).toContain(`${count} platforms below the star.`);
  });
});

describe('played again', () => {
  /** A released play whose row is open, "Play again" pressed in the effect, and the cover the engine then mounts. */
  function again(over: Over = {}) {
    const m = mount({ ...over, released: true, page: { cover: false, shut: 0 } });
    const control = lastView(m.show)!.controls[0] as { readonly label: string; readonly run: () => void };
    expect(control.label).toBe('Play again');
    act(() => { control.run(); });
    tick();
    expect(m.encore.mock.calls).toEqual([[m.play.id]]);
    m.change({ cover: true, shut: 1 });
    return m;
  }
  const back = (m: ReturnType<typeof mount>) => within(m.host()).getByRole('button', { name: 'Back to the post' });

  test('asks the row to shut this play\'s cover, which shows the title with "Back to the post", and that opens it', () => {
    const m = again();
    expect(m.title()).not.toBeNull();
    expect(within(m.title()!).getByRole('button', { name: 'Climb in words' })).toBeInTheDocument();
    expect(m.open).not.toHaveBeenCalled();
    click(back(m));
    tick();
    expect(m.open).toHaveBeenCalledTimes(1);
    expect(m.release).not.toHaveBeenCalled();
  });

  test('says and offers no reaction, releases nothing at the star, and opens once within five seconds', async () => {
    const m = again({ deck: true });
    /* The climb is held to a climb that can take nothing, press by press, so no reaction is said. */
    m.climbUp();
    await fiveSeconds();
    expect(m.open).toHaveBeenCalledTimes(1);
    expect(m.release).not.toHaveBeenCalled();
    expect(m.press).not.toHaveBeenCalled();
  });

  test('keeps the best time where it is less', async () => {
    const play = playOf();
    keep(play.id, { met: true, best: 2 });
    const m = again({ play });
    m.begin();
    tick(30_000);
    click(m.button('Leave'));
    tick();
    const c = climbOf();
    m.begin();
    tick(30_000);
    for (let n = 0; n < 200 && !c.climb.state().won; n++) {
      const k = c.next();
      c.climb.press(k);
      click(m.button(LABEL[k]));
      if (!c.climb.state().won) tick();
    }
    await fiveSeconds();
    expect(m.open).toHaveBeenCalledTimes(1);
    expect(kept(play.id)!.best).toBe(2);
  });

  test('"Leave" goes back to that title', () => {
    const m = again();
    m.begin();
    click(m.button('Leave'));
    tick();
    expect(m.title()).not.toBeNull();
    expect(back(m)).toBeInTheDocument();
    expect(m.open).not.toHaveBeenCalled();
  });
});

describe('the words the effect draws', () => {
  function Mounted({ mounts }: { readonly mounts: () => void }) {
    useEffect(() => { mounts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as it mounts
    return <p>the words</p>;
  }

  test('with no cover they stand alone, and no view is said', () => {
    const show: Show = vi.fn<(v: CardView | null) => void>();
    const { container } = renderInWorld(<DeplatformerEffect {...props(playOf(), { show })} />);
    tick(3000);
    expect(container.innerHTML).toBe('<p>the words</p>');
    expect(show.mock.calls.filter(([v]) => v !== null)).toEqual([]);
  });

  test('are drawn once, and the same element stays mounted when the cover comes or goes', () => {
    const mounts = vi.fn();
    const play = playOf();
    const children = <Mounted mounts={mounts} />;
    let set: (cover: RowCover | undefined) => void = () => {};
    function Wrap() {
      const [cover, setCover] = useState<RowCover | undefined>(undefined);
      set = setCover;
      return <DeplatformerEffect {...props(play, { children, ...(cover ? { cover } : {}) })} />;
    }
    const { container } = renderInWorld(<Wrap />);
    const words = container.querySelector('p');
    expect(words).not.toBeNull();
    for (const cover of [row(1), row(0), undefined, row(1)]) {
      act(() => { set(cover); });
      tick();
      expect(container.querySelectorAll('p')).toHaveLength(1);
      expect(container.querySelector('p')).toBe(words);
    }
    expect(mounts).toHaveBeenCalledTimes(1);
  });
});
