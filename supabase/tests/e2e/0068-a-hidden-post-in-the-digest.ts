/**
 * End to end: the meeting's digest while posts an admin hid are among the day's top posts and in its hottest exchanges (issue #1198), across the meeting's read of the digest
 * (`readDigest`, supabase/functions/meet/core.ts), the SQL it calls (0464_digest_parts.sql) and the text the model reads (`renderDigest`, engine/system/digest.ts), on real posts.
 *
 * Two kinds of post have no words the board shows, and the database answers the text of each as null: the hidden post, and a post that quotes it until the conceal job has emptied that quote
 * (0340_conduct.sql, `shown_payload`). Each is planted as a top post and as the reply in a persona's hottest exchange. The digest still renders, keeps their authors and reactions, and holds none of the hidden words.
 *
 * Reads only the scratch database tools/test-sql.mjs made, and leaves what it sets there.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { psqlDb, scratchSeed, sql } from './psql-db.ts';
import { readDigest } from '../../functions/meet/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { renderDigest, withPronouns } from '../../../engine/system/digest.ts';
import { PRONOUN_PRESETS } from '../../../engine/rules/pronouns.ts';

const HIDDEN = 'the words an admin hid';
const PERSONA = instance.system.firstBoss;

test('a digest with a hidden post and a post still quoting it renders, with neither one\'s words', async () => {
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff = '${PERSONA}'`);
  const account = sql(`select tests.account('hidden-digest')`);
  sql(`insert into admins (account) values ('${account}')`);
  const [ann, bob] = ['Hidden Ann', 'Quoting Bob'].map((name) => sql(`select tests.character('${account}', '${name}')`)) as [string, string];
  const thread = (title: string) => sql(`insert into threads (board, title) select id, '${title}' from boards order by slug limit 1 returning id`);
  const post = (by: string, th: string, body: string, reactions: number) => {
    const id = sql(`select tests.post('${by}', '${th}', :'body', now() - interval '1 hour')`, { body });
    if (reactions > 0) sql(`insert into reaction_tallies (act, kind, count) select '${id}', key, ${reactions} from reaction_kinds order by key limit 1`);
    return id;
  };
  /** A persona's turn that quotes `reply`. */
  const turn = (th: string, reply: string, body: string) => sql(`begin;
    select set_config('kayfabb.staff_writer', 'on', true) \\g /dev/null
    with s as (insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'UTC')::date, '${PERSONA}', now() - interval '2 hours', now()) returning id),
      p as (select tests.post((select id from characters where staff = '${PERSONA}'), '${th}', :'body', now() - interval '30 minutes') as id),
      t as (insert into pool_turns (day, staff, session, thread, post_act, quoting, at) select (now() at time zone 'UTC')::date, '${PERSONA}', s.id, '${th}', p.id, '${reply}', now() - interval '30 minutes' from s, p returning id)
    insert into pool_answered (reply, turn) select '${reply}', id from t;
    commit;`, { body });

  const [one, two] = [thread('Hidden one'), thread('Hidden two')];
  const hidden = post(ann, one, HIDDEN, 9);
  const quote = post(bob, two, `[quote=${hidden}]${HIDDEN}[/quote] I saw that.`, 7);
  post(bob, two, 'A post in plain sight.', 5);
  turn(one, hidden, 'An answer to the hidden post.');
  turn(two, quote, 'An answer to the quoting post.');
  // Hidden after the quote is written, since a quote of a post already hidden is judged a forgery.
  sql(`insert into conduct_decisions (version_act, post, admin, outcome) values ('${hidden}', '${hidden}', '${account}', 'hide')`);
  assert.equal(sql(`select string_agg(hidden || ' ' || concealing, ', ' order by hidden desc) from acts_public where id in ('${hidden}', '${quote}')`), 'true false, false true');

  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const { digest, missing } = await readDigest(db, at(-12), at(1));
  assert.deepEqual(missing, []);
  const textOf = (act: string) => digest.excerpts.find((e) => e.act === act)?.text;
  assert.deepEqual([textOf(hidden), textOf(quote)], [null, null], 'both are top posts with no words');
  assert.deepEqual(digest.conversations.map((c) => c.exchange?.reply.text), [null, null], 'and both are the reply in an exchange');

  const text = renderDigest(withPronouns(digest, PRONOUN_PRESETS.it), null, []);
  assert.ok(!text.includes(HIDDEN), text);
  assert.match(text, /Hidden Ann \([^)]*\), 9 reactions\.$/m);
  assert.match(text, /Quoting Bob \([^)]*\), 7 reactions\.$/m);
  assert.match(text, /Quoting Bob \([^)]*\), 5 reactions: A post in plain sight\.$/m);
  assert.match(text, /in "Hidden one": 1 turn, 0 reactions, answering Hidden Ann \([^)]*\)\.$/m);
  assert.match(text, /in "Hidden two": 1 turn, 0 reactions, answering Quoting Bob \([^)]*\)\.$/m);
});
