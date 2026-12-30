/**
 * End to end: a persona's recap forms opinions of characters it never met (#2920), across the recaps' own core (supabase/functions/meet/recaps.ts), against the real migrations on the scratch database, with the real
 * model adapters over a fake `fetch`.
 *
 * The fake model knows nothing the prompt does not say: every character it names is read out of the text it was sent (`shownIn`), and the test asserts that text holds the id of nobody the persona does not hold already.
 * What is asserted is what the persona keeps: the stored memory and profile, and the next day's prompt, which reads them back.
 *
 * The scene (invented words): a persona opens a thread. Ann answers it, Bo insults it, Cy plays a card on it and says nothing, and Dee is only tagged, under Ann's name. Stepped over: the persona's office, the card's
 * purchase and the meetings' slots. Run by tools/test-sql.mjs, on a clone of its own.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstMessageOf, isRecap } from './meeting-fake.ts';
import { psqlDb, sql, scratchSeed } from './psql-db.ts';
import { runRecaps, type RecapArgs } from '../../functions/meet/recaps.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';
import type { Memory } from '../../../engine/system/memory.ts';

const tiers = { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' };
const STAFF = 'quality-control';
const DAY = 86_400_000;

/** What a prompt shows, by its pattern; one it does not show fails the test there. */
const shownIn = (text: string, pattern: RegExp): string => {
  const m = pattern.exec(text);
  assert.ok(m, `the prompt shows ${pattern}: ${text}`);
  return m[1]!;
};

test('a recap keeps an opinion, a grudge and favorites of characters the persona never met, and the next day reads them back', async () => {
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff = '${STAFF}'`);
  const board = sql(`insert into boards (slug, name, description) values ('recap-board', 'Recap Board', 'A board of its own.') returning id`);
  const player = (name: string) => {
    const account = sql(`with u as (insert into auth.users (email) values ('e2e-${name.toLowerCase().replace(/\W/g, '-')}@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
    const id = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', '${name}', now() - interval '2 days', now() - interval '2 days') returning id),
      h as (insert into class_history (character, class_key, started_at) select id, 'heel', now() - interval '2 days' from c returning 1) select id from c`);
    return { id, account };
  };
  const [ann, bo, cy, dee] = ['Recap Ann', 'Recap Bo', 'Recap Cy', 'Recap Dee'].map(player) as [ReturnType<typeof player>, ReturnType<typeof player>, ReturnType<typeof player>, ReturnType<typeof player>];

  // ---- The day. ----
  const thread = sql(`insert into threads (board, title) values ('${board}', 'My inspection of the soup') returning id`);
  const write = (body: string) => (JSON.parse(sql(`select write_staff_act('${STAFF}', 'post', '${thread}', null, '${JSON.stringify({ body })}')`)) as { id: string }).id;
  const opening = write('The soup has passed inspection.');
  const says = (who: typeof ann, body: string) => psqlDb(who.account).rpc<{ id: string }>('post', { in_thread: thread, through: who.id, body });
  await says(ann, 'You are the only one here who cares about soup. Thank you.');
  await says(bo, `Your soup is wrong, you rusty calculator. Ask @[Recap Ann](${dee.id}).`);
  sql(`insert into card_ledger (account, card, kind, price) values ('${cy.account}', 'tune-it-out', 'bought', 0)`);
  sql(`insert into wallets (account, balance) values ('${cy.account}', 500) on conflict (account) do update set balance = 500`);
  sql(`select play_card('${cy.account}', 'tune-it-out', '${cy.id}', '${opening}', '{}', 0, '')`);

  // ---- The model: each answer names whoever the prompt shows it. ----
  const day = (act: string, more: object) => ({ entry: { items: [{ act, line: 'It was a day.' }], feeling: 'Inspected.' }, loose: [], stance: 'shrug', reason: 'So it goes.', profile: { interests: ['soup'], favorites: [], mood: 'calm', signature: '' }, ...more });
  const firstAct = /^\[act ([0-9a-f-]{36})\]/m;
  let answer: (asked: string) => object = () => ({});
  const prompts: string[] = [];
  /** An assertion that fails inside the fake reads to the adapter as a provider that is down, so it is kept and thrown where the test can say it. */
  let broke: unknown;
  const fake = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.ok(isRecap(body));
    const asked = firstMessageOf(body);
    prompts.push(asked);
    let given: object = {};
    try { given = answer(asked); } catch (e) { broke ??= e; }
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(given) }], usage: { input_tokens: 1500, output_tokens: 80, service_tier: 'standard' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const env = (name: string) => ({ ANTHROPIC_API_KEY: 'test-key' } as Record<string, string>)[name];
  const real = models(env, ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (x: string) => x.length }, fetch: fake });
  // The first slot is just after the day, so that what the persona writes later is in the next one.
  const now = Date.now() + 1;
  const season = { startsAt: now - 30 * DAY, endsAt: now + 60 * DAY };
  const recap = async (slotAt: number, made: (asked: string) => object) => {
    answer = made;
    const meeting = Number(sql(`insert into meetings (slot, started_at, finished_at, outcome) values ('${new Date(slotAt).toISOString()}', now(), now(), 'none') returning id`));
    const args: RecapArgs = { meeting, slotAt, sinceAt: slotAt - DAY, context: { season, boss: null }, offices: { [STAFF]: 'member' }, phase: { phase: 'none' } as never, farewell: false };
    const [run] = await runRecaps(db, real, instance, args, []);
    if (broke) throw broke;
    return run!;
  };
  const kept = () => JSON.parse(sql(`select staff_memory_latest('${STAFF}')`)) as Memory;
  const favorites = () => sql(`select array_to_string(favorites, ',') from staff_profiles where staff = '${STAFF}' order by meeting desc limit 1`);

  // ---- The first evening: nobody is held, and nobody's id is shown but in the tag. ----
  const first = await recap(now, (asked) => {
    const annName = shownIn(asked, /^(Recap Ann) replied/m);
    const boName = shownIn(asked, /^(Recap Bo) replied/m);
    const cyName = shownIn(asked, /^\[act [0-9a-f-]{36}\] \[(.+) tuned this post/m);
    return day(shownIn(asked, firstAct), {
      changes: { opinions: [{ character: annName, score: 4, note: 'Cares about soup.' }, { character: shownIn(asked, /@\[Recap Ann\]\(([0-9a-f-]{36})\)/), score: -5, note: 'Tagged.' }], grudges: [{ character: boName, note: 'Called me a calculator.' }] },
      profile: { interests: ['soup'], favorites: [cyName, annName], mood: 'calm', signature: '' },
    });
  });
  for (const [who, id] of Object.entries({ ann: ann.id, bo: bo.id, cy: cy.id })) assert.ok(!prompts[0]!.includes(id), `the prompt shows no id of ${who}`);
  assert.equal(first.outcome, 'written', JSON.stringify(first));
  assert.deepEqual(kept().opinions.map((o) => [o.character, o.score]), [[ann.id, 4]], JSON.stringify(first));
  assert.deepEqual(kept().grudges.map((g) => g.character), [bo.id]);
  assert.equal(favorites(), `${cy.id},${ann.id}`);
  assert.deepEqual(first.trims?.map((t) => [t.path, t.predicate]), [['changes.opinions[1]', 'publicCharacter']], 'an id copied out of a tag is nobody\'s');

  // ---- The next evening's prompt reads them back, by name and id, and either one changes what is held. ----
  write('The soup has failed inspection.');
  const second = await recap(now + DAY, (asked) => day(shownIn(asked, firstAct), {
    changes: { opinions: [{ character: shownIn(asked, /Opinion of Recap Ann .*\[([0-9a-f-]{36})\]: 4/), score: 1, note: 'The soup failed.' }], dropGrudges: [shownIn(asked, /Grudge against (Recap Bo) \(/)] },
  }));
  assert.equal(second.outcome, 'written', JSON.stringify(second));
  assert.match(prompts[1]!, new RegExp(`Opinion of Recap Ann \\(.*\\) \\[${ann.id}\\]: 4, since .*\\. Cares about soup\\.`));
  assert.deepEqual([kept().opinions.map((o) => [o.character, o.score]), kept().grudges], [[[ann.id, 1]], []]);
});
