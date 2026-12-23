-- A settlement with very many duels, and the duel's mark in a moment (supabase/migrations/0516_duel_speed_and_moments.sql; issue #2420). What a settlement decides is held by 0513's two files, which run on these functions unchanged. This
-- file holds what they do not:
--   * the cost, in calls and rows and never in seconds: one statement on acts for a hundred duels, a character told by an index probe and never by reading every character, and no work at all for a window with no duels;
--   * more duels than one hundred, with failing ones among them: every other decided, once, in play order; and play_bans' refusals, all or none (whom an Act tells, for each kind, is 0455's);
--   * a moment (play_moment and spin_moment) of a post by either side of a duel, and the Time Machine's picture, which holds no duel.
-- The cards and characters are this file's own (dvx..., Dvx ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.said(stmt text) returns jsonb language plpgsql as $$
declare c text; m text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = returned_sqlstate, m = message_text;
  return jsonb_build_object('code', c, 'words', m);
end $$;
-- The calls of a function, and the rows sequential scans of `characters` read, in this transaction so far.
create function pg_temp.calls(f text) returns bigint language sql as $$
  select coalesce((select calls from pg_stat_xact_user_functions where funcid = to_regprocedure(f)), 0) $$;
create function pg_temp.scanned() returns bigint language sql as $$ select seq_tup_read from pg_stat_xact_user_tables where relname = 'characters' $$;
-- The rows of duel_sides and play_reach read, by index or in order.
create function pg_temp.duel_rows() returns bigint language sql as $$ select sum(seq_tup_read + coalesce(idx_tup_fetch, 0))::bigint from pg_stat_xact_user_tables where relname in ('duel_sides', 'play_reach') $$;
set local track_functions = 'all';

insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dvx', 'Dvx Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dvxplain', 'Dvx Plain', 'salty', 'legendary', 'cast', '{character}', interval '2 days');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('dvxpost', 'Dvx Post', 'salty', 'common', 'cast', '{post}', interval '3 days', 8);
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, rewind) values ('dvxrew', 'Dvx Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 3, 'rare');

-- 600 players of one character each: `n` is the character's place.
create temporary table dvx (n integer primary key, account uuid, "character" uuid) on commit drop;
insert into dvx select g, tests.account('dvx-' || g) from generate_series(1, 600) g;
update dvx set "character" = tests.character(account, 'Dvx ' || n) where true;
create function pg_temp.c(n integer) returns uuid language sql as $$ select d.character from dvx d where d.n = c.n $$;
create temporary table dvx_base on commit drop as select max(ends_at) as b from settlements;
insert into dvx_base select '2026-01-01T00:00:00Z' where not exists (select 1 from dvx_base where b is not null);
delete from dvx_base where b is null;
create function pg_temp.d(d integer) returns timestamptz language sql as $$ select b + d * interval '1 day' from dvx_base $$;

-- A duel written as the cast writes it.
create function pg_temp.duel(a uuid, b uuid, opens timestamptz, closes timestamptz, at timestamptz, t uuid, post uuid default null, card text default 'dvx') returns uuid language plpgsql as $$
declare act uuid;
begin
  act := tests.act(a, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'x', 'starts', opens, 'ends', closes),
                   coalesce(post, tests.post(b, t, 'Played from here.', at - interval '1 minute')), at);
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  insert into duel_sides (play, "character", opens, closes) values (act, a, opens, closes), (act, b, opens, closes);
  return act;
end $$;
-- `many` duels for the window of day `day`, between characters `past` + 1 and 2, 3 and 4, and so on, in that play order; those of a later `past` half a second after.
create function pg_temp.duels(many integer, day integer, card text default 'dvx', past integer default 0) returns uuid[] language plpgsql as $$
declare t uuid := tests.thread('Dvx duels'); made uuid[] := '{}';
begin
  for i in 1..many loop
    made := made || pg_temp.duel(pg_temp.c(past + 2 * i - 1), pg_temp.c(past + 2 * i), pg_temp.d(day), pg_temp.d(day + 1), pg_temp.d(day) - interval '1 hour' + (i + sign(past) / 2) * interval '1 second', t, null, card);
  end loop;
  return made;
end $$;

-- ---- The cost ----
do $$
declare plays uuid[]; inserts bigint; told bigint; read bigint; got jsonb; n integer; wrote bigint;
begin
  analyze characters;
  plays := pg_temp.duels(100, 0);
  inserts := pg_temp.calls('acts_self()'); told := pg_temp.calls('act_self_characters(uuid)'); read := pg_temp.scanned();
  -- No entry: every duel is tied at 0, so both its sides are banned.
  got := apply_settlement(pg_temp.d(0), pg_temp.d(1), '[]');
  inserts := pg_temp.calls('acts_self()') - inserts; told := pg_temp.calls('act_self_characters(uuid)') - told; read := pg_temp.scanned() - read;
  select count(*) into n from acts where kind = 'ban' and (payload ->> 'play_act')::uuid = any (plays);
  perform pg_temp.expect(n = 200, format('setup: 100 tied duels wrote %s bans', n));
  perform pg_temp.expect(told = 200, format('setup: the bans told of %s Acts', told));
  -- acts_self runs once for each statement that writes an Act.
  perform pg_temp.expect(inserts <= 2, format('100 duels took %s statements on acts', inserts));
  perform pg_temp.expect(read <= 10 * (select count(*) from characters), format('100 duels read %s characters, of %s there are', read, (select count(*) from characters)));

  -- One Act that tells a character (a ban here, as infract writes one) finds that character by its key.
  perform set_config('kayfabb.warn_writer', 'on', true);
  read := pg_temp.scanned();
  perform tests.act(null, 'ban', k.thread, b.payload) from acts b join acts k on k.id = (b.payload ->> 'play_act')::uuid where b.kind = 'ban' and k.id = plays[1] limit 1;
  read := pg_temp.scanned() - read;
  perform set_config('kayfabb.warn_writer', '', true);
  perform pg_temp.expect(read = 0, format('one ban read %s characters in order', read));

  -- A window with no duels asks for them and does nothing more.
  wrote := pg_temp.calls('duels_decide(bigint,jsonb)');
  got := apply_settlement(pg_temp.d(1), pg_temp.d(2), '[]');
  perform pg_temp.expect(got -> 'applied' = 'true' and pg_temp.calls('duels_decide(bigint,jsonb)') = wrote, format('a window with no duels: %s', got));
end $$;

-- ---- More than a hundred, some failing ----
create temporary table dvx_fail (play uuid) on commit drop;
create function pg_temp.fail_some() returns trigger language plpgsql as $$
begin
  if exists (select 1 from dvx_fail f where f.play = new.play) then raise exception 'dvx: this duel fails'; end if;
  return new;
end $$;
create trigger dvx_fail_some before insert on duel_results for each row execute function pg_temp.fail_some();
do $$
declare plays uuid[]; good uuid[]; entries jsonb; s bigint; n bigint; singles bigint;
begin
  plays := pg_temp.duels(250, 2);
  -- One in the second hundred and the last of all; the first hundred has none.
  insert into dvx_fail values (plays[150]), (plays[250]);
  select array_agg(p order by i) into good from unnest(plays) with ordinality u(p, i) where i not in (150, 250);
  -- By turns the caster lower, the target lower, and a tie.
  select jsonb_agg(jsonb_build_object('player', d.account, 'character', d.character, 'reason', 'reaction.received', 'amount', case when d.n % 2 = 1 then 100 else 99 + ((d.n / 2) % 3) end)) into entries from dvx d where d.n <= 500;
  singles := pg_temp.calls('duels_decide(bigint,jsonb)');
  s := (apply_settlement(pg_temp.d(2), pg_temp.d(3), entries) ->> 'settlement')::bigint;
  singles := pg_temp.calls('duels_decide(bigint,jsonb)') - singles;
  perform pg_temp.expect((select array_agg(r.play order by k.created_at) from duel_results r join acts k on k.id = r.play where r.settlement = s) = good, 'a failing duel took another with it, or was decided');
  select count(*) into n from duel_results r join acts k on k.id = r.play
    left join acts x on x.id = r.caster_ban left join acts y on y.id = r.target_ban
    where r.settlement = s and r.caster = k.character and r.target::text = k.payload ->> 'character'
      and (x.payload ->> 'character') is not distinct from case when r.caster_amount <= r.target_amount then r.caster::text end
      and (y.payload ->> 'character') is not distinct from case when r.target_amount <= r.caster_amount then r.target::text end
      and (x.id is null or x.payload = jsonb_build_object('character', r.caster, 'days', 3, 'until', x.created_at + interval '3 days', 'season', x.payload -> 'season', 'play_act', r.play,
        'duel', jsonb_build_object('card', 'dvx', 'caster', r.caster, 'target', r.target, 'caster_amount', r.caster_amount, 'target_amount', r.target_amount)))
      and (y.id is null or (y.payload ->> 'play_act' = r.play::text and y.thread = k.thread));
  perform pg_temp.expect(n = 248, format('%s of 248 duels ban the lower side, and both on a tie', n));
  -- In play order, the caster first, whichever hundred a duel is in and however that hundred was decided.
  perform pg_temp.expect((select array_agg(b.payload ->> 'play_act' || (b.payload ->> 'character') order by b.created_at) = array_agg(b.payload ->> 'play_act' || (b.payload ->> 'character') order by k.created_at, b.payload ->> 'character' <> k.character::text)
      and count(distinct b.created_at) = count(*)
    from acts b join acts k on k.id = (b.payload ->> 'play_act')::uuid where b.kind = 'ban' and k.id = any (plays)), 'the bans are not in play order');
  perform pg_temp.expect((select count(*) from alerts x join acts b on b.id = x.act where (b.payload ->> 'play_act')::uuid = any (plays)) = (select count(*) from acts b where b.kind = 'ban' and (b.payload ->> 'play_act')::uuid = any (good)), 'an alert too few or too many');
  -- The first hundred in one go; the two lists with a failing duel in halves, at most seven that hold for each. A call that raised is not counted.
  perform pg_temp.expect(singles between 3 and 1 + 7 + 7, format('the duels were decided in %s goes', singles));
  perform pg_temp.expect(coalesce(current_setting('kayfabb.warn_writer', true), '') <> 'on', 'the warn writer was left on');
end $$;
drop trigger dvx_fail_some on duel_results;

-- ---- Duels whose card lost its `duel` split no hundred ----
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dvxdrop', 'Dvx Drop', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
do $$
declare plays uuid[]; dropped uuid[]; goes bigint; s bigint;
begin
  plays := pg_temp.duels(50, 4);
  dropped := pg_temp.duels(50, 4, 'dvxdrop', 100);
  update card_kinds set duel = null where key = 'dvxdrop';
  goes := pg_temp.calls('duels_decide(bigint,jsonb)');
  s := (apply_settlement(pg_temp.d(3), pg_temp.d(4), '[]') ->> 'settlement')::bigint;
  s := (apply_settlement(pg_temp.d(4), pg_temp.d(5), '[]') ->> 'settlement')::bigint;
  goes := pg_temp.calls('duels_decide(bigint,jsonb)') - goes;
  perform pg_temp.expect((select array_agg(r.play order by k.created_at) from duel_results r join acts k on k.id = r.play where r.settlement = s) = plays, 'a dropped duel took another with it, or was decided');
  -- The two are cast by turns, so all 100 are in one hundred of the play order.
  perform pg_temp.expect((select count(*) from duel_plays(pg_temp.d(4), pg_temp.d(5)) with ordinality x(play, caster, target, duel, nth) where x.play = any (dropped) and x.nth % 2 = 0) = 50, 'setup: the duels are not by turns');
  perform pg_temp.expect(goes = 1, format('50 duels beside 50 dropped ones were decided in %s goes', goes));
end $$;

-- ---- Whom one statement of many Acts tells: a player once, and only of the kinds that tell ----
do $$
declare mine uuid := tests.account('dvx-two'); a uuid := tests.character(mine, 'Dvx Two A'); b uuid := tests.character(mine, 'Dvx Two B'); c uuid := pg_temp.c(520); play uuid; ban jsonb; t uuid := tests.thread('Dvx told'); before bigint;
begin
  play := pg_temp.duel(a, b, pg_temp.d(20), pg_temp.d(21), pg_temp.d(19), t);
  perform play_bans(jsonb_build_array(jsonb_build_object('who', a, 'play', play, 'days', 1, 'caster_amount', 1, 'target_amount', 1), jsonb_build_object('who', b, 'play', play, 'days', 1, 'caster_amount', 1, 'target_amount', 1)));
  perform pg_temp.expect((select count(*) from broadcasts_due where topic = 'account:' || mine and event = 'self') = 1, 'a player with both sides of a duel is not told once of two bans');
  -- A ban of a's and a card on c, in one statement: the card's character is told by its alert, never by `self`.
  select k.payload into ban from acts k where k.kind = 'ban' and k.payload ->> 'play_act' = play::text and k.payload ->> 'character' = a::text;
  select count(*) into before from broadcasts_due where event = 'self' and topic = 'account:' || (select account from dvx where n = 520);
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload, target_act_id) values (null, 'ban', t, ban, null),
    (b, 'card', t, jsonb_build_object('card', 'dvxplain', 'reach', 'character', 'character', c), tests.post(c, t, 'Told of nothing.'));
  perform set_config('kayfabb.warn_writer', '', true);
  perform pg_temp.expect((select count(*) from broadcasts_due where topic = 'account:' || mine and event = 'self') = 2, 'a ban beside another kind of Act told its player of nothing');
  perform pg_temp.expect((select count(*) from broadcasts_due where event = 'self' and topic = 'account:' || (select account from dvx where n = 520)) = before, 'a card beside a ban told its character''s player');
end $$;

-- ---- play_bans: all or none, and no API role's ----
do $$
declare play uuid; a uuid := pg_temp.c(501); b uuid := pg_temp.c(502); before bigint; bad jsonb; good jsonb; r jsonb; f text; role text;
begin
  play := pg_temp.duel(a, b, pg_temp.d(20), pg_temp.d(21), pg_temp.d(19), tests.thread('Dvx refused'));
  good := jsonb_build_object('who', a, 'play', play, 'days', 1, 'caster_amount', 1, 'target_amount', 2);
  select count(*) into before from acts where kind = 'ban';
  foreach bad in array array[good || '{"days": 0}', good || jsonb_build_object('play', gen_random_uuid()), good || jsonb_build_object('who', pg_temp.c(503)), good || '{"who": null}'] loop
    r := pg_temp.said(format('select play_bans(%L)', jsonb_build_array(good, bad)));
    perform pg_temp.expect(r ->> 'words' like 'a play''s ban%', format('play_bans took %s: %s', bad, r));
  end loop;
  perform pg_temp.expect((select count(*) from acts where kind = 'ban') = before, 'a refused list left a ban');
  perform pg_temp.expect(play_bans('[]') = '[]', 'no bans asked for answers something');
  r := play_bans(jsonb_build_array(good, good || jsonb_build_object('who', b)));
  perform pg_temp.expect((select array_agg(x ->> 'who') from jsonb_array_elements(r) x) = array[a::text, b::text] and (select bool_and(exists (select 1 from acts k where k.id = (x ->> 'ban')::uuid and k.payload ->> 'character' = x ->> 'who' and (k.payload ->> 'until')::timestamptz = (x ->> 'until')::timestamptz)) from jsonb_array_elements(r) x),
    format('play_bans answers %s', r));
  foreach role in array array['anon', 'authenticated', 'service_role'] loop
    foreach f in array array['play_bans(jsonb)', 'duels_decide(bigint,jsonb)', 'duels_settle(bigint,jsonb)'] loop
      perform pg_temp.expect(not has_function_privilege(role, f, 'execute'), role || ' runs ' || f);
    end loop;
  end loop;
end $$;

-- ---- A moment of a post by either side of a duel, a play's and a spin's ----
do $$
declare
  a uuid := pg_temp.c(511); b uuid := pg_temp.c(512); c uuid := pg_temp.c(513); other uuid := pg_temp.c(514);
  t uuid := tests.thread('Dvx moment'); opens timestamptz := now() + interval '10 hours'; closes timestamptz := now() + interval '34 hours'; cast_at timestamptz := now() - interval '2 hours';
  duel uuid; plain uuid; over uuid; side uuid; on_post uuid; k uuid; s uuid; m jsonb; want jsonb; early uuid; q uuid; rw uuid; back uuid; rows bigint;
begin
  duel := pg_temp.duel(a, b, opens, closes, cast_at, t);
  -- Another card played by a on c marks c alone, and a duel of a's that closed before the moment is not in it.
  plain := tests.act(a, 'card', t, jsonb_build_object('card', 'dvxplain', 'reach', 'character', 'character', c), tests.post(c, t, 'For the plain one.', cast_at), cast_at);
  insert into play_reach (play, reach, "character", ends_at) values (plain, 'character', c, closes);
  over := pg_temp.duel(a, other, now() - interval '3 days', now() - interval '2 days', now() - interval '4 days', t);
  foreach side in array array[a, b] loop
    on_post := tests.post(side, t, 'Pressed.', now() - interval '3 hours');
    -- Before the duel was cast, and after.
    early := tests.act(c, 'card', t, '{"card": "dvxpost", "reach": "post"}', on_post, cast_at - interval '30 minutes');
    k := tests.act(c, 'card', t, '{"card": "dvxpost", "reach": "post"}', on_post, now() - interval '1 hour');
    s := tests.act(c, 'spin', t, jsonb_build_object('body', 'Spun.', 'at', on_post), k, now() - interval '30 minutes');
    want := jsonb_build_array(jsonb_build_object('play', duel, 'reach', 'character', 'target', side, 'ends_at', closes, 'act', act_projection(duel)));
    m := play_moment(k) -> 'above';
    perform pg_temp.expect(m = want, format('play_moment of a post by the %s has above it %s', case side when a then 'caster' else 'target' end, m));
    -- And as the live page has it.
    perform pg_temp.expect((select jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act)) from effects_above(array[side], null, null) x) = want, 'the live page has something else above it');
    m := spin_moment(s) -> 'above';
    perform pg_temp.expect(m = want, format('spin_moment of a post by the %s has above it %s', case side when a then 'caster' else 'target' end, m));
    perform pg_temp.expect(play_moment(early) -> 'above' = '[]', 'a moment before the duel was cast shows it');
    s := tests.act(c, 'spin', t, jsonb_build_object('body', 'Spun early.', 'at', on_post), early, cast_at - interval '15 minutes');
    perform pg_temp.expect(spin_moment(s) -> 'above' = '[]', 'a spin before the duel was cast shows it');
  end loop;
  -- An old moment reads none of the duels its author has cast long since: 60 of them, whose rows it would find in duel_sides and play_reach.
  k := tests.act(c, 'card', t, '{"card": "dvxpost", "reach": "post"}', tests.post(a, t, 'An old one.', now() - interval '3 hours'), now() - interval '1 hour');
  s := tests.act(c, 'spin', t, jsonb_build_object('body', 'Spun.', 'at', (select x.target_act_id from acts x where x.id = k)), k, now() - interval '30 minutes');
  perform pg_temp.duel(a, other, now() + g * interval '20 days', now() + g * interval '20 days' + interval '1 day', now() + g * interval '20 days' - interval '1 hour', t) from generate_series(1, 60) g;
  analyze duel_sides; analyze play_reach;
  rows := pg_temp.duel_rows();
  perform pg_temp.expect(jsonb_array_length(play_moment(k) -> 'above') = 1, 'an old moment lost its duel');
  perform pg_temp.expect(pg_temp.duel_rows() - rows < 30, format('an old moment of a play read %s rows of duels', pg_temp.duel_rows() - rows));
  rows := pg_temp.duel_rows();
  perform pg_temp.expect(jsonb_array_length(spin_moment(s) -> 'above') = 1, 'an old spin''s moment lost its duel');
  perform pg_temp.expect(pg_temp.duel_rows() - rows < 30, format('an old moment of a spin read %s rows of duels', pg_temp.duel_rows() - rows));
  -- The duel's own moment does not list it above itself, and a post by neither side has none.
  perform pg_temp.expect(play_moment(duel) -> 'above' = '[]', 'the duel is above its own moment');
  k := tests.act(a, 'card', t, '{"card": "dvxpost", "reach": "post"}', tests.post(other, t, 'Not in it.', now() - interval '3 hours'), now() - interval '1 hour');
  perform pg_temp.expect(play_moment(k) -> 'above' = '[]', 'a post by neither side shows a duel');

  -- The Time Machine's picture is of the cards laid on the post itself, so no duel is in it: not the duel of its author, nor the duel cast from this very post; nor is either a moment it offers.
  on_post := tests.post(b, t, 'Rewound.', now() - interval '6 hours');
  q := pg_temp.duel(pg_temp.c(515), pg_temp.c(516), opens, closes, now() - interval '5 hours', t, on_post);
  k := tests.act(c, 'card', t, jsonb_build_object('card', 'dvxpost', 'reach', 'post', 'ends', now() + interval '1 day'), on_post, now() - interval '100 minutes');
  back := tests.act(b, 'edit', t, '{"body": "Edited."}', on_post, now() - interval '30 minutes');
  rw := tests.act(c, 'card', t, jsonb_build_object('card', 'dvxrew', 'reach', 'post', 'ends', now() + interval '2 days', 'rewind_at', now() - interval '90 minutes'), on_post, now() - interval '1 minute');
  perform pg_temp.expect(jsonb_path_query_array(rewind_view(rw), '$.picture.layers[*].act.id') = jsonb_build_array(k), format('the Time Machine pictures %s', jsonb_path_query_array(rewind_view(rw), '$.picture.layers[*].act.id')));
  perform pg_temp.expect(exists (select 1 from rewind_points(on_post) r where r.act = k) and not exists (select 1 from rewind_points(on_post) r where r.act in (q, duel)), 'the Time Machine offers a duel as a moment, or offers no play');
end $$;
