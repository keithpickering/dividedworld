/**
 * 0940_welcomed_before.sql on a database that holds players (docs/plans/2026-12-30-short-application-plan.md, Task 5). Everyone who registers is now sent to the welcome, so an account from before, which holds a
 * character and was never marked, is marked as seen with the tour's tips, or it would be welcomed and toured after months of play. An account with no character is left for the welcome, and one already welcomed
 * goes on with whatever tour it had left. What is read is what the client is given (boot's preferences), with the raw rows beside it for what must not have changed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { databaseBefore, insideOne } from './psql-db.ts';
import { TOUR_KEYS } from '../../../engine/ui/tips/keys.ts';

const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();

type Preferences = { welcomed_at: string | null; tips: string; tips_seen: string[] } | null;

const WHO = ['active', 'retired', 'waiting', 'pound', 'bare', 'bareRow', 'welcomed', 'noRow', 'partly', 'full', 'gave', 'took'] as const;
type Who = (typeof WHO)[number];

test('0940 marks the welcome and the tour seen for every account that holds a character, and for no other', () => {
  const db = databaseBefore('0940');
  const run = (text: string) => psqlOn(db.url, text);
  try {
    assert.equal(db.crossing, '0940_welcomed_before.sql');
    run(fs.readFileSync(new URL('../setup/fixtures.sql', import.meta.url), 'utf8'));
    const ids = JSON.parse(run(`
      create function pg_temp.seed() returns jsonb language plpgsql as $f$
      declare
        ids jsonb := '{}'; who text; a uuid; mask uuid; moved uuid; cause uuid;
      begin
        foreach who in array array[${WHO.map((w) => `'${w}'`).join(', ')}] loop
          ids := ids || jsonb_build_object(who, tests.account('wb-' || who));
        end loop;
        perform tests.character((ids->>'active')::uuid, 'Wb Active');
        mask := tests.character((ids->>'retired')::uuid, 'Wb Retired'); update characters set retired_at = now() where id = mask;
        perform tests.waiting((ids->>'waiting')::uuid, 'Wb Waiting');
        -- A mask in the Pound is still its owner's until someone takes it.
        mask := tests.character((ids->>'pound')::uuid, 'Wb Pound');
        cause := tests.post(mask, tests.thread());
        insert into pound_stays ("character", owner, class_key, act) values (mask, (ids->>'pound')::uuid, 'alpha', cause);
        perform tests.character((ids->>'welcomed')::uuid, 'Wb Welcomed');
        perform tests.character((ids->>'noRow')::uuid, 'Wb No Row');
        perform tests.character((ids->>'partly')::uuid, 'Wb Partly');
        perform tests.character((ids->>'full')::uuid, 'Wb Full');
        moved := tests.character((ids->>'gave')::uuid, 'Wb Moved');
        perform move_mask(moved, (ids->>'took')::uuid, cause, now());
        insert into characters (name, staff, staff_kind, debuted_at) values ('Wb Bot', 'wb-bot', 'persona', now());

        insert into account_preferences (account, theme) values ((ids->>'active')::uuid, 'dark'), ((ids->>'retired')::uuid, 'system'), ((ids->>'bareRow')::uuid, 'dark');
        insert into account_preferences (account, welcomed_at, tips_seen) values ((ids->>'welcomed')::uuid, '2026-11-01T00:00:00Z', '{grid,tour-plate}');
        insert into account_preferences (account, tips, tips_seen) values ((ids->>'partly')::uuid, 'off', '{grid,tour-orbs,ghost}');
        -- As many seen keys as a row may hold (tip_keys_ok): the tour's still go in, and the oldest give way, one of the tour's own among them.
        insert into account_preferences (account, tips_seen) values ((ids->>'full')::uuid, 'tour-plate'::text || array(select 'k' || n from generate_series(1, 63) n));
        return ids;
      end $f$;
      select pg_temp.seed();`)) as Record<Who, string>;

    /** boot's preferences as this player's session is given them; null where the account has no row. */
    const booted = (who: Who): Preferences => (JSON.parse(run(`
      begin;
      do $d$ begin perform tests.become('${ids[who]}'); end $d$;
      select boot() -> 'preferences';
      rollback;`).split('\n').pop()! || 'null') as Preferences);
    const rows = () => run(`select coalesce(jsonb_agg(to_jsonb(p) order by p.account), '[]') from account_preferences p`);
    const untouched = ['bare', 'bareRow', 'welcomed', 'gave'] as const;
    const before = Object.fromEntries(untouched.map((w) => [w, booted(w)]));
    assert.equal(before.welcomed!.welcomed_at !== null, true, 'the fixture welcomed one');
    assert.equal(booted('noRow'), null, 'and one has no preferences row yet');

    const migrate = (files: string[]) => run(`begin;\n${insideOne(files)}\ncommit;`);
    migrate(db.remaining);

    for (const who of ['active', 'retired', 'waiting', 'pound', 'noRow', 'took'] as const) {
      const p = booted(who);
      assert.ok(p?.welcomed_at, `${who} is welcomed`);
      assert.deepEqual(p.tips_seen, [...TOUR_KEYS], `${who} has seen the tour`);
      assert.equal(p.tips, 'on', `${who} still has the other tips`);
    }
    assert.equal(booted('active')!.welcomed_at !== null && JSON.parse(rows()).find((r: { account: string }) => r.account === ids.active).theme, 'dark', 'the rest of a row is kept');

    const partly = booted('partly')!;
    assert.ok(partly.welcomed_at, 'partly is welcomed');
    assert.deepEqual(partly.tips_seen, ['grid', 'ghost', ...TOUR_KEYS], 'what was seen is kept, and no tour key twice');
    assert.equal(partly.tips, 'off', 'and the switch stays as it was');

    const full = booted('full')!;
    assert.ok(full.welcomed_at, 'a full list does not stop the migration');
    assert.deepEqual(full.tips_seen, [...Array.from({ length: 61 }, (_, i) => `k${i + 3}`), ...TOUR_KEYS], 'the oldest give way to the tour');

    for (const who of untouched) assert.deepEqual(booted(who), before[who], `${who} is left as it was`);

    /* 0940 alone: a later migration may make a table, which is made once. */
    const once = rows();
    migrate(db.remaining.slice(0, 1));
    assert.equal(rows(), once, 'run again, it changes nothing');
  } finally {
    db.drop();
  }
});
