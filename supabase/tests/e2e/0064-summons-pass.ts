/**
 * End to end: a persona passes (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7), across the `summons` Edge Function's own core and the real migrations (0830_seen.sql, 0870_open_request.sql), with the real model
 * adapters over a fake `fetch`. What is asserted is what is stored: the `seen` Acts, what waits and the turns; and what the model was asked.
 *
 * Stepped over, as 0053 steps over them: the pool's numbers, the personas' pace (`atOnce`) and the sessions, written for the whole day. The words are invented.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { psqlDb, sql, scratchSeed, atOnce } from './psql-db.ts';
import { runSummons, type SummonsOutcome } from '../../functions/summons/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';
import type { Models } from '../../../engine/system/model.ts';

const tiers = { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' };
/** It has an `ignores` line, and holds an office, so its turn is offered a ruling beside the pass. */
const PERSONA = 'quality-control';

let db: ReturnType<typeof psqlDb>;
let real: Models;
/** The body of each call the fake provider was sent, and what it answers. */
const asked: string[] = [];
let answer: Record<string, unknown> = { choice: 'pass', words: '' };
let account = '';
let poster = '';
let board = '';

const playerPost = (thread: string, body: string, target: string) =>
  sql(`insert into acts (character, kind, thread, target_act_id, payload, created_at) values ('${poster}', 'post', '${thread}', '${target}', '${JSON.stringify({ body })}', clock_timestamp()) returning id`);
const personaPost = (thread: string, body: string) => (JSON.parse(sql(`select write_staff_act('${PERSONA}', 'post', '${thread}', null, '${JSON.stringify({ body })}')`)) as { id: string }).id;
/** A thread of the persona's own with one reply to it. */
function answered(title: string) {
  const thread = sql(`insert into threads (board, title) values ('${board}', '${title}') returning id`);
  const opening = personaPost(thread, `The persona opens ${title}.`);
  return { thread, opening, reply: playerPost(thread, `hi about ${title}`, opening) };
}
async function summons(): Promise<Extract<SummonsOutcome, { status: 'ok' }>> {
  const out = await runSummons(db, real, atOnce(instance), new Date().toISOString());
  assert.equal(out.status, 'ok', JSON.stringify(out));
  return out as Extract<SummonsOutcome, { status: 'ok' }>;
}
const offered = (body: string) => [body.includes('"choice"'), body.includes('You may answer, or pass.')];
const seenOf = (act: string) => sql(`select count(*) from acts where kind = 'seen' and target_act_id = '${act}'`);

before(async () => {
  db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update settings set value = 'true' where key = 'systemEnabled'`);
  sql(`update settings set value = value || '{"weekly": 700, "threadsWeekly": 0, "charsPerDay": 20000000}'::jsonb where key = 'pool'`);
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff = '${PERSONA}'`);
  account = sql(`with u as (insert into auth.users (email) values ('e2e-pass@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
  poster = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', 'Passed Over', now() - interval '2 days', now() - interval '2 days') returning id),
    h as (insert into class_history (character, class_key, started_at) select id, 'face', now() - interval '2 days' from c returning 1) select id from c`);
  board = sql(`insert into boards (slug, name, description) values ('pass-stage', 'Pass Stage', 'Where staff pass.') returning id`);
  sql(`select write_sessions((now() at time zone 'UTC')::date, '[{"staff": "${PERSONA}", "start": 0, "end": 1440}]')`);
  const fake = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    asked.push(String(init?.body));
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 1200, output_tokens: 60, service_tier: 'standard' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const env = (name: string) => ({ ANTHROPIC_API_KEY: 'test-key' } as Record<string, string>)[name];
  real = models(env, ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (t: string) => t.length }, fetch: fake });
});

test('a pass marks the post seen and it waits no more; the same character is answered next time', async () => {
  const s = answered('the bare tag');
  const out = await summons();
  assert.deepEqual(out.turns.map((t) => [t.status, t.answers]), [['passed', [s.reply]]], JSON.stringify(out));
  assert.deepEqual(offered(asked.at(-1)!), [true, true]);
  assert.equal(seenOf(s.reply), '1');
  assert.equal(sql(`select count(*) from pool_turns`), '0', 'a pass is no turn');
  assert.equal(sql(`select summons_tick()`), 'f', 'nothing waits');

  const calls = asked.length;
  assert.deepEqual((await summons()).turns, []);
  assert.equal(asked.length, calls, 'a second run asks nothing');

  // The same character posts again: it is owed an answer, so no pass is offered, and a model that says pass anyway writes its words.
  const again = playerPost(s.thread, 'hi again', s.opening);
  answer = { choice: 'pass', words: 'Very well.' };
  const next = await summons();
  assert.deepEqual(next.turns.map((t) => t.status), ['taken'], JSON.stringify(next.turns));
  assert.deepEqual(offered(asked.at(-1)!), [false, false]);
  assert.equal(seenOf(again), '0');
});

test('a post with a request conferred on record is offered no pass', async () => {
  answer = { choice: 'pass', words: 'Noted.' };
  const s = answered('the lock');
  // Another staff member ruled "confer" on it: it waits on the Boss.
  const other = instance.system.roster.find((p) => p.key !== PERSONA)!.key;
  sql(`insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) values ('${s.reply}', '${s.thread}', '${poster}', '${other}', '${s.opening}', 'confer', 'mod')`);
  const out = await summons();
  assert.deepEqual(out.turns.filter((t) => t.thread === s.thread).map((t) => t.status), ['taken'], JSON.stringify(out.turns));
  assert.deepEqual(offered(asked.at(-1)!), [false, false]);
});
