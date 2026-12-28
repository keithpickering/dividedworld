/**
 * The pages of 0690's log_page, joined, hold every line of a player's log once (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2). On a database of its own, built from the migrations before 0686 (e2e/0055
 * holds the point before 0690, and a point is one file's), the test instance's fixtures, the cold-read shapes (cold-shapes.ts), e2e/0047's rows (own-seed.ts) and MORE_SEED's, for the kinds those two
 * leave empty, the generated history of e2e/0055 (gen-history.ts: twelve characters that change hands thirty times) and EDGES_SEED's rows are written. Today's log_page is copied without its 200-row limits, as log_page_all, and asked for every account
 * as role authenticated: what it answers is the player's views' rows, in today's order and columns. 0686 and every migration after it are applied, and every account's log is walked from the newest page to the end. An account of
 * the history (`gen-`) holds hundreds of lines, so its pages are at most 7, 50 and 200 lines; every other account's are at most 1, 7 and 200. At 1 a page the history alone would be over a thousand more calls, and it is the small logs
 * that hold the rules of a page of one line. The test holds, for every account and each of its three sizes:
 *   - each page has the lines the page rule gives it, and the cursor it gives, counted from today's whole log and not from the names log_keys gives: a key that has no line, or a line that has no key, makes a page short or long;
 *   - the rows of each source, joined page by page, are exactly log_page_all's: none missed, none twice, in today's order;
 *   - `shares` and `scoredAs` are too (as sets), and so is the list of card Acts that ended a set;
 *   - the threads, boards, states, gives and Turns the pages name, as distinct sets, are log_page_all's, and each has at least one;
 *   - every page by itself holds all of the Turns and their Acts, and the title of each thread and board that a card among its Acts reached with no name of its own;
 *   - every Act a page answers is one log_page_all answers, the same document, and no Act of log_page_all's is left off every page;
 *   - the walk ends, and each cursor is earlier than the one before.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore, insideOne } from './psql-db.ts';
import { makeShapes } from './cold-shapes.ts';
import { OWN_SEED } from './own-seed.ts';
import { HISTORY } from './gen-history.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim();

/** The kinds the shapes and own-seed.ts leave empty, over own-seed's accounts: a catch whose gift card left two `played` rows, packs bought and received in trade, the three trade events, a saved effect, every cosmetic line, a play from
 * a veiled author's post, crowd pay, and a character given up and adopted (the giver's pound lines, the writer's letter, and lines under it from both holders). Through the game's own functions where they can be. */
const MORE_SEED = `
  do $x$
  declare
    xa uuid := (select owner from characters where name = 'Own A1'); xb uuid := (select owner from characters where name = 'Own B1'); xw uuid := tests.account('own-writer');
    a1 uuid := (select id from characters where name = 'Own A1'); a2 uuid := (select id from characters where name = 'Own A2'); b1 uuid := (select id from characters where name = 'Own B1');
    w1 uuid := tests.character(xw, 'Own Writer', 'alpha', now() - interval '60 days'); gone uuid := tests.character(xa, 'Own Given', 'alpha', now() - interval '60 days');
    t uuid := (select thread from acts where kind = 'post' and "character" = a1 order by created_at limit 1);
    pa uuid; pb uuid; bd uuid; dplay uuid; applied timestamptz; bp uuid; gp uuid; play uuid; veil uuid; k uuid; st uuid; pk uuid; o uuid; o2 uuid; file uuid; sid bigint; h interval := interval '1 hour';
  begin
    pa := tests.post(a1, t, 'A1 again.', now() - 3 * h);
    pb := tests.post(b1, t, 'B1 again.', now() - 3 * h);
    -- A catch, the gift card beside it.
    st := tests.act(b1, 'set', t, '{}', pb, now() - 2 * h);
    perform tests.act(b1, 'spring', t, jsonb_build_object('card', 'blot', 'trigger', 'reply', 'outcome', '{}'::jsonb, 'set', st), pb, now() - 2 * h);
    k := tests.act(a2, 'card', t, jsonb_build_object('card', 'splat', 'caught', st), pb, now() - 2 * h);
    insert into card_ledger (account, card, kind, act, price, at) values (xa, 'splat', 'played', k, 7, now() - 2 * h), (xa, 'sweetie', 'played', k, 0, now() - 2 * h);
    -- A saved effect on A1's post.
    play := tests.act(b1, 'card', t, '{"card": "sweetie"}', pa, now() - 2 * h);
    perform save_effect_state(xa, a1, play, '{}');
    -- A play from a veiled author's post, landing on the thread A1 started.
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('own-veil', 'Own Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
    insert into characters (name, staff, staff_kind, debuted_at) select 'Own Anonymous', 'own-anon', 'anonymous', now() - interval '60 days' where not exists (select 1 from characters where staff_kind = 'anonymous');
    bp := tests.post(b1, t, 'Veiled.', now() - 2 * h);
    veil := tests.act(w1, 'card', t, jsonb_build_object('card', 'own-veil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), bp, now() - 2 * h);
    insert into post_veils (play, post, veil, author, ends_at) values (veil, bp, 'author', b1, now() + 24 * h);
    k := tests.act(b1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'thread', 'thread', t), bp, now() - h);
    insert into play_reach (play, reach, thread, ends_at, started_at) values (k, 'thread', t, '2099-01-01Z', now() - h);
    if not exists (select 1 from post_veil_cover v where v.act = k) then raise 'the play is not under the veil'; end if;
    -- Crowd pay.
    sid := (select max(id) from settlements);
    insert into wallet_events (account, kind, change, balance_after, settlement, at) values (xa, 'crowd', 2, 2, sid, now() - h);
    insert into crowd_paid (settlement, account, act, most) values (sid, xa, pa, 7);
    insert into settings (key, value) values ('trading', '{"offerHours": 168, "openMost": 40, "linesMost": 8, "copiesMost": 60}') on conflict (key) do nothing;
    insert into settings (key, value) values ('systemEnabled', 'true'), ('pound', '{"letterPrice": 30, "fileHours": 5, "staleHours": 48, "lettersMost": 3, "rulingsPerDay": 20}') on conflict (key) do update set value = excluded.value;
    -- Trades: A posts a sealed pack and B takes it (posted, taken and took); A posts and withdraws; B buys a pack of their own.
    insert into pack_kinds (key, pulls, leaves, contents) values ('own-pack', null, '{}', array['sweetie']);
    insert into packs (account, pack, price, contents, source, bought_at) values (xa, 'own-pack', 5, array['sweetie'], 'bought', now() - 4 * h) returning id into pk;
    insert into packs (account, pack, price, contents, source, bought_at) values (xb, 'own-pack', 5, array['sweetie'], 'bought', now() - 4 * h);
    insert into card_ledger (account, card, kind, price) select xa, 'sweetie', 'bought', 0 from generate_series(1, 5);
    insert into card_ledger (account, card, kind, price) select xb, 'splat', 'bought', 0 from generate_series(1, 5);
    o := (post_offer(xa, jsonb_build_array(jsonb_build_object('item', 'pack', 'pack', pk)), '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
    perform take_offer(xb, o, '[[{"item": "card", "card": "splat", "n": 1}]]');
    o2 := (post_offer(xa, '[{"item": "card", "card": "sweetie", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]') ->> 'offer')::uuid;
    perform withdraw_offer(xa, o2);
    -- Cosmetics: a random event, a gear granted twice in one line and once through a character, one a present gave and one an unopened box gave back.
    insert into random_events (account, character, at, outcome, line, line_text) values (xa, a1, now() - 5 * h, 'line', 'own-line', 'A line.');
    insert into gear_kinds (key, rarity) values ('own-hat', 'common');
    insert into gear_ledger (account, gear, kind, at) values (xa, 'own-hat', 'granted', now() - 6 * h), (xa, 'own-hat', 'granted', now() - 6 * h);
    insert into gear_ledger (account, gear, kind, through, at) values (xa, 'own-hat', 'granted', a1, now() - 6 * h);
    insert into gear_ledger (account, gear, kind, act, at) values (xa, 'own-hat', 'given', k, now() - 5 * h), (xa, 'own-hat', 'unwrapped', k, now() - 4 * h);
    -- A card of A1's that reached a board and names no target, so the page must look the board up.
    insert into boards (slug, name) values ('own-reach', 'Own Reach') returning id into bd;
    k := tests.act(a1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'board', 'board', bd), null, now() - h);
    insert into card_ledger (account, card, kind, act, price, at) values (xa, 'sweetie', 'played', k, 0, now() - h);
    -- A gift card's box of A's, beside the play that left it.
    k := tests.act(a1, 'card', t, '{"card": "sweetie"}', pb, now() - h);
    insert into card_ledger (account, card, kind, act, price, at) values (xa, 'sweetie', 'played', k, 0, now() - h);
    insert into gift_box (box, account, card, paid) values (k, xa, 'sweetie', 0);
    -- A Turn of A2's, announced and dated at its class's start.
    insert into class_history (character, class_key, started_at) values (a2, 'alpha', date_trunc('second', now()) - h);
    perform tests.act(a2, 'announce', t, '{"what": "turn", "class": "alpha", "was": "beta"}', null, date_trunc('second', now()) - h);
    -- A character that changes hands: written under before and after.
    gp := tests.post(gone, t, 'Mine for now.', now() - 3 * h);
    perform tests.act(b1, 'card', t, '{"card": "sweetie"}', gp, now() - 3 * h);
    insert into wallets (account, balance) values (xw, 600) on conflict (account) do update set balance = 600;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', xa, 'role', 'authenticated')::text, true);
    perform give_up(gone);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', xw, 'role', 'authenticated')::text, true);
    perform write_letter(gone, 'beta', 'Please.');
    perform set_config('request.jwt.claims', '', true);
    file := open_file_of(gone);
    set constraints all immediate;
    set constraints all deferred;
    alter table adoption_files disable trigger user;
    update adoption_files set closes_at = now() - interval '1 minute' where id = file;
    alter table adoption_files enable trigger user;
    perform close_file(file, 'placed', (select l.id from adoption_letters l where l.file = (select f.id from adoption_files f join pound_stays ps on ps.id = f.stay where ps."character" = gone order by f.id limit 1) and l.account = xw), 'x', 'own-mod');
    perform tests.act(b1, 'card', t, '{"card": "sweetie"}', gp, clock_timestamp());
    -- A duel it cast, in a window that ended before the adoption and was applied after: the line is the adopter's (held at applied_at), though its own time is before they held the character.
    dplay := tests.act(gone, 'card', t, jsonb_build_object('card', 'own-duel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b1, 'targetName', 'Own B1', 'starts', now() - 3 * h, 'ends', now() - h), pb, now() - 3 * h);
    insert into duel_sides (play, "character", opens, closes) values (dplay, gone, now() - 3 * h, now() - h), (dplay, b1, now() - 3 * h, now() - h);
    applied := clock_timestamp();
    insert into settlements (starts_at, ends_at, season, applied_at) values (now() - 2 * h, now() - h, (select min(id) from seasons), applied) returning id into sid;
    perform set_config('kayfabb.warn_writer', 'on', true);
    k := tests.act(null::uuid, 'ban', t, jsonb_build_object('character', b1, 'days', 3, 'until', (applied + 72 * h)::text, 'season', 1, 'play_act', dplay,
      'duel', jsonb_build_object('card', 'own-duel', 'caster', gone, 'target', b1, 'caster_amount', 250, 'target_amount', 100)), null, clock_timestamp());
    perform set_config('kayfabb.warn_writer', '', true);
    insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, target_ban) values (sid, dplay, gone, b1, 250, 100, k);
    if not exists (select 1 from landed l join adoption_files f on true join pound_stays ps on ps.id = f.stay and ps."character" = l."character"
                    join pound_leaves pl on pl.stay = ps.id where l.what = 'duel' and l."character" = gone and l.at < pl.at and l.held_at > pl.at) then raise 'the duel does not straddle the adoption'; end if;
    if (select owner from characters where id = gone) is distinct from xw then raise 'the character did not change hands'; end if;
  end $x$;`;

/** Today's log_page with no row limit, made from its own definition, so the pages are held against today's columns and order. */
const ALL = `
  do $x$
  declare q text := pg_get_functiondef('public.log_page(timestamptz)'::regprocedure);
  begin
    q := replace(q, 'FUNCTION public.log_page(', 'FUNCTION public.log_page_all(');
    q := replace(q, 'log_page.in_before', 'log_page_all.in_before');
    q := regexp_replace(q, '\\mlimit 200\\M', '', 'gi');
    q := replace(q, 'log_page_all.in_before, 200)', 'log_page_all.in_before, 1000)');
    execute q;
  end $x$;
  grant execute on function public.log_page_all(timestamptz) to authenticated;`;

/**
 * The rows that hold log_keys' and log_reached's clauses one by one (#2753), over the generated history. Written after the settlements are put in order, since its two settlements are the newest.
 * A face-down row's account is the setter's holder when it was set, as place_set writes it.
 */
const EDGES_SEED = `
  do $e$
  declare
    mod uuid := (select id from characters where staff = 'gen-mod'); bd uuid := (select id from boards where slug = 'gen-to');
    cast_ uuid[] := array(select id from characters where name like 'Gen %' and staff is null order by name);
    th uuid; p uuid; pl uuid; st uuid; k uuid; c uuid; d uuid; e uuid; s1 bigint; s2 bigint; entry bigint; a uuid; o uuid; wall uuid; draw uuid; pk uuid; i int := 0; m record;
    h interval := interval '1 hour';
  begin
    th := tests.thread('Gen edges');
    p := tests.post((select id from characters where name = 'Own Writer'), th, 'Edges.', now() - interval '60 days');
    -- Infractions, reports and group moves of each character a minute before and a minute after every change of hands: each holder's lines stop at their own stretch.
    perform set_config('kayfabb.warn_writer', 'on', true);
    perform set_config('kayfabb.staff_writer', 'on', true);
    perform set_config('kayfabb.report_writer', 'on', true);
    for m in select * from gen.moved order by at loop
      -- an infraction is about a post of its character's, in its thread
      pl := tests.post(m."character", th, 'Warned.', now() - interval '55 days');
      foreach a in array array[null, null]::uuid[] loop
        i := i + 1;
        k := tests.act(null::uuid, 'infraction', th, jsonb_build_object('character', m."character", 'band', 'minor', 'points', 1, 'rule_number', null, 'board', bd, 'about_act', pl, 'visit_act', null,
          'staff', 'gen-mod', 'expires_at', (now() + 720 * h)::text), null, m.at + (case when i % 2 = 0 then 1 else -1 end) * interval '1 minute');
        perform tests.act(m."character", 'report', th, '{"reason": "edge"}', p, m.at + (case when i % 2 = 0 then 1 else -1 end) * interval '2 minutes');
        perform tests.act(mod, 'move', th, jsonb_build_object('kind', 'conferGroup', 'params', jsonb_build_object('character', m."character"::text, 'group', 'trialMembers', 'board', bd::text), 'demand', null,
          'expires_at', (now() + 48 * h)::text), null, m.at + (case when i % 2 = 0 then 1 else -1 end) * interval '3 minutes');
      end loop;
    end loop;
    perform set_config('kayfabb.warn_writer', '', true);
    perform set_config('kayfabb.staff_writer', '', true);
    perform set_config('kayfabb.report_writer', '', true);

    -- Face-down cards. Every set has its row, as place_set writes one: the history's, own-seed's and the shapes' sets that were planted without. The history's have all sprung; their rows are past their time, so that only the spring keeps
    -- each from being a lapsed back too.
    set local session_replication_role = replica;
    insert into face_down (play, account, card, post, thread, round, ends_at)
      select x.id, gen.holder(x."character", x.created_at), 'sweetie', x.target_act_id, x.thread,
             coalesce((select max(round) from face_down f where f.post = x.target_act_id), 0) + row_number() over (partition by x.target_act_id order by x.created_at, x.id), x.created_at + interval '1 day'
        from acts x where x.kind = 'set' and not exists (select 1 from face_down f where f.play = x.id);
    set local session_replication_role = origin;
    -- For each character: a back that lapsed, one still live, one taken back before its time, and one set before the character's first change of hands and ended after it (its line stays with the one who set it).
    foreach c in array cast_ loop
      pl := tests.post(c, th, 'Backed.', now() - interval '50 days');
      select x.at into m from gen.moved x where x."character" = c order by x.at limit 1;
      st := tests.act(c, 'set', th, '{}', pl, now() - interval '20 days');
      insert into face_down (play, account, card, post, thread, round, ends_at) values (st, gen.holder(c, now() - interval '20 days'), 'sweetie', pl, th, 1, now() - interval '19 days');
      st := tests.act(c, 'set', th, '{}', pl, now() - interval '2 days');
      insert into face_down (play, account, card, post, thread, round, ends_at) values (st, gen.holder(c, now() - interval '2 days'), 'sweetie', pl, th, 2, now() + interval '2 days');
      st := tests.act(c, 'set', th, '{}', pl, now() - interval '15 days');
      insert into face_down (play, account, card, post, thread, round, ends_at) values (st, gen.holder(c, now() - interval '15 days'), 'sweetie', pl, th, 3, now() - interval '13 days');
      perform tests.act(c, 'take_back', th, jsonb_build_object('set', st), pl, now() - interval '14 days');
      continue when m.at is null;
      st := tests.act(c, 'set', th, '{}', pl, m.at - h);
      insert into face_down (play, account, card, post, thread, round, ends_at) values (st, gen.holder(c, m.at - h), 'sweetie', pl, th, 4, m.at + 24 * h);
      perform tests.act(c, 'take_back', th, jsonb_build_object('set', st), pl, m.at + h);
    end loop;

    -- A card played before a change of hands and ended by an admin after it, and a class named for that play by a settlement that ends after it.
    insert into settlements (starts_at, ends_at, season, applied_at) values (now() - 26 * h, clock_timestamp(), (select min(id) from seasons), clock_timestamp()) returning id into s1;
    for m in select distinct on (x."character") x."character" as c, x.at from gen.moved x order by x."character", x.at loop
      k := tests.act(m.c, 'card', th, '{"card": "sweetie"}', p, m.at - 2 * h);
      perform gen.ended(k, th, m.at + 2 * h);
      insert into scored_as (settlement, character, class_key, play) values (s1, m.c, 'alpha', k);
    end loop;

    -- A duel decided after its caster changed hands, whose ban Act is dated before the change: the ban's line is held when the duel settled.
    select x."character" as c, x.at into m from gen.moved x order by x.at limit 1;
    c := m.c;
    d := (select x from unnest(cast_) x where x <> c limit 1);
    pl := tests.post(d, th, 'Duelled.', m.at - 80 * h);
    k := tests.act(c, 'card', th, jsonb_build_object('card', 'genduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', d, 'targetName', 'x', 'starts', m.at - 72 * h, 'ends', m.at - 48 * h), pl, m.at - 72 * h);
    insert into duel_sides (play, "character", opens, closes) values (k, c, m.at - 72 * h, m.at - 48 * h), (k, d, m.at - 72 * h, m.at - 48 * h);
    insert into settlements (starts_at, ends_at, season, applied_at) values (now() - 25 * h, clock_timestamp(), (select min(id) from seasons), m.at + h) returning id into s2;
    perform set_config('kayfabb.warn_writer', 'on', true);
    e := tests.act(null::uuid, 'ban', th, jsonb_build_object('character', c, 'days', 3, 'until', (m.at + 73 * h)::text, 'season', 1, 'play_act', k,
      'duel', jsonb_build_object('card', 'genduel', 'caster', c, 'target', d, 'caster_amount', 0, 'target_amount', 100)), null, m.at - h);
    perform set_config('kayfabb.warn_writer', '', true);
    insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban) values (s2, k, c, d, 0, 100, e);

    -- A drawing of one of a player's characters on another's post: a draw of theirs, and no wall of theirs drawn on.
    select w.play, w.post, x.id as author, y.id as drawer into m
      from surface_marks w join characters x on x.id = w.author join characters y on y.owner = x.owner and y.id <> x.id where x.name = 'Own A1' and y.name = 'Own A2' limit 1;
    if m.play is null then raise 'no wall for the own drawing'; end if;
    set local session_replication_role = replica;
    draw := tests.act(m.drawer, 'draw', th, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('0', 10000)), m.play, now() - 5 * h);
    set local session_replication_role = origin;
    insert into surface_marks (act, play, post, author, character, kind, cells, at) values (draw, m.play, m.post, m.author, m.drawer, 'draw', 5, now() - 5 * h);

    -- A pack received in trade, bought twenty days into a month past: the log dates it by the month, with the history's lines between the two.
    set local session_replication_role = replica;
    insert into packs (account, pack, price, contents, source, bought_at)
      values (gen.holder(cast_[1], now()), 'own-pack', 5, array['sweetie'], 'bought', (date_trunc('month', (now() - interval '25 days') at time zone 'UTC') + interval '20 days') at time zone 'UTC') returning id into pk;
    insert into pack_moves (pack, offer, kind, to_account) select pk, (select id from trade_offers limit 1), 'traded', id from accounts where id in (select owner from characters where id = any (cast_)) and id <> gen.holder(cast_[1], now()) order by accounts.id limit 1;
    -- A pack bought at the same time, traded away and got back in trade: one line, at its purchase, and none at its month.
    insert into packs (account, pack, price, contents, source, bought_at)
      values (gen.holder(cast_[1], now()), 'own-pack', 5, array['sweetie'], 'bought', (date_trunc('month', (now() - interval '25 days') at time zone 'UTC') + interval '20 days') at time zone 'UTC') returning id into pk;
    insert into pack_moves (pack, offer, kind, to_account, at) select pk, (select id from trade_offers limit 1), 'traded', id, now() - 3 * h from accounts where id in (select owner from characters where id = any (cast_)) and id <> gen.holder(cast_[1], now()) order by accounts.id limit 1;
    insert into pack_moves (pack, offer, kind, to_account, at) values (pk, (select id from trade_offers limit 1), 'traded', gen.holder(cast_[1], now()), now() - 2 * h);
    set local session_replication_role = origin;

    -- Acts a line reaches only by one pointer each, named by a share of the settlement: what a walk that dropped the pointer, or stopped a step short, would leave off every page.
    a := gen.holder(cast_[1], now());
    insert into ledger (settlement, account, character, reason, amount) values (s1, a, cast_[1], 'gen.chain', 1) returning id into entry;
    pl := tests.post(cast_[3], th, 'Two steps out.', now() - interval '45 days');
    -- the post two steps out is its own, or another Act here would bring it at one step
    st := tests.post(cast_[3], th, 'Further out.', now() - interval '45 days');
    -- (with the triggers off: only their pointers are read)
    set local session_replication_role = replica;
    -- an intercept's visit_act, and from the Act it names a second step to its target
    d := tests.act(cast_[3], 'set', th, '{}', st, now() - interval '45 days');
    k := tests.act(cast_[3], 'intercept', th, jsonb_build_object('visit_act', d, 'kind', 'quiz', 'succeeded', false), pl, now() - interval '45 days');
    insert into ledger_shares (ledger, act, amount) values (entry, k, 1);
    -- a spring's caught
    d := tests.act(cast_[3], 'set', th, '{}', pl, now() - interval '45 days');
    k := tests.act(cast_[3], 'spring', th, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', gen_random_uuid(), 'caught', d), pl, now() - interval '45 days');
    insert into ledger_shares (ledger, act, amount) values (entry, k, 1);
    -- the spring a card set off
    d := tests.act(cast_[3], 'set', th, '{}', pl, now() - interval '44 days');
    k := tests.act(cast_[3], 'card', th, jsonb_build_object('card', 'sweetie', 'spring', d), pl, now() - interval '44 days');
    insert into ledger_shares (ledger, act, amount) values (entry, k, 1);
    set local session_replication_role = origin;
    -- The kept list is made to agree with what is planted: the settlements were handed their windows with the triggers off, and so were some of these rows.
    perform refresh_landed(n.what, n.ref) from (select what, ref from landed_refs() union select what, ref from landed) n;
    if exists (select 1 from landed_drift()) then raise 'landed drifts from what is planted: %', (select jsonb_agg(to_jsonb(x)) from (select * from landed_drift() limit 5) x); end if;
  end $e$;`;

/** The lines of a log_page answer, today's or a page's: the time of each, one for a row of a source, for a settlement's ledger rows together, and for a lapsed back's `cards` and `setEnds` rows together. */
const LINES = `
  create function pg_temp.lines_of(doc jsonb) returns setof timestamptz language plpgsql stable as $l$
  declare s jsonb := doc -> 'sources'; k text; col text; times text[] := array['wallet:at', 'packs:bought_at', 'playsOnMine:at', 'writes:at', 'draws:at', 'wallsDrawn:at', 'saves:saved_at', 'setEnds:ended_at', 'caught:at', 'ended:at',
    'infractions:at', 'bans:at', 'duels:ends_at', 'falls:at', 'groupMoves:at', 'reports:at', 'appeals:at', 'cosmetics:at', 'ballots:at', 'pollCloses:at', 'moved:at', 'trades:at', 'letters:at', 'pound:at'];
  begin
    -- a source this list does not know is a fault, not a source with no lines
    select key into k from jsonb_object_keys(s) key where key not in ('ledger', 'cards', 'crowd', 'setPasses') and not exists (select 1 from unnest(times) t where split_part(t, ':', 1) = key) limit 1;
    if k is not null then raise 'no time is named for the source %', k; end if;
    foreach col in array times loop
      return query select (x ->> split_part(col, ':', 2))::timestamptz from jsonb_array_elements(s -> split_part(col, ':', 1)) x;
    end loop;
    return query select t.at from (select distinct x -> 'settlement', (x ->> 'ends_at')::timestamptz as at from jsonb_array_elements(s -> 'ledger') x) t;
    return query select (x ->> 'ends_at')::timestamptz from jsonb_array_elements(doc -> 'scoredAs') x;
    return query select (x ->> 'at')::timestamptz from jsonb_array_elements(s -> 'cards') x
      where not (x ->> 'kind' = 'returned' and x -> 'act' = 'null'::jsonb
        and exists (select 1 from jsonb_array_elements(s -> 'setEnds') y where y ->> 'ended_by' = 'time' and y -> 'card' = x -> 'card' and y -> 'ended_at' = x -> 'at'));
  end $l$;
  -- A trap's catch with a gift card beside it is two rows of my_caught with one time and one play, which neither today's order nor the pages' says anything about: such a pair is put in one order before the two are compared.
  create function pg_temp.tied(of jsonb) returns jsonb language sql immutable as $t$
    select coalesce(jsonb_agg(v order by first, v::text), '[]')
      from (select e.value as v, min(e.n) over (partition by e.value -> 'at', e.value -> 'play') as first from jsonb_array_elements(of) with ordinality e(value, n)) x
  $t$;
  -- What each page should hold, by the plan's page rule, from today's whole log: how many lines, and the cursor it gives.
  create temp table line (who uuid, at timestamptz);
  insert into line select o.who, t from old_docs o cross join lateral pg_temp.lines_of(o.doc) t;
  create index on line (who, at);
  analyze line;
  create temp table counted as
    select w.who, w.most, w.page, (select count(*) from pg_temp.lines_of(w.doc)) as got, (w.doc ->> 'before')::timestamptz as got_before,
           case when r.n <= w.most then r.n when r.edge = r.newest then (select count(*) from line l where l.who = w.who and l.at = r.newest)
                else (select count(*) from line l where l.who = w.who and l.at <= r.cursor and l.at > r.edge) end as want,
           case when r.n <= w.most then null when r.edge < r.newest then r.edge
                when exists (select 1 from line l where l.who = w.who and l.at < r.newest) then r.newest - interval '1 microsecond' end as want_before
      from walk w
      cross join lateral (select coalesce((select (p.doc ->> 'before')::timestamptz from walk p where p.who = w.who and p.most = w.most and p.page = w.page - 1), 'infinity') as cursor) c
      cross join lateral (
        select c.cursor, count(*) as n, max(l.at) as newest, (select l2.at from line l2 where l2.who = w.who and l2.at <= c.cursor order by l2.at desc offset w.most limit 1) as edge
          from line l where l.who = w.who and l.at <= c.cursor) r;`;

/** The documents of one walk are kept, and compared here: the rows of each source in page order. */
const WALK = `
  create temp table size (who uuid, most integer);
  insert into size select a.id, n from accounts a join auth.users u on u.id = a.id cross join lateral unnest(case when u.email like 'gen-%' then array[7, 50, 200] else array[1, 7, 200] end) n;
  create function pg_temp.sizes(of uuid) returns integer[] language sql stable as 'select array_agg(most order by most) from size where who = of';
  create temp table walk (who uuid, most integer, page integer, doc jsonb);
  create temp table old (who uuid, doc jsonb);
  grant all on walk, old to authenticated;
  do $w$
  declare who uuid; n integer; d jsonb; before timestamptz; was timestamptz; i integer;
  begin
    for who in select id from accounts loop
      foreach n in array pg_temp.sizes(who) loop
        before := null; i := 0;
        loop
          perform tests.become(who);
          d := log_page(before, n);
          perform tests.unbecome();
          insert into walk values (who, n, i, d);
          was := before; before := d ->> 'before'; i := i + 1;
          exit when before is null;
          if was is not null and before >= was then raise 'the cursor did not move: % then %', was, before; end if;
          if i > 5000 then raise 'the walk does not end'; end if;
        end loop;
      end loop;
    end loop;
  end $w$;`;

/** Rows of `key` (a path into the document) joined over a walk's pages, in page order. */
const joined = (path: string) => `(select coalesce(jsonb_agg(e.value order by w.page, e.ordinality), '[]') from walk w cross join lateral jsonb_array_elements(coalesce(w.doc ${path}, '[]')) with ordinality e where w.who = o.who and w.most = m.most)`;

/** A granted gear's id is another since 0697 (the caller's own count, supabase/tests/0697-shared-counters.sql), so it is left out of both sides; the row and its place in the order are held. */
const GRANT_IDS = ['old_docs', 'walk'].map((t) => `
  update ${t} set doc = jsonb_set(doc, '{sources,cosmetics}', (
    select coalesce(jsonb_agg(case when e.x ->> 'kind' = 'granted' then e.x - 'id' else e.x end order by e.o), '[]') from jsonb_array_elements(doc -> 'sources' -> 'cosmetics') with ordinality e(x, o)))
  where jsonb_typeof(doc -> 'sources' -> 'cosmetics') = 'array';`).join('');

test('every account\'s pages join to every line of its log, once, each with the lines the page rule gives it', () => {
  const old = databaseBefore('0686', 'pages');
  assert.equal(old.crossing, '0686_log_line_indexes.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    makeShapes(run);
    run(OWN_SEED);
    run(MORE_SEED);
    run(HISTORY);
    // The seeds plant settlements out of time order, and the history's windows 700 days back, before the plays they name. log_page takes settlement ids to rise with their ends, as apply_settlement makes them (0524), and a class is named
    // only for a play made before the window that settled it ended. So each of the history's windows is moved to the time it was applied, the windows are handed to the ids in time order, and a class named for a later play is dropped.
    run(`set session_replication_role = replica;
      create temp table w as select row_number() over (order by e.ends_at, e.id) as n, e.ends_at - e.length as starts_at, e.ends_at
        from (select id, ends_at - starts_at as length, case when ends_at < now() - interval '300 days' then applied_at else ends_at end as ends_at from settlements) e;
      update settlements set starts_at = starts_at - interval '1000 years', ends_at = ends_at - interval '1000 years';
      with i as (select id, row_number() over (order by id) as n from settlements)
      update settlements s set starts_at = w.starts_at, ends_at = w.ends_at from i join w using (n) where s.id = i.id;
      alter table scored_as disable trigger user;
      delete from scored_as s using settlements t, acts k where t.id = s.settlement and k.id = s.play and k.created_at > t.ends_at;
      alter table scored_as enable trigger user;`);
    run(EDGES_SEED);

    const out = run(`
      begin;
      ${ALL}
      create temp table old_docs (who uuid, doc jsonb);
      grant all on old_docs to authenticated;
      do $o$
      declare who uuid; d jsonb;
      begin
        for who in select id from accounts loop
          perform tests.become(who);
          d := log_page_all(null);
          perform tests.unbecome();
          insert into old_docs values (who, d);
        end loop;
      end $o$;
      ${insideOne(old.remaining)}
      ${WALK}
      ${GRANT_IDS}
      ${LINES}
      with m as (select who, most from size),
      s as (
        select o.who, m.most, k.key, o.doc -> 'sources' -> k.key as want,
               -- The multiplier a ledger row counted at (0705) is a later part than the answer held against.
               case when k.key = 'ledger' then (select coalesce(jsonb_agg(e.value - 'multiplier' order by e.ord), '[]') from jsonb_array_elements(${joined(`-> 'sources' -> k.key`)}) with ordinality e(value, ord))
                    else ${joined(`-> 'sources' -> k.key`)} end as got
          from old_docs o join m using (who) cross join lateral jsonb_object_keys(o.doc -> 'sources') k(key)
      ),
      sets as (
        select o.who, m.most, k.key,
               (select coalesce(jsonb_agg(e.value order by e.value::text), '[]') from jsonb_array_elements(o.doc -> k.key) e) as want,
               (select coalesce(jsonb_agg(e.value order by e.value::text), '[]') from jsonb_array_elements(${joined(`-> k.key`)}) e) as got
          from old_docs o join m using (who) cross join (values ('shares'), ('scoredAs')) k(key)
        union all
        -- what a page looks up for its lines: a thread or a board can be on more than one page, so these are held as distinct sets
        select o.who, m.most, k.key,
               (select coalesce(jsonb_agg(distinct e.value), '[]') from jsonb_array_elements(o.doc -> k.key) e),
               (select coalesce(jsonb_agg(distinct e.value), '[]') from jsonb_array_elements(${joined(`-> k.key`)}) e)
          from old_docs o join m using (who) cross join (values ('threads'), ('boards'), ('states'), ('gives'), ('turns')) k(key)
      ),
      a as (
        select o.who, m.most,
               (select count(*) from walk w cross join lateral jsonb_array_elements(w.doc -> 'acts') x where w.who = o.who and w.most = m.most
                  and not exists (select 1 from jsonb_array_elements(o.doc -> 'acts') y where y = x)) as strange,
               (select count(*) from jsonb_array_elements(o.doc -> 'acts') y where not exists (select 1 from walk w cross join lateral jsonb_array_elements(w.doc -> 'acts') x where w.who = o.who and w.most = m.most and x = y)) as left_out
          from old_docs o join m using (who)
      ),
      -- what each page must hold by itself, whatever the pages before it held
      alone as (
        select w.who, w.most, w.page, x.lacks
          from walk w join old_docs o on o.who = w.who
          cross join lateral (
            select 'turns' as lacks where w.doc -> 'turns' is distinct from o.doc -> 'turns'
            union all
            select 'the Act of a Turn' from jsonb_array_elements(w.doc -> 'turns') t where not exists (select 1 from jsonb_array_elements(w.doc -> 'acts') a where a -> 'id' = t -> 'act')
            union all
            select 'a ' || (a #>> '{payload,reach}') from jsonb_array_elements(w.doc -> 'acts') a
             where a ->> 'kind' = 'card' and a #>> '{payload,reach}' in ('thread', 'board') and jsonb_typeof(a #> '{payload,targetName}') is distinct from 'string'
               and (a -> 'payload') ? (a #>> '{payload,reach}') -- the generated history's cards name their reach in play_reach alone, so no page can look a name up for them
               and not exists (select 1 from jsonb_array_elements(w.doc -> ((a #>> '{payload,reach}') || 's')) n where n ->> 'id' = a -> 'payload' ->> (a #>> '{payload,reach}'))) x
      )
      select jsonb_build_object(
        'accounts', (select count(*) from old_docs),
        'lines', (select coalesce(sum(jsonb_array_length(want)) filter (where most = 200), 0) from s where jsonb_typeof(want) = 'array'),
        'miscounted', (select coalesce(jsonb_agg(format('%s in_most %s page %s: %s lines, cursor %s; wants %s, %s', u.email, c.most, c.page, c.got, c.got_before, c.want, c.want_before) order by u.email, c.most, c.page), '[]')
                         from counted c join auth.users u on u.id = c.who where c.got <> c.want or c.got_before is distinct from c.want_before),
        'empty', (select coalesce(jsonb_agg(key order by key), '[]') from (select key from s where most = 200 group by key having sum(case when jsonb_typeof(want) = 'array' then jsonb_array_length(want) else 0 end) = 0) z),
        'trades', (select coalesce(jsonb_agg(distinct x ->> 'event'), '[]') from old_docs o, jsonb_array_elements(o.doc -> 'sources' -> 'trades') x),
        'packs', (select coalesce(jsonb_agg(distinct x ->> 'source'), '[]') from old_docs o, jsonb_array_elements(o.doc -> 'sources' -> 'packs') x),
        'cosmetics', (select coalesce(jsonb_agg(distinct x ->> 'kind'), '[]') from old_docs o, jsonb_array_elements(o.doc -> 'sources' -> 'cosmetics') x),
        'beside', (select jsonb_object_agg(key, n) from (select key, sum(jsonb_array_length(want)) n from sets where most = 200 group by key) z),
        'sources', (select coalesce(jsonb_object_agg(key, n), '{}') from (select key, sum(jsonb_array_length(want)) n from s where most = 200 and jsonb_typeof(want) = 'array' group by key) z),
        'pages', (select jsonb_object_agg(most, n) from (select most, count(*) n from walk group by most) z),
        'differ', (select coalesce(jsonb_agg(format('%s in_most %s %s: want %s got %s', u.email, z.most, z.key, left(z.want::text, 300), left(z.got::text, 300))), '[]')
                     from (select who, most, key, case when key = 'caught' then pg_temp.tied(want) else want end as want, case when key = 'caught' then pg_temp.tied(got) else got end as got from s union all select * from sets) z
                     join auth.users u on u.id = z.who where z.want is distinct from z.got),
        'alone', (select coalesce(jsonb_agg(distinct format('%s in_most %s: a page lacks %s', u.email, l.most, l.lacks)), '[]') from alone l join auth.users u on u.id = l.who),
        'acts', (select coalesce(jsonb_agg(format('%s in_most %s: %s not in log_page_all, %s left out', u.email, a.most, a.strange, a.left_out)), '[]')
                   from a join auth.users u on u.id = a.who where a.strange > 0 or a.left_out > 0))::text;
      rollback;`);
    const got = JSON.parse(out.split('\n').pop()!) as { accounts: number; lines: number; sources: Record<string, number>; empty: string[]; trades: string[]; packs: string[]; cosmetics: string[]; beside: Record<string, number>; pages: Record<string, number>; differ: string[]; alone: string[]; acts: string[]; miscounted: string[] };
    assert.ok(got.accounts > 5 && got.lines > 50, `the shapes were planted: ${got.accounts} accounts, ${got.lines} lines`);
    // Every source the answer has is held against at least one row, so a kind that stops being planted fails by name.
    // `setPasses` alone can hold none: my_face_down's passed_at is null by definition, and the plan keeps the key, empty.
    assert.deepEqual(got.empty, ['setPasses'], `no account has a line of: ${got.empty.join(', ')}`);
    assert.deepEqual([got.trades.sort(), got.packs.sort()], [['posted', 'taken', 'took', 'withdrawn'], ['bought', 'traded']], 'every trade event, and packs bought and received in trade');
    assert.deepEqual(got.cosmetics.sort(), ['awarded', 'beltBack', 'found', 'given', 'granted', 'lost', 'reversed', 'unwrapped'], 'every kind of cosmetic line');
    const bare = ['shares', 'scoredAs', 'threads', 'boards', 'states', 'gives', 'turns'].filter((k) => !((got.beside[k] ?? 0) > 0));
    assert.deepEqual(bare, [], `no account has any of: ${bare.join(', ')}`);
    assert.deepEqual(got.miscounted, [], `${got.miscounted.length} pages are short or long:\n${got.miscounted.slice(0, 12).join('\n')}`);
    assert.deepEqual(got.differ, [], `${got.differ.length} sources differ:\n${got.differ.slice(0, 20).join('\n')}`);
    assert.deepEqual(got.alone, [], got.alone.join('\n'));
    assert.deepEqual(got.acts, [], got.acts.join('\n'));
    console.log(`0690 pages: ${got.accounts} accounts, ${got.lines} lines; pages by in_most ${JSON.stringify(got.pages)}; lines by source ${JSON.stringify(got.sources)}`);
  } finally {
    old.drop();
  }
});
