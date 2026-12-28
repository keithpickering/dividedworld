/**
 * The pages of 0690's log_page, joined, hold every line of a player's log once (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2). On a database of its own, built from the migrations before 0686 (e2e/0055
 * holds the point before 0690, and a point is one file's), the test instance's fixtures, the cold-read shapes (cold-shapes.ts), e2e/0047's rows (own-seed.ts) and MORE_SEED's, for the kinds those two
 * leave empty, are written. Today's log_page is copied without its 200-row limits, as log_page_all, and asked for every account
 * as role authenticated: what it answers is the player's views' rows, in today's order and columns. 0686 and 0690 are applied, and every account's log is walked from the newest page to the end, at most
 * 1, 7 and 200 lines a page. The test holds, for every account and each of the three:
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

/** The documents of one walk are kept, and compared here: the rows of each source in page order. */
const WALK = `
  create temp table walk (who uuid, most integer, page integer, doc jsonb);
  create temp table old (who uuid, doc jsonb);
  grant all on walk, old to authenticated;
  do $w$
  declare who uuid; n integer; d jsonb; before timestamptz; was timestamptz; i integer;
  begin
    for who in select id from accounts loop
      foreach n in array array[1, 7, 200] loop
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

test('every account\'s pages of 1, 7 and 200 lines join to every line of its log, once', () => {
  const old = databaseBefore('0686', 'pages');
  assert.equal(old.crossing, '0686_log_line_indexes.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    makeShapes(run);
    run(OWN_SEED);
    run(MORE_SEED);
    // The two plant settlements out of time order. log_page takes settlement ids to rise with their ends, as apply_settlement makes them (0524), so the same windows are handed to the ids in order.
    run(`set session_replication_role = replica;
      update settlements set starts_at = starts_at - interval '1000 years', ends_at = ends_at - interval '1000 years';
      with w as (select starts_at + interval '1000 years' as starts_at, ends_at + interval '1000 years' as ends_at, row_number() over (order by ends_at, id) as n from settlements), i as (select id, row_number() over (order by id) as n from settlements)
      update settlements s set starts_at = w.starts_at, ends_at = w.ends_at from i join w using (n) where s.id = i.id;`);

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
      grant execute on function public.log_page(timestamptz, integer), public.log_keys(timestamptz, integer), public.log_reached(uuid[]) to authenticated;
      ${WALK}
      ${GRANT_IDS}
      with m as (select unnest(array[1, 7, 200]) as most),
      s as (
        select o.who, m.most, k.key, o.doc -> 'sources' -> k.key as want, ${joined(`-> 'sources' -> k.key`)} as got
          from old_docs o cross join m cross join lateral jsonb_object_keys(o.doc -> 'sources') k(key)
      ),
      sets as (
        select o.who, m.most, k.key,
               (select coalesce(jsonb_agg(e.value order by e.value::text), '[]') from jsonb_array_elements(o.doc -> k.key) e) as want,
               (select coalesce(jsonb_agg(e.value order by e.value::text), '[]') from jsonb_array_elements(${joined(`-> k.key`)}) e) as got
          from old_docs o cross join m cross join (values ('shares'), ('scoredAs')) k(key)
        union all
        -- what a page looks up for its lines: a thread or a board can be on more than one page, so these are held as distinct sets
        select o.who, m.most, k.key,
               (select coalesce(jsonb_agg(distinct e.value), '[]') from jsonb_array_elements(o.doc -> k.key) e),
               (select coalesce(jsonb_agg(distinct e.value), '[]') from jsonb_array_elements(${joined(`-> k.key`)}) e)
          from old_docs o cross join m cross join (values ('threads'), ('boards'), ('states'), ('gives'), ('turns')) k(key)
      ),
      a as (
        select o.who, m.most,
               (select count(*) from walk w cross join lateral jsonb_array_elements(w.doc -> 'acts') x where w.who = o.who and w.most = m.most
                  and not exists (select 1 from jsonb_array_elements(o.doc -> 'acts') y where y = x)) as strange,
               (select count(*) from jsonb_array_elements(o.doc -> 'acts') y where not exists (select 1 from walk w cross join lateral jsonb_array_elements(w.doc -> 'acts') x where w.who = o.who and w.most = m.most and x = y)) as left_out
          from old_docs o cross join m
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
               and not exists (select 1 from jsonb_array_elements(w.doc -> ((a #>> '{payload,reach}') || 's')) n where n ->> 'id' = a -> 'payload' ->> (a #>> '{payload,reach}'))) x
      )
      select jsonb_build_object(
        'accounts', (select count(*) from old_docs),
        'lines', (select coalesce(sum(jsonb_array_length(want)) filter (where most = 200), 0) from s where jsonb_typeof(want) = 'array'),
        'empty', (select coalesce(jsonb_agg(key order by key), '[]') from (select key from s where most = 200 group by key having sum(case when jsonb_typeof(want) = 'array' then jsonb_array_length(want) else 0 end) = 0) z),
        'trades', (select coalesce(jsonb_agg(distinct x ->> 'event'), '[]') from old_docs o, jsonb_array_elements(o.doc -> 'sources' -> 'trades') x),
        'packs', (select coalesce(jsonb_agg(distinct x ->> 'source'), '[]') from old_docs o, jsonb_array_elements(o.doc -> 'sources' -> 'packs') x),
        'cosmetics', (select coalesce(jsonb_agg(distinct x ->> 'kind'), '[]') from old_docs o, jsonb_array_elements(o.doc -> 'sources' -> 'cosmetics') x),
        'beside', (select jsonb_object_agg(key, n) from (select key, sum(jsonb_array_length(want)) n from sets where most = 200 group by key) z),
        'sources', (select coalesce(jsonb_object_agg(key, n), '{}') from (select key, sum(jsonb_array_length(want)) n from s where most = 200 and jsonb_typeof(want) = 'array' group by key) z),
        'pages', (select jsonb_object_agg(most, n) from (select most, count(*) n from walk group by most) z),
        'differ', (select coalesce(jsonb_agg(format('%s in_most %s %s: want %s got %s', u.email, z.most, z.key, left(z.want::text, 300), left(z.got::text, 300))), '[]')
                     from (select * from s union all select * from sets) z join auth.users u on u.id = z.who where z.want is distinct from z.got),
        'alone', (select coalesce(jsonb_agg(distinct format('%s in_most %s: a page lacks %s', u.email, l.most, l.lacks)), '[]') from alone l join auth.users u on u.id = l.who),
        'acts', (select coalesce(jsonb_agg(format('%s in_most %s: %s not in log_page_all, %s left out', u.email, a.most, a.strange, a.left_out)), '[]')
                   from a join auth.users u on u.id = a.who where a.strange > 0 or a.left_out > 0))::text;
      rollback;`);
    const got = JSON.parse(out.split('\n').pop()!) as { accounts: number; lines: number; sources: Record<string, number>; empty: string[]; trades: string[]; packs: string[]; cosmetics: string[]; beside: Record<string, number>; pages: Record<string, number>; differ: string[]; alone: string[]; acts: string[] };
    assert.ok(got.accounts > 5 && got.lines > 50, `the shapes were planted: ${got.accounts} accounts, ${got.lines} lines`);
    // Every source the answer has is held against at least one row, so a kind that stops being planted fails by name.
    // `setPasses` alone can hold none: my_face_down's passed_at is null by definition, and the plan keeps the key, empty.
    assert.deepEqual(got.empty, ['setPasses'], `no account has a line of: ${got.empty.join(', ')}`);
    assert.deepEqual([got.trades.sort(), got.packs.sort()], [['posted', 'taken', 'took', 'withdrawn'], ['bought', 'traded']], 'every trade event, and packs bought and received in trade');
    assert.deepEqual(got.cosmetics.sort(), ['awarded', 'beltBack', 'found', 'given', 'granted', 'lost', 'reversed', 'unwrapped'], 'every kind of cosmetic line');
    const bare = ['shares', 'scoredAs', 'threads', 'boards', 'states', 'gives', 'turns'].filter((k) => !((got.beside[k] ?? 0) > 0));
    assert.deepEqual(bare, [], `no account has any of: ${bare.join(', ')}`);
    assert.deepEqual(got.differ, [], `${got.differ.length} sources differ:\n${got.differ.slice(0, 20).join('\n')}`);
    assert.deepEqual(got.alone, [], got.alone.join('\n'));
    assert.deepEqual(got.acts, [], got.acts.join('\n'));
    console.log(`0690 pages: ${got.accounts} accounts, ${got.lines} lines; pages by in_most ${JSON.stringify(got.pages)}; lines by source ${JSON.stringify(got.sources)}`);
  } finally {
    old.drop();
  }
});
