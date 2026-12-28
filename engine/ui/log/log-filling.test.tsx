/**
 * The log's older pages and the tab that fills itself (docs/plans/2026-12-27-log-page-reads-plan.md, Task 3), past what its acceptance tests
 * hold: a tab changed or a page left while a read is out, StrictMode, focus and motion as lines arrive by themselves, a failure per opening
 * of a tab, what an older page's lines name, and the in-memory backend's newest settlement where crowd pay alone holds it.
 */
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Act, Log, LogPage } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { joinPages } from '../data/log-page.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { loadLog } from '../glass-docs.ts';
import { LogScreen } from './Log.tsx';
import { SettlementScreen } from './Settlement.tsx';
import type { LogData } from './lines.ts';
import { useLog } from './useLog.ts';

const entered = vi.hoisted(() => ({ calls: [] as Element[] }));
vi.mock('motion/react', async (orig) => ({
  ...(await orig<typeof import('motion/react')>()),
  animate: (el: Element) => { entered.calls.push(el); return { then: () => {}, stop: () => {} }; },
}));

afterEach(() => { cleanup(); entered.calls.length = 0; });

const DAY = (d: number, m = 0) => Date.UTC(2026, 9, d, 12, m);
const iso = (ms: number) => new Date(ms).toISOString();
const cursor = (n: number) => iso(DAY(25 - n));
const empty: Log = { settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], before: null };

let serial = 0;
const closes = (character: string, n: number, word: string) => Array.from({ length: n }, (_, i) => ({
  act: `close-${++serial}`, character, at: iso(DAY(20, 600 - serial)), place: { kind: 'post' as const, thread: 'th', seq: 3, title: 'A thread' }, poll: `poll-${serial}`, question: `${word} ${i + 1}?`,
}));
const grant = () => [{ settlement: null, kind: 'grant' as const, change: 100, overflow: 0, floored: 0, balanceAfter: 100, ref: null, at: iso(DAY(19, 900 - ++serial)) }];

async function world() {
  const fake = buildWorld();
  const { seed } = fake;
  seed.season({ number: 1, startsAt: iso(DAY(1)) });
  const me = seed.account('me');
  const busy = seed.character(me, 'Busy', 'heel', { at: DAY(2) });
  const quiet = seed.character(me, 'Quiet', 'face', { at: DAY(3) });
  const mute = seed.character(me, 'Mute', 'face', { at: DAY(4) });
  fake.signInAs(me);
  const base = await fake.logPage(null);
  const page = (rows: Partial<Log>, before: string | null, more: Partial<LogPage> = {}): LogPage =>
    ({ ...base, log: { ...empty, ...rows, before }, acts: [], states: {}, people: [], threads: [], boards: [], turns: [], newestSettlement: null, ...more });
  /** `n` pages after a first with twenty of Busy's lines, each holding one line of no character. */
  const thin = (n: number) => [page({ pollCloses: closes(busy, 20, 'Busy') }, cursor(0)), ...Array.from({ length: n }, (_, i) => page({ wallet: grant() }, i + 1 === n ? null : cursor(i + 1)))];
  return { fake, me, busy, quiet, mute, page, thin };
}

/** The fake with `logPage` answering `pages` by cursor; `held` answers wait until `release(n)`. */
function paged(fake: Fake, pages: readonly LogPage[], held: (n: number) => boolean = () => false) {
  const waiting = new Map<number, (fail?: boolean) => void>();
  const logPage = vi.fn(async (before?: string | null) => {
    const n = before == null ? 0 : pages.findIndex((_, i) => cursor(i) === before) + 1;
    if (held(n)) await new Promise<void>((resolve, reject) => waiting.set(n, (fail) => (fail ? reject(new Error('down')) : resolve())));
    return pages[n]!;
  });
  return {
    api: { ...fake, logPage } as unknown as Fake, logPage,
    asked: () => logPage.mock.calls.map(([b]) => b),
    release: (n: number, fail = false) => act(async () => { waiting.get(n)!(fail); }),
  };
}

async function show(fake: Fake, api: Fake, first: LogPage, state?: unknown, wrap: (el: ReactElement) => ReactElement = (el) => el) {
  const view = renderIn(api, wrap(<LogScreen doc={{ page: first, estimate: null }} />), { path: '/log', boot: await fake.boot(), state });
  await screen.findByRole('table');
  return view;
}
const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Whose log' })).getByRole('button', { name });
const older = () => screen.queryByRole('button', { name: 'Show older lines' });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 100)); });
const cursors = (from: number, n: number) => Array.from({ length: n }, (_, i) => cursor(from + i));
const reads = async (b: { asked: () => unknown[] }, n: number) => { await waitFor(() => expect(b.asked()).toHaveLength(n)); await settle(); expect(b.asked()).toHaveLength(n); };

describe('a tab changed or a page left while a read is out', () => {
  test('the read is kept, and the new tab counts five reads of its own', async () => {
    const w = await world();
    const pages = w.thin(9);
    const b = paged(w.fake, pages, (n) => n === 1);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await reads(b, 1);
    fireEvent.click(tab('Mute'));
    await reads(b, 1);
    await b.release(1);
    await reads(b, 6);
    expect(b.asked()).toEqual(cursors(0, 6));
    expect(screen.getByRole('table').querySelectorAll('tbody tr[data-kb-kind="grant"]')).toHaveLength(6);
  });

  test('a page unmounted while a read is out starts no more', async () => {
    const w = await world();
    const pages = w.thin(5);
    const b = paged(w.fake, pages, (n) => n === 1);
    const view = await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await reads(b, 1);
    view.unmount();
    await b.release(1);
    await reads(b, 1);
  });

  test('a page on its way out, inert, reads nothing by itself', async () => {
    const w = await world();
    const pages = w.thin(5);
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!, { character: w.quiet }, (el) => <div inert>{el}</div>);
    await reads(b, 0);
  });

  test('under StrictMode each read is made once, five in all', async () => {
    const w = await world();
    const pages = w.thin(8);
    const b = paged(w.fake, pages);
    /* A settlement to open wants a read at the first effect, which StrictMode runs twice before anything has rendered again. */
    /* At the root, where StrictMode doubles effects: a nested one does not. */
    configure({ reactStrictMode: true });
    try {
      await show(w.fake, b.api, pages[0]!, { open: 7 });
      await reads(b, 5);
    } finally {
      configure({ reactStrictMode: false });
    }
    expect(b.asked()).toEqual(cursors(0, 5));
  });
});

describe('focus and motion while a tab fills', () => {
  test('a fill moves no focus and plays no entrance on its lines', async () => {
    const w = await world();
    const pages = w.thin(2);
    const b = paged(w.fake, pages, (n) => n === 2);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await reads(b, 2);
    act(() => tab('Quiet').focus());
    entered.calls.length = 0;
    await b.release(2);
    await waitFor(() => expect(older()).toBeNull());
    expect(document.activeElement).toBe(tab('Quiet'));
    expect(entered.calls.filter((el) => el.tagName === 'TR')).toEqual([]);
    expect(document.querySelector('[data-kb-entering]')).toBeNull();
  });

  test('where Show older lines holds focus as the last page takes it away, focus moves to the table', async () => {
    const w = await world();
    const pages = w.thin(2);
    const b = paged(w.fake, pages, (n) => n === 2);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await reads(b, 2);
    expect(older()).toHaveAttribute('aria-busy', 'true');
    act(() => older()!.focus());
    await b.release(2);
    await waitFor(() => expect(screen.getByRole('table')).toHaveFocus());
  });

  test('a press that leaves more to read does not move the focus a later fill finds elsewhere', async () => {
    const w = await world();
    const pages = w.thin(3);
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!, { character: w.busy });
    fireEvent.click(older()!);
    await waitFor(() => expect(older()).not.toHaveAttribute('aria-busy'));
    act(() => tab('Quiet').focus());
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(older()).toBeNull());
    expect(screen.getByRole('table')).not.toHaveFocus();
  });
});

describe('a document that changes', () => {
  /** The log's page over a document the test can change. */
  async function changing(w: Awaited<ReturnType<typeof world>>, api: Fake, first: LogPage, state: unknown) {
    let change!: (page: LogPage) => void;
    function Page() {
      const [doc, setDoc] = useState({ page: first, estimate: null });
      change = (page) => setDoc({ page, estimate: null });
      return <LogScreen doc={doc} />;
    }
    renderIn(api, <Page />, { path: '/log', boot: await w.fake.boot(), state });
    await screen.findByRole('table');
    return (page: LogPage) => act(async () => { change(page); });
  }

  test('while an older page is out: the old document\'s lines never join the new one', async () => {
    const w = await world();
    const first = w.page({ pollCloses: closes(w.busy, 20, 'First') }, cursor(0));
    const b = paged(w.fake, [first, w.page({ pollCloses: closes(w.busy, 1, 'Stale') }, null)], (n) => n === 1);
    const change = await changing(w, b.api, first, { character: w.busy });
    fireEvent.click(older()!);
    await reads(b, 1);
    await change(w.page({ pollCloses: closes(w.busy, 20, 'Second') }, cursor(1)));
    await b.release(1);
    await settle();
    expect(screen.getByText(/Second 1\?/)).toBeInTheDocument();
    expect(screen.queryByText(/Stale/)).toBeNull();
    expect(older()).not.toHaveAttribute('aria-busy', 'true');
  });

  test('starts the open tab\'s filling anew, after its five reads', async () => {
    const w = await world();
    const pages = w.thin(12);
    const b = paged(w.fake, pages);
    const change = await changing(w, b.api, pages[0]!, { character: w.quiet });
    await reads(b, 5);
    await change({ ...pages[0]! });
    await reads(b, 10);
  });
});

describe('a read that fails', () => {
  test('stops that opening of the tab only: another tab, and the same one opened anew, each try again once', async () => {
    const w = await world();
    const pages = w.thin(5);
    const logPage = vi.fn(async (before?: string | null) => { if (before != null) throw new Error('down'); return pages[0]!; });
    await show(w.fake, { ...w.fake, logPage } as unknown as Fake, pages[0]!);
    const asked = () => logPage.mock.calls.length;
    for (const [name, n] of [['Quiet', 1], ['Mute', 2], ['Quiet', 3]] as const) {
      fireEvent.click(tab(name));
      await waitFor(() => expect(asked()).toBe(n));
      await settle();
      expect(asked()).toBe(n);
    }
    expect(screen.getByText(/The older lines could not be read\. Try again\./)).toBeInTheDocument();
  });

  test('a press that fails after the filling\'s five reads is not tried again', async () => {
    const w = await world();
    const pages = w.thin(8);
    const b = paged(w.fake, pages, (n) => n === 6);
    await show(w.fake, b.api, pages[0]!, { character: w.quiet });
    await reads(b, 5);
    fireEvent.click(older()!);
    await b.release(6, true);
    await reads(b, 6);
  });
});

describe('a read that fails in the opening it lands in', () => {
  test('stops a tab switched to while it was out, which made no read of its own', async () => {
    const w = await world();
    const b = paged(w.fake, w.thin(5), (n) => n === 1);
    await show(w.fake, b.api, w.thin(5)[0]!, { character: w.quiet });
    await reads(b, 1);
    fireEvent.click(tab('Mute'));
    await b.release(1, true);
    await reads(b, 1);
    expect(screen.getByText(/The older lines could not be read\. Try again\./)).toBeInTheDocument();
    /* Opened anew, the tab tries again. */
    fireEvent.click(tab('Quiet'));
    await reads(b, 2);
  });

  test('stops it for good: a press that then succeeds reads one page', async () => {
    const w = await world();
    const pages = w.thin(5);
    const b = paged(w.fake, pages, (n) => n === 1);
    await show(w.fake, b.api, pages[0]!, { character: w.quiet });
    await reads(b, 1);
    await b.release(1, true);
    fireEvent.click(older()!);
    await b.release(1);
    await reads(b, 2);
  });
});

describe('the settlement the navigation asked to open', () => {
  /** Settlement 7, ended on the 18th, known by its crowd pay alone: no lines. */
  const copy = { id: 7, startsAt: iso(DAY(17)), endsAt: iso(DAY(18)), sharesKept: true, lines: [] };

  test('is read on to past a copy with no lines, until the pages read reach past its end', async () => {
    const w = await world();
    const pages = w.thin(8).map((p, n) => (n === 0 ? { ...p, log: { ...p.log, settlements: [copy] } } : p));
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!, { open: 7, character: w.busy });
    await reads(b, 5);
  });

  test('a copy with no lines counts once the pages read reach past its end', async () => {
    const w = await world();
    const first = w.page({ settlements: [copy], pollCloses: closes(w.busy, 20, 'Busy') }, iso(DAY(17)));
    const b = paged(w.fake, [first]);
    await show(w.fake, b.api, first, { open: 7 });
    await reads(b, 0);
  });
});

describe('what an older page names', () => {
  test('its people, staff among them, thread and board titles, saves\' states and boxes join what is held', async () => {
    const w = await world();
    const first = w.page({}, cursor(0), {
      people: [{ id: 'a', name: 'Ana' }] as unknown as LogPage['people'], threads: [{ id: 't0', title: 'First thread' }] as unknown as LogPage['threads'],
      states: { p0: { state: 1, savedAt: iso(DAY(20)) } }, gives: [{ box: 'b0', how: 'give', card: 'blot', gear: null }],
    });
    const next = w.page({}, null, {
      people: [{ id: 'g', name: 'Gloomba', staff: 'mod' }, { id: w.busy, name: 'Never taken' }] as unknown as LogPage['people'],
      threads: [{ id: 't1', title: 'Old thread' }] as unknown as LogPage['threads'], boards: [{ id: 'bd', name: 'Karts' }] as unknown as LogPage['boards'],
      states: { p1: { state: 2, savedAt: iso(DAY(19)) } }, gives: [{ box: 'b1', how: 'spring', card: null, gear: 'hat' }],
      acts: [{ id: 'x1', kind: 'post', character: 'g', thread: 't1', targetActId: null, seq: 1, createdAt: iso(DAY(19)), payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null }],
    });
    const b = paged(w.fake, [first, next]);
    const mine = await w.fake.myCharacters();
    const doc = { page: first, estimate: null };
    let read!: () => unknown;
    let data!: LogData;
    function Probe() {
      const log = useLog(b.api, doc, mine, null);
      data = log.data;
      read = log.older;
      return null;
    }
    renderIn(b.api, <Probe />, { path: '/log' });
    await act(async () => { expect(read()).toBe(true); expect(read()).toBe(false); });
    expect(b.asked()).toEqual([cursor(0)]);
    expect([...data.names]).toEqual([['a', 'Ana'], ['g', 'Gloomba']]);
    expect([...data.staff!]).toEqual(['g']);
    expect([...data.titles]).toEqual([['t0', 'First thread'], ['t1', 'Old thread'], ['bd', 'Karts']]);
    expect([...data.states]).toEqual([['p0', 1], ['p1', 2]]);
    expect([...data.gives!.keys()]).toEqual(['b0', 'b1']);
    expect(data.acts.has('x1')).toBe(true);
    /* Nothing older is left, so there is no read to start. */
    expect(read()).toBe(false);
  });
});

describe('what an older page\'s lines name past the page', () => {
  const at = iso(DAY(18));
  const deed = (id: string, kind: Act['kind'], character: string, over: Partial<Act> = {}): Act =>
    ({ id, kind, character, thread: 'th', targetActId: null, seq: null, createdAt: at, payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null, ...over });
  const play = (act: string, more: object = {}) => ({ card: 'whoops', kind: 'played' as const, act, price: 0, at, ...more });
  /** The older page `next` after a first with no lines, read through a backend that holds `held` and the names `ids` have. */
  async function read(w: Awaited<ReturnType<typeof world>>, next: Partial<LogPage>, log: Partial<Log>, held: readonly Act[], unnamed = false) {
    const first = w.page({}, cursor(0));
    const b = paged(w.fake, [first, w.page(log, null, next)]);
    const actsById = vi.fn(async (ids: readonly string[]) => held.filter((a) => ids.includes(a.id)));
    const characters = vi.fn(async (ids: readonly string[]) => unnamed ? Promise.reject(new Error('down')) : ids.map((id) => ({ id, name: `Name of ${id}`, ...(id === 'mod' ? { staff: 'mod' } : {}) })));
    const api = { ...b.api, actsById, characters, actsCutting: async () => [] } as unknown as Fake;
    const mine = await w.fake.myCharacters();
    const doc = { page: first, estimate: null };
    let log1!: ReturnType<typeof useLog>;
    function Probe() { log1 = useLog(api, doc, mine, null); return null; }
    renderIn(api, <Probe />, { path: '/log' });
    await act(async () => { log1.older(); });
    await waitFor(() => expect(log1.olderState).not.toBe('loading'));
    return { log: log1, actsById, characters };
  }

  test('the spring that locked the caster out and the post it sat on, with who set it', async () => {
    const w = await world();
    const r = await read(w, { acts: [deed('p1', 'card', w.quiet, { payload: { card: 'whoops', lockedOut: 'sp1' } })] }, { cards: [play('p1')] },
      [deed('sp1', 'spring', 'mod', { targetActId: 'post1', payload: { did: 'lockedOut' } }), deed('post1', 'post', 'ana', { seq: 3 })]);
    expect([...r.log.data.acts.keys()]).toEqual(expect.arrayContaining(['p1', 'sp1', 'post1']));
    expect([r.log.data.names.get('mod'), r.log.data.names.get('ana')]).toEqual(['Name of mod', 'Name of ana']);
    expect(r.log.data.staff!.has('mod')).toBe(true);
    expect(r.actsById.mock.calls.map(([ids]) => ids)).toEqual([['sp1'], ['post1']]);
  });

  test('no Act that is on the page already is asked for', async () => {
    const w = await world();
    const r = await read(w, { acts: [deed('p1', 'card', w.quiet, { payload: { card: 'whoops', lockedOut: 'sp1' } }), deed('post1', 'post', w.busy, { seq: 3 })] }, { cards: [play('p1')] },
      [deed('sp1', 'spring', w.busy, { targetActId: 'post1', payload: { did: 'lockedOut' } })]);
    expect(r.actsById.mock.calls.map(([ids]) => ids)).toEqual([['sp1']]);
  });

  test('the Gimmick a cut names and the open that landed a gift', async () => {
    const w = await world();
    const r = await read(w, { acts: [deed('c1', 'card', 'ana', { payload: { card: 'whoops', cut: { play: 'g1', card: 'whoops' } } }), deed('gift', 'card', 'ana', { payload: { card: 'whoops', opened: 'open1' } })] }, {},
      [deed('g1', 'card', w.quiet), deed('open1', 'open_gift', w.quiet)]);
    expect([r.log.data.acts.has('g1'), r.log.data.acts.has('open1')]).toEqual([true, true]);
  });

  test('the characters a face-down card waits for, and none that is the player\'s or already named', async () => {
    const w = await world();
    const r = await read(w, { people: [{ id: 'ana', name: 'Ana' }] as unknown as LogPage['people'] }, { cards: [play('s1', { who: ['bo', 'ana', w.busy] })] }, []);
    expect(r.characters.mock.calls).toEqual([[['bo']]]);
    expect(r.log.data.names.get('bo')).toBe('Name of bo');
    expect(r.actsById).not.toHaveBeenCalled();
  });

  test('a name that cannot be read leaves the page read, in plain words', async () => {
    const w = await world();
    const r = await read(w, {}, { cards: [play('s1', { who: ['bo'] })] }, [], true);
    expect([r.log.olderState, r.log.data.log.cards.length, r.log.data.names.has('bo')]).toEqual(['idle', 1, false]);
  });

  test('over a hundred of them are asked for a hundred at a time', async () => {
    const w = await world();
    const r = await read(w, {}, { cards: [play('s1', { who: Array.from({ length: 101 }, (_, i) => `c${i}`) })] }, []);
    expect(r.characters.mock.calls.map(([ids]) => ids.length)).toEqual([100, 1]);
    expect([r.log.data.names.get('c99'), r.log.data.names.get('c100')]).toEqual(['Name of c99', 'Name of c100']);
  });

  test('a page that names nothing past itself makes no other read', async () => {
    const w = await world();
    const r = await read(w, {}, { wallet: grant() }, []);
    expect([r.actsById.mock.calls.length, r.characters.mock.calls.length, r.log.olderState]).toEqual([0, 0, 'idle']);
  });
});

describe('the summary of a settlement applied late, with a page of lines since its end', () => {
  const E = iso(DAY(18));
  const FROM = iso(DAY(19));
  const newest = { endsAt: E, from: FROM };
  const copy = { id: 9, startsAt: iso(DAY(17)), endsAt: E, sharesKept: true, lines: [] };
  const pay = { settlement: 9, kind: 'settlement' as const, change: 40, overflow: 0, floored: 0, balanceAfter: 140, ref: null, at: FROM };
  /** The document over a first page of lines newer than the settlement's pay, a second from the pay that ends at `before`, and a third from the settlement's end. */
  async function load(before: string | null, third: 'reads' | 'fails' = 'reads') {
    const w = await world();
    const lines = [{ character: w.busy, reason: 'heel.drewHeat', amount: 50, shares: [] }];
    const logPage = vi.fn(async (at: string | null) => {
      if (at === null) return w.page({ pollCloses: closes(w.busy, 1, 'New') }, iso(DAY(20)), { newestSettlement: newest });
      if (at === FROM) {
        return w.page({ settlements: [copy], wallet: [pay], crowd: [{ settlement: 9, act: 'posted', amount: 40 }] as unknown as NonNullable<Log['crowd']>, pollCloses: closes(w.busy, 1, 'Between') }, before,
          { newestSettlement: newest, acts: [{ id: 'posted' }] as unknown as LogPage['acts'], people: [{ id: 'ana', name: 'Ana' }] as unknown as LogPage['people'] });
      }
      if (third === 'fails') throw new Error('down');
      return w.page({ settlements: [{ ...copy, lines }] }, null, { newestSettlement: newest, acts: [{ id: 'posted' }, { id: 'older' }] as unknown as LogPage['acts'], people: [{ id: 'bo', name: 'Bo' }] as unknown as LogPage['people'] });
    });
    const api = { ...w.fake, logPage, actsById: async () => [], actsCutting: async () => [] } as unknown as Fake;
    return { w, logPage, api, doc: loadLog({ api, signedIn: () => true }, () => Promise.resolve()) };
  }
  type Doc = { readonly page: LogPage; readonly settled: LogPage; readonly estimate: null };

  test('is read once more from the settlement\'s end, and says what it scored and the crowd\'s pay', async () => {
    const got = await load(iso(DAY(18, 30)));
    const doc = await got.doc as Doc;
    expect(got.logPage.mock.calls).toEqual([[null], [FROM], [E]]);
    expect(doc.settled.log.settlements.map((s) => [s.id, s.lines.length])).toEqual([[9, 1]]);
    expect([doc.settled.log.wallet.map((r) => r.settlement), doc.settled.log.crowd?.length, doc.settled.log.before]).toEqual([[9], 1, null]);
    expect([doc.settled.acts.map((a) => a.id), doc.settled.people.map((c) => c.id)]).toEqual([['posted', 'older'], ['ana', 'bo']]);
    /* My log draws the first page alone, as ever. */
    expect(doc.page.log.settlements).toEqual([]);
    renderIn(got.w.fake, <SettlementScreen doc={doc} />, { path: '/log/settlement', boot: await got.w.fake.boot() });
    await screen.findByRole('link', { name: 'Open my log' });
    expect(document.body.textContent).not.toMatch(/Nothing has settled|Nothing was settled for Busy/);
  });

  test('is read again where the second page stops at the settlement\'s very end, and not where it goes past it', async () => {
    const at = await load(E);
    await at.doc;
    expect(at.logPage.mock.calls).toEqual([[null], [FROM], [E]]);
    const past = await load(iso(DAY(17)));
    await past.doc;
    expect(past.logPage.mock.calls).toEqual([[null], [FROM]]);
  });

  test('does not load where that read fails, so it never says that nothing settled', async () => {
    await expect((await load(iso(DAY(18, 30)), 'fails')).doc).rejects.toThrow('down');
  });
});

describe('two pages joined for the summary', () => {
  test('hold what the lines of both name, each once and the newer\'s copy kept', async () => {
    const w = await world();
    const named = (id: string, name: string) => ({ id, name });
    const page = (who: string, only: string, before: string | null): LogPage => w.page({}, before, {
      people: [named('both', who), named(only, who)], threads: [named('both', who), named(only, who)], boards: [named('both', who), named(only, who)],
      acts: [named('both', who), named(only, who)], states: { both: { state: who === 'new' ? 1 : 2 }, [only]: { state: 3 } }, gives: [{ box: only, how: 'give', card: 'blot', gear: null }],
    } as unknown as Partial<LogPage>);
    const newer = page('new', 'n', cursor(1));
    const both = joinPages(newer, page('old', 'o', cursor(2)));
    for (const field of ['people', 'threads', 'boards', 'acts'] as const) expect(both[field], field).toEqual([named('both', 'new'), named('n', 'new'), named('o', 'old')]);
    expect(both.states).toEqual({ both: { state: 1 }, n: { state: 3 }, o: { state: 3 } });
    expect([both.gives!.map((g) => g.box), both.log.before]).toEqual([['n', 'o'], cursor(2)]);
    const { gives: _a, ...bare } = newer;
    expect('gives' in joinPages(bare, bare)).toBe(false);
    expect(joinPages(newer, bare).gives).toHaveLength(1);
    expect(joinPages(bare, newer).gives).toHaveLength(1);
  });
});

describe('the in-memory backend\'s newest settlement', () => {
  test('crowd pay alone holds one: its end, and the pay\'s own wallet row after it', async () => {
    const w = await world();
    w.fake.seed.settle({ at: DAY(10), ledger: [{ character: w.busy, reason: 'heel.drewHeat', amount: 1 }] });
    w.fake.seed.settle({ at: DAY(11), ledger: [], crowd: { [w.me]: 4 } });
    const got = (await w.fake.logPage(null)).newestSettlement!;
    expect(Object.fromEntries(Object.entries(got).map(([key, at]) => [key, Date.parse(at)]))).toEqual({ endsAt: DAY(11), from: DAY(11) + 1000 });
  });

  test('another account\'s settlement is none of the caller\'s', async () => {
    const w = await world();
    const other = w.fake.seed.account('other');
    const glo = w.fake.seed.character(other, 'Gloomba', 'heel');
    w.fake.seed.settle({ at: DAY(10), ledger: [{ character: glo, reason: 'heel.drewHeat', amount: 1 }], crowd: { [other]: 4 } });
    expect((await w.fake.logPage(null)).newestSettlement).toBeNull();
  });
});
