/**
 * 0810_summons.sql writes the longer limits into a `pool` row that is already there, each only where it still holds the old number (docs/plans/2026-12-29-summoned-staff-plan.md, Task 2).
 * On a database built from the migrations before 0810, the row is written as an instance would hold it, the migration is applied to it, and all of it is rolled back before the next row.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { databaseBefore, insideOne } from './psql-db.ts';

const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

type Pool = { turns: { waitHours: number; perThread: number; perSession: number }; charsPerDay: number } & Record<string, unknown>;

const OLD: Pool = {
  weekly: 20, holdback: 0.2, threadsWeekly: 1, cardRarityMost: 'common', priorityDays: 28, notesRead: 12, chatterThreadPosts: 8,
  strengths: { named: 5, quoted: 5, legacy: 5, successorStumbles: 5, oldFlame: 5, homeTurf: 2, seasonTurn: 2, hotOnBeat: 2 },
  sessions: { perDay: 3, minutes: { least: 20, most: 60 }, waking: { from: 13, to: 5 } },
  turns: { waitHours: 48, perThread: 2, perSession: 4 }, charsPerDay: 800000, readMost: 40000, chatterCron: '37 17 * * *',
};

/** The row as it was, and the three numbers it should hold afterwards. */
const CASES: { name: string; was: Partial<Pool['turns']> & { charsPerDay?: number }; tuned: boolean; want: [perThread: number, perSession: number, charsPerDay: number] }[] = [
  { name: 'the old numbers take all three', was: {}, tuned: false, want: [6, 10, 4000000] },
  { name: 'a tuned row with the old numbers takes all three', was: {}, tuned: true, want: [6, 10, 4000000] },
  { name: 'a thread cap an admin changed stays', was: { perThread: 3 }, tuned: true, want: [3, 10, 4000000] },
  { name: 'a visit cap an admin changed stays', was: { perSession: 7 }, tuned: true, want: [6, 7, 4000000] },
  { name: 'a day budget an admin changed stays', was: { charsPerDay: 900000 }, tuned: true, want: [6, 10, 900000] },
  { name: 'a visit cap under six holds the thread cap to it', was: { perSession: 3 }, tuned: true, want: [3, 3, 4000000] },
  { name: 'a row already changed throughout is left', was: { perThread: 1, perSession: 12, charsPerDay: 1 }, tuned: true, want: [1, 12, 1] },
];

test('0810 writes the longer limits where the old numbers still stand', async (t) => {
  const old = databaseBefore('0810', 'numbers');
  assert.equal(old.crossing, '0810_summons.sql');
  try {
    const migration = insideOne(old.remaining.slice(0, 1));
    for (const c of CASES) {
      await t.test(c.name, () => {
        const { charsPerDay, ...turns } = c.was;
        const row: Pool = { ...OLD, turns: { ...OLD.turns, ...turns }, charsPerDay: charsPerDay ?? OLD.charsPerDay };
        const out = psqlOn(old.url, `begin;
          insert into settings (key, value) values ('pool', '${JSON.stringify(row)}');
          update settings set tuned_at = ${c.tuned ? "'2026-01-01Z'" : 'null'} where key = 'pool';
          ${migration}
          select jsonb_build_object('value', value, 'tuned', tuned_at = '2026-01-01Z') from settings where key = 'pool';
          rollback;`);
        const got = JSON.parse(out.split('\n').at(-1)!) as { value: Pool; tuned: boolean | null };
        const [perThread, perSession, chars] = c.want;
        assert.deepEqual(got.value, { ...row, turns: { waitHours: 48, perThread, perSession }, charsPerDay: chars });
        // The migration's write is a seed's: an untuned row stays the code's, and a tuned one keeps its time.
        assert.equal(got.tuned, c.tuned ? true : null);
      });
    }
    await t.test('a database with no pool row is left with none', () => {
      assert.equal(psqlOn(old.url, `begin;\n${migration}\nselect count(*) from settings where key = 'pool';\nrollback;`).split('\n').at(-1), '0');
    });
  } finally {
    old.drop();
  }
});
