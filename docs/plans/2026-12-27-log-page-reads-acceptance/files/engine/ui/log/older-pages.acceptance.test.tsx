/**
 * Acceptance tests for docs/plans/2026-12-27-log-page-reads-plan.md, Task 3: the older pages (`mergeLogs`, "Show older lines"), a tab that fills itself, "Nothing has
 * settled", the summary's second read (`loadLog`, `LogDoc.settled`) and the in-memory backend's `logPage`.
 *
 * The screens are given pages of the test's own: a crafted api wraps the fake and answers `logPage` by cursor. A character's own line here is mostly an admin's close
 * of its poll, which the log shows in that character's tab; a grant of Aura belongs to no character and shows in every tab.
 *
 * Not held here: the fake's `newestSettlement` where the newest settlement holds crowd pay alone, which no seed of the fake writes.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { Log, LogPage } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { loadLog } from '../glass-docs.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LogScreen } from './Log.tsx';
import { SettlementScreen } from './Settlement.tsx';
import { mergeLogs } from './useLog.ts';

const DAY = (d: number, m = 0) => Date.UTC(2026, 9, d, 12, m);
const iso = (ms: number) => new Date(ms).toISOString();
/** The cursor after page `n` (0 is the document's page): older as n grows. */
const cursor = (n: number) => iso(DAY(25 - n));

const empty: Log = { settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], before: null };

let serial = 0;
/** `n` own lines of `character`, each a poll an admin closed, saying which. */
const closes = (character: string, n: number, word: string) => Array.from({ length: n }, (_, i) => ({
  act: `close-${++serial}`, character, at: iso(DAY(20, 600 - serial)), place: { kind: 'post' as const, thread: 'th', seq: 3, title: 'A thread' }, poll: `poll-${serial}`, question: `${word} ${i + 1}?`,
}));
/** `n` lines that belong to no character. */
const grants = (n: number) => Array.from({ length: n }, () => ({ settlement: null, kind: 'grant' as const, change: 100, overflow: 0, floored: 0, balanceAfter: 100, ref: null, at: iso(DAY(19, 900 - ++serial)) }));
const settlement = (id: number, character: string) => ({ id, startsAt: iso(DAY(17)), endsAt: iso(DAY(18)), sharesKept: true, lines: [{ character, reason: 'heel.drewHeat', amount: 50, shares: [] }] });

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
  /** A page: its rows, and the cursor older than it (null where it is the last). */
  const page = (rows: Partial<Log>, before: string | null, more: Partial<LogPage> = {}): LogPage =>
    ({ ...base, log: { ...empty, ...rows, before }, acts: [], states: {}, people: [], threads: [], boards: [], turns: [], newestSettlement: null, ...more });
  return { fake, me, busy, quiet, mute, page };
}

/** The screens' backend: the fake, with `logPage` answering `pages` by cursor (the first entry is the page asked with no cursor). */
function paged(fake: Fake, pages: readonly LogPage[], answer?: (n: number, page: LogPage) => Promise<LogPage>) {
  const logPage = vi.fn(async (before?: string | null) => {
    const n = before == null ? 0 : pages.findIndex((_, i) => cursor(i) === before) + 1;
    const found = pages[n];
    if (!found) throw new Error(`no page for ${before}`);
    return answer ? answer(n, found) : found;
  });
  const log = vi.fn(fake.log);
  const api = { ...fake, logPage, log } as unknown as Fake;
  return { api, logPage, log, asked: () => logPage.mock.calls.map(([b]) => b) };
}

async function show(fake: Fake, api: Fake, document_: LogPage, state?: unknown) {
  const boot = await fake.boot();
  renderIn(api, <LogScreen doc={{ page: document_, estimate: null }} />, { path: '/log', boot, state });
  await screen.findByRole('table');
}
const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Whose log' })).getByRole('button', { name });
const text = () => screen.getByRole('table').textContent ?? '';
const older = () => screen.queryByRole('button', { name: 'Show older lines' });
/** Shorter than the test's own limit, so that a wait that never ends fails on what it waited for. */
const SOON = { timeout: 2000 };
/** Long enough for a read that was going to be made to have been made. */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 300)); });

describe('Show older lines', () => {
  test('calls logPage with the page\'s cursor and never log, shows every kind of line on the older page and keeps those on screen', async () => {
    const w = await world();
    const first = w.page({ pollCloses: closes(w.busy, 20, 'Newer') }, cursor(0));
    const next = w.page({
      settlements: [settlement(4, w.busy)], pollCloses: closes(w.busy, 1, 'Older'), wallet: grants(1),
      ballots: [{ act: 'b1', character: w.busy, at: iso(DAY(16)), poll: 'p1', question: 'Ballot question?', options: ['yes', 'no'], picks: [0], changed: false, secret: false, place: { kind: 'post', thread: 'th', seq: 4, title: 'A thread' } }],
      moved: [{ move: 'm1', character: w.busy, at: iso(DAY(15)), thread: 'th', title: 'Wandering thread', fromName: 'General', toName: 'Off Topic' }],
    } as unknown as Partial<Log>, null);
    const b = paged(w.fake, [first, next]);
    await show(w.fake, b.api, first);
    fireEvent.click(older()!);
    await waitFor(() => expect(text()).toContain('Older 1?'), SOON);
    expect(b.asked()).toEqual([cursor(0)]);
    expect(b.log).not.toHaveBeenCalled();
    for (const words of ['Newer 1?', 'Newer 20?', 'Ballot question?', 'Wandering thread', 'An admin gave you Aura', 'Settlement']) expect(text()).toContain(words);
    expect(older()).toBeNull();
  });

  test('a failed read keeps the lines and says so', async () => {
    const w = await world();
    const first = w.page({ pollCloses: closes(w.busy, 20, 'Newer') }, cursor(0));
    const b = paged(w.fake, [first, w.page({}, null)], async (n, p) => { if (n > 0) throw new Error('down'); return p; });
    await show(w.fake, b.api, first);
    fireEvent.click(older()!);
    expect(await screen.findByText(/The older lines could not be read\. Try again\./, undefined, SOON)).toBeInTheDocument();
    expect(text()).toContain('Newer 20?');
    expect(older()).not.toBeNull();
  });
});

describe('a tab that fills', () => {
  test('a character\'s tab with fewer than 20 own lines reads on until it has 20', async () => {
    const w = await world();
    const pages = [
      w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)),
      w.page({ pollCloses: closes(w.quiet, 8, 'First') }, cursor(1)),
      w.page({ pollCloses: closes(w.quiet, 12, 'Second') }, cursor(2)),
      w.page({ pollCloses: closes(w.quiet, 3, 'Third') }, null),
    ];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(text()).toContain('Second 12?'), SOON);
    await settle();
    expect(b.asked()).toEqual([cursor(0), cursor(1)]);
    expect(text()).toContain('First 1?');
    expect(b.log).not.toHaveBeenCalled();
  });

  test('with 19 own lines it reads one more page', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 19, 'Busy') }, cursor(0)), w.page({ pollCloses: closes(w.busy, 1, 'Twentieth') }, cursor(1)), w.page({}, null)];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!);
    await waitFor(() => expect(text()).toContain('Twentieth 1?'), SOON);
    await settle();
    expect(b.asked()).toEqual([cursor(0)]);
  });

  test('[holds] with 20 own lines it reads nothing, and All never reads by itself', async () => {
    const w = await world();
    const first = w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0));
    const b = paged(w.fake, [first, w.page({}, null)]);
    await show(w.fake, b.api, first);
    await settle();
    fireEvent.click(tab('All'));
    await settle();
    expect(b.asked()).toEqual([]);
  });

  test('a line that belongs to no character is no own line, and after 5 reads the button reads one page a press', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), ...Array.from({ length: 7 }, (_, i) => w.page({ wallet: grants(5) }, cursor(i + 1)))];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(b.asked()).toHaveLength(5), SOON);
    await settle();
    expect(b.asked()).toEqual([0, 1, 2, 3, 4].map(cursor));
    await waitFor(() => expect(older()).not.toBeNull(), SOON);
    fireEvent.click(older()!);
    await waitFor(() => expect(b.asked()).toHaveLength(6), SOON);
    await settle();
    expect(b.asked()[5]).toBe(cursor(5));
    expect(b.asked()).toHaveLength(6);
  });

  test('it stops where nothing is older', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), w.page({ pollCloses: closes(w.quiet, 2, 'Last') }, null)];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(text()).toContain('Last 2?'), SOON);
    await settle();
    expect(b.asked()).toEqual([cursor(0)]);
    expect(older()).toBeNull();
  });

  test('another tab starts its own count', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), ...Array.from({ length: 12 }, (_, i) => w.page({ wallet: grants(1) }, cursor(i + 1)))];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(b.asked()).toHaveLength(5), SOON);
    await settle();
    fireEvent.click(tab('Mute'));
    await waitFor(() => expect(b.asked()).toHaveLength(10), SOON);
    await settle();
    expect(b.asked()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(cursor));
  });

  test('coming back to a tab starts a new count of 5', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), ...Array.from({ length: 12 }, (_, i) => w.page({ wallet: grants(1) }, cursor(i + 1)))];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(b.asked()).toHaveLength(5), SOON);
    await settle();
    fireEvent.click(tab('Busy'));
    await settle();
    expect(b.asked()).toHaveLength(5);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(b.asked()).toHaveLength(10), SOON);
    await settle();
    expect(b.asked()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(cursor));
  });

  test('a read that fails stops the filling, says so, and is not tried again by itself', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), w.page({}, cursor(1))];
    const b = paged(w.fake, pages, async (n, p) => { if (n > 0) throw new Error('down'); return p; });
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    expect(await screen.findByText(/The older lines could not be read\. Try again\./, undefined, SOON)).toBeInTheDocument();
    await settle();
    expect(b.asked()).toEqual([cursor(0)]);
  });

  test('one read is out at a time', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), w.page({ wallet: grants(1) }, cursor(1)), w.page({ pollCloses: closes(w.quiet, 1, 'Held') }, null)];
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const b = paged(w.fake, pages, async (n, p) => { if (n === 1) await gate; return p; });
    await show(w.fake, b.api, pages[0]!);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(b.asked()).toHaveLength(1), SOON);
    await settle();
    expect(b.asked()).toEqual([cursor(0)]);
    await act(async () => { release(); });
    await waitFor(() => expect(text()).toContain('Held 1?'), SOON);
    expect(b.asked()).toEqual([cursor(0), cursor(1)]);
  });

  test('a settlement the navigation asks to open, on no page read, is read on to', async () => {
    const w = await world();
    const pages = [
      w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)),
      w.page({ wallet: grants(1) }, cursor(1)),
      w.page({ settlements: [settlement(7, w.busy)] }, cursor(2)),
      w.page({}, null),
    ];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!, { open: 7 });
    await waitFor(() => expect(text()).toContain('Settlement'), SOON);
    await settle();
    expect(b.asked()).toEqual([cursor(0), cursor(1)]);
  });

  test('a settlement that stays unread is read for 5 times and no more', async () => {
    const w = await world();
    const pages = [w.page({ pollCloses: closes(w.busy, 20, 'Busy') }, cursor(0)), ...Array.from({ length: 7 }, (_, i) => w.page({ wallet: grants(1) }, cursor(i + 1)))];
    const b = paged(w.fake, pages);
    await show(w.fake, b.api, pages[0]!, { open: 7 });
    await waitFor(() => expect(b.asked()).toHaveLength(5), SOON);
    await settle();
    expect(b.asked()).toEqual([0, 1, 2, 3, 4].map(cursor));
  });
});

describe('Nothing has settled', () => {
  const NOTHING = /Nothing has settled for you yet\./;

  test('is not said where a settlement is older than the pages read', async () => {
    const w = await world();
    const first = w.page({ wallet: grants(1) }, null, { newestSettlement: { endsAt: iso(DAY(5)), from: iso(DAY(5)) } });
    const b = paged(w.fake, [first]);
    await show(w.fake, b.api, first);
    fireEvent.click(tab('All'));
    await waitFor(() => expect(tab('All')).toHaveAttribute('aria-pressed', 'true'), SOON);
    expect(document.body.textContent).not.toMatch(NOTHING);
  });

  test('a character\'s tab with no lines then says nothing on these pages is theirs yet', async () => {
    const w = await world();
    const first = w.page({}, null, { newestSettlement: { endsAt: iso(DAY(5)), from: iso(DAY(5)) } });
    const b = paged(w.fake, [first]);
    await show(w.fake, b.api, first);
    fireEvent.click(tab('Quiet'));
    await waitFor(() => expect(tab('Quiet')).toHaveAttribute('aria-pressed', 'true'), SOON);
    expect(document.body.textContent).toContain('Nothing on these pages is Quiet\'s yet.');
    expect(document.body.textContent).not.toContain('Nothing has settled for Quiet yet.');
  });

  test('[holds] is said where no settlement is read and newestSettlement is null', async () => {
    const w = await world();
    const first = w.page({ wallet: grants(1) }, null);
    const b = paged(w.fake, [first]);
    await show(w.fake, b.api, first);
    fireEvent.click(tab('All'));
    await waitFor(() => expect(document.body.textContent).toMatch(NOTHING), SOON);
  });
});

describe('the summary\'s second read', () => {
  async function load(first: (w: Awaited<ReturnType<typeof world>>) => LogPage) {
    const w = await world();
    const page = first(w);
    const second = w.page({ settlements: [settlement(9, w.busy)] }, null);
    const logPage = vi.fn(async (before?: string | null) => (before == null ? page : second));
    const api = { ...w.fake, logPage } as unknown as Fake;
    const doc = await loadLog({ api, signedIn: () => true }, () => Promise.resolve());
    return { w, api, doc: doc as { readonly page: LogPage; readonly settled?: LogPage }, asked: logPage.mock.calls.map(([b]) => b ?? null), second };
  }
  const E = iso(DAY(18));
  const FROM = iso(DAY(18, 1));
  const newest = { endsAt: E, from: FROM };

  test('a page that stops short of the newest settlement is followed by one read from `from`, held as `settled`', async () => {
    const got = await load((w) => w.page({ wallet: grants(1) }, iso(DAY(19)), { newestSettlement: newest }));
    expect(got.asked).toEqual([null, FROM]);
    expect(got.doc.settled?.log.settlements.map((s) => s.id)).toEqual([9]);
    expect(got.doc.page.log.settlements).toEqual([]);
  });

  test('so is one whose before is the settlement\'s own end', async () => {
    const got = await load((w) => w.page({}, E, { newestSettlement: newest }));
    expect(got.asked).toEqual([null, FROM]);
    expect(got.doc.settled?.log.settlements.map((s) => s.id)).toEqual([9]);
  });

  test('[holds] a page that reaches the newest settlement, one with nothing older, and one with none settled make no second read', async () => {
    for (const first of [
      (w: Awaited<ReturnType<typeof world>>) => w.page({ settlements: [settlement(9, w.busy)] }, iso(DAY(17)), { newestSettlement: newest }),
      (w: Awaited<ReturnType<typeof world>>) => w.page({ settlements: [settlement(9, w.busy)] }, null, { newestSettlement: newest }),
      (w: Awaited<ReturnType<typeof world>>) => w.page({}, iso(DAY(19)), { newestSettlement: null }),
    ]) {
      const got = await load(first);
      expect(got.asked).toEqual([null]);
      expect(got.doc.settled).toBeUndefined();
    }
  });

  test('the summary draws the newest settlement of `settled`', async () => {
    const w = await world();
    const page = w.page({ wallet: grants(1) }, iso(DAY(19)), { newestSettlement: newest });
    const settled = w.page({ settlements: [settlement(9, w.busy)] }, null, { newestSettlement: newest });
    const boot = await w.fake.boot();
    renderIn(w.fake, <SettlementScreen doc={{ page, estimate: null, settled }} />, { path: '/log/settlement', boot });
    expect(await screen.findByRole('link', { name: 'Open my log' }, SOON)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Wallet' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Nothing has settled for you yet.');
  });

  test('[holds] the log draws the page, not `settled`', async () => {
    const w = await world();
    const page = w.page({ pollCloses: closes(w.busy, 20, 'Paged') }, null);
    const settled = w.page({ pollCloses: closes(w.busy, 1, 'Summary only') }, null);
    renderIn(w.fake, <LogScreen doc={{ page, estimate: null, settled }} />, { path: '/log', boot: await w.fake.boot() });
    await screen.findByRole('table');
    expect(text()).toContain('Paged 1?');
    expect(text()).not.toContain('Summary only');
  });
});

describe('mergeLogs', () => {
  const FIELDS = ['wallet', 'crowd', 'cards', 'packs', 'playsOnMine', 'writes', 'draws', 'wallsDrawn', 'ballots', 'pollCloses', 'moved', 'saves', 'setEnds', 'caught', 'scoredAs', 'ended', 'infractions', 'bans', 'duels', 'falls', 'groupMoves', 'reports', 'appeals', 'cosmetics', 'trades', 'letters', 'pound', 'gives'] as const;
  const filled = (word: string, before: string | null) => ({
    ...empty, before, settlements: [settlement(word === 'newer' ? 2 : 1, 'p')],
    ...Object.fromEntries(FIELDS.map((f) => [f, [f === 'crowd' ? { settlement: word === 'newer' ? 2 : 1, word } : { word }]])),
  }) as unknown as Log;

  test('keeps every row of both, newer first, for every field, and takes the older\'s cursor', () => {
    const merged = mergeLogs(filled('newer', 'n'), filled('older', 'o')) as unknown as Record<string, readonly { readonly word: string }[] | undefined>;
    for (const f of FIELDS) expect([f, merged[f]?.map((r) => r.word)]).toEqual([f, ['newer', 'older']]);
    expect((merged['settlements'] as unknown as { id: number }[]).map((s) => s.id)).toEqual([2, 1]);
    expect(merged['before']).toBe('o');
  });

  test('a settlement on both is there once, with the lines, where only the older has them', () => {
    const lined = settlement(3, 'p');
    const merged = mergeLogs({ ...empty, settlements: [{ ...lined, lines: [] }] }, { ...empty, settlements: [lined] });
    expect(merged.settlements).toEqual([lined]);
  });

  test('[holds] and where only the newer has them', () => {
    const lined = settlement(3, 'p');
    const merged = mergeLogs({ ...empty, settlements: [lined] }, { ...empty, settlements: [{ ...lined, lines: [] }] });
    expect(merged.settlements).toEqual([lined]);
  });

  test('a crowd row on both is there once', () => {
    const row = { settlement: 3, act: 'a', most: 10, startsAt: iso(DAY(17)), endsAt: iso(DAY(18)) };
    expect(mergeLogs({ ...empty, crowd: [row] }, { ...empty, crowd: [{ ...row }] }).crowd).toEqual([row]);
  });

  test('[holds] a field neither has is absent', () => {
    const merged = mergeLogs(empty, empty);
    for (const f of ['crowd', 'draws', 'wallsDrawn', 'ballots', 'pollCloses', 'moved', 'scoredAs', 'duels', 'trades', 'letters', 'pound', 'gives']) expect(merged).not.toHaveProperty(f);
  });
});

describe('the in-memory backend\'s logPage', () => {
  /** `n` settlements of one character, an hour apart: each is one line, and its wallet event, a second later, another. */
  async function settled(n: number) {
    const w = await world();
    const ends = (i: number) => DAY(5) + i * 3_600_000;
    for (let i = 1; i <= n; i++) w.fake.seed.settle({ at: ends(i), ledger: [{ character: w.busy, reason: 'heel.drewHeat', amount: 1 }] });
    return { ...w, ends };
  }

  test('pages by the newest 200 lines of every source together', async () => {
    const w = await settled(150);
    const page = await w.fake.logPage(null);
    expect(page.log.settlements).toHaveLength(100);
    expect(page.log.wallet).toHaveLength(100);
    expect(page.log.before).not.toBeNull();
    const rest = await w.fake.logPage(page.log.before);
    expect(rest.log.settlements).toHaveLength(50);
    expect(rest.log.wallet).toHaveLength(50);
    expect(rest.log.before).toBeNull();
  });

  test('answers newestSettlement: null before anything settles', async () => {
    const w = await world();
    expect((await w.fake.logPage(null)).newestSettlement).toBeNull();
  });

  test('and then the newest one\'s end and its latest wallet row, whatever page is asked for', async () => {
    const w = await settled(3);
    for (const before of [null, iso(w.ends(1))]) {
      const got = (await w.fake.logPage(before)).newestSettlement;
      expect(got && [Date.parse(got.endsAt), Date.parse(got.from)]).toEqual([w.ends(3), w.ends(3) + 1000]);
    }
  });
});
