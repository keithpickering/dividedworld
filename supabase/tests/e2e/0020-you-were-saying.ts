/**
 * End to end: You Were Saying? (the plan for the card that writes, Task 12), across the act function's own path (supabase/functions/act/core.ts:
 * the play, the edit and the author's clear), the card-text worker run after each (supabase/functions/write/core.ts), the real model
 * adapters over a fake `fetch` standing in for the instance's completion endpoint (the one fake the model tests and the other end-to-end days
 * use), and the real migrations (supabase/migrations/0149_card_writes.sql, 0640_card_write_pieces.sql) on the scratch database.
 *
 * The run: a player casts the card on another's post; the worker writes the tail in pieces, each saved and read back by post_tails while the next
 * is being asked for; the outbox holds a `card_text` event for the thread in words of the play and the version alone for each. The author
 * edits: a regeneration is made for the new version, and History (the post and its edits, as the client reads it) holds both tails, each
 * beside its own version. The author's clear is saved through the action and read back. A cast that a worker too old to start another call
 * gives back is finished by a second worker from the words so far. On a last post a failing endpoint (a 500, retried on the request) is waited
 * out, and once the quiet time has passed the first generation finishes `unreachable`: the play is refunded, the card is back in the caster's
 * hand, the play reads `untaken`, and the author's own view says the write is over. Last: the tokens the endpoint was asked for add up to
 * what each play's Act recorded, not the economy's today.
 *
 * Stepped over: the caster's wallet and hand (a purchase is another function's: card_ledger and wallets are written directly, as 0002 and
 * 0017 do), and the settle wait of a regeneration (`cardWriteSettleSeconds` is 0, as the SQL file sets it; its own waiting is that file's).
 * Every account, thread and post is this file's own and every assertion is about its ids, since the files before leave committed rows.
 * Reads only the scratch database tools/test-sql.mjs made (scratchUrl refuses any other); run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { psqlDb, sql, scratchSeed } from './psql-db.ts';
import { handleAction } from '../../functions/act/core.ts';
import { runWrites } from '../../functions/write/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';
import { tokenCounter } from '../../../engine/system/tokens.ts';

// Pieces of 50 tokens at most (the run's settings), each long enough that the voice has not stopped by itself (cardWriteFullShare of 50, so 45) and
// ending in a full stop, so nothing of it is an unfinished word.
const FIRST = [
  ' and that is why the pineapple stays on the pizza, on the plate, in the fridge, and in the hearts of every honest person who has ever dared to take a second slice, whatever the cheese people say, and whatever the critics write.',
  ' The oven has never once complained, not in the summer heat, not in the long cold nights of the winter, not when the cheese ran over the edge and burned black on the floor of it, and nobody came to scrape it off.',
  ' So the whole family stood around it at midnight waiting for one more slice of the only pizza that ever mattered to any of them, and the dog waited too, under the table, hoping for the crust that fell from the last plate.',
];
const SECOND = [
  ' that is the whole truth, friends, and nobody in this room can say otherwise, not the cheese people, not the sauce people, and certainly not the ones who bring a fork to a pizza party, so there you go.',
  ' I will say it again to anyone who asks, at any time, in any kitchen, on any night of the week, until the last of the crust is gone and the plates are washed and stacked and the chairs are pushed back under the table.',
  ' Even then I will keep saying it to the empty room, because the truth does not stop being true just because everybody else has gone home to bed, turned out all of the lights, and gone very quietly off to sleep.',
];

const json = <T = Record<string, any>>(text: string): T => JSON.parse(text) as T;
const rows = (query: string) => json<Record<string, any>[]>(sql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (${query}) x`));

test('a cast lands in pieces, is edited into a second tail and cleared by its author; an old worker hands one on; a failing endpoint refunds a play and returns its card', { timeout: 120_000 }, async () => {
  const count = tokenCounter('gpt2');
  for (const piece of [...FIRST, ...SECOND]) assert.ok(count(piece) >= 45 && count(piece) <= 50, `a piece is ${count(piece)} tokens`);
  const service = psqlDb();
  await service.rpc('seed_instance', { payload: scratchSeed(instance) });
  // A claim is bounded on the whole board, so a claim an earlier file left held must not stand in this one's way.
  sql(`update card_writes set claimed_until = null where claimed_until > now()`);
  sql(`update settings set value = 'true' where key = 'oldVoice'`);
  sql(`insert into settings (key, value) values ('cardWriteSettleSeconds', '0') on conflict (key) do update set value = '0'`);

  const make = (label: string, name: string) => {
    const account = sql(`with u as (insert into auth.users (email) values ('${label}@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
    const character = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', '${name}', now() - interval '1 day', now() - interval '1 day') returning id)
      insert into class_history (character, class_key, started_at) select id, 'heel', now() - interval '1 day' from c returning character`);
    return { account, character };
  };
  const ann = make('e2e-tails-ann', 'Tails Caster');
  const bob = make('e2e-tails-bob', 'Tails Author');
  sql(`insert into wallets (account, balance) values ('${ann.account}', 500) on conflict (account) do update set balance = 500;
       insert into card_ledger (account, card, kind, price) values ('${ann.account}', 'you-were-saying', 'bought', 0), ('${ann.account}', 'you-were-saying', 'bought', 0), ('${ann.account}', 'you-were-saying', 'bought', 0)`);
  const wallet = () => Number(sql(`select balance from wallets where account = '${ann.account}'`));
  const held = () => Number(sql(`select card_held('${ann.account}', 'you-were-saying')`));

  // ---- The fake endpoint: every request is kept, with what a reader would read at that moment; it answers with the pieces in turn, or is down. ----
  const asked: { max_tokens: number; prompt: string }[] = [];
  const endpoint: { mode: 'answer' | 'down'; says: string[]; whenAsked?: () => void } = { mode: 'answer', says: [...FIRST] };
  const fake = (async (url: string, init?: RequestInit) => {
    assert.ok(String(url).startsWith('http://localhost:9/v1/completions'), `the card's call goes to the instance's completion endpoint: ${url}`);
    const body = JSON.parse(String(init?.body));
    asked.push({ max_tokens: body.max_tokens, prompt: body.prompt });
    endpoint.whenAsked?.();
    if (endpoint.mode === 'down') return new Response('overloaded', { status: 500 });
    const said = endpoint.says.shift();
    assert.ok(said !== undefined, 'no more was asked for than there are pieces');
    return new Response(JSON.stringify({ choices: [{ text: said }], usage: { prompt_tokens: 40, completion_tokens: 8 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof globalThis.fetch;
  const env = (name: string) => ({ SYSTEM_COMPLETIONS_URL: 'http://localhost:9' } as Record<string, string>)[name];
  const completions = models(env, ledgerWriter(service), { tiers: { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' }, oldVoice: { window: 1024, count }, fetch: fake, sleep: async () => {} });
  const tuned = { ...instance.settings, oldVoice: true, cardWritePieceTokens: 50 };
  const ledgerBefore = Number(sql(`select coalesce(max(id), 0) from model_calls`));

  // ---- The act path as the edge wires it: the answer, then what follows it. The outbox is sent by its own function, so the rows are read where they wait. ----
  const afterwards: (() => Promise<void>)[] = [];
  const act = async (as: { account: string }, body: Record<string, unknown>) => {
    const out = await handleAction({
      dbs: { player: psqlDb(as.account), service }, instance, body, send: async () => undefined,
      after: (work) => { afterwards.push(work); },
    });
    while (afterwards.length) await afterwards.shift()!();
    return out;
  };
  // The database starts the writer at the commit; the scratch database sends nothing, so this day runs it, for the one post.
  const worker = (post: string, age: () => number = () => 0) => runWrites(service, completions, instance, tuned, 8, post, { age });

  const started = await act(bob, { action: 'startThread', board: 'general', character: bob.character, title: 'Hot take', body: 'Pineapple on pizza is' });
  assert.equal(started.status, 200, JSON.stringify(started));
  const { thread, act: opening } = started.body as { thread: { id: string }; act: { id: string } };
  const post = opening.id;

  // ---- 1. A cast: the tail is written in pieces, each read back before the next comes, and the thread is told of each. ----
  const cast = await act(ann, { action: 'playCard', card: 'you-were-saying', character: ann.character, target: post, config: { steps: 2 }, message: '' });
  assert.equal(cast.status, 200, JSON.stringify(cast));
  const play = (cast.body as { id: string }).id;
  assert.equal(wallet(), 450, 'two steps cost 2 x 25 on top of the card');
  assert.equal(held(), 2);
  assert.equal(asked.length, 0, 'the act function calls no model');
  const tails = () => rows(`select * from post_tails(array['${post}'::uuid])`);
  const read = () => tails().map((t) => ({ play: t.play, version: t.version, text: t.text, failed: t.failed, waiting: t.waiting }));
  const between: unknown[] = [];
  endpoint.whenAsked = () => { between.push(read()); };
  assert.deepEqual(await worker(post), { claimed: 1, written: 1, failed: 0, errored: 0 });
  endpoint.whenAsked = undefined;
  const growing = (text: string | null) => [{ play, version: post, text, failed: false, waiting: true }];
  assert.deepEqual(between, [growing(null), growing(FIRST[0]!), growing(FIRST[0]! + FIRST[1]!)], 'post_tails gives the words so far between two pieces');
  assert.ok(asked[1]!.prompt.endsWith(FIRST[0]!), 'the next piece goes straight on from the words so far');
  assert.deepEqual(read(), [{ play, version: post, text: FIRST.join(''), failed: false, waiting: false }], 'post_tails returns the tail, beside the post\'s own version');
  const events = () => rows(`select topic, event, payload from broadcasts_due where topic = 'thread:${thread.id}' and event = 'card_text' order by id`);
  const told = (version: string) => ({ topic: `thread:${thread.id}`, event: 'card_text', payload: { play, version } });
  assert.deepEqual(events(), [told(post), told(post), told(post)], 'the thread is told of each piece in words of the play and the version alone');
  assert.equal(sql(`select count(*) from card_writes where play = '${play}'`), '0', 'the job is done');

  // ---- 2. An edit: a new tail for the new version, and History holds both, each beside its own version. ----
  endpoint.says = [...SECOND];
  const edited = await act(bob, { action: 'edit', post, character: bob.character, body: 'Pineapple on pizza is, frankly, a crime' });
  assert.equal(edited.status, 200, JSON.stringify(edited));
  await worker(post);
  const history = rows(`select id, kind, created_at from acts_public where id = '${post}' or (kind = 'edit' and target_act_id = '${post}') order by created_at`);
  assert.equal(history.length, 2, 'History is the post and its one edit');
  const [original, mended] = history.map((v) => v.id as string);
  assert.equal(original, post);
  const beside = new Map(tails().map((t) => [t.version as string, t.text as string]));
  assert.deepEqual([...beside.entries()], [[original, FIRST.join('')], [mended, SECOND.join('')]],
    'both tails are held, each beside the version it continues');
  assert.equal(asked.length, 6);
  assert.ok(asked[3]!.prompt.includes('frankly'), 'the regeneration continued the edited words');
  assert.equal(events().length, 6, 'the second tail was announced too');

  // ---- 3. The author's clear is saved and read back; a reader's is not the author's to save. ----
  const cleared = await act(bob, { action: 'saveEffect', play, character: bob.character, state: { cleared: mended } });
  assert.equal(cleared.status, 200, JSON.stringify(cleared));
  assert.deepEqual(json(sql(`select state from effect_state where play = '${play}'`)), { cleared: mended }, 'the clear is saved against the version that was erased');
  const notAuthor = await act(ann, { action: 'saveEffect', play, character: ann.character, state: { cleared: original } });
  assert.ok(notAuthor.status >= 400 && notAuthor.status < 500, JSON.stringify(notAuthor));
  assert.deepEqual(json(sql(`select state from effect_state where play = '${play}'`)), { cleared: mended }, 'a refused save changes nothing');

  // ---- 4. A worker too old to start another call gives the job back with its words; a second worker goes on from them. ----
  endpoint.says = [FIRST[0]!, FIRST[1]!];
  const third = await act(bob, { action: 'startThread', board: 'general', character: bob.character, title: 'A third take', body: 'Cereal is soup because' });
  const post3 = (third.body as { act: { id: string } }).act.id;
  const long = await act(ann, { action: 'playCard', card: 'you-were-saying', character: ann.character, target: post3, config: { steps: 1 }, message: '' });
  assert.equal(long.status, 200, JSON.stringify(long));
  const play3 = (long.body as { id: string }).id;
  let age = 0;
  endpoint.whenAsked = () => { age = 80_001; };
  assert.deepEqual(await worker(post3, () => age), { claimed: 1, written: 0, failed: 0, errored: 0 });
  endpoint.whenAsked = undefined;
  assert.deepEqual(rows(`select sofar, claimed_until, tries from card_writes where play = '${play3}'`), [{ sofar: FIRST[0], claimed_until: null, tries: 0 }], 'given back with its words, at no cost of a try');
  assert.deepEqual(await worker(post3), { claimed: 1, written: 1, failed: 0, errored: 0 });
  assert.deepEqual(rows(`select text from post_tails(array['${post3}'::uuid])`), [{ text: FIRST[0]! + FIRST[1]! }]);

  // ---- 5. A failing endpoint: waited out, then refunded, the card back, the play untaken, the author's view says it is over. ----
  const second = await act(bob, { action: 'startThread', board: 'general', character: bob.character, title: 'Another take', body: 'Hot dogs are sandwiches because' });
  const post2 = (second.body as { act: { id: string } }).act.id;
  endpoint.mode = 'down';
  const walletBefore = wallet();
  const heldBefore = held();
  const failedCast = await act(ann, { action: 'playCard', card: 'you-were-saying', character: ann.character, target: post2, config: { steps: 1 }, message: '' });
  assert.equal(failedCast.status, 200, JSON.stringify(failedCast));
  const play2 = (failedCast.body as { id: string }).id;
  const askedBefore = asked.length;
  assert.deepEqual(await worker(post2), { claimed: 1, written: 0, failed: 0, errored: 0 });
  assert.equal(asked.length - askedBefore, 4, 'the request was tried again on itself, three times, and then given back');
  assert.equal(sql(`select count(*) from card_writes where play = '${play2}' and claimed_until is null and not_before > now()`), '1', 'the job waits to be tried again');
  assert.equal(wallet(), walletBefore - 25, 'nothing is paid back yet');
  // The quiet time passes with no words.
  sql(`update card_writes set progress_at = now() - interval '301 seconds', not_before = now() where play = '${play2}'`);
  assert.deepEqual(await worker(post2), { claimed: 1, written: 0, failed: 1, errored: 0 });
  const downRequests = asked.slice(askedBefore);
  assert.equal(wallet(), walletBefore, 'the play\'s price is paid back');
  assert.equal(sql(`select amount from card_write_refunds where play = '${play2}'`), '25', 'what came back is what the play cost: one step, on a card already held');
  assert.equal(held(), heldBefore, 'the card is back in the caster\'s hand');
  assert.equal(sql(`select kind from card_ledger where act = '${play2}' and kind = 'returned'`), 'returned');
  assert.equal(sql(`select untaken from acts_public where id = '${play2}'`), 't', 'the play reads as one that did not take');
  assert.equal(sql(`select untaken from acts_public where id = '${play}'`), 'f', 'the first play took');
  assert.equal(sql(`select count(*) from card_writes where play = '${play2}'`), '0', 'no job is left to retry');
  assert.deepEqual(tails().length, 2, 'the first post\'s tails are as they were');
  const second2 = rows(`select * from post_tails(array['${post2}'::uuid])`);
  assert.deepEqual(second2.map((t) => ({ text: t.text, failed: t.failed })), [{ text: null, failed: true }], 'a failed row is kept, with no text and no predicate');
  const mine = json<Record<string, any>[]>(sql(`
    set role authenticated;
    select set_config('request.jwt.claims', '{"sub": "${bob.account}", "role": "authenticated"}', false) \\g /dev/null
    select coalesce(jsonb_agg(to_jsonb(w) order by w.at), '[]') from my_posts_written_on w where w.play = '${play2}';`));
  assert.deepEqual(mine.map((w) => ({ play: w.play, failed: w.failed, opening: w.opening, over: w.over })), [{ play: play2, failed: true, opening: true, over: true }],
    'the author\'s view of the write says it failed and is over');
  const first = json<Record<string, any>[]>(sql(`
    set role authenticated;
    select set_config('request.jwt.claims', '{"sub": "${bob.account}", "role": "authenticated"}', false) \\g /dev/null
    select coalesce(jsonb_agg(to_jsonb(w) order by w.at), '[]') from my_posts_written_on w where w.play = '${play}';`));
  assert.deepEqual(first.map((w) => ({ failed: w.failed, opening: w.opening, over: w.over })), [{ failed: false, opening: true, over: false }, { failed: false, opening: false, over: false }]);

  // ---- 6. What the endpoint was asked for adds up to what each play's Act recorded. ----
  const recorded = (id: string) => Number(sql(`select payload ->> 'tokens' from acts where id = '${id}'`));
  assert.equal(recorded(play), 150, 'two steps: the base 50 and two of 50');
  assert.equal(recorded(play2), 100);
  assert.equal(recorded(play3), 100);
  assert.deepEqual(asked.map((r) => r.max_tokens), Array(6 + 2 + downRequests.length).fill(50), 'each call asked for a piece: three for each generation of the first play, two for the third\'s');
  // Every call landed in the ledger against its play, the failures too.
  assert.deepEqual(sql(`select string_agg(play::text, ',' order by id) from model_calls where id > ${ledgerBefore} and duty = 'cardText'`).split(','), [...Array(6).fill(play), play3, play3, play2, play2], 'one ledger row for each call (eight answered, two given up), the retries counted on the call');
  assert.deepEqual(rows(`select retries from model_calls where id > ${ledgerBefore} and duty = 'cardText' and outcome = 'failed'`), [{ retries: 3 }, { retries: 3 }]);
});
