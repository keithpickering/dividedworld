-- The moments of a Time Machine, and the picture a rewind keeps of the cards that were up then (docs/plans/2026-12-22-time-machine-moments-plan.md, Task 1; design docs/plans/2026-12-22-time-machine-moments-design.md, sections 3, 4, 6, 7 and 8).
-- A rewind goes back to a moment: the post as first posted, an edit, or a card that landed on it. The server makes the list (a page holds no card that has worn off), and the list and the decision are one function. As a rewind lands, the cards that
-- were up at its point and how each stood are written beside the play, once, under the cast's lock on the post.
--
--   1. edit_states            new: at an edit, a copy of each card, set or spring state on the post's own reach saved since every copy of that layer, so a moment at the edit is exact. Written by take_edit_states, an after-insert trigger on acts.
--   2. rewind_pictures,       new: one row for each rewind that has a picture (so an empty picture is told from none, a rewind played before this migration), and its layers. Written by take_rewind_picture, from an after-insert trigger on acts for a card
--      rewind_layers           Act whose payload names a point, so place_cast is not copied again; the cast holds the post's row (place_cast, `for no key update`), and saves of a card take it too (save_effect_state), so the picture is whole.
--   3. rewind_plays           new: the eligible plays of a post: a card Act on the post's own reach that took, was not caught or over as it landed, was never ended by an admin and is no rewind, with when it ends and when its state was saved.
--   4. rewind_offered,        new: the offered moments, and the list the client reads (at most 101).
--      rewind_points
--   5. rewind_point_at,       0413_rewind, replaced: a point may be an eligible play, and the point is refused unless it is offered. The three sentences and their order are unchanged.
--      rewind_point_problem
--   6. rewind_view            0413_rewind, replaced: `picture` and `standIn` beside its four keys.
--
-- Ways out: no state is added. A rewind ends at its time or by an admin, as before, and an author's saved progress is never written by a rewind (effect_state is only read). Append-only: the three tables refuse every change.
-- Masks: every fact read is public (a post's versions, its plays, their ends, and the states effect_state already lets a signed-in player read); no function reads face_down, an owner or a class, and each answers every caller the same. A back, sprung or
-- not, is no moment and no layer, so setting one changes neither answer. The picture's acts are acts_public's, so a veil in force answers as it does live.
-- Cost at a busy instance's scale: the list and the picture read one post's edits (acts_edits), its plays by acts_layers and their rows of play_post by key, and their states by key (effect_state) and by layer (play_moment_layers_layer, edit_states_layer);
-- a picture is written once for a rare card. rewind_view reads it by the play's key. None scans acts (supabase/tests/0510-rewind-moments.sql).

-- ---- 1. edit_states ----

create table edit_states (
  edit uuid not null references acts (id),
  layer uuid not null references acts (id),
  state jsonb not null,
  saved_at timestamptz not null,
  primary key (edit, layer)
);
create index edit_states_layer on edit_states (layer);
create index play_moment_layers_layer on play_moment_layers (layer);

-- ---- 2. rewind_pictures and rewind_layers ----

create table rewind_pictures (
  play uuid primary key references acts (id),
  taken_at timestamptz not null default clock_timestamp()
);

create table rewind_layers (
  play uuid not null references acts (id),
  layer uuid not null references acts (id),
  state jsonb,
  saved_at timestamptz,
  primary key (play, layer)
);

create function rewind_kept_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'what a rewind shows is never edited; it is what was saved when it was kept' using errcode = '55000';
end $$;
revoke execute on function rewind_kept_append_only() from public, anon, authenticated;
create trigger edit_states_no_update before update or delete on edit_states for each row execute function rewind_kept_append_only();
create trigger edit_states_no_truncate before truncate on edit_states for each statement execute function rewind_kept_append_only();
create trigger rewind_pictures_no_update before update or delete on rewind_pictures for each row execute function rewind_kept_append_only();
create trigger rewind_pictures_no_truncate before truncate on rewind_pictures for each statement execute function rewind_kept_append_only();
create trigger rewind_layers_no_update before update or delete on rewind_layers for each row execute function rewind_kept_append_only();
create trigger rewind_layers_no_truncate before truncate on rewind_layers for each statement execute function rewind_kept_append_only();
-- The truncate guards fire on a restore too, as play_moments' do.
alter table edit_states enable always trigger edit_states_no_truncate;
alter table rewind_pictures enable always trigger rewind_pictures_no_truncate;
alter table rewind_layers enable always trigger rewind_layers_no_truncate;

-- Read as play_moments is, by a signed-in player: a layer's saved state is already theirs to read. Written by the triggers alone.
alter table edit_states enable row level security;
alter table rewind_pictures enable row level security;
alter table rewind_layers enable row level security;
revoke all on edit_states, rewind_pictures, rewind_layers from public, anon, authenticated;
grant select on edit_states, rewind_pictures, rewind_layers to authenticated;
create policy read on edit_states for select to authenticated using (true);
create policy read on rewind_pictures for select to authenticated using (true);
create policy read on rewind_layers for select to authenticated using (true);

-- The states saved since every copy of their layer, copied as an edit lands, so a moment at the edit shows what was saved then. acts_layers' predicate, word for word, so the planner uses that index.
create function take_edit_states() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into edit_states (edit, layer, state, saved_at)
  select new.id, k.id, s.state, s.saved_at
  from acts k join effect_state s on s.play = k.id
  where k.target_act_id = new.target_act_id and k.kind in ('card', 'set', 'spring') and coalesce(k.payload ->> 'reach', 'post') = 'post'
    and not exists (select 1 from play_moment_layers m where m.layer = k.id and m.saved_at >= s.saved_at)
    and not exists (select 1 from edit_states x where x.layer = k.id and x.saved_at >= s.saved_at);
  return null;
end $$;
revoke execute on function take_edit_states() from public, anon, authenticated;
create trigger acts_take_edit_states after insert on acts for each row when (new.kind = 'edit') execute function take_edit_states();

-- ---- 3. rewind_plays ----

-- The eligible plays of a post: those that may be a moment and stand in a picture. `ends` is when the play ended or will (the earlier of its time up and the event that ended it), null for none; `saved` is when its state was last saved.
-- A play an admin ended is left out whatever the time of the end; a refunded one did not take (play_post.took).
-- The three kinds are named before the one wanted because that is acts_layers' predicate, word for word, so the planner uses that index.
create function rewind_plays(post uuid) returns table (play uuid, card text, at timestamptz, ends timestamptz, saved timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select k.id, k.payload ->> 'card', k.created_at, least(pp.ends_at, pp.over_at), s.saved_at
  from acts k
  join play_post pp on pp.play = k.id
  left join effect_state s on s.play = k.id
  where k.target_act_id = rewind_plays.post and k.kind in ('card', 'set', 'spring') and coalesce(k.payload ->> 'reach', 'post') = 'post'
    and k.kind = 'card' and pp.took and not (k.payload ? 'caught') and not (k.payload ? 'instant')
    and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = k.id)
    and not exists (select 1 from card_kinds ck where ck.key = k.payload ->> 'card' and ck.rewind is not null)
$$;
revoke execute on function rewind_plays(uuid) from public, anon, authenticated, service_role;

-- ---- 4. the moments ----

-- Every moment a rewind of the post may name, uncapped. A moment at T is offered where T is not after now and at least one holds: (1) an edit was saved after T; (2) a play on the post played after T still shows (rewind_point_problem's test,
-- 0413_rewind); (3) an eligible play up at T has ended by now; (4) an eligible play up at T has a state saved after T. `covered` is the set of times at which (3) or (4) holds: from a play's time to its end where it has ended, and from its time to its
-- last save (or its end, if earlier). The edits and plays are read once for the post, and each candidate is a lookup in them.
create function rewind_offered(post uuid) returns table (act uuid, at timestamptz, kind text, card text)
language sql stable security definer set search_path = public, pg_temp as $$
  with p as materialized (
    select a.id, a.created_at, g.grace from acts a
    cross join (select coalesce(span_interval((select s.value from settings s where s.key = 'editGrace')), interval '0') as grace) g
    where a.id = rewind_offered.post and post_kind(a.kind)
  ), plays as materialized (
    select r.* from rewind_plays(rewind_offered.post) r
  ), edits as materialized (
    select e.id, e.created_at from acts e where e.kind = 'edit' and e.target_act_id = rewind_offered.post
  ), later as materialized (
    select (select max(e.created_at) from edits e) as edited,
      (select max(pp.played_at) from play_post pp
       where pp.post = rewind_offered.post and pp.over_at is null and (pp.ends_at is null or pp.ends_at > now()) and (pp.kind <> '' or pp.sprung) and pp.reach = 'post') as showing,
      (select range_agg(tstzrange(x.at, greatest(x.at, x.hi)))
       from (select r.at, r.ends as hi from plays r where r.ends <= now()
             union all
             select r.at, least(r.ends, r.saved) from plays r where r.saved is not null) x) as covered
  ), candidates as (
    select p.id as act, p.created_at + p.grace as at, 'first'::text as kind, null::text as card from p
    union all
    select e.id, e.created_at, 'edit', null from edits e, p where e.created_at > p.created_at + p.grace
    union all
    select r.play, r.at, 'play', r.card from plays r, p
  )
  select c.act, c.at, c.kind, c.card from candidates c, later l
  where c.at <= now() and (l.edited > c.at or l.showing > c.at or c.at <@ l.covered)
$$;
revoke execute on function rewind_offered(uuid) from public, anon, authenticated, service_role;

-- The moments a rewind of this post may name, oldest first: at most 101, the first moment if it is offered and the newest 100 others. An id that is no post gives no rows. The same for every caller.
-- PL/pgSQL with a generic plan and no JIT, as every stable read a client calls is (supabase/tests/0320-client-reads-plan-once.sql).
create function rewind_points(post uuid) returns table (act uuid, at timestamptz, kind text, card text)
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  return query
  with o as materialized (select * from rewind_offered(rewind_points.post))
  select u.act, u.at, u.kind, u.card
  from (select * from o where o.kind = 'first'
        union all
        (select * from o where o.kind <> 'first' order by o.at desc, o.act desc limit 100)) u
  order by u.at, u.act;
end $$;
revoke execute on function rewind_points(uuid) from public, anon;
grant execute on function rewind_points(uuid) to authenticated, service_role;

-- ---- 5. the point ----

-- rewind_point_at (0413_rewind), with an eligible play's own time: the post names its time plus the edit grace, an edit saved after that its own time, an eligible play on the post its own time, and anything else null.
create or replace function rewind_point_at(post uuid, version uuid) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select case when v.id = p.id then p.created_at + g.grace
              when v.kind = 'edit' and v.target_act_id = p.id and v.created_at > p.created_at + g.grace then v.created_at
              when v.kind = 'card' and exists (select 1 from rewind_plays(p.id) r where r.play = v.id) then v.created_at end
  from acts p
  cross join (select coalesce(span_interval((select s.value from settings s where s.key = 'editGrace')), interval '0') as grace) g
  join acts v on v.id = rewind_point_at.version
  where p.id = rewind_point_at.post and post_kind(p.kind)
$$;

-- rewind_point_problem (0413_rewind), asked of the list itself (rewind_offered): an Act that is no version of the post and no eligible play on it gives the first sentence, an edit inside the grace the second, and a moment that is not offered the third.
-- A moment left out of rewind_points only by its cap is offered here.
create or replace function rewind_point_problem(post uuid, version uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p.id is null or v.id is null or not (v.id = p.id or (v.kind = 'edit' and v.target_act_id = p.id) or exists (select 1 from rewind_plays(p.id) r where r.play = v.id))
      then 'pick a point from this post''s History'
    when v.kind = 'edit' and v.created_at <= p.created_at + g.grace then 'that version was saved in the edit grace window, so it is part of the post as first posted'
    when not exists (select 1 from rewind_offered(p.id) o where o.act = v.id) then 'this post shows the same at that point as it does now'
  end
  from (select 1) one
  cross join (select coalesce(span_interval((select s.value from settings s where s.key = 'editGrace')), interval '0') as grace) g
  left join acts p on p.id = rewind_point_problem.post and post_kind(p.kind)
  left join acts v on v.id = rewind_point_problem.version
$$;

-- ---- 6. the picture ----

-- A rewind's picture, written once as it lands: the eligible plays up at its point (played at or before it, and ending after it or not at all), each with the newest state saved at or before the point among its effect_state row, its copies in the
-- plays' moments and its copies at edits (null where none). The row in rewind_pictures marks that the rewind has a picture, empty or not.
create function take_rewind_picture(play uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  on_post uuid;
  point timestamptz;
begin
  select a.target_act_id, (a.payload ->> 'rewind_at')::timestamptz into on_post, point from acts a where a.id = take_rewind_picture.play;
  insert into rewind_pictures (play) values (take_rewind_picture.play);
  insert into rewind_layers (play, layer, state, saved_at)
  select take_rewind_picture.play, r.play, s.state, s.saved_at
  from rewind_plays(on_post) r
  left join lateral (
    select c.state, c.saved_at from (
      select e.state, e.saved_at from effect_state e where e.play = r.play and e.saved_at <= point
      union all
      select m.state, m.saved_at from play_moment_layers m where m.layer = r.play and m.saved_at <= point
      union all
      select x.state, x.saved_at from edit_states x where x.layer = r.play and x.saved_at <= point
    ) c order by c.saved_at desc limit 1
  ) s on true
  where r.at <= point and (r.ends is null or r.ends > point);
end $$;
revoke execute on function take_rewind_picture(uuid) from public, anon, authenticated, service_role;

create function take_rewind_picture_on_act() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform take_rewind_picture(new.id);
  return null;
end $$;
revoke execute on function take_rewind_picture_on_act() from public, anon, authenticated, service_role;
-- Its name sorts after play_post_on_act, so the play's own row and every row it moved are kept before the picture reads them (Postgres fires a table's triggers by name).
create trigger take_rewind_picture_on_act after insert on acts for each row
  when (new.kind = 'card' and new.target_act_id is not null and new.payload ? 'rewind_at' and coalesce(new.payload ->> 'reach', 'post') = 'post')
  execute function take_rewind_picture_on_act();

-- ---- 7. rewind_view ----

-- rewind_view (0413_rewind), with `picture` and `standIn`. `picture` is null for a rewind that has none (one played before this migration), else `{ layers }`: each layer's play as acts_public gives it, its state and when it was saved, by played time
-- then id. A play an admin has ended since, or whose write was refunded, is left out; one cut, spent or run out since stays. `standIn` is the instance's anonymous stand-in where a layer is a card with an author veil. Grants as they were.
create or replace function rewind_view(play uuid) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
declare
  k acts%rowtype;
  on_post acts%rowtype;
  v acts%rowtype;
  point timestamptz;
  grace interval := coalesce(span_interval((select g.value from settings g where g.key = 'editGrace')), interval '0');
  picture jsonb;
  veiled boolean;
begin
  select * into k from acts a where a.id = rewind_view.play;
  if k.id is null or k.kind <> 'card' or k.target_act_id is null or k.payload ? 'caught' or coalesce(k.payload ->> 'reach', 'post') <> 'post'
     or not exists (select 1 from card_kinds ck where ck.key = k.payload ->> 'card' and ck.rewind is not null) then
    return null;
  end if;
  point := (k.payload ->> 'rewind_at')::timestamptz;
  select * into on_post from acts a where a.id = k.target_act_id;
  if point is null or not coalesce(post_kind(on_post.kind), false) then return null; end if;
  select * into v from acts e where e.kind = 'edit' and e.target_act_id = on_post.id and e.created_at <= point order by e.created_at desc, e.id desc limit 1;
  if v.id is null then v := on_post; end if;
  if exists (select 1 from rewind_pictures r where r.play = k.id) then
    -- Each layer's Act is read by act_projection, whose plan of acts_public the connection keeps already, so no second plan of that view is kept here. The lateral keeps each layer a probe of play_post by key (offset 0 keeps the generic plan from turning it
    -- into a join over the whole table).
    select jsonb_build_object('layers', coalesce(jsonb_agg(jsonb_build_object('act', act_projection(l.layer), 'state', l.state, 'savedAt', l.saved_at) order by pp.played_at, l.layer), '[]'::jsonb)),
           coalesce(bool_or(exists (select 1 from card_kinds ck where ck.key = pp.kind and ck.veil = 'author')), false)
      into picture, veiled
    from rewind_layers l
    cross join lateral (select p.kind, p.played_at from play_post p where p.play = l.layer and p.took
                        and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = l.layer) offset 0) pp
    where l.play = k.id;
  end if;
  return jsonb_build_object('play', k.id, 'post', on_post.id, 'at', point,
    'version', act_projection(on_post.id) || jsonb_build_object(
      'current_payload', public_payload(v.payload, version_hidden(v.id), v.id),
      'edited_at', case when v.kind = 'edit' then v.created_at end,
      'shown_edited_at', case when v.kind = 'edit' and v.created_at > on_post.created_at + grace then v.created_at end),
    'picture', picture,
    'standIn', case when veiled then stand_in() end);
end $$;
