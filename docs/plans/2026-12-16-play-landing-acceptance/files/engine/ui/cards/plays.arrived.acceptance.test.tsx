/**
 * Acceptance (the play landing plan, Task 3): `Plays.add(acts, { arrived: true })` tells the landings of the store which
 * plays arrived. A .tsx file because plays.ts imports a .tsx module, which node's own runner cannot load: it runs under vitest.
 */
import { describe, expect, test } from 'vitest';
import { createPlays } from './plays.ts';
import { landingsOf } from './landings.ts';

type Plays = ReturnType<typeof createPlays>;
type Act = Parameters<Plays['add']>[0][number];

const POST = '11111111-0000-4000-8000-000000000001';
const THREAD = '44444444-0000-4000-8000-000000000001';
let n = 0;
const act = (over: Partial<Act> & { payload?: Record<string, unknown> } = {}): Act => ({
  id: `22222222-0000-4000-8000-${String(++n).padStart(12, '0')}`, character: '33333333-0000-4000-8000-000000000001', kind: 'card', thread: THREAD,
  targetActId: POST, seq: null, createdAt: '2026-10-29T21:16:00.000Z', payload: { card: 'whoops', layer: 1, message: 'oops', config: {} },
  currentPayload: {}, editedAt: null, shownEditedAt: null, ...over,
} as Act);
const set = (over: Partial<Act> = {}): Act => act({ kind: 'set', payload: {}, ...over });
const end = (target: string): Act => act({ kind: 'card_end', targetActId: target, payload: { why: 'reversed', by: 'admin' } });
const thread = (over: Record<string, unknown> = {}): Act => act({ payload: { card: 'sparkly', reach: 'thread', thread: THREAD, ends: '2099-01-01T00:00:00.000Z', ...over } });

/** A store with a host framed on POST. */
function hosted() {
  const plays = createPlays();
  const landings = landingsOf(plays);
  landings.join(POST, { homes: [], rank: 0 });
  landings.framed(POST, true);
  return { plays, landings };
}
const arrived = { arrived: true } as const;
const none = (l: ReturnType<typeof landingsOf>, post = POST) => { expect(l.state(post).run).toBeNull(); expect(l.state(post).withheld.size).toBe(0); };

describe('add with arrived, as on main', () => {
  test('[holds] returns what add returns and stores the same plays', () => {
    const a = createPlays();
    const b = createPlays();
    const first = act();
    const second = act();
    expect(a.add([first, second])).toBe(b.add([first, second], arrived));
    expect(a.add([first])).toBe(b.add([first], arrived));
    expect(b.get(POST).plays.map((p) => p.id)).toEqual(a.get(POST).plays.map((p) => p.id));
    expect(b.get(POST).plays.map((p) => p.id)).toEqual([first.id, second.id]);
  });

  test('[holds] a card_end for a play the store holds marks it reversed', () => {
    const plays = createPlays();
    const play = act();
    plays.add([play]);
    expect(plays.add([end(play.id)], arrived)).toBe(true);
    expect(plays.get(POST).plays.find((p) => p.id === play.id)?.reversed).toBe(true);
  });
});

describe('a play that arrived lands', () => {
  test('a card Act on a post, arrived: the run is the Act, index 0, leading, flying', () => {
    const { plays, landings } = hosted();
    const a = act();
    plays.add([a], arrived);
    expect(landings.state(POST).run).toEqual({ play: a.id, index: 0, lead: true, phase: 'flying' });
  });

  test('the same Act with no options lands nothing', () => {
    const { plays, landings } = hosted();
    plays.add([act()]);
    none(landings);
  });

  test('the same Act with older and arrived lands nothing', () => {
    const { plays, landings } = hosted();
    plays.add([act()], { older: true, arrived: true });
    none(landings);
  });

  test('a play added by a plain add, then again with arrived, lands nothing: it was not new', () => {
    const { plays, landings } = hosted();
    const a = act();
    plays.add([a]);
    plays.add([a], arrived);
    none(landings);
  });

  test('the same Act twice in one arrived call is one landing', () => {
    const { plays, landings } = hosted();
    const a = act();
    plays.add([a, a], arrived);
    expect(landings.state(POST).run?.play).toBe(a.id);
    landings.done(POST);
    none(landings);
  });

  test('the same Act in two arrived calls is one landing', () => {
    const { plays, landings } = hosted();
    const a = act();
    plays.add([a], arrived);
    plays.add([a], arrived);
    landings.done(POST);
    none(landings);
  });

  test('a card_end for a play the store holds lands nothing', () => {
    const { plays, landings } = hosted();
    const a = act();
    plays.add([a]);
    plays.add([end(a.id)], arrived);
    none(landings);
  });

  test('a card_end that arrives first, then its play arrived, lands nothing: a play that arrives already ended does not land', () => {
    const { plays, landings } = hosted();
    const a = act();
    plays.add([end(a.id)], arrived);
    plays.add([a], arrived);
    none(landings);
  });

  test('a set Act (a card set face down) on a post lands, as the set\'s id', () => {
    const { plays, landings } = hosted();
    const s = set();
    plays.add([s], arrived);
    expect(landings.state(POST).run).toEqual({ play: s.id, index: 0, lead: true, phase: 'flying' });
  });

  test('a card Act of a play beyond a post lands on a host whose homes hold the thread\'s id, index 0, leading', () => {
    const plays = createPlays();
    const landings = landingsOf(plays);
    landings.join('thread-host', { homes: [THREAD], rank: 0 });
    landings.framed('thread-host', true);
    const t = thread();
    plays.add([t], arrived);
    expect(landings.state('thread-host').run).toEqual({ play: t.id, index: 0, lead: true, phase: 'flying' });
    expect(landings.state(POST).run).toBeNull();
  });

  test('a play that arrives marked untaken lands as any play', () => {
    const { plays, landings } = hosted();
    const a = act({ untaken: true } as Partial<Act>);
    plays.add([a], arrived);
    expect(landings.state(POST).run).toEqual({ play: a.id, index: 0, lead: true, phase: 'flying' });
  });

  test('two different card Acts on a post in one call: the first runs, the second is withheld and runs after done', () => {
    const { plays, landings } = hosted();
    const a = act();
    const b = act();
    plays.add([a, b], arrived);
    expect(landings.state(POST).run?.play).toBe(a.id);
    expect([...landings.state(POST).withheld].sort()).toEqual([a.id, b.id].sort());
    landings.done(POST);
    expect(landings.state(POST).run).toEqual({ play: b.id, index: 0, lead: true, phase: 'flying' });
  });

  test('returns true for a new play, as on main, and the landing is on the store it was added to alone', () => {
    const { plays, landings } = hosted();
    const other = createPlays();
    const otherLandings = landingsOf(other);
    otherLandings.join(POST, { homes: [], rank: 0 });
    otherLandings.framed(POST, true);
    expect(plays.add([act()], arrived)).toBe(true);
    expect(landings.state(POST).run).not.toBeNull();
    none(otherLandings);
  });
});

describe('an Act that is no play arrives nowhere', () => {
  for (const options of [undefined, arrived] as const) {
    const how = options ? 'with arrived' : 'with no options';
    test(`a spring, a take-back, an open_gift and other Acts land nothing, ${how}`, () => {
      const { plays, landings } = hosted();
      const back = set();
      const gift = act();
      plays.add([back, gift]); // held, and landed nothing
      landings.done(POST);
      none(landings);
      const acts: Act[] = [
        act({ kind: 'spring', payload: { card: 'snare', set: back.id, trigger: 'cast', outcome: { do: 'payout' } } }),
        act({ kind: 'take_back', payload: { set: back.id } }),
        act({ kind: 'open_gift', targetActId: gift.id, payload: {} }),
        act({ kind: 'post', payload: {} }),
        act({ payload: {} }), // a card with no card in it
        act({ targetActId: null }), // a card with no post
      ];
      plays.add(acts, options);
      none(landings);
    });
  }

  test('with no host joined, an arrived play changes nothing a host could later see', () => {
    const plays = createPlays();
    plays.add([act(), thread()], arrived);
    const landings = landingsOf(plays);
    landings.join(POST, { homes: [THREAD], rank: 0 });
    landings.framed(POST, true);
    none(landings);
  });
});
