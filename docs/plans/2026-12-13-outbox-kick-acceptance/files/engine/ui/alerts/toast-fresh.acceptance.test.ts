// Which arrivals still toast (docs/plans/2026-12-13-outbox-kick-plan.md, Task 4): one that waited in the outbox for more than ten
// minutes, or that the player has already seen on the Alerts page, does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announceAlertsSeen, onAlertsSeen, toastsNow } from './toast-fresh.ts';

const MARK = '2026-12-13T10:00:00.000Z';
const ANY = '2026-12-13T09:00:00.000Z';

const rows: [string, { at: string; queuedMs?: number | null }, string | null, boolean][] = [
  ['no queuedMs, no mark', { at: ANY }, null, true],
  ['queuedMs null, no mark', { at: ANY, queuedMs: null }, null, true],
  ['queuedMs undefined, no mark', { at: ANY, queuedMs: undefined }, null, true],
  ['queuedMs 600_000, no mark', { at: ANY, queuedMs: 600_000 }, null, true],
  ['queuedMs 600_001, no mark', { at: ANY, queuedMs: 600_001 }, null, false],
  ['an arrival at the mark', { at: MARK, queuedMs: 0 }, MARK, false],
  ['an arrival before the mark', { at: '2026-12-13T09:59:59.999Z', queuedMs: 0 }, MARK, false],
  ['an arrival one millisecond after the mark', { at: '2026-12-13T10:00:00.001Z', queuedMs: 0 }, MARK, true],
  ['a late arrival after the mark', { at: '2026-12-13T11:00:00.000Z', queuedMs: 700_000 }, MARK, false],
];
for (const [name, arrival, mark, expected] of rows) {
  test(`toastsNow: ${name} is ${expected}`, () => { assert.equal(toastsNow(arrival, mark), expected); });
}

test('toastsNow: a missing mark (undefined) counts as no mark', () => {
  assert.equal(toastsNow({ at: ANY }, undefined), true);
  assert.equal(toastsNow({ at: ANY, queuedMs: 600_001 }, undefined), false);
});

test('toastsNow compares instants, so the same moment written two ways is the same mark', () => {
  assert.equal(toastsNow({ at: '2026-12-13T10:00:00Z', queuedMs: 0 }, '2026-12-13T10:00:00.000+00:00'), false);
  assert.equal(toastsNow({ at: '2026-12-13T10:00:00.000+00:00', queuedMs: 0 }, '2026-12-13T10:00:00Z'), false);
  assert.equal(toastsNow({ at: '2026-12-13T10:00:00.001+00:00', queuedMs: 0 }, '2026-12-13T10:00:00Z'), true);
  assert.equal(toastsNow({ at: '2026-12-13T12:00:00.000+02:00', queuedMs: 0 }, '2026-12-13T10:00:00.000Z'), false, 'an offset is an instant too');
});

/** `onAlertsSeen` rides the window, as the toast choice does; a bare Node has none, so a stand-in is there for the test. */
function withWindow<T>(body: () => T): T {
  const g = globalThis as { window?: unknown };
  const had = 'window' in g;
  const before = g.window;
  if (!had) g.window = new EventTarget();
  try { return body(); } finally { if (!had) delete g.window; else g.window = before; }
}

test('announceAlertsSeen calls every listener with the time, and the function onAlertsSeen returns stops that listener', () => {
  withWindow(() => {
    const a: string[] = [];
    const b: string[] = [];
    const offA = onAlertsSeen((at) => a.push(at));
    const offB = onAlertsSeen((at) => b.push(at));
    announceAlertsSeen('2026-12-13T10:00:00.000Z');
    assert.deepEqual(a, ['2026-12-13T10:00:00.000Z']);
    assert.deepEqual(b, ['2026-12-13T10:00:00.000Z']);
    offA();
    announceAlertsSeen('2026-12-13T10:05:00.000Z');
    assert.deepEqual(a, ['2026-12-13T10:00:00.000Z'], 'a stopped listener hears nothing more');
    assert.deepEqual(b, ['2026-12-13T10:00:00.000Z', '2026-12-13T10:05:00.000Z']);
    offB();
    announceAlertsSeen('2026-12-13T10:10:00.000Z');
    assert.equal(b.length, 2);
  });
});
