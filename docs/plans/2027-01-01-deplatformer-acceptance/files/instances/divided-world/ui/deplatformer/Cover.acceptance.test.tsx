/**
 * Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 8): the cover. The page lays nothing out, has no IntersectionObserver and draws no 3D, so the tower
 * is climbed in words. Each press is chosen by a climb of the test's own over the same tower (`climbInWords`), which hops, leaps or waits by what `comes()`
 * says, so no test depends on how a tower comes out. Each case has a play of its own.
 */
import { useState, type ReactElement } from 'react';
import { act, cleanup, fireEvent, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CoverProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import type { ReactionDeck } from '../../../../engine/ui/reactions/deck.ts';
import { renderInWorld, testInstance } from '../../../../engine/ui/test-world.tsx';
import { DeplatformerCover } from './Cover.tsx';
import { dealt, itemsOn } from './deal.ts';
import { climbInWords, HOP, LEAP, type Around, type Gap, type Key, type Named } from './words.ts';

const WORDS = 'OK here is the castle';
const KINDS = testInstance.reactions.map(({ key, quadrant }) => ({ key, quadrant }));
const titleOf = (kind: string) => kind.charAt(0).toUpperCase() + kind.slice(1);
const named = (kind: string): Named => ({ kind, name: `${testInstance.reactions.find((r) => r.key === kind)!.emoji} ${titleOf(kind)}` });
const norm = (s: string | null | undefined) => (s ?? '').replace(/’/g, '\'').replace(/\s+/g, ' ').trim();
const LABEL: Record<Exclude<Key, 'use'>, string> = { hop: 'Hop', leap: 'Leap', wait: 'Wait', duck: 'Duck', letgo: 'Let go', again: 'Say again' };

/* ---- The test's own climb. ---- */

const nothingTaken = () => false;
const anything = () => true;
/* Dealing a tower runs its bot, so each is dealt once. */
const towers = new Map<string, ReturnType<typeof dealt>>();
function towerOf(seed: number, length: number) {
  const key = `${seed}:${length}`;
  if (!towers.has(key)) towers.set(key, dealt(seed, length));
  return towers.get(key)!;
}
interface Own { readonly seed?: number; readonly pieces?: readonly string[]; readonly can?: (kind: string) => boolean }

/** The climb the cover should be making: the same tower, the same words and the same presses. Nothing is on the post but its words and its reactions. */
function climbOf({ seed = 1, pieces = [WORDS], can = nothingTaken }: Own = {}) {
  const w = towerOf(seed, pieces.join(' ').length);
  const items = itemsOn(w, KINDS);
  const held: Named[] = [];
  const taken: string[] = [];
  const around: Around = {
    at: (platform) => {
      const item = items.find((i) => i.platform === platform);
      return { said: pieces[platform % pieces.length]!, item: item ? { ...named(item.kind), near: item.near } : null, ad: null, wet: { landing: false, any: false }, tape: null };
    },
    can,
    held: () => held,
    take: (kind) => { held.push(named(kind)); taken.push(kind); },
    letGo: (kind) => { const i = held.findIndex((h) => h.kind === kind); if (i >= 0) held.splice(i, 1); },
    wash: () => {}, shut: () => {}, peel: () => {}, chairs: 0,
  };
  const climb = climbInWords(w, around);
  const within_ = (g: Gap, most: Gap) => g.off <= most.off && g.up <= most.up;
  return {
    climb, held, taken, items,
    /** What a reader who reads the gap presses. */
    next: (): 'hop' | 'leap' | 'wait' => { const g = climb.comes(); return within_(g, HOP) ? 'hop' : within_(g, LEAP) ? 'leap' : 'wait'; },
  };
}
type Climbing = ReturnType<typeof climbOf>;

/** The presses that take the test's climb from the ground to the platform with this index. */
function pathTo(c: Climbing, platform: number): Key[] {
  const keys: Key[] = [];
  while (c.climb.state().on !== platform) {
    expect(keys.length, 'the test climb gets there').toBeLessThan(200);
    const k = c.next();
    c.climb.press(k);
    keys.push(k);
  }
  return keys;
}
/** What the test's climb says to each of these presses. */
function saidTo(keys: readonly Key[], own: Own = {}): string[] {
  const c = climbOf(own);
  return [norm(c.climb.start()), ...keys.map((k) => norm(c.climb.press(k)))];
}
/** The first seed whose tower does this. */
function seedWhere<T>(does: (seed: number) => T | null): { readonly seed: number; readonly found: T } {
  for (let seed = 1; seed <= 400; seed++) {
    const found = does(seed);
    if (found !== null) return { seed, found };
  }
  throw new Error('no tower of 400 does what the test needs');
}
/** A tower whose first reaction (on the second platform) is taken by the jump that lands there (`jump`), or is on the other side and offered (`offered`). */
function towerWith(how: 'jump' | 'offered') {
  const { seed, found } = seedWhere((s) => {
    const c = climbOf({ seed: s, can: anything });
    const keys = pathTo(c, 1);
    const got = how === 'jump' ? c.taken.length === 1 : c.taken.length === 0 && c.climb.use()?.does === 'take';
    const kind = c.items.find((i) => i.platform === 1)?.kind;
    return got && kind !== undefined ? { keys, kind } : null;
  });
  return { seed, ...found };
}

/* ---- The page. ---- */

let plays = 0;
const freshId = () => `dw-tower-${++plays}`;
const tick = (ms = 50) => { act(() => { vi.advanceTimersByTime(ms); }); };

type Release = NonNullable<CoverProps['release']>;
const yes: Release = async (play) => ({ ok: true, value: { play, releasedAt: '2027-01-01T10:01:00.000Z' } });

interface Deck { readonly own?: readonly string[]; readonly pending?: readonly string[]; readonly canReact?: boolean }
interface Over {
  readonly id?: string; readonly config?: Record<string, unknown>; readonly words?: string;
  readonly released?: boolean; readonly moment?: boolean; readonly release?: Release; readonly deck?: Deck;
}
interface Page { readonly released: boolean; readonly there: boolean; readonly deck: Required<Deck> | null }

function mount(over: Over = {}) {
  const id = over.id ?? freshId();
  const play: CardPlay = { id, card: 'deplatformer', layer: 1, caster: 'c1', message: '', config: over.config ?? { seed: 1 }, playedAt: '2027-01-01T10:00:00.000Z', post: 'p1' };
  const cover = { shut: 1, total: 1, open: vi.fn<() => void>(), encore: vi.fn() } satisfies RowCover;
  const release = vi.fn<Release>(over.release ?? yes);
  const settling = vi.fn<(busy: boolean) => void>();
  const press = vi.fn<(kind: string) => void>();
  const undo = vi.fn<(kind: string) => void>();
  let set: (change: (p: Page) => Page) => void = () => {};
  function Row(): ReactElement {
    const [page, setPage] = useState<Page>({ released: over.released === true, there: true, deck: over.deck ? { own: [], pending: [], canReact: true, ...over.deck } : null });
    set = setPage;
    const deck = page.deck;
    const pendingOf = (kind: string) => ({ act: 'p1', kind, character: 'c9', due: Date.now() + 5000 });
    const reactions: ReactionDeck | undefined = deck === null ? undefined : {
      chips: testInstance.reactions.map((r) => ({ key: r.key, name: titleOf(r.key), emoji: r.emoji, quadrant: r.quadrant, count: null, open: true, pending: deck.pending.includes(r.key) ? pendingOf(r.key) : null, local: false, retired: false })),
      own: deck.own.map((kind) => ({ act: 'p1', kind, character: 'c9' })),
      pending: deck.pending.map(pendingOf),
      canReact: deck.canReact,
      press: (kind) => {
        press(kind);
        set((p) => (p.deck ? { ...p, deck: { ...p.deck, pending: [...p.deck.pending, kind] } } : p));
        return 'held';
      },
      undo: (kind) => {
        undo(kind);
        set((p) => (p.deck ? { ...p, deck: { ...p.deck, pending: p.deck.pending.filter((k) => k !== kind) } } : p));
      },
      refusal: null,
      landed: null,
      picker: { isOpen: false, open: () => {}, close: () => {} },
    };
    return (
      <div className="kb-act-grid" data-kb-post-row="">
        <div data-kb-words-box=""><p>{over.words ?? WORDS}</p></div>
        {page.there && (
          <div className="kb-row-cover">
            <DeplatformerCover
              plays={[play]} cover={cover} post="p1" released={new Set(page.released ? [id] : [])} release={release} settling={settling}
              {...(over.moment ? { moment: true } : {})} {...({ wearing: [], ...(reactions ? { reactions } : {}) } as object)}
            />
          </div>
        )}
      </div>
    );
  }
  const view = renderInWorld(<Row />);
  tick(3000);
  const host = () => view.container.querySelector<HTMLElement>('.kb-row-cover')!;
  const change = (to: Partial<Page>) => { act(() => { set((p) => ({ ...p, ...to })); }); tick(); };
  return {
    ...view, id, cover, release, settling, press, undo, host, change,
    takeAway: () => change({ there: false }),
    release_: () => change({ released: true }),
    sent: (kind: string) => change({ deck: { own: [kind], pending: [], canReact: true } }),
    /* The row's wait ends with nothing sent: the kind is neither pending nor the reader's own. */
    dropped: () => change({ deck: { own: [], pending: [], canReact: true } }),
  };
}
type Mounted = ReturnType<typeof mount>;

const title = (m: Mounted) => within(m.host()).queryByRole('group', { name: 'This post is a tower' });
const group = (m: Mounted) => within(m.host()).getByRole('group', { name: 'Climb in words' });
const noGroup = (m: Mounted) => within(m.host()).queryByRole('group', { name: 'Climb in words' });
const starter = (m: Mounted) => within(title(m)!).getByRole('button', { name: 'Climb in words' });
const button = (m: Mounted, name: string) => within(group(m)).getByRole('button', { name });
const status = (m: Mounted) => norm(within(group(m)).getByRole('status').textContent);
const history = (m: Mounted) => norm(within(group(m)).getByRole('group', { name: 'What has happened' }).textContent);
/** The group's words with the status and what has happened taken out. */
function standing(m: Mounted) {
  const copy = group(m).cloneNode(true) as HTMLElement;
  copy.querySelector('[role="status"]')?.remove();
  for (const el of copy.querySelectorAll('[role="group"], fieldset, section')) {
    const label = el.getAttribute('aria-label') ?? document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent ?? el.querySelector('legend')?.textContent;
    if (norm(label) === 'What has happened') el.remove();
  }
  return norm(copy.textContent);
}
const click = (el: HTMLElement) => { act(() => { fireEvent.click(el); }); };
const begin = (m: Mounted) => { click(starter(m)); tick(); };
const go = (m: Mounted, name: string) => { click(button(m, name)); tick(); };
const buttonNames = (m: Mounted) => within(group(m)).getAllByRole('button').map((b) => norm(b.getAttribute('aria-label') ?? b.textContent));

/** Presses these, each beside the test's climb: the status says what the climb says. `use` is pressed by the name its label gives it. */
function follow(m: Mounted, c: Climbing, keys: readonly Key[]) {
  for (const k of keys) {
    const name = k === 'use' ? c.climb.use()!.label : LABEL[k];
    const said = norm(c.climb.press(k));
    go(m, name);
    expect(status(m), `after ${k}`).toBe(said);
  }
}
/** Climbs to one press short of the star, checking as it goes; gives the press that reaches it. */
function toTheLast(m: Mounted, c: Climbing, check: () => void = () => {}): 'hop' | 'leap' {
  for (let n = 0; n < 200; n++) {
    const k = c.next();
    const said = norm(c.climb.press(k));
    if (c.climb.state().won) return k as 'hop' | 'leap';
    go(m, LABEL[k]);
    expect(status(m), `press ${n}, ${k}`).toBe(said);
    check();
  }
  throw new Error('the test climb never reached the star');
}
/** The whole climb from the title, to the press that reaches the star. No timer is run after that press. */
function climbUp(m: Mounted, own: Own = {}) {
  const c = climbOf(own);
  begin(m);
  const last = toTheLast(m, c);
  click(button(m, LABEL[last]));
}

const keyOf = (id: string) => `kb-reader:${id}`;
const kept = (id: string) => JSON.parse(localStorage.getItem(keyOf(id)) ?? 'null') as { met?: boolean; best?: number | null; won?: boolean } | null;
const keep = (id: string, value: unknown) => localStorage.setItem(keyOf(id), JSON.stringify(value));
/** Lets promises settle and five seconds pass. */
const fiveSeconds = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(5000); }); };

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('what is on the screen', () => {
  test('the title says the tower can be climbed in words, and offers that and no Start', () => {
    const m = mount();
    expect(norm(title(m)!.textContent)).toContain('This device can\'t draw the tower. It can still be climbed in words.');
    expect(starter(m)).toBeInTheDocument();
    expect(within(m.host()).queryByRole('button', { name: 'Start' })).toBeNull();
    expect(within(m.host()).queryByRole('button', { name: 'Back to the post' })).toBeNull();
    expect(noGroup(m)).toBeNull();
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
  });

  test('pressed, the climb takes the title\'s place and holds the focus, on the ground, with its status and buttons', () => {
    const m = mount();
    begin(m);
    expect(title(m)).toBeNull();
    expect(group(m).contains(document.activeElement)).toBe(true);
    expect(standing(m)).toContain('On the ground');
    expect(within(group(m)).getByRole('group', { name: 'What has happened' })).toBeInTheDocument();
    expect(within(group(m)).getAllByRole('status')).toHaveLength(1);
    expect(status(m)).toBe(norm(climbOf().climb.start()));
    expect(status(m)).toContain('12 platforms below the star.');
    for (const name of ['Hop', 'Leap', 'Wait', 'Duck', 'Nothing to do here', 'Let go', 'Say again', 'Leave']) expect(buttonNames(m)).toContain(name);
    for (const name of ['Nothing to do here', 'Let go']) expect(button(m, name).getAttribute('aria-disabled'), name).toBe('true');
    for (const name of ['Hop', 'Leap', 'Wait', 'Duck', 'Say again', 'Leave']) expect(button(m, name).getAttribute('aria-disabled'), name).not.toBe('true');
  });

  test('says which platform of how many the reader stands on', () => {
    const m = mount();
    const c = climbOf();
    begin(m);
    follow(m, c, pathTo(climbOf(), 2));
    expect(standing(m)).toContain('Platform 3 of 12');
    expect(standing(m)).not.toContain('On the ground');
  });

  test('a button that would do nothing does nothing', () => {
    const m = mount();
    const c = climbOf();
    begin(m);
    const first = status(m);
    go(m, 'Nothing to do here');
    go(m, 'Let go');
    expect(status(m)).toBe(first);
    follow(m, c, ['wait', 'hop', 'again']);
  });

  test('what has happened holds the last twelve things said', () => {
    const m = mount();
    const c = climbOf();
    begin(m);
    const start = norm(c.climb.start());
    expect(history(m)).toContain(start);
    const said: string[] = [];
    for (let i = 0; i < 11; i++) { said.push(norm(c.climb.press('wait'))); go(m, 'Wait'); }
    expect(history(m)).toContain(start);
    said.push(norm(c.climb.press('wait')));
    go(m, 'Wait');
    expect(history(m)).not.toContain(start);
    for (const s of said) expect(history(m)).toContain(s);
  });
});

describe('the tower and its words', () => {
  test('every press says what the climb over the dealt tower says, and with no deck no reaction is said or offered', () => {
    const m = mount();
    const c = climbOf();
    begin(m);
    const noReaction = () => {
      expect(status(m)).not.toMatch(/Fire|Tomato|Tea\b|Zzz|circling|other side/);
      expect(buttonNames(m).filter((n) => n.startsWith('Take '))).toEqual([]);
    };
    noReaction();
    toTheLast(m, c, noReaction);
    expect(m.press).not.toHaveBeenCalled();
  });

  const long = 'abcdefghij '.repeat(88).trim();
  for (const [what, words, count] of [['a long post', long, 19], ['a short one spaced far apart', `OK${' '.repeat(900)}here${'\n'.repeat(100)}is the castle`, 12]] as const) {
    test(`with no effect beside it, ${what} is measured by its words joined by single spaces: ${count} platforms`, () => {
      const m = mount({ words });
      begin(m);
      expect(status(m)).toContain(`${count} platforms below the star.`);
    });
  }

  test('each platform wears the post\'s pieces in turn', () => {
    const pieces = [Array.from({ length: 14 }, () => 'alpha').join(' '), Array.from({ length: 14 }, () => 'bravo').join(' ')];
    const m = mount({ words: pieces.join(' ') });
    const c = climbOf({ pieces });
    begin(m);
    let pressed = 0;
    for (const platform of [0, 1, 2]) {
      const keys = pathTo(climbOf({ pieces }), platform);
      follow(m, c, keys.slice(pressed));
      pressed = keys.length;
      expect(status(m)).toContain(`“${pieces[platform % 2]}”`);
    }
  });

  /** Presses along seed 1's climb that a tower of seed 7 answers differently, so the two can be told apart. */
  function telling() {
    const c = climbOf();
    const keys: Key[] = [];
    while (!c.climb.state().won) {
      const k = c.next();
      c.climb.press(k);
      if (!c.climb.state().won) keys.push(k);
    }
    expect(saidTo(keys), 'seeds 1 and 7 come to different towers').not.toEqual(saidTo(keys, { seed: 7 }));
    return keys;
  }

  for (const [what, config] of [['no seed', {}], ['a seed in words', { seed: '7' }], ['a seed of 2.5', { seed: 2.5 }], ['a null seed', { seed: null }]] as const) {
    test(`a play configured with ${what} is read as 1`, () => {
      const keys = telling();
      const m = mount({ config });
      begin(m);
      follow(m, climbOf(), keys);
    });
  }

  test('a whole number is the seed', () => {
    telling();
    const c = climbOf({ seed: 7 });
    const keys: Key[] = [];
    const chooser = climbOf({ seed: 7 });
    while (!chooser.climb.state().won) {
      const k = chooser.next();
      chooser.climb.press(k);
      if (!chooser.climb.state().won) keys.push(k);
    }
    const m = mount({ config: { seed: 7 } });
    begin(m);
    follow(m, c, keys);
  });
});

describe('the keys', () => {
  const keyDown = (m: Mounted, key: string, init: Record<string, unknown> = {}) => {
    let free = true;
    act(() => { free = fireEvent.keyDown(group(m).contains(document.activeElement) ? document.activeElement! : group(m), { key, ...init }); });
    tick();
    return free;
  };

  for (const upper of [false, true]) {
    test(`h, l, w, d and r are Hop, Leap, Wait, Duck and Say again, and are prevented (${upper ? 'capitals' : 'small letters'})`, () => {
      const m = mount();
      const c = climbOf();
      begin(m);
      for (const [letter, k] of [['w', 'wait'], ['h', 'hop'], ['d', 'duck'], ['l', 'leap'], ['r', 'again'], ['h', 'hop'], ['w', 'wait'], ['l', 'leap']] as const) {
        const said = norm(c.climb.press(k));
        expect(keyDown(m, upper ? letter.toUpperCase() : letter), `${letter} is prevented`).toBe(false);
        expect(status(m), `after ${letter}`).toBe(said);
      }
    });

    test(`e does what can be done here and x lets go (${upper ? 'capitals' : 'small letters'})`, () => {
      const t = towerWith('offered');
      const m = mount({ config: { seed: t.seed }, deck: {} });
      const c = climbOf({ seed: t.seed, can: anything });
      begin(m);
      follow(m, c, t.keys);
      for (const [letter, k] of [['e', 'use'], ['x', 'letgo']] as const) {
        const said = norm(c.climb.press(k));
        expect(keyDown(m, upper ? letter.toUpperCase() : letter), `${letter} is prevented`).toBe(false);
        expect(status(m), `after ${letter}`).toBe(said);
      }
      expect(m.press.mock.calls).toEqual([[t.kind]]);
      expect(m.undo.mock.calls).toEqual([[t.kind]]);
    });
  }

  /** A climb to where one beat more or less is told apart: the test's climb says something else after a beat spent on nothing. */
  function whereABeatTells() {
    const c = climbOf();
    const keys: Key[] = [];
    for (let n = 0; n < 200 && !c.climb.state().won; n++) {
      const after = ['wait', 'wait', 'again'] as const;
      if (saidTo([...keys, ...after]).slice(-3).join('|') !== saidTo([...keys, 'use', ...after]).slice(-3).join('|')) return keys;
      const k = c.next();
      c.climb.press(k);
      keys.push(k);
    }
    throw new Error('no place on seed 1 tells a beat apart');
  }

  for (const how of ['the key e', 'the key E', 'its button'] as const) {
    test(`with nothing to do here, ${how} does nothing and passes no beat`, () => {
      const keys = whereABeatTells();
      const m = mount();
      const c = climbOf();
      begin(m);
      follow(m, c, keys);
      const before = status(m);
      const said = history(m);
      expect(button(m, 'Nothing to do here').getAttribute('aria-disabled')).toBe('true');
      if (how === 'its button') go(m, 'Nothing to do here');
      else keyDown(m, how.slice(-1));
      expect(status(m)).toBe(before);
      expect(history(m)).toBe(said);
      follow(m, c, ['wait', 'wait', 'again']);
    });
  }

  test('Escape is Leave', () => {
    const m = mount();
    begin(m);
    expect(keyDown(m, 'Escape')).toBe(false);
    expect(noGroup(m)).toBeNull();
    expect(title(m)).not.toBeNull();
  });

  for (const mod of ['ctrlKey', 'altKey', 'metaKey'] as const) {
    test(`with ${mod} no key does anything or is prevented`, () => {
      const m = mount();
      begin(m);
      const first = status(m);
      for (const key of ['h', 'l', 'w', 'd', 'e', 'x', 'r', 'Escape']) expect(keyDown(m, key, { [mod]: true }), key).toBe(true);
      expect(status(m)).toBe(first);
      expect(title(m)).toBeNull();
      follow(m, climbOf(), ['wait']);
    });
  }
});

describe('leaving', () => {
  test('brings the title back with the focus on "Climb in words", and the next climb starts from the ground', () => {
    const m = mount();
    const c = climbOf();
    begin(m);
    follow(m, c, pathTo(climbOf(), 2));
    const landed = status(m);
    go(m, 'Leave');
    expect(noGroup(m)).toBeNull();
    expect(document.activeElement).toBe(starter(m));
    begin(m);
    expect(standing(m)).toContain('On the ground');
    expect(status(m)).toBe(norm(climbOf().climb.start()));
    expect(history(m)).not.toContain(landed);
    follow(m, climbOf(), pathTo(climbOf(), 1));
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
  });
});

describe('the star', () => {
  function toTheStar(over: Over = {}, check: (m: Mounted) => void = () => {}) {
    const m = mount(over);
    const c = climbOf();
    begin(m);
    const last = toTheLast(m, c, () => check(m));
    return { m, last: () => click(button(m, LABEL[last])) };
  }

  test('the press that reaches it releases the play at once, and the cover is opened once, within five seconds', async () => {
    const { m, last } = toTheStar({}, (at) => { expect(at.release).not.toHaveBeenCalled(); expect(at.cover.open).not.toHaveBeenCalled(); });
    let openedFirst = -1;
    m.release.mockImplementation((p) => { openedFirst = m.cover.open.mock.calls.length; return yes(p); });
    last();
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.release.mock.calls[0]![0]).toBe(m.id);
    expect(openedFirst).toBe(0);
    await fiveSeconds();
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    await fiveSeconds();
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(m.release).toHaveBeenCalledTimes(1);
  });

  for (const [what, release] of [
    ['is refused', async () => ({ ok: false, error: 'no' })],
    ['throws', () => { throw new Error('down'); }],
    ['rejects', () => Promise.reject(new Error('down'))],
    ['never answers', () => new Promise(() => {})],
  ] as [string, Release][]) {
    test(`a release that ${what} changes nothing here`, async () => {
      const { m, last } = toTheStar({ release });
      last();
      expect(m.release).toHaveBeenCalledTimes(1);
      await fiveSeconds();
      expect(m.cover.open).toHaveBeenCalledTimes(1);
    });
  }

  test('the play coming into released meanwhile does not end it sooner', async () => {
    const opensAt = async (released: boolean, until?: number) => {
      const { m, last } = toTheStar();
      last();
      if (released) { act(() => { m.release_(); }); }
      let ms = released ? 50 : 0;
      while (m.cover.open.mock.calls.length === 0 && ms < (until ?? 5000)) {
        await act(async () => { await vi.advanceTimersByTimeAsync(50); });
        ms += 50;
      }
      expect(m.cover.open).toHaveBeenCalledTimes(1);
      cleanup();
      return ms;
    };
    const alone = await opensAt(false);
    expect(await opensAt(true)).toBeGreaterThanOrEqual(alone);
  });

  test('won and taken away at once: sent all the same, nothing throws, and nothing opens the cover after', async () => {
    const { m, last } = toTheStar();
    last();
    m.cover.open.mockClear();
    act(() => { m.takeAway(); });
    await fiveSeconds();
    await fiveSeconds();
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.cover.open).not.toHaveBeenCalled();
  });

  test('taken away in the middle, nothing throws and nothing opens the cover after', async () => {
    const m = mount();
    const c = climbOf();
    begin(m);
    follow(m, c, pathTo(climbOf(), 1));
    m.takeAway();
    await fiveSeconds();
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
  });
});

describe('what is kept', () => {
  test('that the reader has met the tower, once the title stands, with no best time yet', () => {
    const m = mount();
    expect(title(m)).not.toBeNull();
    expect(kept(m.id)).toMatchObject({ met: true, best: null });
    expect(kept(m.id)!.won).not.toBe(true);
  });

  /** A climb in which about a hundred seconds pass between the start and the star. */
  function slowClimb(m: Mounted) {
    const c = climbOf();
    begin(m);
    tick(100_000);
    const last = toTheLast(m, c);
    click(button(m, LABEL[last]));
  }

  for (const [what, before] of [['no best', null], ['a best of 500 seconds', 500]] as const) {
    test(`with ${what}, the climb's seconds from its start to the star become the best`, async () => {
      const id = freshId();
      if (before !== null) keep(id, { met: true, best: before });
      const m = mount({ id });
      tick(60_000);
      slowClimb(m);
      await fiveSeconds();
      expect(kept(id)!.best).toBeGreaterThanOrEqual(100);
      expect(kept(id)!.best).toBeLessThan(115);
    });
  }

  test('a slower climb does not change the best', async () => {
    const id = freshId();
    keep(id, { met: true, best: 5 });
    const m = mount({ id });
    slowClimb(m);
    await fiveSeconds();
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(kept(id)).toMatchObject({ met: true, best: 5 });
  });

  for (const [what, release] of [['never answers', () => new Promise(() => {})], ['is refused', async () => ({ ok: false, error: 'no' })]] as [string, Release][]) {
    test(`"won" is kept from the star while the release ${what}`, async () => {
      const m = mount({ release });
      climbUp(m);
      expect(kept(m.id)!.won).toBe(true);
      await fiveSeconds();
      expect(kept(m.id)!.won).toBe(true);
    });
  }

  test('"won" is gone once the release has answered yes', async () => {
    const m = mount();
    climbUp(m);
    await fiveSeconds();
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(kept(m.id)!.met).toBe(true);
    expect(kept(m.id)!.won).not.toBe(true);
  });

  test('a cover mounted where "won" is kept releases again and opens, with no climb', async () => {
    const id = freshId();
    keep(id, { met: true, best: 40, won: true });
    const m = mount({ id });
    await fiveSeconds();
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.release.mock.calls[0]![0]).toBe(id);
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(noGroup(m)).toBeNull();
  });

  test('a play already released as the cover mounts draws no tower, opens once and releases nothing', async () => {
    const m = mount({ released: true });
    await fiveSeconds();
    expect(m.cover.open).toHaveBeenCalledTimes(1);
    expect(m.release).not.toHaveBeenCalled();
    expect(title(m)).toBeNull();
    expect(noGroup(m)).toBeNull();
    expect(within(m.host()).queryByRole('button', { name: 'Climb in words' })).toBeNull();
  });
});

describe('reactions, where there is a deck', () => {
  test('the jump that comes down on one takes it, pressing its kind once', () => {
    const t = towerWith('jump');
    const m = mount({ config: { seed: t.seed }, deck: {} });
    begin(m);
    follow(m, climbOf({ seed: t.seed, can: anything }), t.keys);
    expect(status(m)).toContain(`You run into it: ${named(t.kind).name} is circling you.`);
    expect(m.press.mock.calls).toEqual([[t.kind]]);
    expect(button(m, 'Let go').getAttribute('aria-disabled')).not.toBe('true');
  });

  test('one on the other side is offered by name, taken once, and let go', () => {
    const t = towerWith('offered');
    const m = mount({ config: { seed: t.seed }, deck: {} });
    const c = climbOf({ seed: t.seed, can: anything });
    begin(m);
    follow(m, c, t.keys);
    expect(status(m)).toContain(`${named(t.kind).name} is on the other side.`);
    expect(buttonNames(m)).toContain(`Take ${named(t.kind).name}`);
    expect(m.press).not.toHaveBeenCalled();
    follow(m, c, ['use']);
    expect(m.press.mock.calls).toEqual([[t.kind]]);
    follow(m, c, ['letgo']);
    expect(status(m)).toBe(`You let go of ${named(t.kind).name}.`);
    expect(m.undo.mock.calls).toEqual([[t.kind]]);
  });

  test('a fall undoes what is held, each', () => {
    /* Nothing is sent here, so what is taken stays held, and three held is the cap. */
    const upTo3 = (c: () => Climbing) => () => c().held.length < 3;
    const climbing = (seed: number) => { const c: Climbing = climbOf({ seed, can: upTo3(() => c) }); return c; };
    const { seed, found } = seedWhere((s) => {
      const up = climbing(s);
      const keys = pathTo(up, 1);
      if (up.held.length === 0) return null;
      for (let step = 0; step < 12 && up.held.length > 0 && !up.climb.state().won; step++) {
        for (let waits = 0; waits <= 6; waits++) {
          for (const jump of ['hop', 'leap'] as const) {
            const c = climbing(s);
            for (const k of keys) c.climb.press(k);
            for (let i = 0; i < waits; i++) c.climb.press('wait');
            const held = c.held.map((h) => h.kind);
            const falls = c.climb.state().falls;
            if (held.length === 0) continue;
            c.climb.press(jump);
            if (c.climb.state().falls > falls) return { keys: [...keys, ...Array.from({ length: waits }, (): Key => 'wait'), jump], held };
          }
        }
        const k = up.next();
        up.climb.press(k);
        keys.push(k);
      }
      return null;
    });
    const m = mount({ config: { seed }, deck: {} });
    const c = climbing(seed);
    begin(m);
    follow(m, c, found.keys.slice(0, -1));
    expect(m.undo).not.toHaveBeenCalled();
    follow(m, c, found.keys.slice(-1));
    for (const kind of found.held) expect(status(m)).toContain(`${named(kind).name} got away.`);
    expect(m.undo.mock.calls.map(([k]) => k).sort()).toEqual([...found.held].sort());
  });

  const others = (kind: string) => KINDS.map((k) => k.key).filter((k) => k !== kind);
  const shut: readonly (readonly [string, (kind: string) => Deck])[] = [
    ['the reader cannot react', () => ({ canReact: false })],
    ['the kind is already sent', (k) => ({ own: [k] })],
    ['the kind is pending', (k) => ({ pending: [k] })],
    ['three others are sent, which is the cap', (k) => ({ own: others(k) })],
    ['sent and pending others make the cap', (k) => ({ own: others(k).slice(0, 2), pending: others(k).slice(2) })],
  ];
  for (const [what, deck] of shut) {
    for (const how of ['jump', 'offered'] as const) {
      test(`where ${what}, one ${how === 'jump' ? 'jumped into' : 'on the other side'} is not offered and not taken`, () => {
        const t = towerWith(how);
        const m = mount({ config: { seed: t.seed }, deck: deck(t.kind) });
        begin(m);
        follow(m, climbOf({ seed: t.seed }), t.keys);
        expect(buttonNames(m)).toContain('Nothing to do here');
        expect(status(m)).not.toContain(named(t.kind).name);
        expect(m.press).not.toHaveBeenCalled();
      });
    }
  }

  test('under the cap it is taken: two others sent', () => {
    const t = towerWith('jump');
    const m = mount({ config: { seed: t.seed }, deck: { own: others(t.kind).slice(0, 2) } });
    begin(m);
    follow(m, climbOf({ seed: t.seed, can: anything }), t.keys);
    expect(m.press.mock.calls).toEqual([[t.kind]]);
  });

  test('when a kind taken is dropped, neither pending nor the reader\'s own, it got away and is on its platform again', () => {
    const t = towerWith('offered');
    const m = mount({ config: { seed: t.seed }, deck: {} });
    const c = climbOf({ seed: t.seed, can: anything });
    begin(m);
    follow(m, c, t.keys);
    follow(m, c, ['use']);
    m.dropped();
    c.held.splice(0);
    expect(status(m)).toBe(`${named(t.kind).name} got away.`);
    expect(m.undo).not.toHaveBeenCalled();
    expect(button(m, 'Let go').getAttribute('aria-disabled')).toBe('true');
    expect(buttonNames(m)).toContain(`Take ${named(t.kind).name}`);
    follow(m, c, ['use']);
    expect(m.press.mock.calls).toEqual([[t.kind], [t.kind]]);
  });

  test('when a kind taken is no longer pending and is the reader\'s own, the status says it was sent', () => {
    const t = towerWith('jump');
    const m = mount({ config: { seed: t.seed }, deck: {} });
    begin(m);
    follow(m, climbOf({ seed: t.seed, can: anything }), t.keys);
    expect(status(m)).not.toContain('sent.');
    m.sent(t.kind);
    expect(status(m)).toBe(`${named(t.kind).name} sent.`);
  });
});

describe('in a moment', () => {
  test('nothing kept is read: a kept "won" is no win', async () => {
    const id = freshId();
    keep(id, { met: true, best: 40, won: true });
    const before = localStorage.getItem(keyOf(id));
    const m = mount({ id, moment: true });
    await fiveSeconds();
    expect(title(m)).not.toBeNull();
    expect(m.release).not.toHaveBeenCalled();
    expect(m.cover.open).not.toHaveBeenCalled();
    expect(localStorage.getItem(keyOf(id))).toBe(before);
  });

  test('nothing is written and nothing released, and the star still opens the cover', async () => {
    const m = mount({ moment: true });
    const c = climbOf();
    begin(m);
    for (let n = 0; n < 200 && !c.climb.state().won; n++) {
      const k = c.next();
      c.climb.press(k);
      go(m, LABEL[k]);
    }
    expect(c.climb.state().won).toBe(true);
    await fiveSeconds();
    expect(m.cover.open).toHaveBeenCalled();
    expect(m.release).not.toHaveBeenCalled();
    expect(localStorage.getItem(keyOf(m.id))).toBeNull();
  });

  test('reactions are offered though there is no deck', () => {
    const t = towerWith('offered');
    const m = mount({ config: { seed: t.seed }, moment: true });
    begin(m);
    follow(m, climbOf({ seed: t.seed, can: anything }), t.keys);
    expect(buttonNames(m)).toContain(`Take ${named(t.kind).name}`);
  });

  test('one taken is held five seconds and then let go, and the status says nothing of it', () => {
    const t = towerWith('offered');
    const m = mount({ config: { seed: t.seed }, moment: true });
    const c = climbOf({ seed: t.seed, can: anything });
    begin(m);
    follow(m, c, t.keys);
    follow(m, c, ['use']);
    const before = status(m);
    const said = history(m);
    const letGo = () => button(m, 'Let go').getAttribute('aria-disabled');
    tick(4000);
    expect(letGo()).not.toBe('true');
    tick(2000);
    expect(letGo()).toBe('true');
    expect(status(m)).toBe(before);
    expect(history(m)).toBe(said);
    go(m, 'Let go');
    expect(status(m)).toBe(before);
  });

  test('as many are held at once as the cap: the next is not offered and not taken', () => {
    const cap = 3;
    /* Up to the fifth platform, taking each that is offered, on a tower where that is done without a fall. */
    const climbing = (seed: number) => { const c: Climbing = climbOf({ seed, can: () => c.held.length < cap }); return c; };
    const { seed, found: keys } = seedWhere((s) => {
      const c = climbing(s);
      const path: Key[] = [];
      while (c.climb.state().on < 4) {
        if (path.length > 60 || c.climb.state().falls > 0) return null;
        const k: Key = c.climb.use()?.does === 'take' ? 'use' : c.next();
        c.climb.press(k);
        path.push(k);
      }
      return c.climb.state().falls === 0 && c.held.length === cap ? path : null;
    });
    const m = mount({ config: { seed }, moment: true });
    const c = climbing(seed);
    begin(m);
    follow(m, c, keys);
    const fourth = c.items.find((i) => i.platform === 4)!.kind;
    expect(c.held.map((h) => h.kind)).not.toContain(fourth);
    expect(buttonNames(m)).toContain('Nothing to do here');
    expect(status(m)).not.toContain(named(fourth).name);
  });
});

describe('settling', () => {
  test('ends not busy, once the title stands and after the cover is taken away', () => {
    const m = mount();
    expect(title(m)).not.toBeNull();
    expect(m.settling.mock.lastCall).toEqual([false]);
    m.takeAway();
    expect(m.settling.mock.lastCall).toEqual([false]);
  });
});
