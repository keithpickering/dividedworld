/**
 * An instance exported and imported into a fresh database is the same instance, table by
 * table ("Portable by construction"; plan Task 15): tools/export-instance.mjs and
 * tools/import-instance.mjs, run as an admin would run them, on the clone tools/test-sql.mjs made for this file
 * and on a second database, a clone of the runner's `migrated` snapshot (migratedDatabase in psql-db.ts: the
 * shim and every migration, no fixtures).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migratedDatabase, psqlDb, scratchSeed, scratchUrl, sql } from './psql-db.ts';
import { runSettlement } from '../../functions/settle/core.ts';
import { instance } from '../../functions/_shared/instance.ts';

/** The tables the migrations fill themselves, held below to what a fresh database holds, and the ones no export carries (tools/instance-files.mjs). */
const files = '../../../tools/instance-files.mjs';
const { MIGRATION_DATA, NOT_CARRIED } = (await import(files)) as { MIGRATION_DATA: readonly string[]; NOT_CARRIED: readonly string[] };

const root = path.resolve(import.meta.dirname, '../../..');

/** The tables that hold a row in the fixture, before the round trip and again after the import (an empty table would round-trip as well, and prove nothing). */
const HELD = ['wallet_events', 'card_ledger', 'gear_ledger', 'conduct_decisions', 'landed_check', 'edit_states', 'rewind_pictures', 'rewind_layers', 'staff_offices', 'staff_notes', 'pool_spends', 'pool_run_claims', 'pool_round_claims', 'pool_round_days', 'pool_kept_picks', 'staff_sessions', 'staff_overtime', 'pool_turns', 'pool_answered', 'staff_requests', 'staff_request_rulings', 'staff_requests_open', 'staff_pitches', 'lines_owed', 'lines_owed_open', 'lines_paid', 'pool_attempts', 'pool_attempt_replies', 'summons_settled', 'staff_points', 'season_handovers', 'handover_facts', 'handover_dismissals', 'staff_call_records', 'patrols', 'report_refunds', 'appeal_refunds', 'tails', 'tail_visits', 'staff_quiz_questions', 'visit_concessions', 'visit_concession_posts', 'outcome_posts', 'concessions_owed', 'concessions_owed_open', 'bans_owed', 'bans_owed_open', 'season_results', 'apologies', 'card_texts', 'card_writes', 'card_write_refunds', 'scored_as', 'crowd_paid', 'paid_votes', 'tallied_lines', 'play_reach', 'duel_sides', 'duel_results', 'play_post', 'post_kinds', 'landed', 'post_quotes', 'persona_tags', 'post_veils', 'post_veil_cards', 'post_veil_cover', 'post_reaction_kinds', 'ledger', 'move_dependencies', 'condition_kinds', 'persona_arcs', 'arc_beat_events', 'arc_announcements', 'staff_pin_events', 'handoffs', 'surfaces', 'surface_marks', 'surface_cuts', 'face_down_draws', 'post_under', 'warn_reliefs', 'ban_lifts', 'packs', 'pack_openings', 'roster_entries', 'roster_seen', 'roster_pending', 'staff_days', 'trade_offers', 'trade_lines', 'trade_ends', 'trade_picks', 'pack_moves', 'trade_open', 'character_owners', 'pound_stays', 'pound_leaves', 'pound_stays_open', 'adoption_files', 'adoption_files_open', 'adoption_letters', 'adoption_rulings', 'letter_refunds', 'pound_reclaims', 'pound_reclaim_ends', 'known_links', 'link_flags', 'link_flag_closes', 'sign_in_networks', 'register_attempts', 'address_allowances', 'address_allowance_uses', 'applications', 'picture_asks', 'pictures', 'connections'];

/** The polls the fixture wrote, as poll_counts reads them ("question:counts:voters:closed"), and the ballots each player reads in my_ballots ("question:character:picks", oldest first). */
const POLL_COUNTS = 'Exported closed poll?:{0,1,1}:1:true,Exported replaced poll?:{0,0}:0:false,Exported secret poll?:{1,1}:2:false';
const BOB_BALLOTS = 'Exported closed poll?:Exported B:[0],Exported secret poll?:Exported B:[0],Exported closed poll?:Exported B:[1, 2]';
const ANN_BALLOTS = 'Exported secret poll?:Exported A:[1]';

const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();

/** Every table of ours an export carries and the logins beside them, each as one sorted JSON value. */
const contents = (url: string): Map<string, string> => {
  const tables = psqlOn(url, `select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' union all select 'auth.users' union all select 'auth.identities' where to_regclass('auth.identities') is not null order by 1`).split('\n').filter((t) => !NOT_CARRIED.includes(t));
  return new Map(tables.map((t) => [t, psqlOn(url, `select coalesce(jsonb_agg(x order by x::text), '[]')::text from (select to_jsonb(t) x from ${t} t) s`)]));
};

/** The secret key a tool calls Storage with: in its environment, never on its command line, and never printed. */
const STORAGE_KEY = 'sb_secret_sErViCe-kEy-for-storage';
/** A legacy JWT-shaped key, which the tools refuse before any request. */
const LEGACY_KEY = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig';
/** A tool, run as an admin runs it; spawned, not run synchronously, so the fake Storage below answers it. */
const run = (tool: string, args: string[], key = STORAGE_KEY) => new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
  const child = spawn(process.execPath, [path.join(root, 'tools', tool), ...args], { env: { ...process.env, KAYFABB_STORAGE_KEY: key, KAYFABB_STORAGE_TIMEOUT_MS: '500' } });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  child.on('close', (status) => resolve({ status, stdout, stderr }));
});

/** Supabase Storage's two object endpoints, in memory: each server is one project's buckets. */
async function fakeStorage() {
  const objects = new Map<string, Buffer>();
  const seen: string[] = [];
  /** What the next requests meet first: a 503, or no answer at all. */
  const trouble: ('unavailable' | 'silent')[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      // As the gateway takes a secret key: in apikey, which is the whole of the request's credentials.
      seen.push(`${req.method} ${req.url} ${req.headers.apikey === STORAGE_KEY && req.headers.authorization === undefined ? 'keyed' : 'unkeyed'}`);
      const next = trouble.shift();
      if (next === 'unavailable') { res.writeHead(503).end(); return; }
      if (next === 'silent') return;
      const m = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(req.url ?? '');
      if (!m || req.headers.apikey !== STORAGE_KEY) { res.writeHead(403).end(); return; }
      const key = `${m[1]}/${decodeURIComponent(m[2]!)}`;
      if (req.method === 'GET') { const o = objects.get(key); if (!o) { res.writeHead(400).end('{"error":"not_found"}'); return; } res.writeHead(200).end(o); return; }
      if (req.method === 'POST') {
        // As Storage: never over a file unless asked to, and a name taken is a 400 with its word.
        if (req.headers['x-upsert'] !== 'false' || req.headers['content-type'] !== 'image/webp') { res.writeHead(422).end(); return; }
        if (objects.has(key)) { res.writeHead(400).end('{"error":"Duplicate"}'); return; }
        objects.set(key, Buffer.concat(chunks)); res.writeHead(200).end('{}'); return;
      }
      res.writeHead(405).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as { port: number };
  return { url: `http://127.0.0.1:${port}`, objects, seen, trouble, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

test('an instance exported and imported into a fresh database is the same instance, table by table', async () => {
  const from = scratchUrl();
  // What the cast below stands on, written here: the instance's seed (its reaction kinds, among them `fire`) and a settlement, a day in the
  // first season, which the cast's settlement rows (ledger lines, class totals, scored_as, claims) name.
  await psqlDb().rpc('seed_instance', { payload: scratchSeed(instance) });
  assert.equal((await runSettlement(psqlDb(), instance, '2000-01-02T00:00:00Z')).status, 'applied', 'a day of the first season settles');
  /** The card an admin ends after the cast's last card (0092): its play's id, fixed here so the assertions below name it. */
  const endedPlay = '7d4e2f9a-1c3b-4e8d-9a6f-0b5c2e8d1f37';
  // A cast with every kind of thing in it: players, characters, Acts, reactions, cards and
  // their state, invites, a settlement (e2e/0001 settled), and a reveal.
  sql(`
    do $$
    declare
      ann uuid := tests.account('exp-ann'); bob uuid := tests.account('exp-bob');
      a uuid := tests.character(ann, 'Exported A'); b uuid := tests.character(bob, 'Exported B');
      t uuid := tests.thread('Exported thread');
      p uuid := tests.post(a, t, 'Carried across, with a backslash \\ and a tab' || chr(9) || 'and a line' || chr(10) || 'break.');
      play uuid; move_post uuid; pass_post uuid; cond_post uuid; spr_post uuid; take_post uuid; timed_post uuid; timed_set uuid;
      moved uuid; ended uuid; kept uuid; gen uuid := (select id from boards order by created_at, slug limit 1);
      open_offer uuid; taken_offer uuid; expired_offer uuid; pk_ann uuid; pk_bob uuid; made jsonb;
    begin
      perform tests.post(b, t, 'A reply, counted on the thread and on its author');
      insert into reactions (act, reactor_account, reactor_character, kind, slot) values (p, bob, b, 'fire', 1);
      insert into reaction_tallies (act, kind, count) values (p, 'fire', 1);
      insert into wallets (account, balance) values (ann, 0) on conflict (account) do nothing;
      insert into card_ledger (account, card, kind, price) values (ann, 'splat', 'bought', 100);
      -- Gear (0205): a kind, a copy found and a copy granted, and a piece worn, each carried across as it was.
      insert into gear_kinds (key, rarity, event_only) values ('expgear', 'uncommon', true);  -- event-only (0453): the flag travels
      -- A duel card (0506): its two numbers travel.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('expduel', 'Exported Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
      -- Random Events (0207): a gear event and a card event, each with its found row naming it, the account's last roll and the instance's event lines.
      insert into event_lines (key, outcome, text) values ('exp-line', 'line', 'Carried across.'), ('exp-gear-line', 'gear', 'Found a thing.');
      -- Event rarity and a named item (0453): a rare line naming the event-only piece.
      insert into event_lines (key, outcome, text, rarity, item) values ('exp-rare-line', 'gear', 'Found the thing in the attic.', 'rare', 'expgear');
      insert into random_events (id, account, character, outcome, item, line, line_text, rarity) values
        ('00000000-0000-4000-8000-0000000000e2', ann, a, 'gear', 'expgear', 'exp-rare-line', 'Found the thing in the attic.', 'rare'), ('00000000-0000-4000-8000-0000000000e3', ann, a, 'card', 'splat', 'exp-line', 'Carried across.', 'common');
      insert into random_event_rolls (account, rolled_at) values (ann, '2000-01-02T03:04:05Z');
      insert into landed_check (walk_from, after_what, after_ref, walk_began, key_began, walk_took, key_took, last_run, key_first, found_at, found, mended, run_began, new_at, walk_due, key_due, walk_parts, key_parts, run_mended, left_whats, left_refs)
        values ('-infinity', 'play', 'a', '2000-01-01T03:04:05Z', '2000-01-02T03:04:05Z', 41, 12, '2000-01-04T03:04:05Z', false, '2000-01-03T03:04:05Z', 3, 2, '2000-01-04T03:04:05Z', '2000-01-02T03:04:05Z', 7, 8, 1, 2, 2, array['play'], array['a']);
      insert into job_runs (job, first_seen, last_ok_at) values ('kayfabb-settle', '2000-01-02T03:04:05Z', '2000-01-03T03:04:05Z')
        on conflict (job) do update set first_seen = excluded.first_seen, last_ok_at = excluded.last_ok_at;  -- a seed already began the row (0450)
      -- Pictures (0985): a post still in the queue, a picture described, and one a run that died left claimed, each carried across as it was.
      insert into picture_asks (post) values (p);
      insert into pictures (address, asked_by, asked_at, tried_at, hash, frames, description, motion, words, described_at)
        values ('https://pictures.test.invalid/hat.gif', a, '2000-01-02T03:04:05Z', '2000-01-02T03:04:05Z', 'exp-hash', 4, 'A hat, carried across.', 'It spins.', 'GO', '2000-01-02T03:05:05Z');
      insert into pictures (address, asked_by, asked_at, due_at, claimed_until, tried_at, tries, why)
        values ('https://pictures.test.invalid/stale.png', b, '2000-01-02T03:04:05Z', '2000-01-02T03:04:05Z', '2000-01-02T03:14:05Z', '2000-01-02T03:04:05Z', 1, 'network');
      insert into gear_ledger (account, gear, kind, event) values (ann, 'expgear', 'found', '00000000-0000-4000-8000-0000000000e2');
      insert into card_ledger (account, card, kind, price, event) values (ann, 'splat', 'found', 0, '00000000-0000-4000-8000-0000000000e3');
      insert into gear_ledger (account, gear, kind) values (ann, 'expgear', 'granted');
      insert into gear_worn (character, layer, gear, x, y, w, turn, view) values (a, 2, 'expgear', 0.25, 0.75, 0.5, -30, 'three-quarter-right');
      -- Trophies (0206): an instance's kind with a place, a belt, and a kind an admin made with its picture's key; an award each by an admin, the season and the Boss (naming the post as its move Act),
      -- the admin's taken back, and the Boss's shown on a postbit. Each is carried as it was, and the picture is a file the export fetches from the trophies bucket.
      insert into trophy_kinds (key, name, line, belt, season_place) values ('exptrophy', 'Exported Trophy', 'Carried across.', false, null), ('expbelt', 'Exported Belt', null, true, null);
      insert into trophy_kinds (key, name, made_by, art, art_width, art_height) values ('made-00000000-0000-4000-8000-0000000000e1', 'Exported Made', ann, 'exp-trophy.webp', 16, 14);
      insert into trophy_awards (id, trophy, character, by, line) values ('00000000-0000-4000-8000-0000000000a1', 'made-00000000-0000-4000-8000-0000000000e1', a, 'admin', 'By hand.');
      insert into trophy_awards (id, trophy, character, by, season) values ('00000000-0000-4000-8000-0000000000a2', 'exptrophy', b, 'season', (select id from seasons order by number limit 1));
      insert into trophy_awards (id, trophy, character, by, act) values ('00000000-0000-4000-8000-0000000000a3', 'expbelt', a, 'boss', p);
      insert into trophy_reversals (award, by) values ('00000000-0000-4000-8000-0000000000a1', ann);
      insert into trophies_shown (character, award, position) values (a, '00000000-0000-4000-8000-0000000000a3', 0);
      -- The belt then passes to b, so the choice a saved is of a belt since lost (0900): the row is left as it is, and imports again.
      insert into trophy_awards (id, trophy, character, by, line) values ('00000000-0000-4000-8000-0000000000a4', 'expbelt', b, 'admin', 'Taken over.');
      insert into trophy_award_failures (id, move_act, error) values ('00000000-0000-4000-8000-0000000000f1', p, 'a failure kept for an admin (23514)');
      insert into trophy_failure_resolutions (failure, character, award, by) values ('00000000-0000-4000-8000-0000000000f1', a, '00000000-0000-4000-8000-0000000000a3', ann);
      insert into invites (code_hash, inviter) values (invite_hash('exported'), ann);
      insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, p, '{"card": "splat", "config": {"color": "red"}}') returning id into play;
      insert into effect_state (play, state, saved_by) values (play, '{"strokes": []}', b);
      -- A second play over the first (0072): its moment, and the first's save copied into it as a layer, written by the trigger.
      insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, p, '{"card": "sweetie", "config": {}}');
      -- A card that writes (0149): a post carrying three plays, the first with its tail, the second still waiting, the third failed and refunded; the
      -- queue, the texts and the refund are carried as they were, so an imported forum's tails are the same words and never made again.
      declare wp uuid := tests.post(a, t, 'A post that carries a tail.'); w1 uuid; w2 uuid; w3 uuid;
      begin
        insert into card_kinds (key, name, alignment, rarity, play, stack, writes) values ('expwrite', 'Exported Writer', 'salty', 'uncommon', 'cast', 3, true);
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, wp, '{"card": "expwrite", "message": "", "config": {}, "layer": 1}') returning id into w1;
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, wp, '{"card": "expwrite", "message": "", "config": {}, "layer": 2}') returning id into w2;
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, wp, '{"card": "expwrite", "message": "", "config": {}, "layer": 3}') returning id into w3;
        perform finish_card_write(w1, wp, 'A tail, carried across.', null);
        perform finish_card_write(w3, wp, null, 'scrub:word');
        insert into card_write_refunds (play, amount) values (w3, 40) on conflict on constraint card_write_refunds_pkey do update set amount = 40;
      end;
      -- A trap of the export's own (#136 F1): Ann sets a Trap Card naming Blot on her post through set_card, and Bob's Blot cast on it
      -- through play_card is caught, so a face_down row, a spring and a caught card are the cast's own, by their ids, below.
      insert into card_kinds (key, name, alignment, rarity, play, trap) values ('expcatch', 'Exported Catcher', 'salty', 'rare', 'set', '{"trigger": {"on": "cast"}}');
      insert into card_ledger (account, card, kind, price) values (ann, 'expcatch', 'bought', 0), (bob, 'blot', 'bought', 0);
      perform set_card(ann, 'expcatch', a, p, '{"card": "blot"}', 0, 'blot');
      perform play_card(bob, 'blot', b, p, '{}', 0, '');
      -- A present left on a post (0457): the box's play is an Act of the post, and what it wraps is a gift_box row the giver alone reads, carried as it was. A second box on another post is opened by its author, so its open Act and the gift's play are carried too.
      declare gift_post uuid := tests.post(a, t, 'A post that holds a present.'); open_post uuid := tests.post(b, t, 'A post whose present was opened.'); opened_box uuid;
      begin
        insert into card_kinds (key, name, alignment, rarity, play, stack, wraps) values ('expbox', 'Exported Present', 'sweet', 'uncommon', 'cast', 1, true), ('expgift', 'Exported Gift', 'salty', 'common', 'cast', 2, false);
        insert into card_ledger (account, card, kind, price) values (ann, 'expbox', 'bought', 0), (ann, 'expbox', 'bought', 0), (ann, 'expgift', 'bought', 0), (ann, 'expgift', 'bought', 0);
        perform play_card(ann, 'expbox', a, gift_post, '{}', 0, '', 'post', null, null, null, null, '{}', null, 'expgift', '{}', 0);
        opened_box := (play_card(ann, 'expbox', a, open_post, '{}', 0, '', 'post', null, null, null, null, '{}', null, 'expgift', '{}', 0) ->> 'id')::uuid;
        perform open_gift(bob, opened_box);
      end;
      -- A box that gives (0463): a gear box Bob opened, a card box Bob opened, and a gear box left unopened. Each is a gift_box row (how give, a card or a gear), the giver's wrapped gear row, the opener's given rows (a gear and a card, naming the open), and open Acts that name what was inside.
      declare give_gear_open uuid := tests.post(b, t, 'A post that was given gear.'); give_card_open uuid := tests.post(b, t, 'A post that was given a card.'); give_gear_shut uuid := tests.post(b, t, 'A post whose gear box is still shut.'); box_gear uuid; box_card uuid;
      begin
        insert into gear_ledger (account, gear, kind) values (ann, 'expgear', 'granted'), (ann, 'expgear', 'granted');
        insert into card_ledger (account, card, kind, price) values (ann, 'expbox', 'bought', 0), (ann, 'expbox', 'bought', 0), (ann, 'expbox', 'bought', 0), (ann, 'expgift', 'bought', 0);
        box_gear := (play_card(ann, 'expbox', a, give_gear_open, '{}', 0, '', 'post', null, null, null, null, '{}', null, null, null, 0, null, 'give', 'expgear') ->> 'id')::uuid;
        box_card := (play_card(ann, 'expbox', a, give_card_open, '{}', 0, '', 'post', null, null, null, null, '{}', null, 'expgift', '{}', 0, null, 'give', null) ->> 'id')::uuid;
        perform play_card(ann, 'expbox', a, give_gear_shut, '{}', 0, '', 'post', null, null, null, null, '{}', null, null, null, 0, null, 'give', 'expgear');
        perform open_gift(bob, box_gear);
        perform open_gift(bob, box_card);
      end;
      -- A Move set face down with a phrase (0142, Autocorrect's kind): its back holds the phrase and no catch, set on a post of its own.
      -- A Hall Pass set face down on another post (0142): a Mod Bot's visit to that post springs it, and the visit ends (0105, 0110).
      insert into card_kinds (key, name, alignment, rarity, play, trap, reaches)
      values ('expauto', 'Exported Autocorrect', 'pepperoni', 'common', 'cast', null, '{post}'),
             ('exppass', 'Exported Hall Pass', 'sweet', 'uncommon', 'set', '{"trigger": {"on": "visit"}}', '{post}');
      insert into card_ledger (account, card, kind, price) values (ann, 'expauto', 'bought', 0), (ann, 'exppass', 'bought', 0);
      move_post := tests.post(a, t, 'Carried across, and phrased.');
      perform set_card(ann, 'expauto', a, move_post, '{"phrase": "carried across"}', 0, null, 'carried across');
      -- Bob quotes the post through the real post(), with the phrase in his own words: the quote springs the Move onto his post (spring_traps, 0142).
      perform tests.become((select owner from characters where id = b));
      perform post(t, b, 'Carried across, quoted back.', move_post);
      perform tests.unbecome();
      pass_post := tests.post(a, t, 'Under a Hall Pass.');
      perform set_card(ann, 'exppass', a, pass_post, '{}', 0);
      -- Two conditioned Moves (0144, Tasks 4 and 5). One is an Anyone-but Move with a passage, set on a post of its own and left unsprung: its passage and list are in its face_down row, and
      -- it holds no catch. The other is an Only-these Move with a passage, set on a post that Bob quotes with a real quote holding the passage: the quote springs it, and its spring
      -- names the passage it matched and the quoter (its when and for).
      insert into card_kinds (key, name, alignment, rarity, play, trap, reaches)
      values ('expcond', 'Exported Condition', 'pepperoni', 'common', 'cast', null, '{post}'),
             ('expquote', 'Exported Quote Move', 'pepperoni', 'common', 'cast', null, '{post}');
      insert into card_ledger (account, card, kind, price) values (ann, 'expcond', 'bought', 0), (ann, 'expquote', 'bought', 0);
      cond_post := tests.post(a, t, 'Conditioned words, set plainly.');
      perform set_card(ann, 'expcond', a, cond_post, '{}', 0, null, null, 'conditioned words', array[a], true);
      spr_post := tests.post(a, t, 'Passage quoted, and more after it.');
      perform set_card(ann, 'expquote', a, spr_post, '{}', 0, null, null, 'passage quoted', array[b], false);
      perform tests.become((select owner from characters where id = b));
      perform post(t, b, '[quote=' || spr_post || ']Passage quoted[/quote] Bob, quoting.', spr_post);
      perform tests.unbecome();
      -- The card types (0148): a use card whose Gimmick is a ward by flavor and whose time up is a day; a Reversal with a match on its trap.
      insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values
        ('expward', 'Exported Ward', 'salty', 'common', 'use', null, '{post}', interval '1 day', '{"kind": "ward", "flavors": ["salty"]}'),
        ('expmatch', 'Exported Match Reversal', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "match": {"flavors": ["salty"]}}', '{post}', null, null),
        ('exptime', 'Exported Timed Reversal', 'sweet', 'common', 'set', '{"trigger": {"on": "cast"}}', '{post}', null, null);
      insert into card_ledger (account, card, kind, price) values (ann, 'expmatch', 'bought', 0), (ann, 'exptime', 'bought', 0);
      -- A Reversal set face down on a post of its own and taken back by its setter (take_back), which writes the take-back Act and the returned row beside it.
      take_post := tests.post(a, t, 'Taken back, under a Reversal.');
      perform set_card(ann, 'expmatch', a, take_post, '{}', 0);
      perform take_back(ann, a, (select f.play from face_down f where f.post = take_post));
      -- A Reversal whose time passed unsprung: its back is a face_down row that ended before now, as place_set writes one with the set Act it names.
      timed_post := tests.post(a, t, 'Left to its time.');
      insert into acts (character, kind, thread, target_act_id, payload) values (a, 'set', t, timed_post, '{}') returning id into timed_set;
      insert into face_down (play, account, card, config, post, thread, round, ends_at) values (timed_set, ann, 'exptime', '{}', timed_post, t, 1, now() - interval '1 hour');
      -- The payout cards (0150, 0151): a skim play (a cast on a post that names a quadrant, with the end lasts gave it), a ride Gimmick play, a ride Reversal set face down that a cast springs (did: rode,
      -- carrying its quadrant, and the cast carrying rode), and a scored-as play on a character with the window it starts (a play_reach row too). Their kinds hold skim, scores_as, a ride gimmick and a trap outcome.
      insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick, skim, scores_as) values
        ('expskim', 'Exported Skim', 'salty', 'uncommon', 'cast', null, '{post}', interval '7 days', null, '{"share": 0.1}', false),
        ('expride', 'Exported Ride', 'pepperoni', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "ride", "share": 0.5}', null, false),
        ('exprode', 'Exported Rode Reversal', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "outcome": {"kind": "ride", "share": 1}}', '{post}', null, null, null, false),
        ('expscore', 'Exported Scored As', 'salty', 'legendary', 'cast', null, '{character}', interval '1 day', null, null, true);
      insert into card_ledger (account, card, kind, price) values (ann, 'expskim', 'bought', 0), (ann, 'expride', 'bought', 0), (ann, 'exprode', 'bought', 0), (ann, 'expscore', 'bought', 0), (bob, 'blot', 'bought', 0);
      declare skim_post uuid; skim_play uuid; ride_post uuid; ride_play uuid; rode_post uuid; rode_cast uuid; score_play uuid;
      begin
        skim_post := tests.post(a, t, 'Skimmed, and carried across.');
        perform play_card(ann, 'expskim', a, skim_post, '{"quadrant": "excitedPositive"}', 0, '');
        select id into skim_play from acts where kind = 'card' and target_act_id = skim_post and payload ->> 'card' = 'expskim';
        ride_post := tests.post(a, t, 'Ridden, and carried across.');
        perform play_card(ann, 'expride', a, ride_post, '{}', 0, '');
        select id into ride_play from acts where kind = 'card' and target_act_id = ride_post and payload ->> 'card' = 'expride';
        rode_post := tests.post(a, t, 'Under a ride back.');
        perform set_card(ann, 'exprode', a, rode_post, '{"quadrant": "excitedPositive"}', 0, 'blot');
        perform play_card(bob, 'blot', b, rode_post, '{}', 0, '');
        assert (select count(*) from acts where kind = 'spring' and payload ->> 'did' = 'rode' and payload ->> 'quadrant' = 'excitedPositive') = 1, 'the ride back sprang as a rode spring, carrying its quadrant';
        assert (select count(*) from acts where kind = 'card' and target_act_id = rode_post and payload ? 'rode') = 1, 'the cast that met it carries rode';
        -- Raw rows, not play_card: play_card refuses a scored-as card unless scored_as_window names a window after the next settlement, and the settlements e2e/0001 and 0002 leave end in 2000, so
        -- next_settlement_at is null here for good. The rows are the ones place_cast writes (a card Act with reach, starts and ends, and its play_reach).
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, p,
          jsonb_build_object('card', 'expscore', 'message', '', 'config', jsonb_build_object('class', 'heel'), 'layer', 1, 'reach', 'character', 'character', b,
            'starts', to_char(now() + interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'ends', to_char(now() + interval '2 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) returning id into score_play;
        insert into play_reach (play, reach, character, ends_at) values (score_play, 'character', b, now() + interval '2 days');
      end;
      -- A duel play (0511) of the card planted above: a's card on b, with its play_reach on b and both duel_sides rows, the rows place_cast writes. Raw rows for the scored-as play's reason: no window can be named here.
      declare duel_play uuid;
      begin
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, p,
          jsonb_build_object('card', 'expduel', 'message', '', 'config', '{}'::jsonb, 'layer', 2, 'reach', 'character', 'character', b,
            'starts', to_char(now() + interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'ends', to_char(now() + interval '2 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) returning id into duel_play;
        insert into play_reach (play, reach, character, ends_at) values (duel_play, 'character', b, now() + interval '2 days');
        insert into duel_sides (play, character, opens, closes) values (duel_play, a, now() + interval '1 day', now() + interval '2 days'), (duel_play, b, now() + interval '1 day', now() + interval '2 days');
      end;
      -- The stand-in (0357) is made as the seed makes it, before a veil can land: one staff character of its own kind, no owner, with a profile and the avatar setting.
      perform seed_instance(jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
        'anonymous', jsonb_build_object('name', 'Exported Anonymous', 'title', 'Nobody in particular.', 'avatar', 'exp-anon')));
      -- Part 3's cards (0357, 0359): a card kind with each flag (a veil of the author, a veil of the totals, a reaction), a live veil of each kind played, an ended one of each (a time passed; the Act as place_cast
      -- writes it, with its veil row), and an Overreaction played with a reaction given of its kind, and the tally of it.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack, adds_reaction) values
        ('expveil', 'Exported Whodunnit', 'pepperoni', 'rare', 'cast', '{post}', interval '3 days', 'author', 1, false),
        ('expblind', 'Exported Blind Study', 'pepperoni', 'uncommon', 'cast', '{post}', interval '3 days', 'totals', 1, false),
        ('expreact', 'Exported Overreaction', 'pepperoni', 'common', 'cast', '{post}', null, null, 3, true);
      insert into card_ledger (account, card, kind, price) values (bob, 'expveil', 'bought', 0), (bob, 'expblind', 'bought', 0), (bob, 'expreact', 'bought', 0);
      declare veil_post uuid; blind_post uuid; over_post uuid; old_veil uuid; old_blind uuid; old_ended uuid;
      begin
        veil_post := tests.post(a, t, 'Veiled, and carried across.');
        perform play_card(bob, 'expveil', b, veil_post, '{}', 0, '');
        -- The veil's author edits the veiled post while the veil is up (0371): the edit is a row of post_veil_cover beside the post's own, which the export carries and the import writes as a replica.
        perform tests.act(a, 'edit', t, jsonb_build_object('body', 'Veiled, edited, and carried across.'), veil_post);
        if not exists (select 1 from post_veil_cover c join acts e on e.id = c.act where e.kind = 'edit' and e.target_act_id = veil_post) then raise exception 'the fixture''s author veil has no cover row for its author''s edit'; end if;
        blind_post := tests.post(a, t, 'Blind, and carried across.');
        perform play_card(bob, 'expblind', b, blind_post, '{}', 0, '');
        over_post := tests.post(a, t, 'Overreacted to, and carried across.');
        perform play_card(bob, 'expreact', b, over_post, '{"emoji": "💀", "quadrant": "excitedNegative"}', 0, '');
        insert into reactions (act, reactor_account, reactor_character, kind, slot) values (over_post, bob, b, 'x-1f480', 1);
        insert into reaction_tallies (act, kind, count) values (over_post, 'x-1f480', 1);
        old_veil := tests.post(a, t, 'Veiled, and the veil wore off.');
        old_blind := tests.post(a, t, 'Blind, and the veil wore off.');
        insert into acts (character, kind, thread, target_act_id, payload) values (b, 'card', t, old_veil, jsonb_build_object('card', 'expveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', to_char(now() - interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) returning id into old_ended;
        insert into post_veils (play, post, veil, author, caster_account, ends_at) values (old_ended, old_veil, 'author', a, bob, now() - interval '1 day');
        -- The card a veiled post's own back laid on a quote (0357's post_veil_cards): the row names the card, the post whose author set the back and that author; the fixture needs one to carry.
        insert into post_veil_cards (card, post, author) values (old_ended, old_veil, a);
        insert into acts (character, kind, thread, target_act_id, payload) values (b, 'card', t, old_blind, jsonb_build_object('card', 'expblind', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', to_char(now() - interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) returning id into old_ended;
        insert into post_veils (play, post, veil, author, caster_account, ends_at) values (old_ended, old_blind, 'totals', a, bob, now() - interval '1 day');
      end;

      -- A spin pressed at a post (0351): a play on Bob's character cast from one post, a layer on another post by him, and Ann's spin from the play naming that post. The spin's at,
      -- its moment and the layer it holds are carried as written; the import, a replica's write, takes none of its own.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('expspinat', 'Exported Spin At', 'pepperoni', 'common', 'cast', '{character}', interval '7 days');
      insert into card_ledger (account, card, kind, price) values (ann, 'expspinat', 'bought', 0);
      declare spin_post uuid := tests.post(b, t, 'A post a spin is pressed at.'); spin_play uuid;
      begin
        insert into acts (character, kind, thread, target_act_id, payload) values (b, 'card', t, spin_post, '{"card": "sweetie", "config": {}}');
        spin_play := (play_card(ann, 'expspinat', a, b, '{}', 0, '', 'character', spin_post) ->> 'id')::uuid;
        perform tests.become(ann);
        perform spin(origin => spin_play, through => a, title => 'Exported spin at a post', body => 'Carried across.', at_post => spin_post);
        perform tests.unbecome();
      end;
      -- A card that replies (0348): its play writes the reply, a post of its own, and the row that draws it under its parent, which the export carries with the Acts it names.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, replies) values ('expcut', 'Exported Cut', 'pepperoni', 'rare', 'cast', '{post}', 1, true);
      insert into card_ledger (account, card, kind, price) values (ann, 'expcut', 'bought', 0);
      perform play_card(ann, 'expcut', a, tests.post(a, t, 'Cut under, and carried across.'), '{}', 0, '', reply => 'The reply, carried across.');
      -- A surface (0317): a play of a surface card on a post, a draw by Bob's mask and a wash by the post's own character (each an Act, with its cells in the payload), so the row that is derived from them is carried;
      -- and a surface card set face down with its draft, whose private row is carried too.
      insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('expwall', 'Exported Wall', 'pepperoni', 'rare', 'cast', '{post}', 1, true);
      insert into card_ledger (account, card, kind, price) values (ann, 'expwall', 'bought', 0);
      declare wall_post uuid; wall_play uuid; wall_set uuid; wall_draw uuid;
      begin
        wall_post := tests.post(a, t, 'A wall, carried across.');
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, wall_post, '{"card": "expwall", "message": "", "config": {}, "layer": 1}') returning id into wall_play;
        perform open_surface(wall_play);
        -- A draw with a place for the post's own words (surface_places is a table an export carries) and a wash that clears 100 of its 300 cells (a take of 40 tenths on a grid of 20).
        wall_draw := (draw_on_surface(bob, b, wall_play, '{"groups": [{}]}', repeat('k', 300) || repeat('0', 9700), jsonb_build_array(jsonb_build_object('grp', 0, 'version', wall_post, 'place', '{"kind": "text", "version": "x", "at": 0, "len": 1, "dx": 0, "dy": 0}'::jsonb)), 4000) ->> 'id')::uuid;
        perform wash_surface(ann, a, wall_play, '{"cuts": []}', jsonb_build_array(jsonb_build_object('draw', wall_draw, 'takes', repeat('E', 100) || repeat('0', 9900))));
        wall_set := tests.post(a, t, 'A wall, set face down.');
        -- A surface card is cast face up now (0343) and face_down_never_writes refuses its back, so the rows set_surface_card wrote are written directly with that trigger off for the insert:
        -- they stand for a back set before 0343, whose private draft an export still carries.
        declare wall_back uuid;
        begin
          insert into acts (character, kind, thread, target_act_id, payload) values (a, 'set', t, wall_set, '{}') returning id into wall_back;
          alter table face_down disable trigger face_down_never_writes;
          insert into face_down (play, account, card, config, post, thread, round, ends_at) values (wall_back, ann, 'expwall', '{}', wall_set, t, 1, now() + interval '1 day');
          alter table face_down enable trigger face_down_never_writes;
          insert into face_down_draws (play, payload, cells, most, most_live) values (wall_back, '{"strokes": [{"width": 0.01, "points": [[0.2, 0.2]]}]}', (repeat('0', 500) || repeat('1', 50) || repeat('0', 9450))::bit(10000), 4000, 48);
        end;
      end;
      -- The card notes, Part 4 (0316): a cast Earn on a character alone, with a group and a time up, played on Bob's character; and a No quote on a post, played after Bob
      -- quotes that post. The quote is written first, since a quote of a post under a live No quote is refused (acts_quote_guard); the import writes it as a replica.
      insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values
        ('expearn', 'Exported Earn', 'sweet', 'uncommon', 'cast', null, '{character}', interval '36 hours', '{"kind": "earn", "quadrants": ["excitedPositive", "calmPositive"], "by": 0.1, "group": "publicity"}'),
        ('expnoquote', 'Exported No Quote', 'salty', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "noQuote"}'),
        ('exppost', 'Exported Post Earn', 'sweet', 'uncommon', 'cast', null, '{post}', interval '3 days', '{"kind": "earn", "quadrants": ["excitedPositive", "calmPositive"], "by": 1, "group": "publicity"}');
      insert into card_ledger (account, card, kind, price) values (ann, 'expearn', 'bought', 0), (ann, 'expnoquote', 'bought', 0), (ann, 'exppost', 'bought', 0);
      declare quiet_post uuid; earn_post uuid;
      begin
        quiet_post := tests.post(a, t, 'Under No quote, and quoted before it.');
        perform tests.become((select owner from characters where id = b));
        perform post(t, b, '[quote=' || quiet_post || ']Under No quote, and quoted before it.[/quote] Bob, quoting under No quote.', quiet_post);
        perform tests.unbecome();
        perform play_card(ann, 'expnoquote', a, quiet_post, '{}', 0, '');
        earn_post := tests.post(b, t, 'Bob, earned on.');
        perform play_card(ann, 'expearn', a, b, '{}', 0, '', 'character', earn_post);
        perform play_card(ann, 'exppost', a, earn_post, '{}', 0, '', 'post');
      end;
      -- A pack bought from its slot (0139): the pack's kind, its slot, the packs row with the pulls as they stood, and a pulled row per card.
      insert into card_kinds (key, name, alignment, rarity) values ('exppull', 'Exported Pull', 'sweet', 'common');
      insert into pack_kinds (key, pulls, leaves) values ('exppack', '[{"weights": {"common": 1}}, {"weights": {"common": 1}}]', '{}');
      insert into machine_slots (position, pack, availability, price) values (9500, 'exppack', 'onSale', 250);
      update wallets set balance = 250 where account = ann;
      perform buy_pack(ann, (select id from machine_slots where pack = 'exppack'), 250);
      -- A welcome pack still sealed (Ann's) and one opened (Bob's) (0377): a fixed kind's cards stored with each pack, the opening as its own row, and the six-card order the opening wrote to the ledger.
      insert into pack_kinds (key, pulls, leaves, contents) values ('expwelcome', null, '{}', array['exppull', 'exppull']);
      -- (An earlier seed in this database may have backfilled each of these two accounts' welcome pack already, as the instance's startingPack says; the unique index keeps one, and the rows below are only what it lacks.)
      insert into packs (account, pack, price, contents, source) values (ann, 'expwelcome', 0, array['exppull', 'exppull'], 'welcome'), (bob, 'expwelcome', 0, array['exppull', 'exppull'], 'welcome')
      on conflict (account) where source = 'welcome' do nothing;
      perform set_config('exp.bobpack', (select id::text from packs where account = bob and source = 'welcome'), true);
      perform tests.become(bob);
      perform open_pack(current_setting('exp.bobpack')::uuid);
      perform tests.unbecome();
      -- A setting whose value is a JSON null (0377: startingPack, no gift): a jsonb null in a NOT NULL column, which an import must put back rather than read as a SQL null.
      insert into settings (key, value) values ('startingPack', 'null'::jsonb) on conflict (key) do update set value = excluded.value;
      -- One more card, played as the sweetie above is, for an admin to end after the caught one (0092); its id is fixed in the test.
      insert into acts (id, character, kind, thread, target_act_id, payload) values ('${endedPlay}', a, 'card', t, p, '{"card": "sweetie", "config": {}}');
      -- What the screens keep: a release, reading, the mask read through, view counts, preferences, a profile with an
      -- avatar, and an admin.
      insert into effect_releases (account, play) values (bob, play);
      insert into reading (account, thread, furthest_seq, first_character) values (bob, t, 1, b);
      insert into thread_reads (thread, reader) values (t, b);
      -- A follow chosen over the default (0059), an alert written with the Act it is about (0058), and the account's two marks (0057).
      insert into thread_follows (account, thread, follow) values (bob, t, true), (ann, t, false);
      insert into alerts (account, kind, act, character) values (ann, 'quote', p, a);
      -- A hint fired for Ann's post (0065): the pattern it fired once, carried so a hint is not fired again after an import.
      insert into hints_fired (act, pattern) values (p, 'divisive');
      -- Presence: a mask browsing a thread, and a mask hidden from the online lists.
      insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (b, 'thread', t, (select board from threads where id = t), now(), now(), now());
      insert into presence_hidden (character) values (a);
      perform count_thread_views();
      -- Tilt turned on (0093), motion snappy (0112) and a mode chosen beside a theme (0115), so values other than the columns' defaults must survive the round trip.
      insert into account_preferences (account, theme, postbit, motion, smoke, contrast, text_size, tilt, effects, game_sound, interface_volume, mode, cues_closed, cues_followed, alerts_seen_at, settlement_seen, toasts, welcomed_at, tips, tips_seen, captions) values (ann, 'dusk', 'stacked', 'snappy', 'low', 'high', 150, 'on', 'bright', 'on', 35, 'light', '{whoops}', '{stick-around}', now() - interval '1 hour', now() - interval '2 hours', '{quote,hint}', now() - interval '3 hours', 'off', '{tour-plate,grid}', 'all');
      -- A custom pronoun set (0124) with another listed after it (0960), not the column's default, so the round trip has to carry both.
      insert into character_profiles (character, title, signature, avatar_square, avatar_portrait, square_frame, portrait_frame, pronouns)
      values (a, 'Exported', '[b]sig[/b]', 'exp-sq.webp', 'exp-pt.webp', '{"x": 0, "y": 0, "w": 1, "h": 0.5}', '{"x": 0, "y": 0, "w": 0.5, "h": 1}',
        '{"subject": "xe", "object": "xem", "determiner": "xyr", "possessive": "xyrs", "reflexive": "xemself", "plural": false, "also": [{"subject": "they", "object": "them", "determiner": "their", "possessive": "theirs", "reflexive": "themself", "plural": true}]}');
      -- And one that moves: its stills are named, and the files that move stand beside them, named by no column.
      insert into character_profiles (character, avatar_square, avatar_portrait, square_frame, portrait_frame)
      values (b, 'exp-mv-sq.moves.webp', 'exp-mv-pt.moves.webp', '{"x": 0, "y": 0, "w": 1, "h": 0.5}', '{"x": 0, "y": 0, "w": 0.5, "h": 1}');
      -- An original 0025 handed to the sweep: a row the export carries, naming a file it does not.
      insert into avatar_orphans (key) values ('exp-src.webp');
      insert into admins (account) values (ann);
      -- Conduct (0340): an acceptance of the code, a report to admins on Ann's post and the decision that closes it, so each of the three tables has a row to carry across.
      insert into conduct_acceptances (account, version) values (bob, 1);
      insert into conduct_reports (reporter, version_act, section, note) values (bob, p, 'mask', 'Carried across, too.');
      insert into conduct_decisions (report, version_act, admin, outcome, note) select r.id, p, ann, 'none', 'Read, and nothing to do.' from conduct_reports r;
      -- Moderation mail (0341): one outbox row and its attempt, so both tables have a row to carry across.
      insert into mail_outbox (account, template, facts, decision) select bob, 'reportRead', '{}', d.id from conduct_decisions d limit 1;
      insert into mail_attempts (outbox, kind, provider_id, error) select o.id, 'sent', 'export-prov-1', null from mail_outbox o limit 1;
      -- A quote of that post (0340): the reference the trigger records, a request for the quoting post's layer and the layer itself, so each of the four tables that conceal quotes has a row to carry across (the answer names the request and the layer).
      perform tests.post(b, t, format('[quote=%s]Carried across[/quote] across', p), now());
      insert into conceal_requests (act) select r.act from quote_refs r where r.quoted = p limit 1;
      insert into quote_layers (act, hidden, body, upto) select r.act, array[p], format('[quote=%s][/quote] across', p), (select max(id) from conceal_requests) from quote_refs r where r.quoted = p limit 1;
      insert into conceal_answers (request, layer) select (select max(id) from conceal_requests), (select max(id) from quote_layers);
      -- An admin ends that card with reverse_card, as ann, the admin (0092); the play's id is the one planted above.
      perform tests.become(ann);
      perform reverse_card('${endedPlay}');
      perform tests.unbecome();
      -- A kept estimate, a waiting Turn, a standing, and a class's total in e2e/0001's settlement.
      insert into estimates (account, made_at, window_from, answer) values (ann, now(), now(), '{"entries": [], "lines": [], "asOf": null, "freshAfter": null}');
      -- A waiting Turn naming the class it Turns to and from (0028), passed over once by a reveal (its due_at, 0074), a later Turn
      -- that waited before it took effect (class_history.due_at, 0074), and a character's reveal of its class (0027).
      insert into pending_turns (character, class_key, loudness, show_from, show_to, due_at) values (b, 'heel', 'announced', true, true, now() - interval '1 hour');
      insert into class_history (character, class_key, started_at, due_at) values (a, 'heel', now() + interval '1 day', now());
      perform write_unmask(a, t, 'act', now(), 'Exported, and unmasked.');
      insert into standings (character, season, amount) values (a, (select max(id) from seasons), 10) on conflict (season, character) do update set amount = excluded.amount;
      insert into settlement_class_totals (settlement, class_key, amount) select max(id), 'face', 10 from settlements on conflict do nothing;
      -- A share of a ledger line in the settlement written above (0034), on Ann's post.
      -- A tally's landing mark (0063: a tally with names writes it) and a search rebuild left running (0117), each a row to carry across.
      insert into news_landed (act, kind) values (p, 'tally');
      insert into search_rebuild (only_one, after_act) values (true, null) on conflict (only_one) do nothing;
      -- A line of the settlement's own, which its share below belongs to (a settlement of a day with no vote writes none).
      insert into ledger (settlement, account, character, reason, amount) select max(id), ann, a, 'heel.drewHeat', 10 from settlements;
      insert into ledger_shares (ledger, act, quadrant, amount) select max(id), p, 'excitedPositive', 10 from ledger;
      -- What a settlement scored a character as (0151, append-only), and a ledger row that names the card that paid it (0150: params.card).
      insert into scored_as (settlement, character, class_key, play) select (select max(id) from settlements), b, 'heel', id from acts where kind = 'card' and payload ->> 'card' = 'expscore';
      -- An Act a settlement paid crowd pay for (0384): private, append-only, carried across with the rest.
      insert into crowd_paid (settlement, account, act, most) select (select max(id) from settlements), ann, p, 10;
      -- What a settlement paid on one player's vote and the net crowd floor paid with it (0415): private, carried across with the rest, floored included.
      insert into paid_votes (account, act, weight, shares, floored, settlement)
        select ann, p, 1, '{"excitedPositive": 0, "excitedNegative": 0, "calmPositive": 1, "boredNegative": 0}', '{"calmPositive": 2}', (select max(id) from settlements)
        on conflict (account, act) do update set floored = excluded.floored;
      -- What a settlement tallied on a spark, reason by reason (0398): private, append-only, carried across with the rest.
      insert into tallied_lines (settlement, act, reason, amount) select (select max(id) from settlements), p, 'tweener.outvoted', 20;
      insert into ledger (settlement, account, character, reason, amount, params) select max(id), ann, a, 'card.skim', 7, jsonb_build_object('card', 'expskim', 'share', 0.1) from settlements;
      -- A share of that card-naming row (0290): its owner's my_ledger_shares reads the card it was paid by.
      insert into ledger_shares (ledger, act, quadrant, amount) select max(id), p, 'excitedPositive', 7 from ledger where reason = 'card.skim' and params ->> 'card' = 'expskim';
      -- A ledger line with the numbers its words state (0073).
      insert into ledger (settlement, account, character, reason, amount, params) select max(id), ann, a, 'lurker.postedTooMuch', -10, '{"lurker.postsAllowed": 3}' from settlements;
      -- The first settlement made with its shares kept (0037): every one here.
      insert into ledger_shares_kept (from_settlement) values (1);
      -- What a settlement counted by and what it set (0705), both on one row.
      update settlements set multiplier = 1.5, next_multiplier = 2.35 where id = (select max(id) from settlements);
      -- A model call in the ledger (0042): the instance's own bookkeeping, carried across with the rest.
      -- A meeting, the Boss's memory and profile from it, and its move bank (0044); the call above names the meeting.
      insert into meetings (started_at, slot, finished_at, outcome, bank_before, bank_after, record) values (now() - interval '1 minute', now() - interval '1 minute', now(), 'ok', 1, 0, '{"trims": []}');
      perform record_model_call(jsonb_build_object('duty', 'meeting', 'staff', 'director', 'provider', 'anthropic', 'model', 'claude-opus-5-5', 'service_tier', 'standard', 'input_tokens', 1200, 'output_tokens', 300, 'cost_microdollars', 10800, 'outcome', 'rejected', 'predicate', 'atMost(6)', 'trims', '[{"path": "moves", "predicate": "atMost(6)", "before": 7, "after": 6}]'::jsonb, 'retries', 1, 'meeting', (select max(id) from meetings)));
      -- A Boss and a Mod Bot (0043, 0082): personas with no owner, the bot an office row's mod, the Boss named by the season and writing an Act.
      insert into characters (name, staff, staff_kind, debuted_at) values ('Exported Boss', 'exp-boss', 'persona', now()), ('Exported Bot', 'exp-bot', 'persona', now());
      insert into staff_offices (staff, office, cause) values ('exp-bot', 'mod', 'seed');
      update seasons set boss = 'exp-boss' where ends_at is null;
      insert into staff_memory (staff, meeting, body) select 'exp-boss', max(id), '{"opinions": [], "grudges": []}' from meetings;
      insert into staff_profiles (staff, meeting, interests, favorites, mood, signature) select 'exp-boss', max(id), '{pie}', array[a], 'smug', 'It is decided.' from meetings;
      -- The Boss's day (0473): append-only, no client's, carried across with its meeting.
      insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, reason, entry, loose, word_meeting, word_answer, word_reason)
      select 'exp-boss', max(id), now() - interval '2 days', now() - interval '1 day', 2, 1, 0, 3, 'ordinary', 'written', 'shrug', 'Unmoved.', '{"items": [], "feeling": "Fine."}', '[]', max(id), 'defied', 'Not taking orders.' from meetings;
      insert into move_bank (staff, balance, as_of) values ('exp-boss', 3.5, now());
      -- An arc (0332): a persona's plan (the catalog of conditions is the seed's), and a beat's events (insert-only, guards firing always), carried across with the rows they name.
      insert into persona_arcs (staff, beats, holds_back, phase_days) values ('exp-boss', '[{"key": "split", "mini": false, "repeatable": false, "unlock": [{"kind": "phase", "phase": "reign"}], "due": null}]', '[{"kind": "createBoard", "until": "split"}]', '{"honeymoon": 3}');
      insert into arc_beat_events (season, staff, beat, event) select id, 'exp-boss', 'split', 'unlocked' from seasons where ends_at is null;
      -- A farewell and a handoff note (0337): insert-only, no client's, carried across like the rest.
      insert into handoffs (season, staff, farewell, note) select id, 'exp-boss', 'So long, and thanks for the posts.', 'Mind the fangame board.' from seasons where ends_at is null;
      perform write_staff_act('exp-boss', 'post', t, null, '{"body": "Carried across, with no account behind it."}');
      -- A note the Boss wrote with that post (0085).
      insert into staff_notes (staff, act, body) select 'exp-boss', id, 'A thought to itself, carried across.' from acts where character = (select id from characters where staff = 'exp-boss') and kind = 'post' order by created_at desc limit 1;
      -- The day it posted, in the pool's ledger (0089).
      insert into pool_spends (day, staff, trigger, post_act, record) select '2030-01-07', 'exp-boss', 'named', id, '{"trims": []}' from acts where character = (select id from characters where staff = 'exp-boss') and kind = 'post' order by created_at desc limit 1;
      -- A handover's to-do an admin dismissed (0090): the handover is a Boss changing, the season it opened.
      insert into season_handovers (season, outgoing, boss, how) select (select id from seasons where ends_at is null), 'exp-boss', 'exp-bot', 'rotation' on conflict (season) where cause = 'rollover' do nothing;
      -- A departure in the same season (0403): a second handover of it, its own id, dismissed on its own, so the ids and the dismissal's link to its handover are carried across (a restore that numbered the rows again would break the link).
      insert into season_handovers (season, outgoing, boss, how, cause) select (select id from seasons where ends_at is null), 'exp-bot', 'exp-boss', 'rotation', 'departure';
      insert into handover_dismissals (season, handover, admin) select season, id, ann from season_handovers order by id;
      -- The staff-board threads (0437): a staff thread (the flag on a threads row), the departure's handover recording it (season_handovers.thread), and the open season's Staff Meetings thread (seasons.meetings_thread), so the three new columns round-trip.
      declare staff_thread uuid; meetings uuid;
      begin
        staff_thread := open_staff_thread('exp-boss', 'Exported handover thread');
        meetings := open_staff_thread('exp-boss', 'Exported staff meetings');
        update season_handovers set thread = staff_thread where cause = 'departure';
        update seasons set meetings_thread = meetings where ends_at is null;
        assert (select count(*) from threads where staff_placed and id in (staff_thread, meetings)) = 2, 'the fixture holds its two staff threads';
      end;
      -- An announcement (0448): the Split played, its thread opened by the Boss with the post at seq 1, pinned and then unpinned by an admin, and the row naming the play, so the two insert-only tables round-trip with their links to a thread, an Act and a play.
      declare ann_thread uuid; ann_act uuid; ann_play bigint;
      begin
        insert into arc_beat_events (season, staff, beat, event) select id, 'exp-boss', 'split', 'played' from seasons where ends_at is null returning id into ann_play;
        ann_thread := open_staff_thread('exp-boss', 'Improvement Initiative, carried across');
        ann_act := (write_staff_act('exp-boss', 'post', ann_thread, null, '{"body": "An announcement carried across."}') ->> 'id')::uuid;
        insert into staff_pin_events (thread, season, event) select ann_thread, id, 'pinned' from seasons where ends_at is null;
        insert into staff_pin_events (thread, season, event, by) select ann_thread, id, 'unpinned', ann from seasons where ends_at is null;
        insert into arc_announcements (season, staff, beat, thread, act, title, pitch, push, play) select id, 'exp-boss', 'split', ann_thread, ann_act, 'Improvement Initiative, carried across', 'A pitch.', 'A push.', ann_play from seasons where ends_at is null;
      end;
      -- The Roster Report (0440): a settled window's entry holding the Boss's post, and a character it listed as new, so the two insert-only tables round-trip with their links to a settlement and an Act.
      declare roster_window timestamptz := now() - interval '40 days'; roster_post uuid;
      begin
        insert into settlements (starts_at, ends_at, season) select roster_window - interval '1 day', roster_window, id from seasons where ends_at is null;
        select id into roster_post from acts where character = (select id from characters where staff = 'exp-boss') and kind = 'post' order by created_at desc limit 1;
        insert into roster_entries (window_end, season, acts, record) select roster_window, id, array[roster_post], '{"commentary": "Carried across.", "landedCount": 0, "landed": []}' from seasons where ends_at is null;
        insert into roster_seen (character, window_end, act) select (select id from characters where staff = 'exp-boss'), roster_window, roster_post;
        insert into roster_pending (character, window_end) select a.character, roster_window from acts a where a.id = roster_post;
      end;
      -- A settle run's claim on a window long settled (0073). Written after every settlement of the fixture: writing a settlement deletes the claims that begin before its end (0074), and the roster's window above ends later than this one.
      insert into settlement_claims (window_start, window_end, claimed_at) values ('2000-01-01T00:00:00Z', '2000-01-02T00:00:00Z', '2000-01-02T00:00:00Z') on conflict do nothing;
      -- A run's claim on a day (0089), which the pool's schedule would have taken.
      insert into pool_run_claims (day) values ('2030-01-07');
      -- The chattier staff's tables (0415), insert-only and no client's: a round's claim on its slot, the day's kept pick, a session of the Boss's, a turn in it with the reply it answered (the Boss's own post quoting Ann's), and the meeting's talking point.
      insert into pool_round_claims (slot) values ('2030-01-07T10:15:00Z');
      insert into pool_round_days (day) values ('2030-01-07');
      insert into pool_kept_picks (day, staff, pick) values ('2030-01-07', 'exp-boss', '{"trigger": "named"}');
      insert into staff_sessions (day, staff, starts_at, ends_at) values ('2030-01-07', 'exp-boss', '2030-01-07T10:00:00Z', '2030-01-07T11:00:00Z');
      -- The visit ran ten minutes over (0820), insert-only and no client's.
      insert into staff_overtime (session, until) select max(id), '2030-01-07T11:10:00Z' from staff_sessions;
      insert into pool_turns (day, staff, session, thread, post_act, quoting) select '2030-01-07', 'exp-boss', (select max(id) from staff_sessions), t, id, p from acts where character = (select id from characters where staff = 'exp-boss') and kind = 'post' order by created_at desc limit 1;
      insert into pool_answered (reply, turn) select p, max(id) from pool_turns;
      -- A player's tag of a persona (0800), listed by the trigger: the row is carried, since a replica's write fires no trigger.
      insert into acts (character, kind, thread, payload) select (select id from characters where owner is not null order by created_at, id limit 1), 'post', t, jsonb_build_object('body', format('@[Exported Boss](%s) carried across.', id)) from characters where staff = 'exp-boss';
      insert into pool_attempts (day, staff, session, thread, outcome, paid) values ('2030-01-07', 'exp-boss', (select max(id) from staff_sessions), t, 'rejected', true);
      insert into pool_attempt_replies (attempt, reply) select (select max(id) from pool_attempts), quoting from pool_turns limit 1;
      -- The Boss passes over that tag (0830), in a visit open now: the seen Act, its attempt and its settled row round-trip.
      insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'exp-boss', now() - interval '1 hour', now() + interval '1 hour');
      perform pass_summons('exp-boss', (select max(id) from staff_sessions), t, array[(select act from persona_tags where thread = t order by at desc, act desc limit 1)], 3);
      insert into staff_points (meeting, staff, line) select max(id), 'exp-boss', 'Needle the Mod, defend the pie.' from meetings;
      -- A staff request (0424), insert-only and no client's: the Boss conferred on the reply its turn answered, and the request lapsed.
      insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) select quoting, thread, (select character from acts where id = quoting), 'exp-boss', post_act, 'confer', 'boss' from pool_turns limit 1;
      insert into staff_request_rulings (request, ruling) select max(id), 'lapsed' from staff_requests;
      -- A request that still waits (0424): a confer joins the queue staff_requests_open, which the export carries as it carries every table (the lapsed one above has left it).
      insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office) select post_act, thread, (select character from acts where id = post_act), 'exp-boss', post_act, 'confer', 'boss' from pool_turns limit 1;
      -- A staff pitch (0495), no client's: the Boss's pitch for the last meeting, written as the thread and the post its turn wrote, so that its thread and post references round-trip with it.
      insert into staff_pitches (meeting, staff, board, subject, interest, source_kind, source_text, source_url, state, thread, post, ended_at) select (select max(id) from meetings), 'exp-boss', 'general', 'An exported pitch', 'exporting', 'feed', 'An exported headline', 'https://a.example/exported', 'written', thread, post_act, now() from pool_turns limit 1;
      -- The one-account tables (0530, 0531), no client's: a known link, a flag and its close, a sign-in's network and a door attempt, between the first two accounts, carried by the export as every table is.
      insert into known_links (a, b, by) select (array_agg(id order by id))[1], (array_agg(id order by id))[2], null from (select id from accounts order by id limit 2) x;
      insert into link_flags (a, b, signal, evidence) select (array_agg(id order by id))[1], (array_agg(id order by id))[2], 'network', '{"sign_ins": 2, "days": 30}' from (select id from accounts order by id limit 2) x;
      insert into link_flag_closes (flag, as_) select max(id), 'dismissed' from link_flags;
      insert into link_flags (a, signal) select id, 'door' from accounts order by id limit 1;
      -- A door flag naming a login that has not opened its account (#2014): its a column is an auth.users id with no accounts row, and round-trips as it is.
      insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000d1', 'exported.unopened@example.org');
      insert into link_flags (a, signal) values ('00000000-0000-4000-8000-0000000000d1', 'door');
      insert into sign_in_networks (account, key) select id, 'exported-network' from accounts order by id limit 1;
      insert into register_attempts (key) values ('address:exported');
      -- A connection (1000), which the export carries, and an attempt, a claim and a parting, which it does not (NOT_CARRIED), held below.
      insert into connections (account, provider, subject, fingerprint) select id, 'discord', 'exported-subject', 'exported-fingerprint' from accounts order by id limit 1;
      insert into connection_attempts (state_key, hold_key, provider, purpose, expires_at) values ('exported-state', 'exported-hold', 'discord', 'sign-in', now() + interval '10 minutes');
      insert into connection_claims (claim_key, provider, subject, fingerprint, expires_at) values ('exported-claim', 'discord', 'exported-other', 'exported-other-fingerprint', now() + interval '1 hour');
      insert into connection_partings (fingerprint, provider, account) select 'exported-parted', 'discord', id from accounts order by id limit 1;
      -- Applications (0930): one waiting for a newcomer who never signed in, so it has no login and no account and only the table carries it, and one marked with the
      -- first account, whose character was refused.
      perform save_application('{"address": "exported.newcomer@example.org", "name": "Exported Newcomer", "class": "alpha", "conduct": 1, "invite": "exported-application", "pronouns": {"subject": "they", "object": "them", "determiner": "their", "possessive": "theirs", "reflexive": "themself", "plural": true}}');
      insert into applications (address, name, class, account, expires_at) select 'exported.marked@example.org', 'Exported Marked', 'no-such-class', id, now() + interval '7 days' from accounts order by id limit 1;
      -- The answer kept for a press (0570): no export carries it, held below.
      insert into requests (account, request, digest, answer) select id, gen_random_uuid(), 'exported', '{"kept": true}' from accounts order by id limit 1;
      -- An allowed address on the open door flag (0530), and its use by the second account, so both rows round-trip with the flag and accounts they name.
      insert into address_allowances (address, holder, flag) select 'exported+second@example.org', f.a, f.id from link_flags f where f.signal = 'door' order by f.id limit 1;
      insert into address_allowance_uses (allowance, account) select max(w.id), (select id from accounts order by id offset 1 limit 1) from address_allowances w;
      -- Owed lines (0445), insert-only and no client's: one the Boss's staff run voiced (a debt and its payment) and one still owed (a debt and its place in the queue), carried by the export as every table is.
      perform pay_owed_line(owe_line('exp-boss', 'moveMet', t, null, null, null, '{"maker": "exp-boss"}'), 'Carried across.');
      perform owe_line('exp-boss', 'moveMet', t, null, null, null, '{"maker": "exp-boss"}');
      -- The developer persona (0062): a staff character of its own kind, its avatar key, the updates thread The System's board never lists (updatesThread),
      -- and an update by it, written as post_update writes one.
      perform seed_instance(jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
        'developer', jsonb_build_object('name', 'Exported Gabe', 'title', 'Made this. Sorry.', 'avatar', 'gabe')));
      perform set_config('kayfabb.staff_writer', 'on', true);
      perform set_config('kayfabb.update_writer', 'on', true);
      insert into acts (character, kind, thread, payload)
      select c.id, 'update', (select (v.value #>> '{}')::uuid from settings v where v.key = 'updatesThread'),
             '{"title": "Exported update", "body": "Carried across.", "changes": [{"label": "Export", "text": "round-trips."}]}'
      from characters c where c.staff_kind = 'developer';
      perform set_config('kayfabb.staff_writer', '', true);
      perform set_config('kayfabb.update_writer', '', true);
      -- How players reach an admin (0081): the setting adminContact, written as set_admin_contact stores it, carried across with the rest of settings.
      insert into settings (key, value) values ('adminContact', '[{"label": "Exported mail", "href": "mailto:admin@export.invalid"}, {"label": "Exported chat", "href": "https://chat.export.invalid/admin"}]')
      on conflict (key) do update set value = excluded.value;
      -- The moves it can make and the demands it can set (0046, seeded as the engine lists them), a rename ended and one in force with
      -- its queue entry, so that the catalogs, the queue and the moves in force are carried across with the Acts that name them.
      insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do nothing;
      insert into demand_kinds (key) values ('postsOnBoard') on conflict (key) do nothing;
      -- A move kind whose words SQL fills with a derived token (0129), so the column is carried across.
      insert into move_kinds (key, structural, derived) values ('conferGroup', false, '{groupName}') on conflict (key) do update set derived = excluded.derived;
      -- The member groups (0128): a rung and a conferred group, carried across with the rest of the instance's catalogs.
      insert into group_kinds (key, name, color, source, rung, condition, at_least) values ('expPosts', 'Exported Posts', '#7a7a7a', 'ladder', 98, 'posts', 1) on conflict (key) do nothing;
      insert into group_kinds (key, name, color, stripe, source, tone) values ('expTrial', 'Exported Trial', '#d2691e', true, 'conferred', 'punishment') on conflict (key) do nothing;
      moved := (write_staff_act('exp-boss', 'move', t, null, jsonb_build_object('kind', 'renameBoard', 'body', 'The System has spoken.', 'expires_at', now() + interval '2 days',
        'params', jsonb_build_object('board', gen, 'name', 'Exported Old Palace', 'premise', 'p', 'description', 'd'))) ->> 'id')::uuid;
      ended := (end_move(moved, 'expired', 'tick') ->> 'act')::uuid;
      kept := (write_staff_act('exp-boss', 'move', t, null, jsonb_build_object('kind', 'renameBoard', 'body', 'The System has spoken.', 'expires_at', now() + interval '2 days',
        'params', jsonb_build_object('board', gen, 'name', 'Exported Palace', 'premise', 'p', 'description', 'd'),
        'demand', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', gen, 'count', 2)))) ->> 'id')::uuid;
      -- A thread moved to another board (0320, 0326): the move Act writes its thread_departures row, the thread's stored board follows it, and its origin_board stays where it started,
      -- so a thread's place, its departure and its origin are real rows to carry across.
      insert into boards (slug, name) values ('exp-elsewhere', 'Exported Elsewhere');
      perform write_staff_act('exp-boss', 'move', t, null, jsonb_build_object('kind', 'moveThread', 'body', 'Moved.',
        'params', jsonb_build_object('thread', t, 'board', (select id from boards where slug = 'exp-elsewhere'))));
      perform rebuild_thread_places(array[t]);
      if not exists (select 1 from thread_departures where thread = t) or not exists (select 1 from threads where id = t and board <> origin_board) then raise exception 'the fixture did not land a moveThread'; end if;
      -- Its cause (0106): the Act that drew a move, carried across with the row.
      -- A part of a bundle (0329): its bundle, name and role are columns of the row, carried across with it.
      insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, landed_act, cause_act, bundle, bundle_name, role)
      select max(m.id), 'exp-boss', 'renameBoard', '{"board": "x", "name": "Exported Palace"}', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', gen, 'count', 2)), 'Because the toast was cold.',
             now() - interval '1 day', now() + interval '2 days', true, kept, p, gen_random_uuid(), 'The Exported Bundle', 'palace' from meetings m;
      -- The part builds on another queued move (depends_on, an array, set only by the guard, so it is written here with the guard's triggers off for the one update).
      perform set_config('session_replication_role', 'replica', true);
      update queued_moves set depends_on = array[queued_moves.id] where landed_act = kept;
      perform set_config('session_replication_role', 'origin', true);
      -- A move that built on another (0329): written when the dependent lands, insert-only, carried across with the Acts it names.
      insert into move_dependencies (act, on_act) values (kept, moved);
      -- An apology to the move in force (0129), carried across with the Acts it names.
      insert into apologies (move_act, apology_act, character, state) values (kept, p, b, 'pending');
      -- A Mod's order from that meeting (0103), and a visit by the Mod on the post with its open row (0105), one failed attempt to draw a visit and one to file it, so the
      -- tables the Mod Bots add are carried across with the Acts that name them. The order hands out nothing: an
      -- allowance left unspent here would be returned to the Boss's bank by e2e/0011's meeting, which counts the bank.
      insert into staff_orders (meeting, staff, boards, order_line, allowance) select max(id), 'exp-bot', '{}', 'Watch the boards.', 0 from meetings;
      perform write_staff_act('exp-bot', 'visit', t, p, jsonb_build_object('charges', jsonb_build_array(jsonb_build_object('rule_number', 1, 'board', gen, 'band', 'minor', 'cause', 'rule', 'about_act', p::text)),
        'ends_at', now() + interval '3 hours', 'challenge', jsonb_build_object('kind', 'distraction'), 'line', 'Looking.'));
      -- The visit to the Hall Pass's post, started as the Mod Bots start one (start_visit, 0107): its start springs the back, and the visit ends.
      perform start_visit(pass_post, 'exp-bot', jsonb_build_object('rule_number', 1, 'board', (select board from threads where id = t), 'band', 'minor', 'cause', 'patrol',
        'about_act', pass_post, 'predicate', 'noAllCaps', 'rule', 'Rule 1: no all-caps posts'));
      -- The Mod Bots' settings (so the filing run's job exists, 0106) and one judged call's record.
      insert into settings (key, value) values ('modBots', '{"allowanceMost": 3, "ruleDaysMost": 7, "visitHours": {"least": 2, "most": 12}, "patrolsPerDay": 6, "patrolSample": 5, "patrolPool": 20, "reportPrice": 25, "reportsPerDay": 3, "judgmentsPerDay": 60, "filingLinesPerDay": 60, "appealPrice": 50, "tailHours": 24, "cap": {"punishments": 3, "days": 7}, "filingCron": "*/5 * * * *", "filingGraceMinutes": 10, "quizQuestionsPerDay": 60, "quizWriteMinutes": 15, "concessionsPerDay": 60, "concessionWriteMinutes": 15}')
        on conflict (key) do update set value = excluded.value;
      -- A patrol the Mod made (0110): its meeting, the posts it was shown, a finding dropped at the cap and what came of it, and the record of its call (keyed by the patrol,
      -- which has no Act), carried across with the rows that name them.
      insert into patrols (meeting, n, staff, at, ran_at, sampled, dropped, outcome)
      select max(id), 1, 'exp-bot', now() - interval '1 hour', now() - interval '59 minutes', array[p], jsonb_build_array(jsonb_build_object('post', p, 'why', 'cap', 'staff', 'exp-bot')), '{"findings": 1, "visits": 0, "capped": 1}' from meetings;
      perform record_patrol_call((select max(id) from patrols), 'exp-bot', '{"findings": 1, "trims": [], "dropped": [], "calls": 1}');
      perform record_staff_call(p, 'filing', 'exp-bot', '{"trims": [{"path": "move.expires_in_hours", "predicate": "atMost(168)", "before": 900, "after": 168}], "dropped": [], "calls": 1}');
      -- Two reports of Ann's post by Bob's mask (0107): one answered by the Mod, one refunded, so a report, its verdict, the price paid and returned, and the refund's own
      -- table are carried across with the Acts that name them.
      perform set_config('kayfabb.report_writer', 'on', true);
      insert into acts (character, kind, thread, target_act_id, payload) select b, 'report', t, p, jsonb_build_object('reason', 'Carried across ' || n) from generate_series(1, 2) n;
      perform set_config('kayfabb.report_writer', '', true);
      perform write_staff_act('exp-bot', 'report_verdict', t, r.id, jsonb_build_object('report_act', r.id::text, 'verdict', 'dismissed', 'line', 'Dismissed, and carried across.'))
        from acts r where r.kind = 'report' and r.payload ->> 'reason' = 'Carried across 1';
      insert into wallet_events (account, kind, change, balance_after, ref) select bob, 'report', -25, 0, id from acts where kind = 'report' and payload ->> 'reason' like 'Carried across %';
      insert into report_refunds (report_act, amount) select id, 25 from acts where kind = 'report' and payload ->> 'reason' = 'Carried across 2';
      insert into wallet_events (account, kind, change, balance_after, ref) select bob, 'refund', 25, 25, id from acts where kind = 'report' and payload ->> 'reason' = 'Carried across 2';
      insert into visit_draw_failures (post_act, rule_number, error) values (p, 1, 'planted: carried across');
      insert into visit_file_failures (visit_act, error) select id, 'planted: carried across' from acts where kind = 'visit' and target_act_id = p;
      -- Bob's mask tried that visit and failed, and the tail it left, the visit the tail drew, and a quiz persona's question with its answer (0108): carried across with the
      -- Acts that name them.
      perform set_config('kayfabb.intercept_writer', 'on', true);
      insert into acts (character, kind, thread, target_act_id, payload) select b, 'intercept', t, p, jsonb_build_object('visit_act', v.id, 'kind', 'distraction', 'succeeded', false)
        from acts v where v.kind = 'visit' and v.target_act_id = p;
      perform set_config('kayfabb.intercept_writer', '', true);
      insert into tails (character, staff, intercept_act, until) select b, 'exp-bot', i.id, now() + interval '1 day' from acts i where i.kind = 'intercept' and i.character = b;
      insert into tail_visits (tail, visit_act) select k.id, v.id from tails k, acts v where k.character = b and v.kind = 'visit' and v.target_act_id = p;
      insert into staff_quiz_questions (staff, idx, question, choices, answer) values ('exp-bot', 0, 'Which carries across?', '["The quiz", "Nothing"]', 'The quiz');
      insert into visit_quizzes (visit_act, source, question, choices, answer) select v.id, 'model', 'Which carries across?', '["The quiz", "Nothing"]', 'The quiz' from acts v where v.kind = 'visit' and v.target_act_id = p;
      -- A visit's written concession and the concession post it made (0449): carried across with the Acts they name.
      insert into visit_concessions (visit_act, source, body) select v.id, 'model', 'Carried across, {who}.' from acts v where v.kind = 'visit' and v.target_act_id = p;
      insert into visit_concession_posts (visit_act, source, post_act) select v.id, 'model', (write_staff_act('exp-bot', 'post', t, p, jsonb_build_object('body', 'Carried across, Exported B.')) ->> 'id')::uuid
        from acts v where v.kind = 'visit' and v.target_act_id = p;
      -- A talk-down's owed concession and the outcome post that settled it (0451), on the visit the Hall Pass's post drew, which ended: carried across with the Acts they name.
      insert into concessions_owed (visit_act, end_act, interceptor, how) select v.id, e.id, b, 'paid' from acts v join acts e on e.kind = 'visit_end' and e.target_act_id = v.id where v.kind = 'visit' and v.target_act_id = pass_post;
      insert into outcome_posts (about_act, kind, visit_act, source, post_act) select e.id, 'intercepted', v.id, 'model', (write_staff_act('exp-bot', 'post', t, pass_post, jsonb_build_object('body', 'Carried across, Exported B.')) ->> 'id')::uuid
        from acts v join acts e on e.kind = 'visit_end' and e.target_act_id = v.id where v.kind = 'visit' and v.target_act_id = pass_post;
      -- A talk-down still owed (the open set holds it, 0451): a second visit, to a post of its own, ends talked down and nothing has paid its concession. The 3-hour visit above stays open.
      declare owed_post uuid := tests.post(b, t, 'A post a Mod was talked down from.'); owed_visit uuid;
      begin
        owed_visit := (write_staff_act('exp-bot', 'visit', t, owed_post, jsonb_build_object('charges', jsonb_build_array(jsonb_build_object('rule_number', 1, 'board', gen, 'band', 'minor', 'cause', 'rule', 'about_act', owed_post::text)),
          'ends_at', now() + interval '3 hours', 'challenge', jsonb_build_object('kind', 'distraction'), 'line', 'Looking again.')) ->> 'id')::uuid;
        perform end_visit(owed_visit, 'intercepted');
        insert into concessions_owed (visit_act, end_act, interceptor, how) select owed_visit, e.id, b, 'paid' from acts e where e.kind = 'visit_end' and e.target_act_id = owed_visit;
      end;
      -- An infraction against Ann's mask for her post, her appeal of it, the Mod's ruling, the price paid and returned, and the refund's own table (0109): carried across with the
      -- Acts that name them. (The bar's setting is planted where a database made from the migrations alone has none.)
      insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 7}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}') on conflict (key) do nothing;
      perform infract(a, 'minor', p, 'exp-bot');
      perform set_config('kayfabb.appeal_writer', 'on', true);
      insert into acts (character, kind, thread, target_act_id, payload) select a, 'appeal', t, i.id, '{"plea": "Carried across, and pleading."}' from acts i where i.kind = 'infraction' and i.payload ->> 'character' = a::text;
      perform set_config('kayfabb.appeal_writer', '', true);
      perform write_staff_act('exp-bot', 'appeal_ruling', t, x.id, jsonb_build_object('appeal_act', x.id::text, 'verdict', 'overturned', 'points_delta', -2, 'line', 'Overturned, and carried across.'))
        from acts x where x.kind = 'appeal' and x.character = a;
      insert into wallet_events (account, kind, change, balance_after, ref) select ann, 'appeal', -50, 0, id from acts where kind = 'appeal' and character = a;
      insert into appeal_refunds (appeal_act, amount, why) select id, 50, 'overturned' from acts where kind = 'appeal' and character = a;
      insert into wallet_events (account, kind, change, balance_after, ref) select ann, 'refund', 50, 50, id from acts where kind = 'appeal' and character = a;
      -- The discipline cards (0361): Bob's relief on Ann's mask takes points off a second infraction of hers, and Ann's Unban on Bob's mask lifts the ban a full bar laid on it, so a warn_reliefs row and a
      -- ban_lifts row, each naming its play and the Act it acted on, are carried across with the Acts that name them (and the imported forum's bar and ban read the same).
      declare relief_post uuid := tests.post(b, t, 'A post to be filed once.'); relief_post2 uuid := tests.post(b, t, 'A post to be filed twice.');
      begin
        insert into card_kinds (key, name, alignment, rarity, play, reaches, discipline) values
          ('exprelief', 'Exported Relief', 'sweet', 'uncommon', 'cast', '{character}', '{"kind": "relief", "points": "all"}'),
          ('expunban', 'Exported Unban', 'sweet', 'legendary', 'cast', '{character}', '{"kind": "unban"}');
        insert into card_ledger (account, card, kind, price) values (bob, 'exprelief', 'bought', 0), (ann, 'expunban', 'bought', 0);
        perform infract(a, 'moderate', p, 'exp-bot');
        perform play_card(bob, 'exprelief', b, a, '{}', 0, '', 'character', p);
        perform infract(b, 'severe', relief_post, 'exp-bot');
        perform infract(b, 'moderate', relief_post2, 'exp-bot');
        perform play_card(ann, 'expunban', a, b, '{}', 0, '', 'character', relief_post);
      end;
      -- The bans those infractions laid owe their entries (infract writes the row, 0451): one entry refused, so an outcome post that holds an error is carried across with the ban it names, and the season's Banlist is a thread of
      -- the system board that the season names.
      insert into outcome_posts (about_act, kind, source, error) select x.ban_act, 'banned', 'stock', 'planted: carried across' from bans_owed x order by x.at limit 1;
      -- A ban whose entry is still owed (the open set holds it): one more ban, laid after the refused one, whose entry nothing has posted.
      perform infract(a, 'severe', tests.post(a, t, 'A post that fills the bar, its entry still owed.'), 'exp-bot');
      declare banlist uuid;
      begin
        insert into threads (board, title) values (system_board(), 'Season 1: Banlist') returning id into banlist;
        update seasons set banlist_thread = banlist where ends_at is null;
      end;
      -- The season's Pound thread (0540), which the season names as it does the Banlist.
      perform pound_thread((select id from seasons where ends_at is null));
      -- The open season revealed at its end, as the settlement of its last window would. Its end is after the cast's debuts (this cast debuted now, and the first season
      -- began in 2000), so that the season's results hold the cast, as they did on a database whose seasons an earlier file had carried to the present.
      perform reveal_season(greatest((select starts_at from seasons where ends_at is null) + span_interval(setting('seasonLength')), now() + interval '1 minute'));
      -- An earlier season's reveal thread, as the seasons before 0099 wrote them: the season points at its header and the thread is unlisted (0063).
      declare old_thread uuid; old_head uuid;
      begin
        insert into threads (board, title) values (system_board(), 'Season 0: The Reveal') returning id into old_thread;
        insert into acts (character, kind, thread, payload) values (null, 'reveal', old_thread, '{"season": 0, "body": "Every mask.", "characters": 0}') returning id into old_head;
        update seasons set reveal_act = old_head where number = (select max(number) - 1 from seasons);
      end;
      -- A drive and its gifts (0153): a drive card with a draw and a blank-message refusal, Bob's play of it on a post of Ann's (which opens the drive and draws a key), a gift from Bob
      -- that overflows Ann's full wallet, and a gift from Ann to her own mask, so donation Acts and the gift_out and gift_in events, an overflow among them, are carried across.
      declare dp uuid; dplay uuid;
      begin
        insert into settings (key, value) values ('economy', '{"exp.g1": 10, "exp.g2": 25, "exp.over": 25}') on conflict (key) do update set value = settings.value || excluded.value;
        insert into card_kinds (key, name, alignment, rarity, play, stack, draws, drive, needs_message)
        values ('expdrive', 'Exported Drive', 'sweet', 'uncommon', 'cast', 2, '{exp-a,exp-b}', '{"lasts": {"unit": "day", "count": 2}, "gifts": ["exp.g1", "exp.g2"], "overhead": "exp.over"}', 'Say what the drive is for.');
        insert into card_ledger (account, card, kind, price) values (bob, 'expdrive', 'bought', 0);
        dp := tests.post(a, t, 'A post that asks for gifts.');
        dplay := (play_card(bob, 'expdrive', b, dp, '{}', 0, 'Please give.') ->> 'id')::uuid;
        insert into wallets (account, balance) values (bob, 100), (ann, 595) on conflict (account) do update set balance = excluded.balance;
        perform donate(bob, b, dplay, 25);
        perform donate(ann, a, dplay, 10);
      end;
      -- A rewind's picture and an edit's copy (0510): a card with a saved state on a post of its own, an edit after it, and a rewind to the moment it is, so edit_states, rewind_pictures and rewind_layers each hold a row.
      declare rp uuid := tests.post(a, t, 'A post a rewind goes back on.'); rq uuid;
      begin
        insert into acts (character, kind, thread, target_act_id, payload) values (a, 'card', t, rp, '{"card": "sweetie", "config": {}}') returning id into rq;
        insert into effect_state (play, state, saved_by) values (rq, '{"strokes": []}', b);
        perform tests.act(a, 'edit', t, '{"body": "Edited before the rewind."}', rp);
        insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, rewind) values ('exprewind', 'Exported Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'rare');
        insert into acts (character, kind, thread, target_act_id, payload) values (b, 'card', t, rp, jsonb_build_object('card', 'exprewind', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', clock_timestamp()));
      end;
      -- Polls (0395): a post whose poll was replaced by a second, a ballot of Bob's mask, the same mask's changed ballot and the author's close; and a secret poll on another post with a ballot from each of Bob's and Ann's masks.
      -- Each Act is written at a time of its own (a transaction has one now(), and a ballot counts when it is created before the poll's end), as supabase/tests/0395-polls.sql writes them.
      declare poll_post uuid := tests.post(a, t, 'A post that carries a poll.', now() - interval '6 hours'); secret_post uuid := tests.post(a, t, 'A post that carries a secret poll.', now() - interval '6 hours');
              replaced uuid; closed uuid; secret uuid;
      begin
        replaced := tests.act(a, 'poll', t, '{"question": "Exported replaced poll?", "options": ["One", "Two"], "pick": 1, "secret": false, "closes_at": "2999-01-01T00:00:00Z"}', poll_post, now() - interval '5 hours');
        closed := tests.act(a, 'poll', t, '{"question": "Exported closed poll?", "options": ["One", "Two", "Three"], "pick": 2, "secret": false, "closes_at": "2999-01-01T00:00:00Z"}', poll_post, now() - interval '4 hours');
        perform tests.act(b, 'ballot', t, '{"picks": [0]}', closed, now() - interval '3 hours');
        perform tests.act(b, 'ballot', t, '{"picks": [1, 2]}', closed, now() - interval '2 hours');
        perform tests.act(a, 'poll_close', t, '{"by": "author"}', closed, now() - interval '1 hour');
        secret := tests.act(a, 'poll', t, '{"question": "Exported secret poll?", "options": ["One", "Two"], "pick": 1, "secret": true, "closes_at": "2999-01-01T00:00:00Z"}', secret_post, now() - interval '5 hours');
        perform tests.act(b, 'ballot', t, '{"picks": [0]}', secret, now() - interval '150 minutes');
        perform tests.act(a, 'ballot', t, '{"picks": [1]}', secret, now() - interval '2 hours');
      end;
      -- Card retirement (0404): an out-of-print card, a card renamed to another key and a card withdrawn for a refund, each left as the seed leaves it (card_leaves writes the
      -- holders' rows, the new key's, and the withdrawal's wallet event), and an out-of-print pack kind. Each is named by its key in e2e's assertions.
      insert into card_kinds (key, name, alignment, rarity, play, retired_at) values ('expretired', 'Exported Retired', 'sweet', 'common', 'cast', now());
      insert into card_kinds (key, name, alignment, rarity, play) values ('expold', 'Exported Old Name', 'sweet', 'common', 'cast'), ('expnew', 'Exported New Name', 'sweet', 'common', 'cast'), ('expgone', 'Exported Gone', 'sweet', 'common', 'cast');
      insert into card_ledger (account, card, kind, price) values (ann, 'expold', 'bought', 0), (bob, 'expgone', 'bought', 0);
      insert into pack_kinds (key, pulls, leaves, retired_at) values ('expretiredpack', '[{"weights": {"common": 1}}]', '{}', now());
      -- A doctored quote (Forged quotes, Task 7): Bob's mask quotes Ann's post p with words it never had, so the Act is written with its verdict (forged, the quoted post's id), no
      -- target (the verdict drops it), and its quote_sources row; the export carries all three and the import writes them as a replica.
      perform tests.become((select owner from characters where id = b));
      perform post(t, b, '[quote=' || p || ']Never said in this post.[/quote] Bob, doctored.', p);
      perform tests.unbecome();
      -- One more ban, laid last so that no play after it meets the ban: its entry is still owed, so the open set holds it (0451).
      perform infract(a, 'severe', tests.post(a, t, 'A post that fills the bar, its entry still owed.'), 'exp-bot');
      perform infract(a, 'severe', tests.post(a, t, 'A second post that fills the bar.'), 'exp-bot');
      -- A ban a duel card laid (0507): it names the play and holds the match, and no infraction.
      declare duel_post uuid := tests.post(a, t, 'A post a duel was played from.'); decided uuid; duel_ban uuid;
      begin
        decided := tests.act(b, 'card', t, jsonb_build_object('card', 'expduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', a, 'targetName', 'Exported A', 'ends', now() + interval '1 day'), duel_post);
        duel_ban := (play_ban(a, decided, 3, 250, 100) ->> 'ban')::uuid;
        -- The duel decided (0513): its two sides for a window now past, and the row the settlement writes, naming the ban. The settlement is one the fixture's own run wrote.
        insert into duel_sides (play, character, opens, closes) values (decided, b, now() - interval '3 days', now() - interval '2 days'), (decided, a, now() - interval '3 days', now() - interval '2 days');
        insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban, target_ban)
          select s.id, decided, b, a, 250, 100, null, duel_ban from settlements s order by s.ends_at desc limit 1;
      end;
      -- The Trading Post (0483, 0484): an open offer (a card given, a group asked for); a taken one (a card and a sealed pack given, a card and a pack taken, so a pack moves each way, and
      -- the escrow and the picks are written); and an expired one, which the sweep ends. post_offer and take_offer write the first two. An offer cannot be posted already past its end (its
      -- ends_at is posted_at plus offerHours), so the expired one is written as 0484's test writes it, and expire_trade_offers is what ends it.
      insert into card_ledger (account, card, kind, price) values (ann, 'splat', 'bought', 0), (bob, 'splat', 'bought', 0), (bob, 'sweetie', 'bought', 0);
      insert into packs (account, pack, price, contents, source) values (ann, 'exppack', 5, array['exppull', 'exppull'], 'bought') returning id into pk_ann;
      insert into packs (account, pack, price, contents, source) values (bob, 'exppack', 5, array['exppull', 'exppull'], 'bought') returning id into pk_bob;
      made := post_offer(ann, '[{"item": "card", "card": "splat", "n": 1}]', '[{"group": {"item": "card", "alignment": "sweet"}, "n": 1}]');
      open_offer := (made ->> 'offer')::uuid;
      made := post_offer(ann, format('[{"item": "card", "card": "splat", "n": 1}, {"item": "pack", "pack": "%s"}]', pk_ann)::jsonb,
        '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}, {"exact": {"item": "pack", "kind": "exppack"}, "n": 1}]');
      taken_offer := (made ->> 'offer')::uuid;
      perform take_offer(bob, taken_offer, format('[[{"item": "card", "card": "sweetie", "n": 1}], [{"item": "pack", "pack": "%s", "n": 1}]]', pk_bob)::jsonb);
      insert into trade_offers (account, posted_at, ends_at) values (bob, now() - interval '8 days', now() - interval '1 day') returning id into expired_offer;
      insert into trade_lines (offer, side, n, count, card) values (expired_offer, 'give', 1, 1, 'splat'), (expired_offer, 'want', 1, 1, 'sweetie');
      insert into card_ledger (account, card, kind, price, offer) values (bob, 'splat', 'escrowed', 0, expired_offer);
      insert into trade_open (offer, account, ends_at) select id, account, ends_at from trade_offers where id = expired_offer;
      perform expire_trade_offers();
    end $$;
    -- Each leaving is its own transaction, as the seed makes it: the deferred trigger card_ledger_gone_card refuses a copy of a card in the transaction that inserted it, so the
    -- copies above (bought before the card left) must commit first. The renamed card's new key and the withdrawal's refund are written by card_leaves.
    select card_leaves('expold', 'expnew', null);
    select card_leaves('expgone', null, 40);
    -- A table holding what the instance's own do not yet: a type whose name has a comma, an
    -- array, an astral character. Made here and in the fresh database alike.
    create table public.export_probe (id integer primary key, amount numeric(10,2), tags text[], said text);
    insert into public.export_probe values (1, 12.50, array['a,b', 'q"uote', null], 'astral 😀 and \\. alone');`);
  // A retired reaction kind (0489) with a reaction and a tally of it: written while the kind is offered, then retired, as a seed that marks it would leave it. The import is a replica's write, so the guard
  // that refuses a new one does not stand in its way, and the flag is a column the export carries.
  sql(`
    insert into reactions (act, reactor_account, reactor_character, kind, slot) select act, reactor_account, reactor_character, 'meh', 2 from reactions where kind = 'fire' limit 1;
    insert into reaction_tallies (act, kind, count) select act, 'meh', 1 from reactions where kind = 'meh' limit 1;
    update reaction_kinds set retired = true where key = 'meh';`);
  const retiredHeld = 'meh:true:1:1|fire:false';
  const retiredKinds = (url: string) => psqlOn(url, `select (select 'meh:' || k.retired || ':' || (select count(*) from reactions r where r.kind = k.key) || ':' || (select coalesce(sum(t.count), 0) from reaction_tallies t where t.kind = k.key) from reaction_kinds k where k.key = 'meh') || '|' ||
    (select 'fire:' || k.retired from reaction_kinds k where k.key = 'fire')`);
  assert.equal(retiredKinds(from), retiredHeld, 'the fixture holds a retired kind with a reaction and a tally of it, and an offered kind that is not retired');
  // Ownership over time (0514), on characters of its own, written last so that nothing above meets them: a mask moved from one account to another, one waiting in an open stay, one that waited and was taken back, and one taken back and given up again (a closed stay beside its open one).
  sql(`
    do $$
    declare
      from_a uuid := tests.account('exp-own-a'); to_b uuid := tests.account('exp-own-b'); t uuid := tests.thread('Exported owners');
      moved uuid := tests.character(from_a, 'Exported Moved'); shut uuid := tests.character(from_a, 'Exported Waiting'); back uuid := tests.character(from_a, 'Exported Taken Back');
      twice uuid := tests.character(from_a, 'Exported Twice Given');
      stay uuid; went uuid; came uuid; again uuid;
    begin
      perform move_mask(moved, to_b, tests.post(moved, t, 'Handed over.'), now());
      insert into pound_stays (character, owner, class_key, act) values (shut, from_a, 'alpha', tests.post(shut, t, 'Given up.'));
      -- The Acts a leave names are written before its stay: a waiting mask writes none (0540).
      went := tests.post(back, t, 'Given up for a while.'); came := tests.post(back, t, 'Taken back.');
      insert into pound_stays (character, owner, class_key, act) values (back, from_a, 'alpha', went) returning id into stay;
      insert into pound_leaves (stay, how, act) values (stay, 'reclaim', came);
      went := tests.post(twice, t, 'Given up once.'); came := tests.post(twice, t, 'Taken back once.'); again := tests.post(twice, t, 'Given up again.');
      insert into pound_stays (character, owner, class_key, act) values (twice, from_a, 'alpha', went) returning id into stay;
      insert into pound_leaves (stay, how, act) values (stay, 'reclaim', came);
      insert into pound_stays (character, owner, class_key, act) values (twice, from_a, 'alpha', again);
      -- Letters and their files (0545), on the waiting mask: a file ruled on, with a refunded letter and a reclaim dropped, and a second still open.
      declare in_stay uuid := (select s.id from pound_stays s where s.character = shut); ruled uuid; unruled uuid; letter uuid;
      begin
        insert into adoption_files (stay, closes_at) values (in_stay, now() - interval '1 day') returning id into ruled;
        insert into adoption_letters (file, account, class_key, body, price) values (ruled, to_b, 'beta', 'Exported letter.', 50) returning id into letter;
        insert into pound_reclaims (file, stay) values (ruled, in_stay);
        insert into pound_reclaim_ends (file, stay, how, why) values (ruled, in_stay, 'dropped', 'full');
        insert into adoption_rulings (file, verdict) values (ruled, 'failed');
        insert into letter_refunds (letter, why) values (letter, 'failed');
        insert into adoption_files (stay, closes_at) values (in_stay, now() + interval '1 day') returning id into unruled;
        insert into adoption_files_open (file) values (unruled);
        insert into adoption_letters (file, account, class_key, body, price) values (unruled, to_b, 'beta', 'Exported letter, waiting.', 50);
      end;
    end $$;`);
  /** What the reads answer about those masks: who held each before the move and after it, every span of both accounts, and which wait. */
  const ownership = (url: string) => psqlOn(url, `with m as (select id, name from characters where name in ('Exported Moved', 'Exported Waiting', 'Exported Taken Back', 'Exported Twice Given')),
    who as (select a.id, split_part(u.email, '@', 1) as label from accounts a join auth.users u on u.id = a.id where u.email like 'exp-own-%')
    select (select string_agg(m.name || ' ' || who.label || ' ' || held_by(m.id, who.id, '2000-01-01') || ' ' || held_by(m.id, who.id, 'infinity'), ', ' order by m.name, who.label) from m cross join who)
      || ' | ' || (select string_agg(who.label || ' ' || m.name || ' ' || (s.from_at = '-infinity') || ' ' || (s.until = 'infinity') || ' ' || greatest(s.from_at, '1900-01-01') || ' ' || least(s.until, '2999-01-01'), ', ' order by who.label, m.name, s.from_at) from who cross join lateral stretches_of(who.id) s join m on m.id = s.character)
      || ' | ' || (select string_agg(m.name || ' ' || waiting(m.id), ', ' order by m.name) from m)`);
  const owned = ownership(from);
  assert.match(owned, /Exported Moved exp-own-a true false, Exported Moved exp-own-b false true/, 'the fixture holds a moved mask');
  assert.match(owned, /Exported Taken Back false, Exported Twice Given true, Exported Waiting true$/, 'and an open stay beside a closed one');
  const before = contents(from);
  // The staff roster's tables hold a row in the fixture, so the comparison below carries each (an empty table would round-trip as well, and prove nothing).
  for (const t of HELD) {
    const rows = before.get(`public.${t}`);
    assert.ok(rows !== undefined && rows !== '[]', `${t} holds a row in the fixture (got ${rows === undefined ? 'no such table' : rows})`);
  }
  // The net crowd floor paid on a vote (0415) is in the fixture's paid_votes, so the comparison below carries it across.
  assert.match(before.get('public.paid_votes')!, /"floored": \{"calmPositive": 2\}/, 'a paid vote holds the floor paid on it in the fixture');
  // A settlement holds both multipliers (0705), so the comparison below carries the two columns across.
  assert.match(before.get('public.settlements')!, /"multiplier": 1\.5,[^}]*"next_multiplier": 2\.35|"next_multiplier": 2\.35,[^}]*"multiplier": 1\.5/, 'a settlement holds both multipliers in the fixture');
  // The payout cards' own rows, each asserted by what it holds (the table lists above are satisfied by any row): the ledger row naming the skim card, a scored-as row for the scored-as play,
  // that play's `starts`, and the rode spring's quadrant.
  const payouts = (url: string) => psqlOn(url, `select
    (select count(*) from ledger where params ? 'card' and params ->> 'card' = 'expskim') || '|' ||
    (select count(*) from scored_as s join acts k on k.id = s.play where k.payload ->> 'card' = 'expscore' and s.class_key = 'heel') || '|' ||
    (select count(*) from acts where kind = 'card' and payload ->> 'card' = 'expscore' and payload ->> 'starts' is not null) || '|' ||
    (select count(*) from acts where kind = 'spring' and payload ->> 'did' = 'rode' and payload ->> 'quadrant' = 'excitedPositive')`);
  // A surface's row is derived from its Acts: rebuilt from them, it is the stored row (the first number is the fixture's own wall, the second the surfaces in the database that differ, the races' committed ones included).
  const surfaceRows = (url: string) => psqlOn(url, `select count(*) filter (where k.payload ->> 'card' = 'expwall') || '|' || count(*) filter (where r.covered is distinct from s.covered or r.washes is distinct from s.washes or r.live is distinct from s.live
      or exists (select draw, coats, painted from rebuild_surface_coats(s.play) except select draw, coats, painted from surface_coats c where c.play = s.play)
      or exists (select draw, coats, painted from surface_coats c where c.play = s.play except select draw, coats, painted from rebuild_surface_coats(s.play)))
    from surfaces s join acts k on k.id = s.play cross join lateral rebuild_surface(s.play) r`);
  assert.equal(surfaceRows(from), '1|0', 'the fixture holds a surface, and rebuilding it from its Acts gives the stored row');
  // The log's narrow rows (surface_marks, surface_cuts) are what the Acts say too: recomputed from every surface's Acts they are the stored rows, in both directions (the first number counts the rows the fixture's wall holds; the second the differences).
  const narrowRows = (url: string) => psqlOn(url, `select
    (select count(*) from surface_marks m join surfaces s on s.play = m.play join acts k on k.id = s.play and k.payload ->> 'card' = 'expwall') || '|' ||
    (select count(*) from surface_cuts c join surfaces s on s.play = c.play join acts k on k.id = s.play and k.payload ->> 'card' = 'expwall') || '|' ||
    (select count(*) from (select * from surface_marks except select m.* from surfaces s cross join lateral surface_marks_of(s.play) m) x) || '|' ||
    (select count(*) from (select m.* from surfaces s cross join lateral surface_marks_of(s.play) m except select * from surface_marks) x) || '|' ||
    (select count(*) from (select * from surface_cuts except select c.* from surfaces s cross join lateral surface_cuts_of(s.play) c) x) || '|' ||
    (select count(*) from (select c.* from surfaces s cross join lateral surface_cuts_of(s.play) c except select * from surface_cuts) x)`);
  assert.equal(narrowRows(from), '2|1|0|0|0|0', 'the fixture\'s wall holds a mark for its draw and its wash and a cut for the one draw the wash took from, and the rows equal those the Acts give');
  // Part 3's rows (0357, 0359), each asserted by what it holds, not by being there: a veil of each kind live and ended (the fixture's own posts, which the clone's template holds), a card kind with each flag, the stand-in, and a post-local reaction with a reaction and a tally of its kind.
  const part3 = (url: string) => psqlOn(url, `select
    (select string_agg(v.veil || ':' || (v.ends_at > now())::text, ',' order by v.veil, v.ends_at > now()) from post_veils v join acts a on a.id = v.post and (a.payload ->> 'body' like 'Veiled, %' or a.payload ->> 'body' like 'Blind, %')) || '|' ||
    (select string_agg(key || ':' || coalesce(veil, '-') || ':' || adds_reaction::text, ',' order by key) from card_kinds where key in ('expveil', 'expblind', 'expreact')) || '|' ||
    (select count(*) from characters where staff_kind = 'anonymous' and staff = 'anonymous' and owner is null and stand_in() = id) || '|' ||
    (select string_agg(k.key || ':' || k.emoji || ':' || k.quadrant || ':' || (select count(*) from reactions r where r.act = k.post and r.kind = k.key) || ':' || (select coalesce(sum(t.count), 0) from reaction_tallies t where t.act = k.post and t.kind = k.key), ',') from post_reaction_kinds k join acts a on a.id = k.post and a.payload ->> 'body' like 'Overreacted to, %')`);
  const part3Held = 'author:false,author:true,totals:false,totals:true|expblind:totals:false,expreact:-:true,expveil:author:false|1|x-1f480:💀:excitedNegative:1:1';
  assert.equal(part3(from), part3Held, 'the fixture holds a live and an ended veil of each kind, a card kind with each flag, the stand-in, and a post-local reaction with a reaction and a tally of its kind');
  assert.equal(payouts(from), '1|1|1|1', 'the fixture holds the skim ledger row, the scored-as row, the play\'s starts and the rode spring\'s quadrant');
  // Card retirement (0404), each row named by its key: an out-of-print card (retired_at), a card renamed to another key (gone_at and became, with the holder's renamedOut row and the new key's renamedIn),
  // a card withdrawn for a refund (gone_at and refund, with the holder's withdrawn row and the withdrawal's wallet event), and an out-of-print pack kind (pack_kinds.retired_at).
  const retirement = (url: string) => psqlOn(url, `select
    (select string_agg(key || ':' || (retired_at is not null)::text || ':' || (gone_at is not null)::text || ':' || coalesce(became, '-') || ':' || coalesce(refund::text, '-'), ',' order by key) from card_kinds where key in ('expretired', 'expold', 'expnew', 'expgone')) || '|' ||
    (select string_agg(key || ':' || (retired_at is not null)::text, ',' order by key) from pack_kinds where key in ('exppack', 'expretiredpack')) || '|' ||
    (select string_agg(card || ':' || kind || ':' || price::text, ',' order by card, kind) from card_ledger where card in ('expold', 'expnew', 'expgone')) || '|' ||
    (select string_agg(w.kind || ':' || w.change::text || ':' || w.overflow::text, ',' order by w.kind) from wallet_events w join auth.users u on u.id = w.account and u.email = 'exp-bob@test.invalid' where w.kind = 'withdrawal')`);
  const retirementHeld = 'expgone:false:true:-:40,expnew:false:false:-:-,expold:false:true:expnew:-,expretired:true:false:-:-|exppack:false,expretiredpack:true|expgone:bought:0,expgone:withdrawn:40,expnew:renamedIn:0,expold:bought:0,expold:renamedOut:0|withdrawal:40:0';
  assert.equal(retirement(from), retirementHeld, 'the fixture holds an out-of-print card, a renamed pair with its ledger rows, a withdrawn card with its refund and withdrawal, and an out-of-print pack kind');
  // The cast's own set, its spring and the card it caught, by their ids, so the round trip is shown to carry a trap's rows
  // whatever else this database holds (#136 F1).
  const trapIds = sql(`select f.play || '|' || s.id || '|' || k.id from face_down f join auth.users u on u.id = f.account and u.email = 'exp-ann@test.invalid'
    join acts s on s.kind = 'spring' and s.payload ->> 'set' = f.play::text join acts k on k.kind = 'card' and k.payload ->> 'caught' = f.play::text`);
  const [setPlay, springAct, caughtAct] = trapIds.split('|');
  assert.ok(setPlay && springAct && caughtAct, `the cast holds a set, its spring and the card it caught: "${trapIds}"`);
  // The Move set with its phrase, the Hall Pass a visit ended and its spring, and the caught card's ledger row, each read as the seed made it (0142).
  const moveSet = sql(`select play from face_down where card = 'expauto'`);
  const passSet = sql(`select play from face_down where card = 'exppass'`);
  assert.ok(moveSet && passSet, 'the Move and the Hall Pass are set face down');
  assert.equal(sql(`select phrase || '|' || coalesce(catches, '-') from face_down where play = '${moveSet}'`), 'carried across|-', 'a Move holds its phrase and no catch');
  assert.equal(sql(`select catches || '|' || coalesce(phrase, '-') from face_down where play = '${setPlay}'`), 'blot|-', 'a Trap Card holds its catch and no phrase');
  assert.equal(sql(`select count(*) from card_ledger l join auth.users u on u.id = l.account and u.email = 'exp-ann@test.invalid' where l.kind = 'caught' and l.card = 'blot'`), '1', 'the caught card is in the setter\'s ledger');
  assert.equal(sql(`select payload ->> 'did' from acts where kind = 'spring' and payload ->> 'set' = '${passSet}'`), 'ended', 'the Hall Pass spring says the visit ended');
  assert.equal(sql(`select payload ->> 'did' from acts where kind = 'spring' and payload ->> 'set' = '${moveSet}'`), 'landed', 'the quote springs the Move');
  assert.equal(sql(`select count(*) from acts where kind = 'card' and payload ->> 'card' = 'expauto' and payload ->> 'spring' is not null`), '1', 'the Move lands as a card Act marked as its spring');
  // The conditioned backs (0144, Tasks 4 and 5): an Anyone-but Move with a passage, set on a post of its own, and an Only-these Move whose quote springs it, with the spring's when and for.
  const condSet = sql(`select play from face_down where card = 'expcond'`);
  const quoteSet = sql(`select play from face_down where card = 'expquote'`);
  const quoteSpring = sql(`select id from acts where kind = 'spring' and payload ->> 'set' = '${quoteSet}'`);
  assert.ok(condSet && quoteSet && quoteSpring, 'the Anyone-but Move is set, and a quote springs the Only-these Move');
  assert.equal(sql(`select passage || '|' || who_except::text || '|' || cardinality(who)::text || '|' || coalesce(catches, '-') from face_down where play = '${condSet}'`), 'conditioned words|true|1|-', 'an Anyone-but Move holds its passage and its list, and no catch');
  assert.equal(sql(`select (payload -> 'when')::text || '|' || (payload ->> 'for' = (select id from characters where name = 'Exported B')::text) from acts where id = '${quoteSpring}'`), '{"passage": "passage quoted"}|true', 'the spring names the passage it matched and the quoter');
  // The take-back (0148): the Reversal is returned to its setter's ledger, and its take-back Act names the back; the timed back is a face_down row whose time passed.
  assert.equal(sql(`select count(*) from card_ledger l join auth.users u on u.id = l.account and u.email = 'exp-ann@test.invalid' where l.kind = 'returned' and l.card = 'expmatch'`), '1', 'the taken-back Reversal is returned to the setter\'s ledger');
  assert.equal(sql(`select count(*) from acts where kind = 'take_back' and payload ->> 'set' in (select f.play::text from face_down f where f.card = 'expmatch')`), '1', 'the take-back Act names the back it takes back');
  assert.equal(sql(`select ends_at <= now() from face_down where card = 'exptime'`), 't', 'a back whose time passed is held as ended');
  // The post earn (Task 6): a cast on a post for three days carries its ends in its payload, and the round trip below carries that value as it is.
  const postEnds = (url: string) => psqlOn(url, `select coalesce(string_agg(payload ->> 'ends', ',' order by payload ->> 'ends'), '-') from acts where kind = 'card' and payload ->> 'card' = 'exppost'`);
  // A doctored quote (Forged quotes, Task 7): its Act's `forged` is the list of the post it forges, and its quote_sources rows (one per Act, not per version) are read by its Act's id.
  const doctoredRow = (url: string) => psqlOn(url, `select (a.payload -> 'forged')::text || '|' || (select count(*) from quote_sources s where s.act = a.id) || '|' || coalesce((select string_agg(s.source || '#' || s.digest, ',' order by s.digest) from quote_sources s where s.act = a.id), '-')
    from acts a where a.payload ->> 'body' like '%Bob, doctored.'`);
  assert.equal(psqlOn(from, `select (a.payload -> 'forged') = jsonb_build_array(substring(a.payload ->> 'body' from '[[]quote=([0-9a-f-]{36})[]]')::uuid) from acts a where a.payload ->> 'body' like '%Bob, doctored.'`), 't', 'the doctored quote\'s verdict forges the post it quotes');
  assert.equal(psqlOn(from, `select a.target_act_id is null from acts a where a.payload ->> 'body' like '%Bob, doctored.'`), 't', 'a doctored quote quotes no post: its target is null');
  assert.match(doctoredRow(from), /^\["[0-9a-f-]{36}"\]\|1\|.+#[0-9a-f]{32}$/, 'the doctored quote holds its verdict and one quote_sources row');
  assert.match(postEnds(from), /^\d{4}-\d{2}-\d{2}T[\d:.]+[+-]\d{2}:\d{2}$/, 'the post earn\'s play holds the ends its three days give');
  assert.equal(sql(`select (payload ->> 'ends')::timestamptz - created_at from acts where kind = 'card' and payload ->> 'card' = 'exppost'`), '3 days', 'the post earn ends three days after it was played');
  // The drive and its gifts (0153): the play opened a drive with a drawn key, both gifts are `donation` Acts, and each wallet event names its gift; Ann's full wallet cut off part of what arrived.
  const gifts = `select d.id from acts d join acts o on o.id = d.target_act_id and o.payload ->> 'card' = 'expdrive' where d.kind = 'donation'`;
  assert.match(sql(`select payload ->> 'drawn' from acts where kind = 'card' and payload ->> 'card' = 'expdrive'`), /^exp-[ab]$/, 'the drive\'s play drew a key');
  assert.equal(sql(`select count(*) from (${gifts}) g`), '2', 'two gifts are two donation Acts');
  assert.equal(sql(`select count(*) from wallet_events where kind = 'gift_out' and ref in (${gifts})`), '2', 'each gift left a wallet');
  assert.equal(sql(`select count(*) from wallet_events where kind = 'gift_in' and ref in (${gifts})`), '2', 'each gift arrived in a wallet');
  assert.equal(sql(`select max(overflow) from wallet_events where kind = 'gift_in' and ref in (${gifts})`), '13', 'a full wallet cut off part of a gift');
  assert.equal(sql(`select draws::text || '|' || (drive ->> 'overhead') || '|' || needs_message from card_kinds where key = 'expdrive'`), '{exp-a,exp-b}|exp.over|Say what the drive is for.', 'the drive card keeps its columns');
  // Every table of ours holds a row to carry across, read from the database rather than listed
  // here, so a table a later change adds is seeded or the round trip goes red ("Two lists that
  // must agree are one list"); the migrations' own data is held to a fresh database below.
  // live_list_queue (0455) is a queue a transaction drains before it commits, so a committed database never holds a row of it: the export carries the table, empty, and the import makes it again.
  const DRAINED_AT_COMMIT = ['public.live_list_queue'];
  const empty = [...before].filter(([t, rows]) => rows === '[]' && !MIGRATION_DATA.includes(t) && !DRAINED_AT_COMMIT.includes(t)).map(([t]) => t);
  assert.deepEqual(empty, [], 'each table should hold something to carry across');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-export-'));
  // The fresh instance: a clone of the runner's snapshot of the shim and every migration, nothing seeded.
  const home = migratedDatabase('imported');
  const fresh = new URL(home.url);
  // The old project's Storage holds the avatars' files, both of each pair that moves; the new project's starts empty.
  const oldStore = await fakeStorage();
  const newStore = await fakeStorage();
  const avatar = { 'avatars/exp-sq.webp': Buffer.from('RIFF-sq'), 'avatars/exp-pt.webp': Buffer.from('RIFF-pt'),
    'avatars/exp-mv-sq.moves.webp': Buffer.from('RIFF-mv-sq'), 'avatars/exp-mv-sq.moving.webp': Buffer.from('RIFF-mv-sq-moving'),
    'avatars/exp-mv-pt.moves.webp': Buffer.from('RIFF-mv-pt'), 'avatars/exp-mv-pt.moving.webp': Buffer.from('RIFF-mv-pt-moving') };
  // And the trophy art an admin stored, in the bucket of its own: the files a row of any bucket names are the export's.
  const files = { ...avatar, 'trophies/exp-trophy.webp': Buffer.from('RIFF-trophy') };
  for (const [k, v] of Object.entries(files)) oldStore.objects.set(k, v);
  try {
    // Each tool names the database it touches and refuses one a URL does not name.
    const unnamed = new URL(from);
    unnamed.pathname = '';
    const nowhere = await run('export-instance.mjs', ['--from', unnamed.toString(), '--to', path.join(dir, 'nowhere')]);
    assert.notEqual(nowhere.status, 0);
    assert.match(nowhere.stderr, /names no database/);
    const steered = await run('export-instance.mjs', ['--from', `${from}?host=elsewhere`, '--to', path.join(dir, 'nowhere')]);
    assert.notEqual(steered.status, 0);
    assert.match(steered.stderr, /host/);
    // A password never reaches the terminal, even one libpq would quote back, nor psql's command line.
    const secret = new URL(from);
    secret.password = 'sEcReT%zz';
    const leaked = await run('export-instance.mjs', ['--from', secret.toString(), '--to', path.join(dir, 'nowhere')]);
    assert.notEqual(leaked.status, 0);
    assert.doesNotMatch(leaked.stdout + leaked.stderr, /sEcReT/);
    const wrong = new URL(from);
    wrong.password = 'sEcReTwrong';
    wrong.username = 'nobody_here';
    const refusedLogin = await run('export-instance.mjs', ['--from', wrong.toString(), '--to', path.join(dir, 'nowhere')]);
    assert.notEqual(refusedLogin.status, 0);
    assert.doesNotMatch(refusedLogin.stdout + refusedLogin.stderr, /sEcReT/);
    assert.match((await run('export-instance.mjs', ['--from', from, '--to', path.join(dir, 'back\\slash')])).stderr, /backslash/);
    fs.rmSync(path.join(dir, 'nowhere'), { recursive: true, force: true });

    // An instance holding files is not exported without them.
    const without = await run('export-instance.mjs', ['--from', from, '--to', path.join(dir, 'without')]);
    assert.notEqual(without.status, 0);
    assert.match(without.stderr, /holds files: give --storage/);
    assert.equal(fs.existsSync(path.join(dir, 'without')), false, 'refused before anything was written');
    // A Storage URL with credentials in it, or one in clear to another machine, is refused.
    assert.match((await run('export-instance.mjs', ['--from', from, '--to', path.join(dir, 'without'), '--storage', 'https://admin:hunter22@project.test'])).stderr, /carries credentials/);
    assert.match((await run('export-instance.mjs', ['--from', from, '--to', path.join(dir, 'without'), '--storage', 'http://project.test'])).stderr, /is https, unless it is this machine/);
    // A file a row names that Storage no longer holds says so, and how to go on.
    const kept = oldStore.objects.get('avatars/exp-pt.webp')!;
    oldStore.objects.delete('avatars/exp-pt.webp');
    assert.match((await run('export-instance.mjs', ['--from', from, '--to', path.join(dir, 'gone'), '--storage', oldStore.url])).stderr, /exp-pt\.webp, which a row names, is not there: it was replaced or removed/);
    oldStore.objects.set('avatars/exp-pt.webp', kept);
    fs.rmSync(path.join(dir, 'gone'), { recursive: true, force: true });
    // The stand-in keys a request by apikey: the key in Authorization alone is refused, as Storage refuses it.
    const byBearer = await fetch(`${oldStore.url}/storage/v1/object/avatars/x.webp`, { headers: { Authorization: `Bearer ${STORAGE_KEY}` } });
    assert.equal(byBearer.status, 403);
    oldStore.seen.length = 0;
    // A legacy key is refused before anything is fetched, by its variable's name, never its value.
    const legacy = await run('export-instance.mjs', ['--from', from, '--to', path.join(dir, 'legacy'), '--storage', oldStore.url], LEGACY_KEY);
    assert.notEqual(legacy.status, 0, 'an export with a legacy key');
    assert.match(legacy.stdout + legacy.stderr, /KAYFABB_STORAGE_KEY is a legacy JWT key; KayfaBB takes the publishable and secret keys/);
    assert.ok(!(legacy.stdout + legacy.stderr).includes(LEGACY_KEY) && !(legacy.stdout + legacy.stderr).includes('eyJ'), 'the output holds no key');
    assert.equal(oldStore.seen.length, 0, `nothing was fetched: ${oldStore.seen.join(', ')}`);
    fs.rmSync(path.join(dir, 'legacy'), { recursive: true, force: true });
    // Storage that is down a moment, and then silent a moment, is asked again.
    oldStore.trouble.push('unavailable', 'silent');
    const exported = await run('export-instance.mjs', ['--from', from, '--to', dir, '--storage', oldStore.url]);
    assert.equal(exported.status, 0, exported.stderr + exported.stdout);
    assert.match(exported.stdout, /exporting from localhost:\d+\/kayfabb_scratch/);
    assert.match(exported.stdout, /the server says it is kayfabb_scratch\w+ on port \d+/);
    assert.match(exported.stdout, /kayfabb_functions_url.*kayfabb_jobs_key/s, 'both Vault secrets are named as not exported');
    assert.match(exported.stdout, /vault\.create_secret\(<the kayfabb_jobs secret key>, 'kayfabb_jobs_key'\)/, 'with how the jobs key is made again');
    assert.doesNotMatch(exported.stdout, /kayfabb_service_key/, 'the old Vault name is read nowhere');
    const again = await run('export-instance.mjs', ['--from', from, '--to', dir, '--storage', oldStore.url]);
    assert.notEqual(again.status, 0, 'an export into a directory that is not empty');
    assert.doesNotMatch(exported.stdout + exported.stderr, /pg@|password/i, 'the export printed a secret');
    assert.ok(!(exported.stdout + exported.stderr).includes(STORAGE_KEY), 'the export printed the Storage key');
    for (const [k, v] of Object.entries(files)) assert.deepEqual(fs.readFileSync(path.join(dir, 'files', k)), v, `${k} is carried`);
    assert.ok(oldStore.seen.every((r) => r.startsWith('GET') && r.endsWith(' keyed')), oldStore.seen.join('\n'));

    // A new project's scheduled jobs run from the moment it is migrated, for days before anything is seeded or imported (#2749): each is run once here, as pg_cron runs it, in a session of its own. None may leave
    // a row. The commands are the ones the migrations schedule, read from the database, so a job a later migration adds is run too.
    const jobs = JSON.parse(psqlOn(fresh.toString(), `select jsonb_agg(jsonb_build_object('job', jobname, 'command', command) order by jobname) from cron.job where jobname like 'kayfabb-%'`)) as { job: string; command: string }[];
    assert.ok(jobs.some((j) => j.job === 'kayfabb-search-rebuild') && jobs.some((j) => j.job === 'kayfabb-log-check'), 'the migrations schedule their jobs on a database with no settings');
    for (const { command } of jobs) psqlOn(fresh.toString(), command);

    // The tables a fresh, migrated database already holds rows in are the ones the export leaves
    // to the migrations (MIGRATION_DATA): one more, and every import would be refused as not empty.
    const filled = psqlOn(fresh.toString(), `select string_agg(name, ',' order by name) from (select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname = 'public') t
      where (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %s', name), false, true, '')))[1]::text::bigint > 0`);
    assert.equal(filled, [...MIGRATION_DATA].sort().join(','), 'the tables the migrations fill are MIGRATION_DATA, and the jobs that ran since fill none');
    // And a function called by hand before there is an instance, whose run claims its job, is turned away and leaves no claim.
    assert.equal(psqlOn(fresh.toString(), `select claim_job_run('kayfabb-mail', gen_random_uuid(), 150)`), 'f', 'a run called before there is an instance does nothing');
    assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.job_runs'), '0', 'and leaves no row');
    psqlOn(fresh.toString(), 'create table public.export_probe (id integer primary key, amount numeric(10,2), tags text[], said text);');

    // The export is as private as the database: no file in it is readable by anyone else.
    assert.equal(psqlOn(from, 'select count(*) from public.requests'), '1', 'the instance holds an answer kept for a press');
    assert.ok(!fs.existsSync(path.join(dir, 'public.requests.jsonl')), 'the export carries no press\'s answer');
    // Nor a trip to a provider, a waiting connection or a parting (1000).
    for (const t of ['connection_attempts', 'connection_claims', 'connection_partings']) {
      assert.equal(psqlOn(from, `select count(*) from public.${t}`), '1', `the instance holds a row of ${t}`);
      assert.ok(!fs.existsSync(path.join(dir, `public.${t}.jsonl`)), `the export carries no ${t}`);
    }
    for (const f of fs.readdirSync(dir, { recursive: true }) as string[]) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o077, 0, `${f} is readable by others`);

    // A short file is refused, naming the table, and leaves the database as it was.
    const short = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-short-'));
    fs.cpSync(dir, short, { recursive: true });
    fs.writeFileSync(path.join(short, 'public.invites.jsonl'), '');
    const shorted = await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.notEqual(shorted.status, 0);
    assert.match(shorted.stderr, /public\.invites/);
    // A row whose account is not in the export (a lost line, the manifest's count made to agree) is refused by its foreign key.
    const accounts = fs.readFileSync(path.join(dir, 'public.accounts.jsonl'), 'utf8').split('\n').filter(Boolean);
    fs.writeFileSync(path.join(short, 'public.invites.jsonl'), fs.readFileSync(path.join(dir, 'public.invites.jsonl')));
    fs.writeFileSync(path.join(short, 'public.accounts.jsonl'), accounts.slice(1).join('\n') + '\n');
    const manifest = JSON.parse(fs.readFileSync(path.join(short, 'manifest.json'), 'utf8'));
    manifest.tables.find((t: { name: string }) => t.name === 'public.accounts').rows -= 1;
    fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(manifest));
    const orphaned = await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.notEqual(orphaned.status, 0);
    assert.match(orphaned.stderr, /references a row the export does not hold/);
    // play_post and post_kinds are kept by triggers a replica's write skips, so they are exported and imported as every table is and then held to the Acts (play_post_drift()): a play_post file with one row
    // removed, its manifest count made to agree, is refused by the drift check and names the play, and the refused import leaves nothing behind.
    const drifting = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-drift-'));
    fs.cpSync(dir, drifting, { recursive: true });
    const playPostLines = fs.readFileSync(path.join(dir, 'public.play_post.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.ok(playPostLines.length > 0, 'the fixture holds a play_post row');
    const removed = (JSON.parse(playPostLines[0]!) as { play: string }).play;
    fs.writeFileSync(path.join(drifting, 'public.play_post.jsonl'), playPostLines.slice(1).join('\n') + (playPostLines.length > 1 ? '\n' : ''));
    const driftManifest = JSON.parse(fs.readFileSync(path.join(drifting, 'manifest.json'), 'utf8'));
    driftManifest.tables.find((t: { name: string }) => t.name === 'public.play_post').rows -= 1;
    fs.writeFileSync(path.join(drifting, 'manifest.json'), JSON.stringify(driftManifest));
    const drifted = await run('import-instance.mjs', ['--from', drifting, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.notEqual(drifted.status, 0, 'an export whose play_post lacks a row is refused');
    assert.match(drifted.stderr, /play_post or post_kinds differs from the Acts/);
    assert.ok(drifted.stderr.includes(removed), `the refusal names the play ${removed}: ${drifted.stderr}`);
    assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.play_post'), '0', 'a drifting import left rows behind');
    fs.rmSync(drifting, { recursive: true, force: true });
    // The same for landed (0685), held to the Acts by landed_drift(): one row removed refuses the import and names it.
    const unlanded = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-landed-'));
    fs.cpSync(dir, unlanded, { recursive: true });
    const landedLines = fs.readFileSync(path.join(dir, 'public.landed.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.ok(landedLines.length > 0, 'the fixture holds a landed row');
    const gone = JSON.parse(landedLines[0]!) as { what: string; ref: string };
    fs.writeFileSync(path.join(unlanded, 'public.landed.jsonl'), landedLines.slice(1).map((l) => `${l}\n`).join(''));
    const landedManifest = JSON.parse(fs.readFileSync(path.join(unlanded, 'manifest.json'), 'utf8'));
    landedManifest.tables.find((t: { name: string }) => t.name === 'public.landed').rows -= 1;
    fs.writeFileSync(path.join(unlanded, 'manifest.json'), JSON.stringify(landedManifest));
    const notLanded = await run('import-instance.mjs', ['--from', unlanded, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.notEqual(notLanded.status, 0, 'an export whose landed lacks a row is refused');
    assert.match(notLanded.stderr, /landed differs from the Acts/);
    assert.ok(notLanded.stderr.includes(`${gone.what} ${gone.ref}`), `the refusal names the row ${gone.what} ${gone.ref}: ${notLanded.stderr}`);
    assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.landed'), '0', 'a drifting import left rows behind');
    fs.rmSync(unlanded, { recursive: true, force: true });
    // The same for post_quotes (0689), held to post_quotes_of: a row removed, and one that quotes another post, each refuse the import and name the post.
    const quoteLines = fs.readFileSync(path.join(dir, 'public.post_quotes.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.ok(quoteLines.length > 0, 'the fixture holds a post_quotes row');
    const listed = JSON.parse(quoteLines[0]!) as { act: string; n: number; quoted: string };
    for (const [what, kept] of [['lacks a row', quoteLines.slice(1)], ['names another post', [JSON.stringify({ ...listed, quoted: listed.act }), ...quoteLines.slice(1)]]] as const) {
      const unlisted = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-unlisted-'));
      fs.cpSync(dir, unlisted, { recursive: true });
      fs.writeFileSync(path.join(unlisted, 'public.post_quotes.jsonl'), kept.map((l) => `${l}\n`).join(''));
      const unlistedManifest = JSON.parse(fs.readFileSync(path.join(unlisted, 'manifest.json'), 'utf8'));
      unlistedManifest.tables.find((t: { name: string }) => t.name === 'public.post_quotes').rows = kept.length;
      fs.writeFileSync(path.join(unlisted, 'manifest.json'), JSON.stringify(unlistedManifest));
      const notListed = await run('import-instance.mjs', ['--from', unlisted, '--to', fresh.toString(), '--storage', newStore.url]);
      assert.notEqual(notListed.status, 0, `an export whose post_quotes ${what} is refused`);
      assert.match(notListed.stderr, /post_quotes differs from what these posts quote/, what);
      assert.ok(notListed.stderr.includes(listed.act), `the refusal names the post ${listed.act}: ${notListed.stderr}`);
      assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.post_quotes'), '0', 'a drifting import left rows behind');
      fs.rmSync(unlisted, { recursive: true, force: true });
    }
    // persona_tags (0800) holds the last posts alone, so it is not held to every post; each row it carries is held to what its Act's words tag, its thread and its time.
    const tagLines = fs.readFileSync(path.join(dir, 'public.persona_tags.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.ok(tagLines.length > 0, 'the fixture holds a persona_tags row');
    const tagRow = JSON.parse(tagLines[0]!) as { act: string; tagged: string; thread: string; at: string };
    for (const [what, wrong] of [['names another character', { tagged: tagRow.act }], ['names another thread', { thread: tagRow.act }], ['holds another time', { at: '2001-01-01T00:00:00+00:00' }]] as const) {
      const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-tags-'));
      fs.cpSync(dir, bad, { recursive: true });
      fs.writeFileSync(path.join(bad, 'public.persona_tags.jsonl'), [JSON.stringify({ ...tagRow, ...wrong }), ...tagLines.slice(1)].map((l) => `${l}\n`).join(''));
      const refused = await run('import-instance.mjs', ['--from', bad, '--to', fresh.toString(), '--storage', newStore.url]);
      assert.notEqual(refused.status, 0, `an export whose persona_tags ${what} is refused`);
      assert.match(refused.stderr, /persona_tags differs from what these posts tag/, what);
      assert.ok(refused.stderr.includes(tagRow.act), `the refusal names the post ${tagRow.act}: ${refused.stderr}`);
      assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.persona_tags'), '0', 'a drifting import left rows behind');
      fs.rmSync(bad, { recursive: true, force: true });
    }
    // summons_settled (0830) is written by the turn and the pass, which a replica runs neither of: each row is held to the Acts it was made from.
    const settledLines = fs.readFileSync(path.join(dir, 'public.summons_settled.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.ok(settledLines.length > 0, 'the fixture holds a summons_settled row');
    const settledRow = JSON.parse(settledLines[0]!) as { act: string; staff: string; author: string; by_act: string; passed: boolean; at: string };
    for (const [what, wrong] of [['names another author', { author: (JSON.parse(tagLines[0]!) as { tagged: string }).tagged }], ['holds another time', { at: '2001-01-01T00:00:00+00:00' }], ['says it was answered', { passed: false }], ['names another persona', { staff: 'exp-bot' }]] as const) {
      const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-settled-'));
      fs.cpSync(dir, bad, { recursive: true });
      fs.writeFileSync(path.join(bad, 'public.summons_settled.jsonl'), [JSON.stringify({ ...settledRow, ...wrong }), ...settledLines.slice(1)].map((l) => `${l}\n`).join(''));
      const refused = await run('import-instance.mjs', ['--from', bad, '--to', fresh.toString(), '--storage', newStore.url]);
      assert.notEqual(refused.status, 0, `an export whose summons_settled ${what} is refused`);
      assert.match(refused.stderr, /summons_settled differs from its Acts/, what);
      assert.ok(refused.stderr.includes(settledRow.act), `the refusal names the post ${settledRow.act}: ${refused.stderr}`);
      assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.summons_settled'), '0', 'a drifting import left rows behind');
      fs.rmSync(bad, { recursive: true, force: true });
    }
    // The columns 0694 added are set by triggers a replica's write skips: each is held to what it is set from, and an export without one is refused by the table and column.
    for (const [table, column, wrong, refusal] of [['public.post_quotes', 'at', '2001-01-01T00:00:00+00:00', /post_quotes\.at is not the time of its Act/], ['public.pool_answered', 'staff', 'exp-nobody', /pool_answered\.staff is not its turn's/]] as const) {
      const lines = fs.readFileSync(path.join(dir, `${table}.jsonl`), 'utf8').split('\n').filter(Boolean);
      assert.ok(lines.length > 0, `the fixture holds a row of ${table}`);
      const [first, ...others] = lines;
      for (const what of ['a wrong value', 'no column'] as const) {
        const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-column-'));
        fs.cpSync(dir, bad, { recursive: true });
        const badManifest = JSON.parse(fs.readFileSync(path.join(bad, 'manifest.json'), 'utf8'));
        if (what === 'a wrong value') {
          fs.writeFileSync(path.join(bad, `${table}.jsonl`), [JSON.stringify({ ...JSON.parse(first!), [column]: wrong }), ...others].map((l) => `${l}\n`).join(''));
        } else {
          const t = badManifest.tables.find((x: { name: string }) => x.name === table);
          t.columns = t.columns.filter(([c]: [string]) => c !== column);
          fs.writeFileSync(path.join(bad, `${table}.jsonl`), lines.map((l) => { const row = JSON.parse(l); delete row[column]; return `${JSON.stringify(row)}\n`; }).join(''));
        }
        fs.writeFileSync(path.join(bad, 'manifest.json'), JSON.stringify(badManifest));
        const refused = await run('import-instance.mjs', ['--from', bad, '--to', fresh.toString(), '--storage', newStore.url]);
        assert.notEqual(refused.status, 0, `an export of ${table} with ${what} is refused`);
        assert.match(refused.stderr, what === 'a wrong value' ? refusal : new RegExp(`${table.replace('.', '\\.')}'s columns differ from the export's \\(${column}\\)`), refused.stderr);
        assert.equal(psqlOn(fresh.toString(), `select count(*) from ${table}`), '0', 'a refused import left rows behind');
        fs.rmSync(bad, { recursive: true, force: true });
      }
    }
    // A file the manifest names outside the export is refused.
    manifest.tables.find((t: { name: string }) => t.name === 'public.accounts').file = '../elsewhere.jsonl';
    fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(manifest));
    assert.match((await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /names a file/);
    // An export made at another release of the name folds is refused: its characters' name keys
    // are that release's (supabase/migrations/0010_name_folds.sql). The folds themselves are the
    // migrations', not the instance's, and are not carried.
    manifest.tables.find((t: { name: string }) => t.name === 'public.accounts').file = 'public.accounts.jsonl';
    assert.ok(manifest.nameFolds?.confusables, 'the export names its release of the name folds');
    assert.ok(!manifest.tables.some((t: { name: string }) => t.name === 'public.name_maps' || t.name === 'public.unicode_data'), 'the name folds are not exported');
    const folds = manifest.nameFolds;
    manifest.nameFolds = { ...folds, confusables: { ...folds.confusables, version: '1.0.0' } };
    fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(manifest));
    assert.match((await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /name folds/);
    manifest.nameFolds = { ...folds, confusables: { ...folds.confusables, sha256: '0'.repeat(64) } };
    fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(manifest));
    assert.match((await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /name folds/, 'the same release from other files is another release');
    // A character whose carried key is not its name's is refused: an import keys every name again.
    // From a clean copy of the export, but for that one row.
    for (const f of ['manifest.json', 'public.accounts.jsonl']) fs.copyFileSync(path.join(dir, f), path.join(short, f));
    const characters = fs.readFileSync(path.join(dir, 'public.characters.jsonl'), 'utf8').split('\n').filter(Boolean);
    for (const key of ['name_key', 'name_look']) {
      const forged = JSON.parse(characters[0]!);
      forged[key] = 'not its name';
      fs.writeFileSync(path.join(short, 'public.characters.jsonl'), [JSON.stringify(forged), ...characters.slice(1)].join('\n') + '\n');
      assert.match((await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /edited after it was made/, key);
    }
    // An export from before the folds were carried names none, and is told so plainly.
    const none = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    delete none.nameFolds;
    fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(none));
    assert.match((await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /names no release of the name folds/);
    fs.copyFileSync(path.join(dir, 'manifest.json'), path.join(short, 'manifest.json'));
    fs.writeFileSync(path.join(short, 'public.characters.jsonl'), characters.join('\n') + '\n');
    // A character's owner is its latest character_owners row's (0514): a replica skips the check that holds it, so the import makes it again. A move's row dropped, a mask's only row dropped, and a row for a staff
    // character are each refused, the manifest's count made to agree.
    const ownerRows = fs.readFileSync(path.join(dir, 'public.character_owners.jsonl'), 'utf8').split('\n').filter(Boolean);
    const rowOf = (r: string) => JSON.parse(r) as { character: string; owner: string; from_at: string };
    const moved = ownerRows.findIndex((r) => rowOf(r).from_at !== '-infinity');
    const still = ownerRows.findIndex((r) => ownerRows.filter((o) => rowOf(o).character === rowOf(r).character).length === 1);
    assert.ok(moved >= 0 && still >= 0, 'the export holds a move and a mask that never moved');
    const staffMask = characters.map((c) => JSON.parse(c) as { id: string; staff: string | null }).find((c) => c.staff !== null)!.id;
    const ownerCases = [
      ['a move dropped', ownerRows.filter((_, i) => i !== moved)],
      ['a first row dropped', ownerRows.filter((_, i) => i !== still)],
      ['the first row of a moved mask dropped', ownerRows.filter((r) => !(rowOf(r).character === rowOf(ownerRows[moved]!).character && rowOf(r).from_at === '-infinity'))],
      ['a staff character given a row', [...ownerRows, JSON.stringify({ ...rowOf(ownerRows[still]!), character: staffMask })]],
    ] as const;
    for (const [why, rows] of ownerCases) {
      const counted = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      counted.tables.find((t: { name: string }) => t.name === 'public.character_owners').rows = rows.length;
      fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(counted));
      fs.writeFileSync(path.join(short, 'public.character_owners.jsonl'), rows.join('\n') + '\n');
      const refused = await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url]);
      assert.notEqual(refused.status, 0, why);
      assert.match(refused.stderr, why.includes('moved mask') ? /with no first character_owners row: the export was edited after it was made/ : /not its latest character_owners row's owner: the export was edited after it was made/, why);
    }
    fs.copyFileSync(path.join(dir, 'manifest.json'), path.join(short, 'manifest.json'));
    fs.copyFileSync(path.join(dir, 'public.character_owners.jsonl'), path.join(short, 'public.character_owners.jsonl'));
    // A second open stay for one mask, which the trigger a replica skips would have refused, is refused as well.
    const rowsIn = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8').split('\n').filter(Boolean);
    const left = new Set(rowsIn('public.pound_leaves.jsonl').map((r) => JSON.parse(r).stay));
    const stays = rowsIn('public.pound_stays.jsonl');
    const openStay = stays.map((r) => JSON.parse(r)).find((s) => !left.has(s.id));
    assert.ok(openStay, 'the export holds an open stay');
    const recounted = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    recounted.tables.find((t: { name: string }) => t.name === 'public.pound_stays').rows = stays.length + 1;
    fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(recounted));
    fs.writeFileSync(path.join(short, 'public.pound_stays.jsonl'), [...stays, JSON.stringify({ ...openStay, id: '00000000-0000-4000-8000-0000000005aa' })].join('\n') + '\n');
    const doubled = await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.notEqual(doubled.status, 0, 'two open stays');
    assert.match(doubled.stderr, /more than one open pound_stays row: the export was edited after it was made/);
    fs.copyFileSync(path.join(dir, 'manifest.json'), path.join(short, 'manifest.json'));
    fs.copyFileSync(path.join(dir, 'public.pound_stays.jsonl'), path.join(short, 'public.pound_stays.jsonl'));
    // pound_stays_open (0555) is kept by triggers a replica skips: a row dropped, one for a stay that has ended and one with another time are each refused.
    const openRows = rowsIn('public.pound_stays_open.jsonl');
    assert.equal(openRows.length, stays.length - left.size, 'the export holds each open stay once');
    const endedStay = stays.map((r) => JSON.parse(r)).find((s) => left.has(s.id) && !openRows.some((o) => JSON.parse(o).character === s.character));
    assert.ok(endedStay, 'the export holds an ended stay of a mask that does not wait');
    const openCases = [
      ['an open row dropped', openRows.slice(1)],
      ['a row for an ended stay', [...openRows, JSON.stringify({ stay: endedStay.id, character: endedStay.character, at: endedStay.at })]],
      ['an open row with another time', openRows.map((r, i) => (i === 0 ? JSON.stringify({ ...JSON.parse(r), at: '2001-01-01T00:00:00+00:00' }) : r))],
    ] as const;
    for (const [why, rows] of openCases) {
      const counted = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      counted.tables.find((t: { name: string }) => t.name === 'public.pound_stays_open').rows = rows.length;
      fs.writeFileSync(path.join(short, 'manifest.json'), JSON.stringify(counted));
      fs.writeFileSync(path.join(short, 'public.pound_stays_open.jsonl'), rows.join('\n') + '\n');
      const refused = await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url]);
      assert.notEqual(refused.status, 0, why);
      assert.match(refused.stderr, /pound_stays_open differs from the stays with no leave/, why);
    }
    fs.copyFileSync(path.join(dir, 'manifest.json'), path.join(short, 'manifest.json'));
    fs.copyFileSync(path.join(dir, 'public.pound_stays_open.jsonl'), path.join(short, 'public.pound_stays_open.jsonl'));
    // A reaction or a tally of a kind that is neither the instance's nor one a card added to that post (0359 dropped the foreign key that held it) is refused, each of the three ways it can be wrong: a kind that is nowhere,
    // and a post-local kind carried onto a post that never had it.
    const kindRows = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8').split('\n').filter(Boolean);
    const local = (rows: string[]) => rows.findIndex((r) => JSON.parse(r).kind === 'x-1f480');
    for (const file of ['public.reactions.jsonl', 'public.reaction_tallies.jsonl']) {
      const rows = kindRows(file);
      const at = local(rows);
      assert.ok(at >= 0, `${file} holds the post-local kind's row`);
      const reacted = new Set(rows.map((r) => JSON.parse(r).act));
      // A post that holds the kind of its own (a post_reaction_kinds row, as a committed leftover of another file can leave in the
      // suite's one database) is no poison: the import rightly keeps a reaction there. The export orders acts by their random ids, so
      // without this the pick lands on such a post now and then.
      const holders = new Set(kindRows('public.post_reaction_kinds.jsonl').map((r) => JSON.parse(r).post));
      const elsewhere = kindRows('public.acts.jsonl').map((r) => JSON.parse(r)).find((a) => a.kind === 'post' && !reacted.has(a.id) && !holders.has(a.id))!.id;
      for (const [why, poison] of [['a kind nowhere', { kind: 'x-dead' }], ['a local kind on another post', { act: elsewhere }]] as const) {
        const forged = rows.map((r, i) => (i === at ? JSON.stringify({ ...JSON.parse(r), ...poison }) : r));
        fs.writeFileSync(path.join(short, file), forged.join('\n') + '\n');
        const refused = await run('import-instance.mjs', ['--from', short, '--to', fresh.toString(), '--storage', newStore.url]);
        assert.notEqual(refused.status, 0, `${file}, ${why}`);
        assert.match(refused.stderr, new RegExp(`public\\.${file.split('.')[1]} \\(kind\\) names a reaction kind`), `${file}, ${why}`);
      }
      fs.copyFileSync(path.join(dir, file), path.join(short, file));
    }
    fs.rmSync(short, { recursive: true, force: true });
    assert.equal(psqlOn(fresh.toString(), 'select count(*) from public.accounts'), '0', 'a refused import left rows behind');

    // A carried file that is not the one exported, and one no row names, are refused before anything is written.
    const tampered = fs.mkdtempSync(path.join(os.tmpdir(), 'kayfabb-tampered-'));
    fs.cpSync(dir, tampered, { recursive: true });
    fs.writeFileSync(path.join(tampered, 'files', 'avatars', 'exp-sq.webp'), 'RIFF-other');
    assert.match((await run('import-instance.mjs', ['--from', tampered, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /exp-sq\.webp is not the file the export made/);
    // A carried file no row names, and a row naming a file the export does not carry.
    fs.writeFileSync(path.join(tampered, 'files', 'avatars', 'exp-sq.webp'), avatar['avatars/exp-sq.webp']);
    const carried = JSON.parse(fs.readFileSync(path.join(tampered, 'manifest.json'), 'utf8'));
    fs.writeFileSync(path.join(tampered, 'files', 'avatars', 'stray.webp'), 'RIFF-stray');
    fs.writeFileSync(path.join(tampered, 'manifest.json'), JSON.stringify({ ...carried, files: [...carried.files, { bucket: 'avatars', name: 'stray.webp', bytes: 10, sha256: 'x' }] }));
    assert.match((await run('import-instance.mjs', ['--from', tampered, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /carries avatars\/stray\.webp, which no row names/);
    fs.writeFileSync(path.join(tampered, 'manifest.json'), JSON.stringify({ ...carried, files: carried.files.filter((f: { name: string }) => f.name !== 'exp-pt.webp') }));
    assert.match((await run('import-instance.mjs', ['--from', tampered, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /a row names avatars\/exp-pt\.webp, which the export does not carry/);
    fs.rmSync(tampered, { recursive: true, force: true });
    // A file already in the new project under a name the export carries, with other bytes, is refused.
    newStore.objects.set('avatars/exp-sq.webp', Buffer.from('RIFF-someone-else'));
    assert.match((await run('import-instance.mjs', ['--from', dir, '--to', fresh.toString(), '--storage', newStore.url])).stderr, /exp-sq\.webp is already there, and is another file/);
    // The refused imports above put some files in already; the same files again are the same files.
    newStore.objects.delete('avatars/exp-sq.webp');
    newStore.trouble.push('unavailable');
    const imported = await run('import-instance.mjs', ['--from', dir, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.equal(imported.status, 0, imported.stderr + imported.stdout);
    const after = contents(fresh.toString());
    assert.deepEqual([...after.keys()], [...before.keys()]);
    for (const [t, rows] of before) assert.equal(after.get(t), rows, `${t} differs after the round trip`);
    // The doctored quote's Act still holds its verdict, and its quote_sources rows are the same in the imported instance (Forged quotes, Task 7).
    assert.equal(doctoredRow(fresh.toString()), doctoredRow(from), 'the doctored quote\'s forged list and its quote_sources rows survive the round trip');
    // A custom pronoun set (0124) and the one listed after it (0960) are carried as they were chosen, not reset to the column's default.
    const xe = '{"plural": false, "object": "xem", "subject": "xe", "reflexive": "xemself", "determiner": "xyr", "possessive": "xyrs", "also": [{"plural": true, "object": "them", "subject": "they", "reflexive": "themself", "determiner": "their", "possessive": "theirs"}]}';
    const setOf = (url: string) => psqlOn(url, `select p.pronouns::text from character_profiles p join characters c on c.id = p.character where c.name = 'Exported A'`).trim();
    assert.deepEqual(JSON.parse(setOf(fresh.toString())), JSON.parse(xe), 'a custom pronoun set and the one after it survive the round trip');
    for (const t of HELD) { const rows = after.get(`public.${t}`); assert.ok(rows !== undefined && rows !== '[]', `${t} is in the imported instance (got ${rows === undefined ? 'no such table' : rows})`); }
    assert.equal(surfaceRows(fresh.toString()), '1|0', 'an imported surface is the row its Acts rebuild');
    assert.equal(narrowRows(fresh.toString()), '2|1|0|0|0|0', 'the imported marks and cuts are the rows the Acts give');
    assert.equal(retiredKinds(fresh.toString()), retiredHeld, 'a retired reaction kind, its reaction and its tally are in the imported instance, and the import\'s own kind check accepts them (0489)');
    assert.equal(part3(fresh.toString()), part3Held, 'the veils, the flagged card kinds, the stand-in and the post-local reaction are in the imported instance as they were');
    // Ownership over time (0514): the reads answer of the imported instance what they answered of the old one.
    assert.equal(ownership(fresh.toString()), owned, 'held_by, stretches_of and waiting answer the same after the round trip');
    // The duel play (0511): each side is still in it, by the one play (the table comparison above holds the rows themselves).
    const dueling = (url: string) => psqlOn(url, `select count(*) from duel_sides s join acts k on k.id = s.play where k.payload ->> 'card' = 'expduel' and duel_of(s.character) = s.play`).trim();
    assert.equal(dueling(fresh.toString()), '2', 'both sides of the duel play are in it in the imported instance');
    // The duel decided and the ban it laid (0513, 0507): the player of the side that lost reads the same result and the same ban, in the one words the reads give, as they did of the old instance.
    const duelAnswers = (url: string) => psqlOn(url, `begin; select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from auth.users where email = 'exp-ann@test.invalid'), 'role', 'authenticated')::text, true); set local role authenticated;
      select (select jsonb_agg(to_jsonb(d) order by d.play, d.character) from my_duels d) || (select jsonb_agg(to_jsonb(b)) from my_bans b where b.card is not null); rollback;`).split('\n').filter((l) => l.startsWith('[')).pop() ?? '';
    const answered = duelAnswers(from);
    assert.match(answered, /(?=.*"amount": 100\b)(?=.*"own_amount": 100\b)(?=.*"against_amount": 250\b)/, 'the fixture holds a duel decided and its ban, read by the one who lost');
    assert.equal(duelAnswers(fresh.toString()), answered, 'the duel\'s result and the ban it laid answer the same after the round trip');
    assert.equal(payouts(fresh.toString()), payouts(from), 'the payout cards\' ledger row, scored_as row, starts and rode quadrant are in the imported instance');
    assert.equal(retirement(fresh.toString()), retirementHeld, 'the out-of-print card and pack kind, the renamed pair with its ledger rows, and the withdrawn card with its refund and withdrawal are in the imported instance as they were');
    // The post that quotes the No quote's post (Task 8) is in the imported instance: the quote was written before the No quote was played, and the import writes it as a replica.
    const quoting = `select count(*) from acts q join acts n on n.kind = 'post' and n.payload ->> 'body' = 'Under No quote, and quoted before it.'
      where q.kind = 'post' and q.payload ->> 'body' like '%Bob, quoting under No quote.%' and q.payload ->> 'body' like '%[quote=' || n.id::text || ']%'`;
    assert.equal(psqlOn(fresh.toString(), quoting), '1', 'the post quoting the No quote is in the imported instance, quoting its post');
    assert.equal(postEnds(fresh.toString()), postEnds(from), 'the post earn\'s ends are the same in the imported instance');
    // A share of the skim ledger row carries across, and its owner reads the card it was paid by through my_ledger_shares (0290).
    const skimShare = (url: string) => psqlOn(url, `begin; select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from auth.users where email = 'exp-ann@test.invalid'), 'role', 'authenticated')::text, true); set local role authenticated; select string_agg(coalesce(to_jsonb(s) ->> 'card', '-') || ':' || s.amount, ',' order by s.amount) from my_ledger_shares s where s.reason = 'card.skim'; rollback;`).split('\n').pop();
    // Polls (0395): the polls' counts and each player's own ballots (a secret one's character and picks too) are the same after the round trip as in the fixture, and are what the fixture wrote.
    const pollCounts = (url: string) => psqlOn(url, `select string_agg(p.payload ->> 'question' || ':' || c.counts::text || ':' || c.voters || ':' || c.closed, ',' order by p.payload ->> 'question') from poll_counts c join acts p on p.id = c.poll where p.payload ->> 'question' like 'Exported %'`);
    const ballotsOf = (url: string, who: string) => psqlOn(url, `begin; select set_config('request.jwt.claims', jsonb_build_object('sub', (select id from auth.users where email = '${who}@test.invalid'), 'role', 'authenticated')::text, true); set local role authenticated; create temp table mine as select b.poll, b.character, b.picks, b.created_at from my_ballots b; reset role; select coalesce(string_agg(q.payload ->> 'question' || ':' || (select c.name from characters c where c.id = b.character) || ':' || b.picks::text, ',' order by b.created_at), '') from mine b join acts q on q.id = b.poll; rollback;`).split('\n').pop();
    assert.equal(pollCounts(from), POLL_COUNTS, 'the fixture holds a replaced poll, a closed one with a changed ballot, and a secret one');
    assert.equal(ballotsOf(from, 'exp-bob'), BOB_BALLOTS, 'Bob reads his three ballots, the changed one and the secret one included');
    assert.equal(ballotsOf(from, 'exp-ann'), ANN_BALLOTS, 'Ann reads her own secret ballot and not Bob\'s');
    // Each (poll, character)'s latest ballot is a row of its own (poll_latest_ballots, 0395), derived from the ballot Acts: the export carries the table, and in both databases it is the rows the Acts say (the first number counts the fixture's own
    // rows, the second the rows that differ from the Acts' in either direction), the same rows after the round trip.
    const latestRows = (url: string) => psqlOn(url, `select
      (select count(*) from poll_latest_ballots r join acts p on p.id = r.poll where p.payload ->> 'question' like 'Exported %') || '|' ||
      (select count(*) from (select * from poll_latest_ballots except select b.target_act_id, b."character", b.id, b.payload -> 'picks', b.created_at from (select distinct on (x.target_act_id, x."character") x.* from acts x where x.kind = 'ballot' order by x.target_act_id, x."character", x.created_at desc, x.id desc) b) d) || '|' ||
      (select count(*) from (select b.target_act_id, b."character", b.id, b.payload -> 'picks', b.created_at from (select distinct on (x.target_act_id, x."character") x.* from acts x where x.kind = 'ballot' order by x.target_act_id, x."character", x.created_at desc, x.id desc) b except select * from poll_latest_ballots) d)`);
    assert.equal(latestRows(from), '3|0|0', 'the fixture holds three latest ballots (Bob\'s on the closed poll, Bob\'s and Ann\'s on the secret one), and they are what the ballot Acts say');
    assert.equal(latestRows(fresh.toString()), latestRows(from), 'the latest ballots are the same rows after the round trip, and are what the ballot Acts say');
    assert.equal(pollCounts(fresh.toString()), pollCounts(from), 'the polls\' counts are the same after the round trip');
    assert.equal(ballotsOf(fresh.toString(), 'exp-bob'), ballotsOf(from, 'exp-bob'), 'Bob\'s ballots are the same after the round trip');
    assert.equal(ballotsOf(fresh.toString(), 'exp-ann'), ballotsOf(from, 'exp-ann'), 'Ann\'s ballots are the same after the round trip');
    assert.equal(skimShare(from), 'expskim:7', 'the skim share reads its card in the fixture');
    assert.equal(skimShare(fresh.toString()), 'expskim:7', 'the skim share reads its card after the round trip');
    // A season's frozen results are carried as they were written, and the import (a replica's write, inserts only) leaves their guard firing always (0099).
    const guards = (url: string) => psqlOn(url, `select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) from pg_trigger where tgrelid = 'public.season_results'::regclass and not tgisinternal`);
    assert.equal(guards(fresh.toString()), 'season_results_no_truncate:A,season_results_no_update:A', 'the guards on season_results are still enabled always after the import');
    assert.equal(guards(from), guards(fresh.toString()));
    assert.match(psqlOn(fresh.toString(), `select count(*) from public.season_results`), /^[1-9]/, 'the imported instance holds the season\'s results');
    // The contact an admin set is the same contact in the imported instance, as the page's read answers it (0081).
    const contact = (url: string) => psqlOn(url, `select admin_contact()::text`);
    assert.match(contact(from), /Exported mail/, 'the exported instance holds the contact');
    assert.equal(contact(fresh.toString()), contact(from), 'the contact survives the round trip');
    // The set, its spring and the caught card, each carried as it was.
    const trapRows = (url: string) => psqlOn(url, `select (select to_jsonb(f)::text from face_down f where f.play = '${setPlay}') || '|' ||
      (select to_jsonb(a)::text from acts a where a.id = '${springAct}' and a.kind = 'spring') || '|' || (select to_jsonb(a)::text from acts a where a.id = '${caughtAct}' and a.kind = 'card')`);
    assert.notEqual(trapRows(fresh.toString()), '', 'the set, its spring and the caught card are in the imported instance');
    assert.equal(trapRows(fresh.toString()), trapRows(from));
    // The Move set with its phrase, the Hall Pass and its spring, and the caught card's ledger row, each carried as it was.
    const faceDownRows = (url: string) => psqlOn(url, `select coalesce(string_agg(x, ' | ' order by x), '') from (
      select to_jsonb(f)::text x from face_down f where f.play in ('${moveSet}', '${passSet}')
      union all select to_jsonb(l)::text from card_ledger l where l.kind = 'caught'
      union all select to_jsonb(s)::text from acts s where s.kind = 'spring' and s.payload ->> 'set' in ('${moveSet}', '${passSet}')
      union all select to_jsonb(k)::text from acts k where k.kind = 'card' and k.payload ->> 'card' = 'expauto') q`);
    assert.match(faceDownRows(from), /"phrase": "carried across"/, 'the Move\'s phrase is in the export');
    assert.match(faceDownRows(from), /"kind": "caught"/, 'the caught ledger row is in the export');
    assert.match(faceDownRows(from), /"did": "ended"/, 'the Hall Pass spring is in the export');
    assert.match(faceDownRows(from), /"did": "landed"/, 'the quote\'s spring is in the export');
    assert.match(faceDownRows(from), /"spring": "/, 'the Move\'s card Act is in the export, marked as its spring');
    assert.equal(faceDownRows(fresh.toString()), faceDownRows(from), 'the Move, the Hall Pass, their springs, the card and the caught ledger row survive the round trip');
    // The conditioned Move (its passage and list, in its face_down row) and the spring its quote made (its when and for), each carried as it was.
    const condRows = (url: string) => psqlOn(url, `select (select to_jsonb(f)::text from face_down f where f.play = '${condSet}') || '|' || (select to_jsonb(a)::text from acts a where a.id = '${quoteSpring}' and a.kind = 'spring')`);
    assert.match(condRows(from), /"passage": "conditioned words"/, 'the Anyone-but Move\'s passage is in the export');
    assert.match(condRows(from), /"when": \{"passage": "passage quoted"\}/, 'the spring\'s when is in the export');
    assert.match(condRows(from), /"for": "[0-9a-f-]{36}"/, 'the spring\'s for is in the export');
    assert.equal(condRows(fresh.toString()), condRows(from), 'the conditioned Move and its spring survive the round trip');
    // The card an admin ended (0092): its card_end Act is carried as written, by its id, its target, its kind, and its payload.
    const endAct = sql(`select id from acts where kind = 'card_end' and target_act_id = '${endedPlay}'`);
    assert.ok(endAct, 'the card an admin ended holds a card_end in the exported instance');
    const endRow = (url: string) => psqlOn(url, `select to_jsonb(a)::text from acts a where a.id = '${endAct}' and a.kind = 'card_end' and a.target_act_id = '${endedPlay}' and a.payload = '{"why": "reversed", "by": "admin"}'::jsonb`);
    assert.notEqual(endRow(fresh.toString()), '', 'the card_end is in the imported instance');
    assert.equal(endRow(fresh.toString()), endRow(from));
    // The moments were carried as written, and the import, a replica's write, took none of its own (0072's trigger stayed silent).
    const moments = (url: string) => psqlOn(url, 'select (select count(*) from play_moments) || \'/\' || (select count(*) from play_moment_layers) || \'/\' || (select count(*) from spin_moments) || \'/\' || (select count(*) from spin_moment_layers)');
    assert.equal(moments(fresh.toString()), moments(from));
    assert.match(moments(from), /^[1-9]\d*\/[1-9]\d*\/[1-9]\d*\/[1-9]\d*$/, 'the export carried a play\'s moment and a layer, and a spin\'s moment and a layer');
    // A spin's moment names the same post version and holds the same layers and states in the imported instance (0351).
    const spinMoment = (url: string) => psqlOn(url, `select coalesce(string_agg(x, ' | ' order by x), '') from (
      select to_jsonb(m)::text x from spin_moments m union all select to_jsonb(l)::text from spin_moment_layers l
      union all select a.payload::text from acts a where a.kind = 'spin' and a.payload ? 'at') q`);
    assert.equal(spinMoment(fresh.toString()), spinMoment(from), 'a spin\'s moment, its layers and its at survive the round trip');
    // And every file its rows name is in the new project's Storage, byte for byte.
    assert.deepEqual(new Map(newStore.objects), new Map(Object.entries(files)));
    assert.ok(!(imported.stdout + imported.stderr).includes(STORAGE_KEY), 'the import printed the Storage key');

    // Random Events (0207): the events, the last roll and the lines, with a found card and a found gear row naming their events.
    for (const t of ['random_events', 'random_event_rolls', 'event_lines']) assert.notEqual(psqlOn(from, `select count(*) from public.${t}`), '0', `the exported instance holds ${t} rows`);
    const eventRows = (url: string) => psqlOn(url, `select coalesce(string_agg(x, ' | ' order by x), '') from (
      select to_jsonb(e)::text x from random_events e union all select to_jsonb(r)::text from random_event_rolls r union all select to_jsonb(l)::text from event_lines l
      union all select to_jsonb(c)::text from card_ledger c where c.kind = 'found') q`);
    assert.match(eventRows(from), /"kind": "found"/, 'the found card is in the export');
    assert.match(eventRows(from), /2000-01-02T03:04:05/, 'the last roll is in the export');
    assert.equal(eventRows(fresh.toString()), eventRows(from), 'the events, the last roll, the lines and the found card survive the round trip');
    // The gear's three tables are carried as they were: the kind, both ledger rows (the found one naming its event) and the worn piece.
    for (const t of ['gear_kinds', 'gear_ledger', 'gear_worn']) assert.notEqual(psqlOn(from, `select count(*) from public.${t}`), '0', `the exported instance holds ${t} rows`);
    const gearRows = (url: string) => psqlOn(url, `select coalesce(string_agg(x, ' | ' order by x), '') from (
      select to_jsonb(k)::text x from gear_kinds k union all select to_jsonb(l)::text from gear_ledger l union all select to_jsonb(gw)::text from gear_worn gw) q`);
    assert.match(gearRows(from), /"kind": "found"/, 'the found copy is in the export');
    assert.match(gearRows(from), /"turn": -30/, 'the worn piece is in the export');
    assert.equal(gearRows(fresh.toString()), gearRows(from), 'gear_kinds, gear_ledger and gear_worn survive the round trip');
    // The boxes that give (0463): their rows, the gear rows naming Acts, the card rows given, and the open Acts that name what was inside, as they were.
    assert.match(gearRows(from), /"kind": "wrapped"/, 'the wrapped copy is in the export');
    assert.match(gearRows(from), /"kind": "given"/, 'the given copy is in the export');
    const giveRows = (url: string) => psqlOn(url, `select coalesce(string_agg(x, ' | ' order by x), '') from (
      select to_jsonb(g)::text x from gift_box g union all select to_jsonb(l)::text from card_ledger l where l.kind = 'given'
      union all select o.payload::text from acts o where o.kind = 'open_gift') q`);
    assert.match(giveRows(from), /"how": "give"/, 'a box that gives is in the export');
    assert.match(giveRows(from), /"gear": "expgear"/, 'a gear box is in the export');
    assert.match(giveRows(from), /"inside": \{"gear": "expgear"\}/, 'a given gear is named by its open Act');
    assert.match(giveRows(from), /"inside": \{"card": "expgift"\}/, 'a given card is named by its open Act');
    assert.equal(psqlOn(from, `select count(*) from gift_box where gear is not null and not exists (select 1 from acts o where o.kind = 'open_gift' and o.target_act_id = box)`), '1', 'one gear box is still unopened');
    assert.equal(giveRows(fresh.toString()), giveRows(from), 'gift_box, the given card rows and the open Acts survive the round trip');

    // The trophies' six tables are carried as they were: the kinds (an instance's with its place, a belt, an admin's with its art), the four awards, the taking back, the shown award of a belt since lost, a met demand's failure and its giving by hand.
    for (const t of ['trophy_kinds', 'trophy_awards', 'trophy_reversals', 'trophies_shown', 'trophy_award_failures', 'trophy_failure_resolutions']) assert.notEqual(psqlOn(from, `select count(*) from public.${t}`), '0', `the exported instance holds ${t} rows`);
    const trophyRows = (url: string) => psqlOn(url, `select coalesce(string_agg(x, ' | ' order by x), '') from (
      select to_jsonb(k)::text x from trophy_kinds k union all select to_jsonb(w)::text from trophy_awards w union all select to_jsonb(r)::text from trophy_reversals r
      union all select to_jsonb(sh)::text from trophies_shown sh union all select to_jsonb(f)::text from trophy_award_failures f
      union all select to_jsonb(fr)::text from trophy_failure_resolutions fr) q`);
    assert.match(trophyRows(from), /"art": "exp-trophy\.webp"/, 'the admin\'s kind names its picture');
    assert.match(trophyRows(from), /"art_width": 16, "art_height": 14/, 'the admin\'s kind carries its picture\'s size');
    assert.match(trophyRows(from), /"by": "boss"/, 'the Boss\'s award is in the export');
    assert.equal(trophyRows(fresh.toString()), trophyRows(from), 'the trophies survive the round trip');
    // What the imported instance shows is what the old one did: the admin's taken back, the Boss's belt since lost with its reign's end, and the holder's belt held.
    const exportedA = sql(`select id from characters where name = 'Exported A'`);
    const exportedB = sql(`select id from characters where name = 'Exported B'`);
    const shelf = (url: string, who: string) => psqlOn(url, `select (trophies_of('${who}') -> 'awards')::text`);
    for (const who of [exportedA, exportedB]) assert.equal(shelf(fresh.toString(), who), shelf(from, who), 'a character\'s trophies are the same after the round trip');
    assert.match(shelf(from, exportedA), /"held": false/, 'the belt since lost is not held in the exported instance');
    assert.match(shelf(from, exportedB), /"held": true/, 'the belt is held by the one it passed to');

    // The imported instance goes on: each identity column's next value is past every row it holds.
    const identities = psqlOn(fresh.toString(), `
      select format('public.%I', c.relname), quote_ident(a.attname), pg_get_serial_sequence(format('public.%I', c.relname), a.attname)
      from pg_attribute a join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attidentity <> ''`).split('\n').filter(Boolean).map((l) => l.split('|'));
    assert.ok(identities.length >= 5, 'the identity columns are found');
    const behind = identities.filter(([table, column, sequence]) =>
      psqlOn(fresh.toString(), `select case when (select is_called from ${sequence}) then (select last_value from ${sequence}) else 0 end < coalesce((select max(${column}) from ${table}), 0)`) === 't')
      .map(([table, column]) => `${table}.${column}`).join(', ');
    assert.equal(behind, '', `identity columns behind their rows: ${behind}`);

    // The jobs that run the instance are there, each scheduled from the imported settings: the
    // settlement's, the view count's, the Boss's meeting and the pool's chatter.
    assert.equal(psqlOn(fresh.toString(), `select string_agg(jobname, ',' order by jobname) from cron.job where jobname like 'kayfabb-%'`), 'kayfabb-chatter,kayfabb-conceal,kayfabb-log-check,kayfabb-mail,kayfabb-meet,kayfabb-outbox,kayfabb-pictures,kayfabb-requests,kayfabb-search-rebuild,kayfabb-settle,kayfabb-staff,kayfabb-summons,kayfabb-system-tick,kayfabb-trade-expiry,kayfabb-view-counts,kayfabb-warm-reads,kayfabb-write');

    // And a second import onto what is no longer a fresh instance is refused, naming why.
    const twice = await run('import-instance.mjs', ['--from', dir, '--to', fresh.toString(), '--storage', newStore.url]);
    assert.notEqual(twice.status, 0);
    assert.match(twice.stderr, /not empty/);
  } finally {
    await oldStore.close();
    await newStore.close();
    home.drop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
