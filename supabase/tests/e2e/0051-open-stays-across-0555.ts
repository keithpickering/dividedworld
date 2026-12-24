/**
 * What 0555_pound_reads.sql does to stays written before it (docs/plans/2026-12-21-the-pound-plan.md, Task 9). On a database of its own, built from the migrations before 0555 and the test instance's fixtures,
 * with a character waiting, one taken back and one given up again, the migration is applied: pound_stays_open holds the two open stays, each once, and a leave written afterwards takes its stay out.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

test('0555 fills pound_stays_open with the stays open before it', () => {
  const old = databaseBefore('0555', 'openstays');
  assert.equal(old.crossing, '0555_pound_reads.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    run(`do $$
    declare
      a uuid := tests.account('os-a'); t uuid := tests.thread('Open stays'); m uuid; stay uuid; act_ uuid; name_ text;
    begin
      foreach name_ in array array['Os Waiting', 'Os Back', 'Os Again'] loop
        m := tests.character(a, name_);
        act_ := tests.post(m, t, 'Given up.');
        insert into pound_stays (character, owner, class_key, act, at) values (m, a, 'alpha', act_, now() - interval '2 days') returning id into stay;
        if name_ <> 'Os Waiting' then insert into pound_leaves (stay, how, at) values (stay, 'retired', now() - interval '1 day'); end if;
        if name_ = 'Os Again' then insert into pound_stays (character, owner, class_key, act) values (m, a, 'alpha', act_); end if;
      end loop;
    end $$;`);
    // In one transaction, as Supabase applies a migration.
    run(`begin;\n${old.remaining[0]!}\ncommit;`);
    const kept = () => run(`select string_agg(c.name || ' ' || (s.at = o.at), ', ' order by c.name) from pound_stays_open o join pound_stays s on s.id = o.stay and s.character = o.character join characters c on c.id = o.character`);
    assert.equal(kept(), 'Os Again true, Os Waiting true');
    run(`insert into pound_leaves (stay, how) select o.stay, 'retired' from pound_stays_open o join characters c on c.id = o.character where c.name = 'Os Waiting'`);
    assert.equal(kept(), 'Os Again true', 'a leave written afterwards takes its stay out');
  } finally {
    old.drop();
  }
});
