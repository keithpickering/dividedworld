-- Acceptance: the kept list `landed` (docs/plans/2026-12-27-log-page-reads-plan.md, Task 1; supabase/migrations/0685_landed.sql).
--
-- Held here: the table's seven columns; for each of the 14 kinds one row, with `character`, `at`, `held_at`, `by` and `by_at`; the exclusions (a board play, a lapsed
-- back, an author's close, an Act of another kind, a belt given again, a reversal that gives no belt back); saving twice moves one row; a character that moves between
-- players changes no row; `landed_drift()` answers nothing when the table agrees, and names by `what` and `ref` a removed row, a stray one and a changed one; the grants.
--
-- Also held: a `card_texts` row of a set or a spring makes none; a `save` row goes with its
-- `effect_state` row.
--
-- Not held, because the schema refuses to plant them: a card Act with no character (`acts_character_null`), and a lockout's spring that names no back (`acts_well_formed`).
--
-- Not decided by the Spec, so not asserted: the `ref` of a row beyond what its table names (a settlement's and a card_texts row's ids are read as their digits).
--
-- The rows are written as the game's writers leave them, at times of this file's choosing. A deferred trigger is fired before each look ("a row is there as soon as the
-- write that made it commits").

select tests.unbecome();

create temp table lw_want (what text, ref text, who uuid, at timestamptz, held_at timestamptz, by_who uuid, by_at timestamptz);

create function pg_temp.want(what text, ref text, who uuid, at timestamptz, held_at timestamptz, by_who uuid default null, by_at timestamptz default null) returns void language sql as $$
  insert into lw_want values (what, ref, who, at, held_at, by_who, by_at)
$$;

-- The rows of one kind are exactly those wanted, every column.
create function pg_temp.holds(kind text, label text) returns void language plpgsql as $$
declare missing text; extra text;
begin
  set constraints all immediate;
  set constraints all deferred;
  select string_agg(format('(ref %s, character %s, at %s, held_at %s, by %s, by_at %s)', x.ref, x.who, x.at, x.held_at, x.by_who, x.by_at), ' ') into missing
    from (select w.ref, w.who, w.at, w.held_at, w.by_who, w.by_at from lw_want w where w.what = kind
          except all select l.ref, l."character", l.at, l.held_at, l.by, l.by_at from landed l where l.what = kind) x;
  select string_agg(format('(ref %s, character %s, at %s, held_at %s, by %s, by_at %s)', x.ref, x.who, x.at, x.held_at, x.by_who, x.by_at), ' ') into extra
    from (select l.ref, l."character" as who, l.at, l.held_at, l.by as by_who, l.by_at from landed l where l.what = kind
          except all select w.ref, w.who, w.at, w.held_at, w.by_who, w.by_at from lw_want w where w.what = kind) x;
  if missing is not null or extra is not null then
    raise exception '%: landed rows of kind ''%'' are not what the Acts say. Missing: %. Not wanted: %', label, kind, coalesce(missing, 'none'), coalesce(extra, 'none');
  end if;
end $$;

create function pg_temp.holds_all(label text) returns void language plpgsql as $$
declare k text;
begin
  foreach k in array array['play', 'save', 'write', 'endCast', 'endMine', 'setEnd', 'caught', 'duel', 'scoredAs', 'close', 'moved', 'reversed', 'lost', 'beltBack'] loop
    perform pg_temp.holds(k, label);
  end loop;
  if exists (select 1 from landed l where l.what not in ('play', 'save', 'write', 'endCast', 'endMine', 'setEnd', 'caught', 'duel', 'scoredAs', 'close', 'moved', 'reversed', 'lost', 'beltBack')) then
    raise exception '%: landed holds a kind the Spec does not name: %', label, (select string_agg(distinct l.what, ', ') from landed l);
  end if;
end $$;

create function pg_temp.at(n numeric) returns timestamptz language sql immutable as $$ select timestamptz '2026-03-01 00:00:00+00' + n * interval '1 minute' $$;

create function pg_temp.thread(title text) returns uuid language sql as $$ select tests.thread(title) $$;

create function pg_temp.ended(play uuid, moment timestamptz) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
    select null, 'card_end', p.thread, p.id, '{"why": "reversed", "by": "admin"}', moment from acts p where p.id = play
    returning id into written;
  perform set_config('kayfabb.card_end_writer', '', true);
  return written;
end $$;

-- A card set face down on a post of its setter's own, with its face_down row.
create function pg_temp.set_down(setter uuid, owner uuid, post uuid, moment timestamptz, lapses timestamptz default '2099-01-01Z') returns uuid language plpgsql as $$
declare written uuid; th uuid;
begin
  select p.thread into th from acts p where p.id = post;
  written := tests.act(setter, 'set', th, '{}', post, moment);
  insert into face_down (play, account, card, post, thread, round, ends_at)
    values (written, owner, 'sweetie', post, th, (select id from settlements order by id desc limit 1), lapses);
  return written;
end $$;

do $$
declare
  ann uuid := tests.account('lw-ann'); bob uuid := tests.account('lw-bob'); cat uuid := tests.account('lw-cat'); boss uuid := tests.account('lw-admin');
  born timestamptz := '2025-01-01Z';
  a1 uuid := tests.character(ann, 'Lw Ann One', 'alpha', born);
  a2 uuid := tests.character(ann, 'Lw Ann Two', 'alpha', born);
  b1 uuid := tests.character(bob, 'Lw Bob', 'alpha', born);
  c1 uuid := tests.character(cat, 'Lw Cat', 'alpha', born);
  modc uuid;
  t uuid := tests.thread('Lw thread');
  t_b uuid := tests.thread('Lw opened by Bob');
  t_m uuid := tests.thread('Lw moved');
  general uuid := (select id from boards where slug = 'general');
  pa uuid; pb uuid; pb2 uuid; popen uuid; pveil uuid;
  k_post uuid; k_char uuid; k_thread uuid; k_board uuid; k_same uuid; k_caught uuid; k_saved uuid; k_duel uuid; k_scored uuid;
  e_post uuid; e_same uuid; e_board uuid; e_char uuid; e_thread uuid; e_lock uuid;
  set_taken uuid; set_sprung uuid; set_lock uuid; set_lapsed uuid; set_trap uuid; spr uuid; spr_lock uuid; spr_trap uuid; take uuid;
  poll_adm uuid; poll_own uuid; close_adm uuid; mv uuid; ban_b uuid;
  season bigint := (select id from seasons order by id limit 1);
  s_duel bigint; s_score bigint; w1 bigint; w2 bigint;
  aw uuid; aw_pet uuid; aw_a uuid; aw_lost uuid; aw_back uuid; aw_again uuid; aw_old uuid;
  got text; n integer; columns text;
  k_gone uuid;
begin
  insert into admins (account) values (boss);
  insert into move_kinds (key, structural, shapes_board, lasting) values ('moveThread', false, false, true) on conflict (key) do nothing;
  insert into characters (name, staff, staff_kind, debuted_at, created_at) values ('Lw Mod', 'lw-mod', 'persona', born, born) returning id into modc;
  insert into settlements (starts_at, ends_at, season, applied_at) values ('2026-02-01Z', '2026-02-02Z', season, '2026-02-02 01:00Z');

  select string_agg(column_name || ':' || data_type, ',' order by column_name collate "C") into columns from information_schema.columns where table_schema = 'public' and table_name = 'landed';
  if columns is distinct from 'at:timestamp with time zone,by:uuid,by_at:timestamp with time zone,character:uuid,held_at:timestamp with time zone,ref:text,what:text' then
    raise exception 'landed''s columns: %', columns;
  end if;

  pa := tests.post(a1, t, 'Ann.', pg_temp.at(1));
  pb := tests.post(b1, t, 'Bob.', pg_temp.at(2));
  popen := tests.post(b1, t_b, 'Bob opens.', pg_temp.at(3));
  perform tests.post(a1, t_m, 'Ann opens.', pg_temp.at(4));
  perform tests.post(b1, t_m, 'Bob replies.', pg_temp.at(5));

  -- ---- play: on a post, a character, a thread; none for a board. ----
  k_post := tests.act(c1, 'card', t, '{"card": "sweetie"}', pa, pg_temp.at(10));
  perform pg_temp.want('play', k_post::text, a1, pg_temp.at(10), pg_temp.at(10), c1, pg_temp.at(10));
  k_char := tests.act(c1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'character', 'character', a2, 'targetName', 'Lw Ann Two'), pb, pg_temp.at(11));
  insert into play_reach (play, reach, "character", ends_at, started_at) values (k_char, 'character', a2, '2099-01-01Z', pg_temp.at(11));
  perform pg_temp.want('play', k_char::text, a2, pg_temp.at(11), pg_temp.at(11), c1, pg_temp.at(11));
  k_thread := tests.act(c1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'thread', 'thread', t_b, 'targetName', 'Lw opened by Bob'), pa, pg_temp.at(12));
  insert into play_reach (play, reach, thread, ends_at, started_at) values (k_thread, 'thread', t_b, '2099-01-01Z', pg_temp.at(12));
  perform pg_temp.want('play', k_thread::text, b1, pg_temp.at(12), pg_temp.at(12), c1, pg_temp.at(12));
  k_board := tests.act(c1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'board', 'board', general, 'targetName', 'General'), null, pg_temp.at(13));
  insert into play_reach (play, reach, board, ends_at, started_at) values (k_board, 'board', general, '2099-01-01Z', pg_temp.at(13));
  -- One player holds both characters: the row is made all the same, and the read chooses.
  k_same := tests.act(a2, 'card', t, '{"card": "sweetie"}', pa, pg_temp.at(14));
  perform pg_temp.want('play', k_same::text, a1, pg_temp.at(14), pg_temp.at(14), a2, pg_temp.at(14));
  perform pg_temp.holds('play', 'plays');

  -- ---- save: at the save's time; saving again moves the one row. ----
  k_saved := tests.act(c1, 'card', t, '{"card": "splat"}', pa, pg_temp.at(20));
  perform pg_temp.want('play', k_saved::text, a1, pg_temp.at(20), pg_temp.at(20), c1, pg_temp.at(20));
  insert into effect_state (play, state, saved_by, saved_at) values (k_saved, '{"scrub": 1}', a1, pg_temp.at(21));
  perform pg_temp.want('save', k_saved::text, a1, pg_temp.at(21), pg_temp.at(21), c1, pg_temp.at(20));
  perform pg_temp.holds('save', 'the first save');
  update effect_state set state = '{"scrub": 2}', saved_at = pg_temp.at(22) where play = k_saved;
  update lw_want set at = pg_temp.at(22), held_at = pg_temp.at(22) where what = 'save' and ref = k_saved::text;
  perform pg_temp.holds('save', 'saved again');

  k_gone := tests.act(c1, 'card', t, '{"card": "splat"}', pa, pg_temp.at(22.2));
  perform pg_temp.want('play', k_gone::text, a1, pg_temp.at(22.2), pg_temp.at(22.2), c1, pg_temp.at(22.2));
  insert into effect_state (play, state, saved_by, saved_at) values (k_gone, '{"scrub": 1}', a1, pg_temp.at(22.4));
  perform pg_temp.want('save', k_gone::text, a1, pg_temp.at(22.4), pg_temp.at(22.4), c1, pg_temp.at(22.2));
  perform pg_temp.holds('save', 'a second play saved');
  delete from effect_state where play = k_gone;
  delete from lw_want where what = 'save' and ref = k_gone::text;
  perform pg_temp.holds('save', 'its effect_state row deleted');

  -- ---- write: a card_texts row of a card on a post, its words or its failure. ----
  insert into card_texts (play, version, text, created_at) values (k_post, pa, 'Words.', pg_temp.at(23)) returning id into w1;
  pveil := tests.act(a1, 'edit', t, '{"body": "Ann again."}', pa, pg_temp.at(24));
  insert into card_texts (play, version, failed, created_at) values (k_post, pveil, 'no words', pg_temp.at(25)) returning id into w2;
  perform pg_temp.want('write', w1::text, a1, pg_temp.at(23), pg_temp.at(23));
  perform pg_temp.want('write', w2::text, a1, pg_temp.at(25), pg_temp.at(25));
  perform pg_temp.holds('write', 'card texts');

  -- ---- setEnd: taken back, sprung; none for a back whose time passed with neither. ----
  set_taken := pg_temp.set_down(a1, ann, pa, pg_temp.at(30));
  take := tests.act(a1, 'take_back', t, jsonb_build_object('set', set_taken), pa, pg_temp.at(31));
  perform pg_temp.want('setEnd', set_taken::text, a1, pg_temp.at(31), pg_temp.at(30));
  set_sprung := pg_temp.set_down(b1, bob, pb, pg_temp.at(32));
  spr := tests.act(b1, 'spring', t, jsonb_build_object('card', 'blot', 'trigger', 'reply', 'outcome', '{}'::jsonb, 'set', set_sprung), pb, pg_temp.at(33));
  perform pg_temp.want('setEnd', set_sprung::text, b1, pg_temp.at(33), pg_temp.at(32));
  set_lapsed := pg_temp.set_down(a2, ann, tests.post(a2, t, 'Ann two.', pg_temp.at(34)), pg_temp.at(35), pg_temp.at(36));
  perform pg_temp.holds('setEnd', 'backs');
  insert into card_texts (play, version, text, created_at) values (set_taken, pa, 'A back''s words.', pg_temp.at(37)), (spr, pb, 'A spring''s words.', pg_temp.at(38));
  perform pg_temp.holds('write', 'card_texts rows of a set and of a spring');

  -- ---- caught: a card Act a trap caught keeps the play row of what it was aimed at; its caught row is at the ledger row's time. ----
  set_trap := pg_temp.set_down(b1, bob, popen, pg_temp.at(40));
  spr_trap := tests.act(b1, 'spring', t_b, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', set_trap), popen, pg_temp.at(41));
  perform pg_temp.want('setEnd', set_trap::text, b1, pg_temp.at(41), pg_temp.at(40));
  k_caught := tests.act(a1, 'card', t_b, jsonb_build_object('card', 'splat', 'caught', set_trap), popen, pg_temp.at(42));
  insert into card_ledger (account, card, kind, act, price, at) values (ann, 'splat', 'played', k_caught, 7, pg_temp.at(42.5));
  -- A play nothing caught has its ledger row and no caught row.
  insert into card_ledger (account, card, kind, act, price, at) values (cat, 'sweetie', 'played', k_post, 5, pg_temp.at(10));
  perform pg_temp.want('play', k_caught::text, b1, pg_temp.at(42), pg_temp.at(42), a1, pg_temp.at(42));
  perform pg_temp.want('caught', k_caught::text, a1, pg_temp.at(42.5), pg_temp.at(42));
  perform pg_temp.holds('caught', 'a caught play');
  perform pg_temp.holds('play', 'a caught play''s own play row');

  -- ---- endCast and endMine. ----
  e_post := pg_temp.ended(k_post, pg_temp.at(50));
  perform pg_temp.want('endCast', e_post::text, c1, pg_temp.at(50), pg_temp.at(10));
  perform pg_temp.want('endMine', e_post::text, a1, pg_temp.at(50), pg_temp.at(50), c1, pg_temp.at(10));
  e_char := pg_temp.ended(k_char, pg_temp.at(51));
  perform pg_temp.want('endCast', e_char::text, c1, pg_temp.at(51), pg_temp.at(11));
  perform pg_temp.want('endMine', e_char::text, a2, pg_temp.at(51), pg_temp.at(51), c1, pg_temp.at(11));
  e_thread := pg_temp.ended(k_thread, pg_temp.at(52));
  perform pg_temp.want('endCast', e_thread::text, c1, pg_temp.at(52), pg_temp.at(12));
  perform pg_temp.want('endMine', e_thread::text, b1, pg_temp.at(52), pg_temp.at(52), c1, pg_temp.at(12));
  e_board := pg_temp.ended(k_board, pg_temp.at(53));
  perform pg_temp.want('endCast', e_board::text, c1, pg_temp.at(53), pg_temp.at(13));
  e_same := pg_temp.ended(k_same, pg_temp.at(54));
  perform pg_temp.want('endCast', e_same::text, a2, pg_temp.at(54), pg_temp.at(14));
  perform pg_temp.want('endMine', e_same::text, a1, pg_temp.at(54), pg_temp.at(54), a2, pg_temp.at(14));
  -- A lockout's spring: the back's setter and the back's time, not the spring's.
  pb2 := tests.post(b1, t, 'Bob again.', pg_temp.at(54.5));
  set_lock := pg_temp.set_down(b1, bob, pb2, pg_temp.at(55));
  spr_lock := tests.act(b1, 'spring', t, jsonb_build_object('card', 'sweetie', 'trigger', 'cast', 'did', 'lockedOut', 'set', set_lock, 'locks', c1, 'until', pg_temp.at(5000)), pb2, pg_temp.at(56));
  perform pg_temp.want('setEnd', set_lock::text, b1, pg_temp.at(56), pg_temp.at(55));
  e_lock := pg_temp.ended(spr_lock, pg_temp.at(57));
  perform pg_temp.want('endCast', e_lock::text, b1, pg_temp.at(57), pg_temp.at(55));
  perform pg_temp.want('endMine', e_lock::text, c1, pg_temp.at(57), pg_temp.at(57), b1, pg_temp.at(55));
  perform pg_temp.holds('endCast', 'ends');
  perform pg_temp.holds('endMine', 'ends');
  perform pg_temp.holds('play', 'ends change no play row');

  -- ---- duel and scoredAs. ----
  k_duel := tests.act(a1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'character', 'character', b1, 'targetName', 'Lw Bob'), pb, pg_temp.at(60));
  insert into play_reach (play, reach, "character", ends_at, started_at) values (k_duel, 'character', b1, '2099-01-01Z', pg_temp.at(60));
  perform pg_temp.want('play', k_duel::text, b1, pg_temp.at(60), pg_temp.at(60), a1, pg_temp.at(60));
  insert into settlements (starts_at, ends_at, season, applied_at) values (pg_temp.at(61), pg_temp.at(62), season, pg_temp.at(63)) returning id into s_duel;
  perform set_config('kayfabb.warn_writer', 'on', true);
  ban_b := tests.act(null, 'ban', t, jsonb_build_object('character', b1, 'days', 1, 'until', pg_temp.at(5000), 'season', 1, 'play_act', k_duel,
    'duel', jsonb_build_object('card', 'sweetie', 'caster', a1, 'target', b1, 'caster_amount', 2, 'target_amount', 1)), null, pg_temp.at(63));
  perform set_config('kayfabb.warn_writer', '', true);
  insert into duel_sides (play, "character", opens, closes) values (k_duel, a1, pg_temp.at(61), pg_temp.at(62)), (k_duel, b1, pg_temp.at(61), pg_temp.at(62));
  insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, target_ban) values (s_duel, k_duel, a1, b1, 2, 1, ban_b);
  perform pg_temp.want('duel', k_duel::text, a1, pg_temp.at(62), pg_temp.at(63));
  perform pg_temp.want('duel', k_duel::text, b1, pg_temp.at(62), pg_temp.at(63));
  perform pg_temp.holds('duel', 'a decided duel');
  k_scored := tests.act(a2, 'card', t, '{"card": "sweetie"}', pb, pg_temp.at(64));
  perform pg_temp.want('play', k_scored::text, b1, pg_temp.at(64), pg_temp.at(64), a2, pg_temp.at(64));
  insert into settlements (starts_at, ends_at, season, applied_at) values (pg_temp.at(65), pg_temp.at(66), season, pg_temp.at(67)) returning id into s_score;
  insert into scored_as (settlement, "character", class_key, play) values (s_score, a2, 'beta', k_scored);
  perform pg_temp.want('scoredAs', s_score::text, a2, pg_temp.at(66), pg_temp.at(64));
  perform pg_temp.holds('scoredAs', 'a scored-as row');

  -- ---- close: an admin's only. ----
  poll_adm := tests.act(a1, 'poll', t, jsonb_build_object('question', '?', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', '2099-01-01T00:00:00Z'), pa, pg_temp.at(70));
  poll_own := tests.act(b1, 'poll', t, jsonb_build_object('question', '?', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', '2099-01-01T00:00:00Z'), pb, pg_temp.at(71));
  perform tests.act(c1, 'ballot', t, '{"picks": [0]}', poll_adm, pg_temp.at(72));
  close_adm := tests.act(null, 'poll_close', t, '{"by": "admin"}', poll_adm, pg_temp.at(73));
  perform tests.act(b1, 'poll_close', t, '{"by": "author"}', poll_own, pg_temp.at(74));
  perform pg_temp.want('close', close_adm::text, a1, pg_temp.at(73), pg_temp.at(73));
  perform pg_temp.holds('close', 'poll closes');

  -- ---- moved: the thread's starter. ----
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(modc, 'move', t_m, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', t_m, 'board', (select id from boards where slug = 'the-system'))), null, pg_temp.at(80));
  perform set_config('kayfabb.staff_writer', '', true);
  if not exists (select 1 from thread_departures d where d.act = mv) then raise exception 'the fixture''s move wrote no departure'; end if;
  perform pg_temp.want('moved', mv::text, a1, pg_temp.at(80), pg_temp.at(80));
  perform pg_temp.holds('moved', 'a moved thread');

  -- ---- reversed, lost and beltBack. ----
  insert into trophy_kinds (key, name, belt) values ('lw-pet', 'Pet', false), ('lw-belt', 'Belt', true), ('lw-belt2', 'Belt Two', true);
  insert into trophy_awards (trophy, character, by, at) values ('lw-pet', a1, 'admin', pg_temp.at(90)) returning id into aw_pet;
  insert into trophy_reversals (award, at, by) values (aw_pet, pg_temp.at(91), boss);
  perform pg_temp.want('reversed', aw_pet::text, a1, pg_temp.at(91), pg_temp.at(91));
  -- The first belt: to Ann's, to Bob's (hers is lost), to Bob's again (nothing lost), then the first award is taken back while Bob's stands (no belt comes back).
  insert into trophy_awards (trophy, character, by, at) values ('lw-belt', a1, 'admin', pg_temp.at(92)) returning id into aw_old;
  insert into trophy_awards (trophy, character, by, at) values ('lw-belt', b1, 'admin', pg_temp.at(93)) returning id into aw_lost;
  insert into trophy_awards (trophy, character, by, at) values ('lw-belt', b1, 'admin', pg_temp.at(94)) returning id into aw_again;
  perform pg_temp.want('lost', aw_lost::text, a1, pg_temp.at(93), pg_temp.at(93));
  insert into trophy_reversals (award, at, by) values (aw_old, pg_temp.at(95), boss);
  perform pg_temp.want('reversed', aw_old::text, a1, pg_temp.at(95), pg_temp.at(95));
  -- The second: to Cat's, to Ann's (Cat's loses it), and Ann's award taken back, so Cat's has it again.
  insert into trophy_awards (trophy, character, by, at) values ('lw-belt2', c1, 'admin', pg_temp.at(96));
  insert into trophy_awards (trophy, character, by, at) values ('lw-belt2', a1, 'admin', pg_temp.at(97)) returning id into aw_back;
  perform pg_temp.want('lost', aw_back::text, c1, pg_temp.at(97), pg_temp.at(97));
  insert into trophy_reversals (award, at, by) values (aw_back, pg_temp.at(98), boss);
  perform pg_temp.want('reversed', aw_back::text, a1, pg_temp.at(98), pg_temp.at(98));
  perform pg_temp.want('beltBack', aw_back::text, c1, pg_temp.at(98), pg_temp.at(98));
  perform pg_temp.holds('reversed', 'awards taken back');
  perform pg_temp.holds('lost', 'belts lost');
  perform pg_temp.holds('beltBack', 'a belt that came back');

  -- ---- Everything together, and nothing for any other Act. ----
  perform pg_temp.holds_all('at the end');

  -- ---- A character moved between players changes no row. ----
  perform move_mask(a1, cat, pa, pg_temp.at(100));
  perform pg_temp.holds_all('after a character changed hands');

  -- ---- Drift. ----
  select string_agg(d.what || ' ' || d.ref || ': ' || d.why, '; ') into got from landed_drift() d;
  if got is not null then raise exception 'landed_drift() on a table that agrees with the Acts: %', got; end if;

  create temp table lw_kept as select * from landed where what = 'play' and ref = k_post::text;
  delete from landed where what = 'play' and ref = k_post::text;
  if not exists (select 1 from landed_drift() d where d.what = 'play' and d.ref = k_post::text) then raise exception 'landed_drift() does not name a removed row'; end if;
  if exists (select 1 from landed_drift() d where (d.what, d.ref) is distinct from ('play', k_post::text) or coalesce(d.why, '') = '') then
    raise exception 'landed_drift() for a removed row names another, or gives no why: %', (select string_agg(concat_ws(' ', d.what, d.ref, d.why), '; ') from landed_drift() d);
  end if;
  insert into landed select * from lw_kept;

  insert into landed (what, ref, "character", at, held_at) values ('close', '00000000-0000-4000-8000-000000000001', a1, pg_temp.at(1), pg_temp.at(1));
  if not exists (select 1 from landed_drift() d where d.what = 'close' and d.ref = '00000000-0000-4000-8000-000000000001' and coalesce(d.why, '') <> '') then
    raise exception 'landed_drift() does not name a row that belongs to nothing';
  end if;
  delete from landed where what = 'close' and ref = '00000000-0000-4000-8000-000000000001';

  update landed set at = at + interval '1 second' where what = 'save' and ref = k_saved::text;
  if not exists (select 1 from landed_drift() d where d.what = 'save' and d.ref = k_saved::text and coalesce(d.why, '') <> '') then raise exception 'landed_drift() does not name a row whose time was changed'; end if;
  update landed set at = at - interval '1 second' where what = 'save' and ref = k_saved::text;

  update landed set "character" = b1 where what = 'moved' and ref = mv::text;
  if not exists (select 1 from landed_drift() d where d.what = 'moved' and d.ref = mv::text and coalesce(d.why, '') <> '') then raise exception 'landed_drift() does not name a row whose character was changed'; end if;
  update landed set "character" = a1 where what = 'moved' and ref = mv::text;
  select count(*) into n from landed_drift();
  if n <> 0 then raise exception 'landed_drift() still answers % rows after the changes were undone', n; end if;

  -- ---- Grants. ----
  select string_agg(r.role || ' ' || p.priv, ', ') into got
    from (values ('anon'), ('authenticated'), ('service_role')) r(role), (values ('select'), ('insert'), ('update'), ('delete')) p(priv)
    where has_table_privilege(r.role, 'public.landed', p.priv) or case when p.priv = 'delete' then false else has_any_column_privilege(r.role, 'public.landed', p.priv) end;
  if got is not null then raise exception 'these can reach landed: %', got; end if;
  if has_function_privilege('anon', 'public.landed_drift()', 'execute') or has_function_privilege('authenticated', 'public.landed_drift()', 'execute') then
    raise exception 'a player or a visitor can call landed_drift()';
  end if;
  if not has_function_privilege('service_role', 'public.landed_drift()', 'execute') then raise exception 'service_role cannot call landed_drift()'; end if;
end $$;
