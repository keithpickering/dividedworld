/**
 * End to end: a staff post that quotes, beside what can land while it is written (supabase/migrations/0750_staff_quotes_kept.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 6). A No quote still being cast is not waited for
 * and lands after the post; one that lands after the words were looked at has its quote taken out and the post is written, since the answer is paid for; and a lockout that lands while the write waits still refuses it (#2759). Each
 * race holds two or three connections to the scratch database. Run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, session } from './psql-db.ts';

type Session = ReturnType<typeof session>;
const tag = Date.now().toString(36);
let made = 0;

const blocked = (mark: string) => Number(sql(`select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like '%${mark}%' and pid <> pg_backend_pid()`));
async function until(what: string, ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(ok(), what);
}
function open(): Session {
  const s = session();
  s.send(`set deadlock_timeout = '100ms'; set lock_timeout = '10s';`);
  return s;
}
/** psql's errors come on their own pipe, which can lag the echo that `done` waits for. */
const errorsIn = () => new Promise((r) => setTimeout(r, 200));

sql(`insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values ('e59nq${tag}', 'E59 Last Word ${tag}', 'salty', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "noQuote"}')`);

/** A staff persona, a thread it answers in, another thread with a player's post for it to quote, and that player's No quote card in hand. */
function scene(label: string) {
  const name = `e59-${tag}-${label}-${++made}`;
  const bot = sql(`insert into characters (name, staff, staff_kind, debuted_at) values ('E59 Bot ${tag} ${label}', '${name}', 'persona', now()) returning id`);
  const account = sql(`select tests.account('${name}')`);
  const character = sql(`select tests.character('${account}', '${name}')`);
  const here = sql(`select tests.thread('E59 ${tag} ${label} here')`), there = sql(`select tests.thread('E59 ${tag} ${label} there')`);
  const post = sql(`select tests.post('${character}', '${there}', 'Words to stop.', now() - interval '1 hour')`);
  sql(`insert into card_ledger (account, card, kind, price) values ('${account}', 'e59nq${tag}', 'bought', 0)`);
  const cast = `select play_card('${account}', 'e59nq${tag}', '${character}', '${post}', '{}', 0, '')`;
  const write = (mark: string) => `select /* ${mark} */ write_staff_act('${name}', 'post', '${here}', null, jsonb_build_object('body', E'[quote=${post}]Words to stop.[/quote]\\nAnswered.')) ->> 'id'`;
  const bodies = () => sql(`select coalesce(string_agg(payload ->> 'body', '|'), '') from acts where character = '${bot}' and kind = 'post'`);
  return { bot, character, here, post, cast, write, bodies };
}

test('a No quote still being cast is not waited for: the post is written with its quote, and the card lands after', async () => {
  const s = scene('first');
  const card = open(), staff = open();
  try {
    card.send(`begin; ${s.cast};`);
    await card.done();
    assert.doesNotMatch(card.err, /ERROR/, card.err);
    staff.send(`${s.write('e59-w')};`);
    // Settles only if it takes no lock the open cast holds.
    await staff.done(5_000);
    assert.equal(s.bodies(), `[quote=${s.post}]Words to stop.[/quote]\nAnswered.`);
    card.send('commit;');
    await card.done(20_000);
    await errorsIn();
    assert.doesNotMatch(card.err + staff.err, /ERROR/, `neither fails: ${card.err} / ${staff.err}`);
  } finally {
    card.close(); staff.close();
  }
  assert.equal(sql(`select count(*) from acts where kind = 'card' and target_act_id = '${s.post}'`), '1', 'the card landed after');
});

test('a No quote that lands after the words were looked at has its quote taken out, and the post is written', async () => {
  const s = scene('after');
  // The staff post is held after its look, at its persona's count row, which no cast on another thread's post touches.
  sql(`insert into character_post_counts_base (character) values ('${s.bot}') on conflict do nothing`);
  const hold = open(), staff = open();
  try {
    hold.send(`begin; select 1 from character_post_counts_base where character = '${s.bot}' for update;`);
    await hold.done();
    staff.send(`${s.write('e59-x')};`);
    await until(`the staff post waits at its count row; err ${staff.err}`, () => blocked('e59-x') === 1);
    sql(s.cast);
    hold.send('commit;');
    await hold.done(20_000);
    await staff.done(20_000);
    await errorsIn();
    assert.doesNotMatch(hold.err + staff.err, /ERROR/, `the staff post is refused: ${staff.err}`);
  } finally {
    hold.close(); staff.close();
  }
  assert.equal(s.bodies(), 'Answered.');
});

test('a lockout that lands on the persona while its quoting reply waits for a lock refuses the reply', async () => {
  const s = scene('locked');
  const hold = open(), staff = open();
  try {
    hold.send(`begin; select 1 from threads where id = '${s.here}' for no key update;`);
    await hold.done();
    staff.send(`begin; ${s.write('e59-l')};`);
    await until(`the staff post waits for the thread; err ${staff.err}`, () => blocked('e59-l') === 1);
    // A sprung lockout as locked_out_until reads one; written with the triggers off, since what a back and a cast need to make one is not what is tested.
    hold.send(`set local session_replication_role = replica;
      insert into acts (character, kind, thread, target_act_id, seq, payload) values ('${s.character}', 'spring', '${s.here}', '${s.post}', 1000, jsonb_build_object('card', 'e59', 'trigger', 'cast', 'did', 'lockedOut', 'set', gen_random_uuid()::text, 'locks', '${s.bot}', 'until', now() + interval '1 day'));
      commit;`);
    await hold.done(20_000);
    staff.send('commit;');
    await staff.done(20_000);
    await errorsIn();
    assert.doesNotMatch(hold.err, /ERROR/, hold.err);
    assert.match(staff.err, /is locked out of this thread until/, staff.err || 'the reply was written');
  } finally {
    hold.close(); staff.close();
  }
  assert.equal(s.bodies(), '');
});
