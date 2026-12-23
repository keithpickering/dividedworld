-- A wall and a drive as they stood at a rewind's point (docs/plans/2026-12-22-time-machine-moments-plan.md, Task 4; design docs/plans/2026-12-22-time-machine-moments-design.md, sections 3, 4 and 7).
-- A wall and a drive save nothing: their strokes, washes and gifts are Acts. So a rewind's picture keeps, for each play of a card with a surface or a drive, the facts its point fixes, and rewind_view builds what surface_acts and drive_gifts would have said then.
--
--   1. rewind_layers.past     new column. A wall: {covered, older, acts: [{id, share, places} | {id}]}, the live draws and washes at the point in order. A drive: {drive, total, count, gifts: [ids]}, the latest 20. Null for any other layer, for a
--                             wall card with no surfaces row, and for every layer of a picture taken before this migration.
--   2. surface_replay         0456's, with `until`: the Acts at or before it (null, the default, for all). Dropped and made again, since a second signature would make the one-argument calls ambiguous. surface_standing (in 4) gives the same
--                             live list, shares and cover without grids, from what the washes recorded; it calls surface_replay only for the old-shape Acts a wall began with.
--   3. surface_places_for     new: a draw's places for a version. surface_places_now (0456) now asks it for the post's current version. post_version_at: new, the version of a post a point shows.
--   4. rewind_past,           new: what the column holds, and what rewind_view answers from it. take_rewind_picture (0510), filling it.
--      rewind_past_shown
--   5. lock_rewind_walls      new: the post's walls are locked before the cast's Act is inserted.
--   6. rewind_offered         0510's, with a fifth reason to offer a moment T: an eligible play up at T has a draw or a wash after T, or is of a drive given a gift after T. rewind_points and rewind_point_problem read the list, so they follow.
--   7. rewind_view            0510's, with `past` on a layer that keeps one.
--
-- Ways out: no state is added. A rewind ends at its time or by an admin, as before. Append-only: rewind_layers refuses every change (0510), past included.
-- Masks: the column keeps ids, counts, shares and places, never an Act, a character or a name. rewind_view reads each Act through act_projection (acts_public, the one projection surface_acts and drive_gifts read) and each donor's name through
-- characters_public, when it is asked, so a veil raised or a name changed since the cast masks the picture as it does the live wall. No function reads face_down, an owner or a class, and each answers every caller the same.
-- The walls' lock: a draw or a wash stamps its Act's time under its wall's row lock (surface_apply), and the cast holds only the post's row, so a tag still uncommitted, stamped before the point, could be left out of the picture. So the cast locks
-- the post's walls `for share` before its Act is inserted: one in flight commits first, and a later one is stamped after the point. It is before the insert because the Act's triggers may take the post's veil-cover lock (the post's author casting),
-- which a wash takes after its wall's row. No draw or wash takes the post's row for update, so the order (post, walls, veil cover) cannot cycle. A gift is laid under the post's row, as the cast is (donate).
-- Cost at a busy instance's scale: a cast reads each wall's Acts up to the point and sums what they recorded (surface_standing), linear in them and with no grid; it reads each drive's gifts through acts_donations. rewind_view reads the column by
-- key and projects the Acts it names, as surface_acts does for the live wall. The old-shape Acts a wall began with (before 0456) are replayed cell by cell (surface_replay, some milliseconds an Act): a fixed set, which only a back set before 0343
-- adds to when it springs on a wall with no draw or wash of the new shape yet. The fifth test reads all of a wall's draws and washes (acts_target) and a drive's newest gift (acts_donations) for each eligible play of one. None scans acts
-- (supabase/tests/0517-rewind-walls.sql).

-- ---- 1. rewind_layers.past ----

alter table rewind_layers add column past jsonb;

-- ---- 2. surface_replay ----

-- surface_replay (0456), with `until`. Everything else as 0456 wrote it: the callers that name the play alone (rebuild_surface, rebuild_surface_coats, surface_store) get every Act, as before.
drop function surface_replay(uuid);
create function surface_replay(in_play uuid, until timestamptz default null) returns surface_replayed
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  out surface_replayed;
  r record;
  e record;
  rows surface_coat_row[] := '{}';
  grid smallint[];
  nxt smallint[];
  painted_new integer;
  at integer;
  touched text[];
  died boolean;
  pruned surface_live;
  lt smallint[];
  lat integer[];
  ids uuid[] := '{}';
  legacy boolean := true;
  lids uuid[] := '{}';
  lown bit(10000)[] := '{}';
  lcells bit(10000);
  gone uuid[];
  lkept uuid[];
begin
  out.live := '{}';
  out.washes := '{}';
  for r in select a.id, a.kind, a.payload, a.created_at from acts a where a.target_act_id = in_play and a.kind in ('draw', 'wash') and a.created_at <= coalesce(until, 'infinity') order by a.created_at, a.id loop
    out.updated_at := r.created_at;
    -- The legacy phase is the Acts before the first of the new shape (a draw with `coats`, a wash with `takes`). In it 0317's ownership holds: a legacy draw owns the cells it inked until a later legacy draw inks
    -- them or a legacy wash clears them, and it leaves the wall (grid and all) when it owns none. From the first new-shape Act on, the coats rules alone apply.
    if legacy and (r.payload ? 'coats' or r.payload ? 'takes') then legacy := false; end if;
    lcells := case when legacy then (r.payload ->> 'cells')::bit(10000) end;
    if r.kind = 'draw' then
      grid := case when r.payload ? 'coats' then surface_lay(r.payload ->> 'coats') else surface_legacy_coats(r.payload ->> 'cells') end;
      painted_new := surface_painted(grid);
      if painted_new > 0 then
        rows := rows || row(r.id, grid, painted_new)::surface_coat_row;
        ids := ids || r.id;
        out.live := out.live || r.id;
      end if;
      if legacy then
        lown := array(select u.o & ~lcells from unnest(lown) with ordinality u(o, i) order by u.i) || lcells;
        lids := lids || r.id;
      end if;
    else
      touched := '{}';
      died := false;
      -- A wash of the old shape takes the same coats of every draw older than it that is still live: that grid is computed once for the wash, not once for each draw. A wash of the new shape names its draws.
      lt := case when r.payload ? 'takes' then null else surface_legacy_takes(r.payload ->> 'cells') end;
      lat := case when lt is null then null else coalesce((select array_agg(u.i::integer) from unnest(lt) with ordinality u(v, i) where u.v > 0), '{}') end;
      for e in select x.draw, case when lt is null then coat_cells(x.takes) end as t
               from (select (v ->> 'draw')::uuid as draw, v ->> 'takes' as takes, i from jsonb_array_elements(case when lt is null then r.payload -> 'takes' else '[]'::jsonb end) with ordinality x(v, i)
                     union all select u.id, null, u.ord from unnest(case when lt is null then '{}'::uuid[] else ids end) with ordinality u(id, ord)) x
               order by x.i loop
        at := array_position(ids, e.draw);
        if at is null then continue; end if;
        nxt := case when lt is null then surface_take(rows[at].coats, e.t) else surface_take_at(rows[at].coats, lt, lat) end;
        if nxt = rows[at].coats then continue; end if;
        touched := touched || e.draw::text;
        painted_new := surface_painted(nxt);
        if painted_new = 0 then
          rows := rows[1:at - 1] || rows[at + 1:coalesce(cardinality(rows), 0)];
          ids := ids[1:at - 1] || ids[at + 1:coalesce(cardinality(ids), 0)];
          died := true;
        else
          rows[at] := row(e.draw, nxt, painted_new)::surface_coat_row;
        end if;
      end loop;
      if cardinality(touched) > 0 then
        out.live := out.live || r.id;
        out.washes := out.washes || jsonb_build_object(r.id::text, to_jsonb(touched));
      end if;
      if died then
        pruned := surface_prune(out.live, out.washes, ids);
        out.live := pruned.live;
        out.washes := pruned.washes;
      end if;
      if legacy then
        lown := array(select u.o & ~lcells from unnest(lown) with ordinality u(o, i) order by u.i);
      end if;
    end if;
    if legacy then
      -- A legacy draw that owns no cell has left the wall, its grid cleared, and the washes that only changed it go with it.
      gone := coalesce(array(select l.id from unnest(lids, lown) l(id, o) where l.id = any (ids) and bit_count(l.o) = 0), '{}');
      lkept := array(select l.id from unnest(lids, lown) with ordinality l(id, o, i) where bit_count(l.o) > 0 and l.id = any (ids) and not l.id = any (gone) order by l.i);
      lown := array(select l.o from unnest(lids, lown) with ordinality l(id, o, i) where bit_count(l.o) > 0 and l.id = any (ids) and not l.id = any (gone) order by l.i);
      lids := lkept;
      if cardinality(gone) > 0 then
        rows := coalesce(array(select row(x.draw, x.coats, x.painted)::surface_coat_row from unnest(rows) with ordinality x(draw, coats, painted, i) where not x.draw = any (gone) order by x.i), '{}');
        ids := array(select u.id from unnest(ids) with ordinality u(id, i) where not u.id = any (gone) order by u.i);
        pruned := surface_prune(out.live, out.washes, ids);
        out.live := pruned.live;
        out.washes := pruned.washes;
      end if;
    end if;
  end loop;
  out.rows := rows;
  out.covered := coalesce((select sum(x.painted) from unnest(rows) x), 0)::integer;
  return out;
end $$;
revoke execute on function surface_replay(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ---- 3. the places of a version ----

-- A draw's places for a version of its post, [{grp, place}] by group, [] where none were written. PL/pgSQL so its plan is kept: surface_places_now is called for each draw a wall answers.
create function surface_places_for(draw uuid, version uuid) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('grp', p.grp, 'place', p.place) order by p.grp) from surface_places p
                   where p.draw = surface_places_for.draw and p.version = surface_places_for.version), '[]'::jsonb);
end $$;
revoke execute on function surface_places_for(uuid, uuid) from public, anon, authenticated, service_role;

-- surface_places_now (0456), asking it for the post's current version. Grants as they were.
create or replace function surface_places_now(draw uuid, post uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select surface_places_for(surface_places_now.draw, post_version(surface_places_now.post))
$$;

-- The version of a post a point shows: the latest edit at or before it, else the post. The picture and rewind_view both ask it.
create function post_version_at(post uuid, point timestamptz) returns uuid
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  return coalesce((select e.id from acts e where e.kind = 'edit' and e.target_act_id = post_version_at.post and e.created_at <= post_version_at.point order by e.created_at desc, e.id desc limit 1), post_version_at.post);
end $$;
revoke execute on function post_version_at(uuid, timestamptz) from public, anon, authenticated, service_role;

-- ---- 4. what a layer keeps, and what it answers ----

-- A wall at a point, as surface_replay's rules give it, without grids: its live list, each live draw's painted cells (`rows`, with no coats) and the covered sum. The writer (surface_apply, 0456) makes this possible: a wash's `takes` holds only the
-- draws it changed and its `cut` only the cells it cleared of each, a draw is live while it has a painted cell and never comes back, and so one surface_prune over the draws still painted gives the list every prune on the way gave.
-- A draw's painted cells at the point are the ones it laid less every `took` up to the point. The Acts of the old shape before the first of the new one have no `cut`: they alone are replayed (surface_replay), and the count goes on from there.
-- An old draw written after that (a back springing) lays its own cells and no more; an old wash after it, which nothing writes, has the whole wall replayed. Each later payload is read once (jsonb_to_record).
create function surface_standing(in_play uuid, until timestamptz) returns surface_replayed
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  out surface_replayed;
  base surface_replayed;
  first_new timestamptz;
  older boolean;
  whole boolean;
  later uuid[];
  drawn uuid[];
  laid integer[];
  took jsonb;
  washes jsonb;
  alive uuid[];
  pruned surface_live;
begin
  select min(k.created_at) into first_new from acts k
  where k.target_act_id = in_play and k.kind in ('draw', 'wash') and k.created_at <= coalesce(until, 'infinity') and (k.payload ? 'coats' or k.payload ? 'takes');
  with a as materialized (
    select k.id, k.kind, k.created_at, p.*
    from acts k
    cross join lateral (
      select r.coats is null and r.takes is null as old, char_length(case when r.coats is null then replace(r.cells, '0', '') else replace(replace(r.coats, '0', ''), '1', '') end) as laid,
             jsonb_path_query_array(r.takes, '$[*].draw') as touched, r.cut
      from jsonb_to_record(k.payload) r(coats text, takes jsonb, cut jsonb, cells text)) p
    where k.target_act_id = in_play and k.kind in ('draw', 'wash') and k.created_at <= coalesce(until, 'infinity')
  ), counted as materialized (
    select * from a where not a.old or a.created_at >= first_new
  )
  select exists (select 1 from a where a.old and (first_new is null or a.created_at < first_new)),
         exists (select 1 from counted c where c.old and c.kind = 'wash'),
         (select coalesce(array_agg(c.id order by c.created_at, c.id), '{}') from counted c),
         (select coalesce(array_agg(c.id order by c.id), '{}') from counted c where c.kind = 'draw'),
         (select coalesce(array_agg(c.laid order by c.id), '{}') from counted c where c.kind = 'draw'),
         (select coalesce(jsonb_object_agg(t.draw, t.cells), '{}'::jsonb) from (select x ->> 'draw' as draw, sum((x ->> 'took')::integer) as cells from counted c cross join lateral jsonb_array_elements(c.cut) x group by 1) t),
         (select coalesce(jsonb_object_agg(c.id::text, c.touched), '{}'::jsonb) from counted c where c.kind = 'wash' and jsonb_array_length(c.touched) > 0)
    into older, whole, later, drawn, laid, took, washes;
  if whole or (older and first_new is null) then return surface_replay(in_play, until); end if;
  if older then base := surface_replay(in_play, first_new - interval '1 microsecond'); end if;
  select coalesce(array_agg(row(x.draw, null, x.cells)::surface_coat_row), '{}'), coalesce(array_agg(x.draw), '{}'), coalesce(sum(x.cells), 0)::integer into out.rows, alive, out.covered
  from (select d.draw, d.painted - coalesce((took ->> d.draw::text)::integer, 0) as cells
        from (select b.draw, b.painted from unnest(base.rows) b union all select n.draw, n.painted from unnest(drawn, laid) n(draw, painted)) d) x where x.cells > 0;
  pruned := surface_prune(coalesce(base.live, '{}') || later, coalesce(base.washes, '{}'::jsonb) || washes, alive);
  out.live := pruned.live;
  out.washes := pruned.washes;
  return out;
end $$;
revoke execute on function surface_standing(uuid, timestamptz) from public, anon, authenticated, service_role;

-- What the picture keeps of a play at the point: a wall as surface_standing gives it, or a drive's gifts up to the point, else null. `version` is the post's words the picture shows. A wall's `older` counts the draws up to the point that are not
-- live at it, as surface_acts counts them (a live draw is one with a row); a drive is named by its opening play, which a play that joined it names (drive_plays, 0153).
create function rewind_past(play uuid, card text, point timestamptz, version uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  rp surface_replayed;
  of_drive uuid;
begin
  if exists (select 1 from surfaces s where s.play = rewind_past.play) then
    rp := surface_standing(rewind_past.play, rewind_past.point);
    return jsonb_build_object('covered', rp.covered,
      'older', (select count(*) from acts d where d.target_act_id = rewind_past.play and d.kind = 'draw' and d.created_at <= rewind_past.point) - cardinality(rp.rows),
      'acts', coalesce((select jsonb_agg(jsonb_build_object('id', u.id) || case when x.draw is null then '{}'::jsonb else jsonb_build_object('share', x.painted, 'places', surface_places_for(u.id, rewind_past.version)) end order by u.ord)
                        from unnest(rp.live) with ordinality u(id, ord) left join unnest(rp.rows) x on x.draw = u.id), '[]'::jsonb));
  end if;
  if not exists (select 1 from card_kinds ck where ck.key = rewind_past.card and ck.drive is not null) then return null; end if;
  select coalesce((k.payload ->> 'drive')::uuid, k.id) into of_drive from acts k where k.id = rewind_past.play;
  return (
    select jsonb_build_object('drive', of_drive, 'total', coalesce(sum((a.payload ->> 'amount')::integer), 0)::integer, 'count', count(*)::integer,
      'gifts', coalesce((select jsonb_agg(x.id order by x.created_at desc, x.id desc)
                         from (select l.id, l.created_at from acts l where l.kind = 'donation' and l.target_act_id = of_drive and l.created_at <= rewind_past.point order by l.created_at desc, l.id desc limit 20) x), '[]'::jsonb))
    from acts a where a.kind = 'donation' and a.target_act_id = of_drive and a.created_at <= rewind_past.point);
end $$;
revoke execute on function rewind_past(uuid, text, timestamptz, uuid) from public, anon, authenticated, service_role;

-- A layer's kept facts as a caller reads them: a wall's as surface_acts answers, a drive's as a drive_gifts element. Each Act is read by act_projection, now, and an Act the projection does not give is left out. The keys a wall's Act loses
-- are surface_acts' (the coats, a wash's takes and the old cells are the server's).
create function rewind_past_shown(past jsonb) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  if past ? 'acts' then
    return jsonb_build_object('covered', past -> 'covered', 'older', past -> 'older',
      'acts', coalesce((select jsonb_agg((p.act #- '{payload,cells}' #- '{current_payload,cells}' #- '{payload,coats}' #- '{current_payload,coats}' #- '{payload,takes}' #- '{current_payload,takes}') || (e.kept - 'id') order by e.ord)
                        from jsonb_array_elements(past -> 'acts') with ordinality e(kept, ord) cross join lateral (select act_projection((e.kept ->> 'id')::uuid) as act offset 0) p
                        where p.act is not null), '[]'::jsonb));
  end if;
  return jsonb_build_object('drive', past -> 'drive', 'total', past -> 'total', 'count', past -> 'count',
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', p.act -> 'id', 'character', p.act -> 'character', 'name', c.name, 'amount', (p.act -> 'payload' ->> 'amount')::integer, 'at', p.act -> 'created_at') order by e.ord)
                       from jsonb_array_elements_text(past -> 'gifts') with ordinality e(id, ord) cross join lateral (select act_projection(e.id::uuid) as act offset 0) p
                       left join characters_public c on c.id = (p.act ->> 'character')::uuid
                       where p.act is not null), '[]'::jsonb));
end $$;
revoke execute on function rewind_past_shown(jsonb) from public, anon, authenticated, service_role;

-- take_rewind_picture (0510), keeping each layer's past too. Everything else as 0510 wrote it.
create or replace function take_rewind_picture(play uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  on_post uuid;
  point timestamptz;
  version uuid;
begin
  select a.target_act_id, (a.payload ->> 'rewind_at')::timestamptz into on_post, point from acts a where a.id = take_rewind_picture.play;
  -- The version the picture shows: a wall's places are that version's.
  version := post_version_at(on_post, point);
  insert into rewind_pictures (play) values (take_rewind_picture.play);
  insert into rewind_layers (play, layer, state, saved_at, past)
  select take_rewind_picture.play, r.play, s.state, s.saved_at, rewind_past(r.play, r.card, point, version)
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

-- ---- 5. the walls' lock ----

-- Before the insert of a rewind's card Act (the header says why), the post's walls in one order, so two casts cannot cross. A cast holds the post's row already, so no new wall is opened on it meanwhile.
create function lock_rewind_walls_on_act() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from surfaces s where s.post = new.target_act_id order by s.play for share;
  return new;
end $$;
revoke execute on function lock_rewind_walls_on_act() from public, anon, authenticated, service_role;
create trigger lock_rewind_walls_on_act before insert on acts for each row
  when (new.kind = 'card' and new.target_act_id is not null and new.payload ? 'rewind_at' and coalesce(new.payload ->> 'reach', 'post') = 'post')
  execute function lock_rewind_walls_on_act();

-- ---- 6. the moments ----

-- rewind_offered (0510), with the fifth reason: `covered` also holds from a play's time to its last change by a draw, a wash or a gift (or its end, if earlier). Everything else as 0510 wrote it.
create or replace function rewind_offered(post uuid) returns table (act uuid, at timestamptz, kind text, card text)
language sql stable security definer set search_path = public, pg_temp as $$
  with p as materialized (
    select a.id, a.created_at, g.grace from acts a
    cross join (select coalesce(span_interval((select s.value from settings s where s.key = 'editGrace')), interval '0') as grace) g
    where a.id = rewind_offered.post and post_kind(a.kind)
  ), plays as materialized (
    select r.* from rewind_plays(rewind_offered.post) r
  ), edits as materialized (
    select e.id, e.created_at from acts e where e.kind = 'edit' and e.target_act_id = rewind_offered.post
  ), changed as materialized (
    -- When each eligible play was last changed by an Act beside it: a wall's newest draw or wash, a drive's newest gift (every play of a drive is changed by a gift to it, and a gift names the drive's opening play, eligible or not).
    select r.at, r.ends, case
        when ck.surface then (select max(a.created_at) from acts a where a.target_act_id = r.play and a.kind in ('draw', 'wash'))
        when ck.drive is not null then (select max(g.created_at) from acts k join acts g on g.kind = 'donation' and g.target_act_id = coalesce((k.payload ->> 'drive')::uuid, k.id) where k.id = r.play)
      end as last
    from plays r join card_kinds ck on ck.key = r.card
  ), later as materialized (
    select (select max(e.created_at) from edits e) as edited,
      (select max(pp.played_at) from play_post pp
       where pp.post = rewind_offered.post and pp.over_at is null and (pp.ends_at is null or pp.ends_at > now()) and (pp.kind <> '' or pp.sprung) and pp.reach = 'post') as showing,
      (select range_agg(tstzrange(x.at, greatest(x.at, x.hi)))
       from (select r.at, r.ends as hi from plays r where r.ends <= now()
             union all
             select r.at, least(r.ends, r.saved) from plays r where r.saved is not null
             union all
             select c.at, least(c.ends, c.last) from changed c where c.last is not null) x) as covered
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

-- ---- 7. rewind_view ----

-- rewind_view (0510), a layer that keeps a past answering it as `past`. Everything else as 0510 wrote it. Grants as they were.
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
  select * into v from acts e where e.id = post_version_at(on_post.id, point);
  if exists (select 1 from rewind_pictures r where r.play = k.id) then
    -- Each layer's Act is read by act_projection, whose plan of acts_public the connection keeps already, so no second plan of that view is kept here. The lateral keeps each layer a probe of play_post by key (offset 0 keeps the generic plan from turning it
    -- into a join over the whole table).
    select jsonb_build_object('layers', coalesce(jsonb_agg(jsonb_build_object('act', act_projection(l.layer), 'state', l.state, 'savedAt', l.saved_at)
             || case when l.past is null then '{}'::jsonb else jsonb_build_object('past', rewind_past_shown(l.past)) end order by pp.played_at, l.layer), '[]'::jsonb)),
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
