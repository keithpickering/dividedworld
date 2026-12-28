/**
 * The Aura multiplier on the log and the summary, past what the plan's acceptance tests hold (docs/plans/2026-12-27-aura-multiplier-plan.md,
 * Task 3): a settlement read from an older page, or from the summary's second and third reads, keeps what it counted by; and one with none
 * draws as it always has.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Log, LogPage, LogSettlement } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { mergeLogs, readLogPageNow } from '../data/log-page.ts';
import { loadLog } from '../glass-docs.ts';
import { LoadedLog } from '../loaded.tsx';
import { hudKey } from '../player.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LogScreen } from './Log.tsx';
import { SettlementScreen } from './Settlement.tsx';

afterEach(() => { cleanup(); localStorage.clear(); });

const DAY = (d: number, m = 0) => Date.UTC(2026, 9, d, 12, m);
const iso = (ms: number) => new Date(ms).toISOString();

function world() {
  const fake = buildWorld();
  fake.seed.season({ number: 1, startsAt: iso(DAY(1)) });
  const me = fake.seed.account('me');
  const busy = fake.seed.character(me, 'Busy', 'heel', { at: DAY(2) });
  const quiet = fake.seed.character(me, 'Quiet', 'face', { at: DAY(3) });
  fake.signInAs(me);
  return { fake, me, busy, quiet };
}
type World = ReturnType<typeof world>;

const line = (character: string, amount = 40) => ({ character, reason: 'heel.drewHeat', amount });
const settle = (w: World, o: Parameters<Fake['seed']['settle']>[0]) => w.fake.seed.settle(o);

/** One old settlement of Quiet's that counted by 1.5, under a full page (200 lines) of Busy's newer ones. */
function aPageDown(w: World) {
  settle(w, { at: DAY(5), multiplier: 1.5, ledger: [line(w.quiet)] });
  for (let i = 0; i < 200; i++) settle(w, { at: DAY(6, i), ledger: [line(w.busy)] });
}

async function open(w: World, hud: string, path = '/log', boot?: Awaited<ReturnType<Fake['boot']>>) {
  localStorage.setItem(hudKey(w.me), hud);
  renderIn(w.fake, <LoadedLog />, { path, boot: boot ?? await w.fake.boot() });
  if (path === '/log') await screen.findByRole('table');
}
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').trim();
const tab = (name: string) => userEvent.click(within(screen.getByRole('navigation', { name: 'Whose log' })).getByRole('button', { name }));
const scored = () => within(screen.getByRole('table')).queryAllByRole('row').map((r) => flat(r.textContent)).filter((t) => /Scored/u.test(t));

describe('a settlement on an older page', () => {
  test('says what it counted by when Show older lines reads it', async () => {
    const w = world();
    settle(w, { at: DAY(5), multiplier: 1.5, ledger: [line(w.quiet)] });
    const older = await w.fake.logPage(null);
    const newest: LogPage = { ...older, log: { ...older.log, settlements: [], wallet: [], before: iso(DAY(6)) } };
    const api = { ...w.fake, logPage: async (before?: string | null) => (before == null ? newest : older) } as unknown as Fake;
    /* With no character of the player's read, the log opens on All, which fills itself with nothing: the press alone reads the older page. */
    renderIn(api, <LogScreen doc={{ page: newest, estimate: null }} />, { path: '/log', boot: { ...await w.fake.boot(), characters: [] } });
    await screen.findByRole('table');
    expect(scored()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Show older lines' }));
    await waitFor(() => expect(scored()[0]).toContain('Scored for Oct 4, at 1.5×. '));
  });

  test('says what it counted by when a tab fills itself', async () => {
    const w = world();
    aPageDown(w);
    await open(w, w.quiet);
    await waitFor(() => expect(scored()[0]).toContain('at 1.5×: '), { timeout: 10_000 });
  }, 30_000);
});

describe('a settlement\'s words', () => {
  test('on All, with a line of each character, says the multiplier once, and with shares not kept', async () => {
    const w = world();
    settle(w, { at: DAY(5), multiplier: 0.6, sharesKept: false, ledger: [line(w.busy), line(w.quiet)] });
    await open(w, w.busy);
    await tab('All');
    expect(scored()[0]).toContain('Scored for Oct 4, at 0.6×. Busy');
    expect(scored()[0]!.match(/×/gu)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Show posts' })).toBeNull();
  });

  test('a settlement of crowd pay alone says nothing of a multiplier', async () => {
    const w = world();
    /* What a page reads of a settlement that only paid the player for reacting: its wallet event and crowd row, and no ledger row. */
    const window = { startsAt: iso(DAY(4)), endsAt: iso(DAY(5)) };
    const log = readLogPageNow(() => ({
      ledger: [], shares: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [], cosmetics: [],
      wallet: [{ settlement: 7, kind: 'crowd', change: 6, overflow: 0, floored: 0, balanceAfter: 6, ref: null, at: iso(DAY(5, 1)) }],
      crowd: [{ settlement: 7, act: 'posted', most: 20, ...window }],
    }), null);
    expect(log.settlements).toEqual([{ id: 7, ...window, sharesKept: true, lines: [] }]);
    const base = await w.fake.logPage(null);
    renderIn(w.fake, <LogScreen doc={{ page: { ...base, log }, estimate: null }} />, { path: '/log', boot: await w.fake.boot() });
    const rows = flat((await screen.findByRole('table')).textContent);
    expect(rows).toContain('Crowd pay');
    expect(rows).not.toContain('×');
    expect(rows).not.toContain('Scored');
  });

  test('with no multiplier, draws no readout element and no word of one', async () => {
    const w = world();
    settle(w, { at: DAY(5), ledger: [line(w.busy)] });
    await open(w, w.busy);
    expect(document.querySelector('.kb-log-pays')).toBeNull();
    expect(document.querySelector('.kb-log')!.textContent).not.toMatch(/×|Aura pays|multiplier/u);
    expect(document.querySelector('.kb-log-top')!.children).toHaveLength(1);
  });

  test('a second copy without lines never replaces the one that has its multiplier', () => {
    const lined: LogSettlement = { id: 9, startsAt: iso(DAY(4)), endsAt: iso(DAY(5)), sharesKept: true, multiplier: 1.5, lines: [{ ...line('c'), shares: [] }] };
    const stub: LogSettlement = { id: 9, startsAt: iso(DAY(4)), endsAt: iso(DAY(5)), sharesKept: true, lines: [] };
    const log = (s: LogSettlement): Log => ({ settlements: [s], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], falls: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], before: null });
    expect(mergeLogs(log(lined), log(stub)).settlements[0]!.multiplier).toBe(1.5);
    expect(mergeLogs(log(stub), log(lined)).settlements[0]!.multiplier).toBe(1.5);
  });
});

describe('the summary drawn from a later read', () => {
  const E = iso(DAY(18));
  const FROM = iso(DAY(19));
  const newest = { endsAt: E, from: FROM };
  const copy: LogSettlement = { id: 9, startsAt: iso(DAY(17)), endsAt: E, sharesKept: true, lines: [] };
  const pay = { settlement: 9, kind: 'settlement' as const, change: 40, overflow: 0, floored: 0, balanceAfter: 140, ref: null, at: FROM };

  /** The document over a first page of newer lines, a second from the pay, and, where the second stops short, a third from the settlement's end. */
  async function summary(lined: 'second' | 'third') {
    const w = world();
    const base = await w.fake.logPage(null);
    const settled: LogSettlement = { ...copy, multiplier: 1.5, lines: [{ character: w.busy, reason: 'heel.drewHeat', amount: 40, shares: [] }] };
    const page = (log: Partial<Log>, before: string | null): LogPage => ({
      ...base, log: { ...base.log, settlements: [], ...log, before }, acts: [], states: {}, people: [], threads: [], boards: [], turns: [], newestSettlement: newest,
    });
    const logPage = vi.fn(async (at: string | null) => {
      if (at === null) return page({}, iso(DAY(20)));
      if (at === FROM) return page(lined === 'second' ? { settlements: [settled], wallet: [pay] } : { settlements: [copy], wallet: [pay] }, lined === 'second' ? null : iso(DAY(18, 30)));
      return page({ settlements: [settled] }, null);
    });
    const api = { ...w.fake, logPage, actsById: async () => [], actsCutting: async () => [] } as unknown as Fake;
    const doc = await loadLog({ api, signedIn: () => true }, () => Promise.resolve());
    await act(async () => { renderIn(w.fake, <SettlementScreen doc={doc} />, { path: '/log/settlement', boot: await w.fake.boot() }); });
    return logPage;
  }

  test.each([['second', 2], ['third', 3]] as const)('heads its reasons with the multiplier of a settlement lined by the %s read', async (lined, reads) => {
    const logPage = await summary(lined);
    expect(logPage).toHaveBeenCalledTimes(reads);
    expect(await screen.findByRole('heading', { name: 'Why, in plain words · scored as a Heel · at 1.5×' })).toBeInTheDocument();
  });
});
