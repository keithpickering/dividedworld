/**
 * The readout's figure is the open window's or it is not drawn (docs/plans/2026-12-27-aura-multiplier-plan.md, Task 3's note of 2026-12-28): the app
 * holds one boot for as long as it is open, so a log read after the figure's window was due to close reads boot again, for the readout alone.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Boot } from '../data/api.ts';
import { BootProvider, useBoot } from '../boot.tsx';
import { loadLog, type LogDoc } from '../glass-docs.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LogScreen } from './Log.tsx';

afterEach(cleanup);

const iso = (ms: number) => new Date(ms).toISOString();
const HOUR = 3_600_000;

/** A page that can draw the log, leave it, and read it again, over a boot read earlier; `next` answers each read of boot after that. */
const app = (held: Partial<Boot>, ...next: readonly (Partial<Boot> | 'fails')[]) => appOver((doc) => doc, held, ...next);

/** The same, over a log whose first page is `page` of the one read. */
async function appOver(page: (doc: LogDoc) => LogDoc, held: Partial<Boot>, ...next: readonly (Partial<Boot> | 'fails')[]) {
  const fake = buildWorld();
  fake.seed.season({ number: 1, startsAt: iso(Date.UTC(2026, 9, 1)) });
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.signInAs(me);
  const pipe = (await fake.myCharacters())[0]!.id;
  /* The log's newest line is of a settlement that ended an hour ago; the boot the page holds knows of it unless a test says otherwise. */
  fake.seed.settle({ at: fake.now() - HOUR, ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 20 }] });
  const real = await fake.boot();
  const answers = [...next];
  const waiting: (() => void)[] = [];
  const reads = vi.fn(async (): Promise<Boot> => {
    const answer = answers.shift();
    await new Promise<void>((done) => { waiting.push(done); });
    if (answer === undefined || answer === 'fails') throw new Error('down');
    return { ...real, ...answer };
  });
  const api = { ...fake, boot: reads } as unknown as typeof fake;
  const read = async () => page(await loadLog({ api: fake, signedIn: () => true }, () => Promise.resolve()) as LogDoc);
  const docs = [await read(), await read(), await read()];
  let show = (_: number | null) => {};
  const frame = { renders: [] as (Boot | null)[] };
  /* What the frame and the HUD read: the page's boot, which a read for the readout must not change. */
  function Frame() { frame.renders.push(useBoot()); return null; }
  function Page() {
    const [n, setN] = useState<number | null>(0);
    show = setN;
    return n === null ? null : <LogScreen doc={docs[n]!} />;
  }
  const boot: Boot = { ...real, ...held };
  let swap = (_: Partial<Boot>) => {};
  function Swapped() {
    const [now, setNow] = useState(boot);
    swap = (b) => setNow({ ...real, ...b });
    return <BootProvider boot={now}><Frame /><Page /></BootProvider>;
  }
  renderIn(api, <Swapped />, { path: '/log', boot });
  await screen.findByRole('table');
  return {
    fake, boot, reads, frame,
    /** The log read again while it is open (`n`), or left (null). */
    show: (n: number | null) => act(async () => { show(n); }),
    /** The app's own boot read again, as after a sign-out and a sign-in. */
    boots: (b: Partial<Boot>) => act(async () => { swap(b); }),
    /** The oldest read still out answers, or the `n`th after it. */
    lands: (n = 0) => act(async () => { waiting.splice(n, 1)[0]!(); }),
  };
}
const now = () => buildWorld().now();
const readout = () => screen.queryByRole('region', { name: 'Aura multiplier' })?.textContent ?? null;
const PAST = () => iso(now() - 1);
const LATER = () => iso(now() + 20 * HOUR);

describe('a boot whose window has not closed', () => {
  test('draws its figure and is not read again, however often the log is read', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: LATER(), nextSettlementAt: LATER() });
    expect(readout()).toContain('1.5×');
    await p.show(1);
    await p.show(null);
    await p.show(2);
    expect(readout()).toContain('1.5×');
    expect(p.reads).not.toHaveBeenCalled();
  });

  test('a boot that names no window of its own is held to its next settlement', async () => {
    await app({ auraMultiplier: 1.5, nextSettlementAt: LATER() });
    expect(readout()).toContain('1.5×');
  });
});

describe('a boot with no multiplier', () => {
  test.each([{}, { auraMultiplier: null }, { auraMultiplier: null, auraMultiplierUntil: null }])('costs no read, long after its window closed: %j', async (held) => {
    const p = await app({ ...held, nextSettlementAt: PAST() });
    await p.show(1);
    expect(p.reads).not.toHaveBeenCalled();
    expect(readout()).toBeNull();
  });
});

describe('a boot whose window was due to close', () => {
  test.each([
    ['by the figure\'s own window', () => ({ auraMultiplierUntil: PAST(), nextSettlementAt: LATER() })],
    ['by its next settlement, where it names no window', () => ({ nextSettlementAt: PAST() })],
    ['at that very moment', () => ({ auraMultiplierUntil: iso(now()), nextSettlementAt: LATER() })],
  ])('draws nothing until boot is read again, and then the new figure: %s', async (_, held) => {
    const p = await app({ auraMultiplier: 1.5, ...held() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    expect(readout()).toBeNull();
    expect(p.reads).toHaveBeenCalledTimes(1);
    await p.lands();
    expect(readout()).toContain('0.6×');
  });

  test('the answer is kept: the log opened again reads nothing more', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    await p.lands();
    await p.show(null);
    await p.show(1);
    expect(readout()).toContain('0.6×');
    expect(p.reads).toHaveBeenCalledTimes(1);
  });

  test('a settlement due and not yet applied answers the old figure, which is never drawn; the next read of the log asks again', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, { auraMultiplier: 1.5, auraMultiplierUntil: PAST(), nextSettlementAt: LATER() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    await p.lands();
    expect(readout()).toBeNull();
    expect(p.reads).toHaveBeenCalledTimes(1);
    await p.show(1);
    expect(readout()).toBeNull();
    await p.lands();
    expect(readout()).toContain('0.6×');
    expect(p.reads).toHaveBeenCalledTimes(2);
  });

  test('a first boot read in that gap is not drawn either', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST(), nextSettlementAt: LATER() });
    expect(readout()).toBeNull();
    expect(p.reads).toHaveBeenCalledTimes(1);
  });

  test('a read that fails draws no readout and leaves the log as it was; the next read of the log tries again', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, 'fails', { auraMultiplier: 2, auraMultiplierUntil: LATER() });
    await p.lands();
    expect(readout()).toBeNull();
    expect(screen.getByRole('table')).toBeInTheDocument();
    await p.show(1);
    await p.lands();
    expect(readout()).toContain('2×');
  });

  test('changes nothing else: the frame\'s boot is the one the page loaded with, and the log\'s rows are the same nodes', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER(), wallet: { balance: 1, cap: 600 } });
    const table = screen.getByRole('table');
    const rows = [...table.querySelectorAll('tr')];
    const drawn = p.frame.renders.length;
    await p.lands();
    expect(readout()).toContain('0.6×');
    expect(p.frame.renders).toHaveLength(drawn);
    expect(new Set(p.frame.renders)).toEqual(new Set([p.boot]));
    expect([...screen.getByRole('table').querySelectorAll('tr')]).toEqual(rows);
    expect(screen.getByRole('table')).toBe(table);
  });

  test('an answer for another account is dropped', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, { account: 'somebody', auraMultiplier: 3, auraMultiplierUntil: LATER() });
    await p.lands();
    expect(readout()).toBeNull();
  });

  test('an answer to a read of the log that another has followed is dropped, whichever lands first', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, { auraMultiplier: 3, auraMultiplierUntil: LATER() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    await p.show(1);
    expect(p.reads).toHaveBeenCalledTimes(2);
    await p.lands(1);
    expect(readout()).toContain('0.6×');
    await p.lands();
    expect(readout()).toContain('0.6×');
    await p.show(2);
    expect(readout()).toContain('0.6×');
  });
});

describe('a boot older than the log beside it', () => {
  /* The device's clock is slow, or a season ended before its time: by the clock the window is open, and the log already has its settlement. */
  test.each([['before it', () => iso(now() - 25 * HOUR)], ['never', () => null]])('is read again when the log holds a settlement it does not know of, though its window looks open: it last knew of one %s', async (_, lastSettledAt) => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: LATER(), lastSettledAt: lastSettledAt() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    expect(readout()).toBeNull();
    await p.lands();
    expect(readout()).toContain('0.6×');
    await p.show(1);
    expect(readout()).toContain('0.6×');
    expect(p.reads).toHaveBeenCalledTimes(1);
  });

  /* A busy day: newer lines fill the first page, and the page only names the settlement (#2786). */
  const pushedOff = (doc: LogDoc): LogDoc => ({ ...doc, page: { ...doc.page, log: { ...doc.page.log, settlements: [],
    wallet: [{ settlement: null, kind: 'grant', change: 5, overflow: 0, floored: 0, balanceAfter: 5, ref: null, at: iso(now()) }] } } });
  test('is read again when that settlement is off the log\'s first page, which names it', async () => {
    const p = await appOver(pushedOff, { auraMultiplier: 1.5, auraMultiplierUntil: LATER(), lastSettledAt: iso(now() - 25 * HOUR) }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    expect(readout()).toBeNull();
    await p.lands();
    expect(readout()).toContain('0.6×');
  });

  test('is read again for a settlement on the first page of an answer that names no newest one', async () => {
    const p = await appOver((doc) => { const { newestSettlement: _, ...page } = doc.page; return { ...doc, page }; }, { auraMultiplier: 1.5, auraMultiplierUntil: LATER(), lastSettledAt: iso(now() - 25 * HOUR) }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    expect(readout()).toBeNull();
    await p.lands();
    expect(readout()).toContain('0.6×');
  });

  test('is not read again when the settlement off the first page is the one it knows', async () => {
    const p = await appOver(pushedOff, { auraMultiplier: 1.5, auraMultiplierUntil: LATER() });
    expect(readout()).toContain('1.5×');
    expect(p.reads).not.toHaveBeenCalled();
  });

  test('is not read again for a log with no settlement at all', async () => {
    const p = await appOver((doc) => { const d = pushedOff(doc); return { ...d, page: { ...d.page, newestSettlement: null } }; }, { auraMultiplier: 1.5, auraMultiplierUntil: LATER(), lastSettledAt: null });
    expect(readout()).toContain('1.5×');
    expect(p.reads).not.toHaveBeenCalled();
  });

  test('costs nothing with no multiplier', async () => {
    const p = await app({ lastSettledAt: null });
    expect(p.reads).not.toHaveBeenCalled();
  });
});

describe('the app\'s own boot read again', () => {
  test('the answer to the boot before is dropped with it, on the open log and when it is opened again', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: PAST() }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() }, { auraMultiplier: 3, auraMultiplierUntil: LATER() });
    await p.lands();
    expect(readout()).toContain('0.6×');
    await p.boots({ auraMultiplier: 2, auraMultiplierUntil: PAST() });
    expect(readout()).toBeNull();
    await p.lands();
    expect(readout()).toContain('3×');
    await p.boots({ auraMultiplier: 2.5, auraMultiplierUntil: LATER() });
    expect(readout()).toContain('2.5×');
  });
});

describe('the in-memory backend', () => {
  test('says when the window its figure counts for closes, where it knows', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    fake.signInAs(me);
    fake.seed.nextSettlementAt(now() + HOUR);
    expect(await fake.boot()).not.toHaveProperty('auraMultiplierUntil');
    fake.seed.settle({ at: now() - HOUR, nextMultiplier: 1.5 });
    expect((await fake.boot()).auraMultiplierUntil).toBe(iso(now() + HOUR));
  });
});

describe('a window whose end the server does not know (a season\'s first)', () => {
  test('is read again each time the log is read, and its answer drawn', async () => {
    const p = await app({ auraMultiplier: 1.5, auraMultiplierUntil: null, nextSettlementAt: null }, { auraMultiplier: 1.5, auraMultiplierUntil: null, nextSettlementAt: null }, { auraMultiplier: 0.6, auraMultiplierUntil: LATER() });
    expect(readout()).toBeNull();
    await p.lands();
    expect(readout()).toContain('1.5×');
    expect(p.reads).toHaveBeenCalledTimes(1);
    await p.show(1);
    expect(readout()).toBeNull();
    await p.lands();
    await waitFor(() => expect(readout()).toContain('0.6×'));
  });
});
