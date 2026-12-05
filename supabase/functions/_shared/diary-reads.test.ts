import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DiaryDay } from '../../../engine/system/recap.ts';
import { diaryCharacters, readDiary, readNotes } from './diary-reads.ts';
import { DatabaseError, type Db } from './rpc.ts';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const settings = { recap: { diaryDays: 5, looseEndDays: 9 } } as never;

interface Call { readonly fn: string; readonly args: Record<string, unknown> }
/** A fake Db: answers each function from `answers` (a thrown value is thrown) and records every call. */
const fakeDb = (answers: Record<string, unknown>): { db: Db; calls: Call[] } => {
  const calls: Call[] = [];
  return {
    calls,
    db: {
      rpc: async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
        calls.push({ fn, args });
        const a = answers[fn];
        if (a instanceof Error) throw a;
        return a as T;
      },
    },
  };
};

const act = (character: string | null) => ({ act: 'a', seq: 1, at: '2026-12-03T00:00:00Z', character, body: 'b' }) as never;
const day = (items: (string | null)[], about: string | null | undefined): DiaryDay =>
  ({ slot: 's', stance: 'steady', about: about === undefined ? null : about === null ? null : act(about), reason: 'r', feeling: null, items: items.map((c) => ({ line: 'l', act: c === null ? null : act(c) })) }) as never;

test('readDiary reads the diary, loose ends and last day with the settings\' days and now, and returns them', async () => {
  const diary = [day([], null)];
  const looseEnds = [{ act: 'x', line: 'y' }];
  const { db, calls } = fakeDb({ staff_diary: diary, staff_loose_ends: looseEnds, staff_day_last: { until: '2026-12-03T00:00:00Z', at: '2026-12-03T23:30:00Z' } });
  const r = await readDiary(db, settings, 'boss', NOW);
  const at = new Date(NOW).toISOString();
  assert.deepEqual(calls.find((c) => c.fn === 'staff_diary')!.args, { of_staff: 'boss', days: 5, at });
  assert.deepEqual(calls.find((c) => c.fn === 'staff_loose_ends')!.args, { of_staff: 'boss', at, days: 9 });
  assert.deepEqual(calls.find((c) => c.fn === 'staff_day_last')!.args, { of_staff: 'boss' });
  assert.equal(r.diary, diary);
  assert.equal(r.looseEnds, looseEnds);
  assert.equal(r.since, '2026-12-03T23:30:00.000Z');
});

test('a persona with no staff_day_last row has since null', async () => {
  const { db } = fakeDb({ staff_diary: [], staff_loose_ends: [], staff_day_last: null });
  assert.equal((await readDiary(db, settings, 'boss', NOW)).since, null);
});

test('readNotes reads since the given time, bounded by notesRead; with no row it reads with since null', async () => {
  const { db, calls } = fakeDb({ staff_notes_recent: ['n1', 'n2'] });
  const pool = { pool: { notesRead: 7 } } as never;
  assert.deepEqual(await readNotes(db, pool, 'boss', '2026-12-03T23:30:00.000Z'), ['n1', 'n2']);
  assert.deepEqual(calls[0]!.args, { of_staff: 'boss', since: '2026-12-03T23:30:00.000Z', most: 7 });
  await readNotes(db, pool, 'boss', null);
  assert.deepEqual(calls[1]!.args, { of_staff: 'boss', since: null, most: 7 });
});

test('diaryCharacters collects item authors and the stance\'s about author, deduplicated, skipping null Acts', () => {
  const ids = diaryCharacters([day(['a', null, 'b', 'a'], 'c'), day(['b'], 'a'), day([null], null)]);
  assert.deepEqual([...ids].sort(), ['a', 'b', 'c']);
  assert.equal(ids.length, 3);
  assert.deepEqual(diaryCharacters([]), []);
});

test('a staff_diary error surfaces as a thrown DatabaseError', async () => {
  const { db } = fakeDb({ staff_diary: new DatabaseError('staff_diary: boom', 'P0001', 400), staff_loose_ends: [], staff_day_last: null });
  await assert.rejects(readDiary(db, settings, 'boss', NOW), (e: unknown) => e instanceof DatabaseError && /boom/.test(e.message));
});
