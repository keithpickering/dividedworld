/**
 * End to end: staff and mentions (docs/plans/2026-12-05-staff-mentions-plan.md, Task 4), across the `chatter` Edge Function's own core (supabase/functions/chatter/core.ts) and the real migrations on the scratch
 * database (supabase/migrations/0600_staff_mentions.sql), with the real model adapters over a fake `fetch`. The plan named core.test.ts, but its fake database can show neither a body resolved nor an alert written, so
 * the test is here. What is asserted is what is stored: the posts' words, the alerts, the turns and the spends. The words are invented.
 *
 * The scene: three players, each with a mask: the tagger, the owner of `Pipewrench II` and the owner of `Pipewrench` (the shorter name, which `@Pipewrench II` must not be read as). Three Mod Bots or staff: one that is tagged
 * by the tagger's post, one that is flooded, and one tagged on The System's board.
 *
 * Stepped over, as 0037 and 0015 step over theirs: the pool's numbers (no thread starts, a day's budget that never runs short); the sessions, written for the whole day (a turn's session is checked against the real
 * clock); and the pool's pick runs as the first round of tomorrow, so that today's rounds make turns only (today is marked started) and the drawn sessions of a first round give no persona a second session today.
 * The players' posts are written by the superuser, so none writes an alert of its own. Reads only the scratch database tools/test-sql.mjs made; run by tools/test-sql.mjs. The tests run in order and share it.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { psqlDb, sql, scratchSeed } from './psql-db.ts';
import { runChatter, type ChatterOutcome } from '../../functions/chatter/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';
import type { Models } from '../../../engine/system/model.ts';

const tiers = { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' };
/** Tagged by the tagger's post, and answers it from the pool and then in a turn. */
const MOD = 'quality-control';
/** Flooded with replies. */
const FLOOD = 'ontopic';
/** Tagged on The System's board. */
let SYS = '';

const json = <T = Record<string, any>>(text: string): T => JSON.parse(text) as T;
const rows = <T = Record<string, any>>(query: string) => json<T[]>(sql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (${query}) x`));
const quote = (s: string) => s.replace(/'/g, "''");

/** What the fake model says, to every call, until a test sets another. */
const said = { words: 'Ask @Pipewrench II, he knows.' };
let db: ReturnType<typeof psqlDb>;
let real: Models;
const players: Record<'tagger' | 'second' | 'first', { account: string; character: string }> = {} as never;
let today = '';
let rounds = 0;

const tagged = (words: string) => words.replaceAll('@Pipewrench II', `@[Pipewrench II](${players.second.character})`);
const staffId = (key: string) => sql(`select id from characters where staff = '${key}'`);
const bodyOf = (act: string) => sql(`select payload ->> 'body' from acts where id = '${act}'`);
const alertsOf = (act: string) => rows<{ account: string; kind: string; character: string }>(`select account, kind, "character" from alerts where act = '${act}' order by kind, account`);
const mentionAlert = () => ({ account: players.second.account, kind: 'mention', character: players.second.character });
const quoteAlert = () => ({ account: players.tagger.account, kind: 'quote', character: players.tagger.character });
const newThread = (board: string, title: string) => sql(`insert into threads (board, title) values ('${board}', '${title}') returning id`);
const playerPost = (thread: string, body: string, target: string | null = null) =>
  sql(`insert into acts (character, kind, thread, target_act_id, payload, created_at) values ('${players.tagger.character}', 'post', '${thread}', ${target ? `'${target}'` : 'null'}, '${quote(JSON.stringify({ body }))}', clock_timestamp()) returning id`);
const personaPost = (staff: string, thread: string, body: string) => json<{ id: string }>(sql(`select write_staff_act('${staff}', 'post', '${thread}', null, '${quote(JSON.stringify({ body }))}')`)).id;
/** A round of today, at a slot no other round took. */
async function round(): Promise<Extract<ChatterOutcome, { status: 'ok' }>> {
  const out = await runChatter(db, real, instance, new Date(Date.now() + ++rounds).toISOString());
  assert.equal(out.status, 'ok', JSON.stringify(out));
  return out as Extract<ChatterOutcome, { status: 'ok' }>;
}

before(async () => {
  db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update settings set value = 'true' where key = 'systemEnabled'`);
  sql(`update settings set value = value || '{"weekly": 700, "threadsWeekly": 0, "charsPerDay": 20000000}'::jsonb where key = 'pool'`);
  SYS = instance.system.roster.find((p) => p.voice === 'chat' && p.key !== MOD && p.key !== FLOOD && p.key !== instance.system.firstBoss)!.key;
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff in ('${MOD}', '${FLOOD}', '${SYS}')`);

  for (const [who, name] of [['tagger', 'Mention Tagger'], ['second', 'Pipewrench II'], ['first', 'Pipewrench']] as const) {
    const account = sql(`with u as (insert into auth.users (email) values ('e2e-mention-${who}@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
    const character = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', '${name}', now() - interval '2 days', now() - interval '2 days') returning id),
      h as (insert into class_history (character, class_key, started_at) select id, 'face', now() - interval '2 days' from c returning 1) select id from c`);
    players[who] = { account, character };
  }

  const fake = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (!String(url).includes('anthropic')) return new Response(JSON.stringify({ choices: [{ text: ` ${said.words}` }], usage: { prompt_tokens: 100, completion_tokens: 4 } }), { status: 200 });
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ words: said.words }) }], usage: { input_tokens: 1200, output_tokens: 60, service_tier: 'standard' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const env = (name: string) => ({ ANTHROPIC_API_KEY: 'test-key', SYSTEM_COMPLETIONS_URL: 'https://completions.test' } as Record<string, string>)[name];
  real = models(env, ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (t: string) => t.length }, fetch: fake });
  today = sql(`select (now() at time zone 'UTC')::date`);
});

test('a player\'s post tags a Mod Bot by id: the pool picks it as mentioned, its reply tags the longer name, and the two players are told; a tag on The System\'s board gets no reply', async () => {
  const board = sql(`insert into boards (slug, name, description) values ('mention-stage', 'Mention Stage', 'Where staff are tagged.') returning id`);
  const thread = newThread(board, 'Who knows about pipes');
  const typed = `@[X](${staffId(MOD)}) who do I ask?`;
  const post = playerPost(thread, typed);
  const system = sql(`select id from boards where is_system`);
  assert.ok(system, 'the seed made The System\'s board');
  const systemThread = newThread(system, 'A thread on a board of staff');
  const systemPost = playerPost(systemThread, `@[X](${staffId(SYS)}) hello?`);

  // Tomorrow's first round: its window is today, and each persona tagged has a session over the whole of it.
  const day = sql(`select ((now() at time zone 'UTC')::date + 1)::text`);
  sql(`select write_sessions('${day}'::date, '[{"staff": "${MOD}", "start": 0, "end": 1440}, {"staff": "${SYS}", "start": 0, "end": 1440}]', false)`);
  const slot = `${day}T00:00:00.000Z`;
  const signals = await db.rpc<{ mentioned: { staff: string; act: string }[] }>('pool_signals', { since: new Date(Date.parse(slot) - 86_400_000).toISOString(), until: slot });
  const hit = (staff: string) => signals.mentioned.filter((m) => m.staff === staff).map((m) => m.act);

  const out = await runChatter(db, real, instance, slot);
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const picks = out.status === 'ok' ? out.picks : [];
  const pick = picks.find((p) => p.staff === MOD);
  assert.ok(pick && pick.status === 'posted', `the Mod Bot posted: ${JSON.stringify(out)}`);
  assert.equal(pick.trigger, 'mentioned');
  assert.equal(sql(`select trigger from pool_spends where day = '${day}' and staff = '${MOD}'`), 'mentioned');
  assert.equal(sql(`select target_act_id from acts where id = '${pick.post}'`), post, 'the reply quotes the post that tagged it');
  assert.equal(bodyOf(pick.post!), `Ask @[Pipewrench II](${players.second.character}), he knows.`);
  assert.deepEqual(alertsOf(pick.post!), [mentionAlert(), quoteAlert()], 'Pipewrench II\'s owner is told of the tag, the tagger of the quote, and nobody else of anything');

  // The System's board: the tag is a signal, and no staff post lands in the thread.
  assert.deepEqual(hit(SYS), [systemPost], 'the tag on The System\'s board is in the signal, so it is the board that keeps the persona out');
  assert.equal(picks.some((p) => p.staff === SYS && p.trigger === 'mentioned'), false, JSON.stringify(picks));
  assert.equal(sql(`select count(*) from acts a join characters c on c.id = a.character where a.thread = '${systemThread}' and c.staff is not null`), '0');
});

/** A thread of the persona's own with the tagger's reply to its post in it. */
function answered(staff: string, board: string, title: string) {
  const thread = newThread(board, title);
  const opening = personaPost(staff, thread, `The persona opens ${title}.`);
  const reply = playerPost(thread, `A question about ${title}.`, opening);
  return { thread, opening, reply };
}
const turnBoard = () => sql(`insert into boards (slug, name, description) values ('mention-turns', 'Mention Turns', 'Where turns are taken.') on conflict (slug) do update set name = excluded.name returning id`);

test('a turn\'s words tag the same: the stored post holds the mention, and the two players are told', async () => {
  // Marks today started: from here a round keeps no pick of its own, and this session is the persona's only one.
  sql(`select write_sessions('${today}'::date, '[{"staff": "${MOD}", "start": 0, "end": 1440}]')`);
  said.words = 'Ask @Pipewrench II, he knows.';
  const s = answered(MOD, turnBoard(), 'the leak');
  const out = await round();
  const turn = out.turns.find((t) => t.thread === s.thread);
  assert.ok(turn && turn.status === 'taken', JSON.stringify(out.turns));
  assert.equal(sql(`select post_act from pool_turns where thread = '${s.thread}'`), turn.post, 'written through write_staff_turn');
  assert.equal(sql(`select target_act_id from acts where id = '${turn.post}'`), s.reply);
  assert.equal(bodyOf(turn.post!), tagged(said.words));
  assert.deepEqual(alertsOf(turn.post!), [mentionAlert(), quoteAlert()]);
});

test('a tag of nobody stays text and tells nobody of a mention', async () => {
  said.words = '@Nobody knows.';
  const s = answered(MOD, turnBoard(), 'the drip');
  const out = await round();
  const turn = out.turns.find((t) => t.thread === s.thread);
  assert.ok(turn && turn.status === 'taken', JSON.stringify(out.turns));
  assert.equal(bodyOf(turn.post!), '@Nobody knows.');
  assert.deepEqual(alertsOf(turn.post!), [quoteAlert()], 'the quote alert alone');
});

test('a flood is bounded: tags in every answer and more replies than a session takes give perSession posts, and one mention alert each', async () => {
  const { perSession, perThread } = instance.settings.pool.turns;
  assert.deepEqual(json(sql(`select value -> 'turns' from settings where key = 'pool'`)), instance.settings.pool.turns, 'the database holds the instance\'s turn caps');
  said.words = 'Ask @Pipewrench II. No, @Pipewrench II. I mean @Pipewrench II.';
  sql(`select write_sessions('${today}'::date, '[{"staff": "${FLOOD}", "start": 0, "end": 1440}]')`);
  const session = sql(`select id from staff_sessions where day = '${today}' and staff = '${FLOOD}'`);
  assert.match(session, /^\d+$/, 'one session today');
  const board = turnBoard();
  const threads = Array.from({ length: perSession + 2 }, (_, i) => answered(FLOOD, board, `flood ${i}`));
  const mentionsBefore = Number(sql(`select count(*) from alerts where account = '${players.second.account}' and kind = 'mention'`));

  // More rounds than it takes to spend the session at one turn a thread each, with a new reply waiting on every thread before each.
  for (let i = 0; i < perSession + perThread; i++) {
    for (const t of threads) playerPost(t.thread, `Again, ${i}.`, t.opening);
    await round();
  }

  assert.equal(sql(`select count(*) from pool_turns where session = ${session}`), String(perSession), 'the session\'s turns');
  const posts = rows<{ id: string; body: string }>(`select a.id, a.payload ->> 'body' as body from acts a join characters c on c.id = a.character
    where c.staff = '${FLOOD}' and a.kind = 'post' and a.target_act_id is not null and a.thread in (${threads.map((t) => `'${t.thread}'`).join(', ')})`);
  assert.equal(posts.length, perSession, 'the persona\'s replies in the flooded threads');
  assert.ok(Number(sql(`select count(*) from pool_waiting(array['${FLOOD}'], now() - interval '48 hours')`)) > 0, 'replies still wait, so the cap is what stopped it');
  for (const p of posts) {
    assert.equal(p.body, tagged(said.words), 'three mentions');
    assert.deepEqual(alertsOf(p.id), [mentionAlert(), quoteAlert()], 'three tags, one mention alert');
  }
  assert.equal(Number(sql(`select count(*) from alerts where account = '${players.second.account}' and kind = 'mention'`)) - mentionsBefore, perSession);
});
