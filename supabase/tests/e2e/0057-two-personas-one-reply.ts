/**
 * End to end: two personas a reply quotes each answer it, at once (supabase/migrations/0694_quotes_wait.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 4).
 * Two connections to the scratch database: A writes its persona's turn and holds its transaction open; B writes the other persona's turn for the same reply. Their persona locks differ, so B meets only what any
 * second post in one thread meets (the thread's numbering), and whether or not it waits there, both turns are written once A commits: two turns, two posts and a pool_answered row each, and no deadlock.
 * Rows are committed under keys of their own and left, as the other files here leave theirs. Run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, session } from './psql-db.ts';

test('two personas answering one reply at once each write their turn', async () => {
  const tag = Date.now().toString(36);
  const keys = [`tp-one-${tag}`, `tp-two-${tag}`] as const;
  const thread = sql(`with b as (insert into boards (slug, name, description) values ('tp-${tag}', 'Tp ${tag}', 'A board of its own for the race.') returning id) insert into threads (board, title) select id, 'Tp ${tag}' from b returning id`);
  const quotes = keys.map((key, i) => {
    sql(`insert into characters (name, staff, staff_kind, debuted_at) values ('Tp ${i} ${tag}', '${key}', 'persona', now());
      select write_sessions((now() at time zone 'UTC')::date, '[{"staff": "${key}", "start": 0, "end": 1440}]');`);
    const post = sql(`begin; select set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true) \\g /dev/null
      select (write_staff_act('${key}', 'post', '${thread}', null, '{"body": "Persona ${i} speaks."}') ->> 'id'); commit;`);
    return `[quote=${post}]Persona ${i} speaks.[/quote]`;
  });
  const player = sql(`select tests.character(tests.account('tp-${tag}'), 'Tp Ann ${tag}')`);
  const reply = sql(`select tests.act('${player}', 'post', '${thread}', jsonb_build_object('body', '${quotes.join(' ')} both of you'))`);
  assert.equal(sql(`select count(*) from post_quotes where act = '${reply}'`), '2', 'the reply quotes both');
  const turn = (key: string) => `select 'TURN:' || (write_staff_turn('${key}', (select id from staff_sessions where staff = '${key}' order by id desc limit 1), '${thread}', '${reply}', array['${reply}']::uuid[], 'Answering.', 0) ->> 'turn');`;
  const a = session();
  const b = session();
  try {
    a.send(`begin; select tests.become_service(); ${turn(keys[0])}`);
    await a.done();
    assert.match(a.out, /TURN:\d+/, `A wrote a turn: ${a.out} ${a.err}`);
    b.send(`begin; select tests.become_service(); ${turn(keys[1])}`);
    await b.settled(500);
    a.send('commit;');
    await a.done();
    await b.done();
    assert.match(b.out, /TURN:\d+/, `B wrote its turn: ${b.out} ${b.err}`);
    b.send('commit;');
    await b.done();
    assert.equal(a.err + b.err, '', 'no error, and no deadlock');
    assert.equal(sql(`select string_agg(staff, ',' order by staff) from pool_answered where reply = '${reply}'`), [...keys].sort().join(','), 'one answer each');
    assert.equal(sql(`select count(*) from pool_turns where staff in ('${keys[0]}', '${keys[1]}')`), '2', 'two turns');
    assert.equal(sql(`select count(*) from acts x where x.thread = '${thread}' and x.target_act_id = '${reply}'`), '2', 'two posts answering it');
  } finally {
    a.close();
    b.close();
  }
});
