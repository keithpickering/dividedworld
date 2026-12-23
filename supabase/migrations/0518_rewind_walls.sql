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
--   7. rewind_view_of         new: 0510's rewind_view, with `past` on a layer that keeps one; `strokes` false leaves a wall's Acts out. rewind_view answers it whole.
--   8. thread_page            0493's, asking rewind_view_of without the strokes.
--
-- Ways out: no state is added. A rewind ends at its time or by an admin, as before. Append-only: rewind_layers refuses every change (0510), past included.
-- Masks: the column keeps ids, counts, shares and places, never an Act, a character or a name. rewind_view reads each Act through act_projection (acts_public, the one projection surface_acts and drive_gifts read) and each donor's name through
-- characters_public, when it is asked, so a veil raised or a name changed since the cast masks the picture as it does the live wall. No function reads face_down, an owner or a class, and each answers every caller the same.
-- The walls' lock: a draw or a wash stamps its Act's time under its wall's row lock (surface_apply), and the cast holds only the post's row, so a tag still uncommitted, stamped before the point, could be left out of the picture. So the cast locks
-- the post's walls `for share` before its Act is inserted: one in flight commits first, and a later one is stamped after the point. It is before the insert because the Act's triggers may take the post's veil-cover lock (the post's author casting),
-- which a wash takes after its wall's row. No draw or wash takes the post's row for update, so the order (post, walls, veil cover) cannot cycle. A gift is laid under the post's row, as the cast is (donate).
-- Cost at a busy instance's scale: a cast reads each wall's Acts up to the point and sums what they recorded (surface_standing), linear in them and with no grid; it reads each drive's gifts through acts_donations. rewind_view reads the column by
-- key and projects the Acts it names, as surface_acts does for the live wall. A thread's page never does: it carries a rewound wall's two counts, as it carries a live wall's ids (0317), and a browser asks rewind_view for the strokes once the
-- post comes near, so a page's weight does not grow with the walls drawn on its rewound posts. The old-shape Acts a wall began with (before 0456) are replayed cell by cell (surface_replay, some milliseconds an Act): a fixed set, which only a back set before 0343
-- adds to when it springs on a wall with no draw or wash of the new shape yet. The fifth test reads all of a wall's draws and washes (acts_target) and a drive's gifts (acts_donations) for each eligible play of one. None scans acts
-- (supabase/tests/0518-rewind-walls.sql).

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
-- are surface_acts' (the coats, a wash's takes and the old cells are the server's). `strokes` false answers a wall's counts with no `acts` key, and reads none of its Acts.
create function rewind_past_shown(past jsonb, strokes boolean) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  if past ? 'acts' and not strokes then return past - 'acts'; end if;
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
revoke execute on function rewind_past_shown(jsonb, boolean) from public, anon, authenticated, service_role;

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

-- rewind_view (0510) as rewind_view_of, a layer that keeps a past answering it as `past`, a wall's Acts only where `strokes` asks for them. Everything else as 0510 wrote it. It answers no more than rewind_view, the same to every caller, and
-- thread_page (security invoker) calls it, so it has rewind_view's grants.
create function rewind_view_of(play uuid, strokes boolean) returns jsonb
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
  select * into k from acts a where a.id = rewind_view_of.play;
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
             || case when l.past is null then '{}'::jsonb else jsonb_build_object('past', rewind_past_shown(l.past, rewind_view_of.strokes)) end order by pp.played_at, l.layer), '[]'::jsonb)),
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
revoke execute on function rewind_view_of(uuid, boolean) from public, anon;
grant execute on function rewind_view_of(uuid, boolean) to authenticated, service_role;

-- The whole view, the strokes too. Grants as they were.
create or replace function rewind_view(play uuid) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan
set jit = off
as $$
begin
  return rewind_view_of(rewind_view.play, true);
end $$;

-- ---- 8. thread_page ----

-- thread_page (0493), its `rewinds` asked for without the strokes. Everything else as 0493 wrote it.
CREATE OR REPLACE FUNCTION public.thread_page(in_thread uuid, in_page integer, in_seq integer, per_page integer, effect_cards text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  v_n integer;
  -- 1. the range
  v_thread uuid; v_board uuid; v_origin_act uuid; v_first_act uuid; v_origin_place jsonb; v_summary jsonb; v_page integer; v_first_seq integer; v_end_seq integer;
  -- 2. the page's Acts
  v_range acts_public[]; v_page_acts acts_public[]; v_drawn_ids uuid[] := '{}'; v_cut jsonb := '[]'; v_post_ids uuid[] := '{}'; v_nested jsonb := '[]'; v_nested_ids uuid[] := '{}'; v_posts uuid[] := '{}';
  -- 3. what hangs on the posts
  v_on_plays uuid[] := '{}'; v_riders uuid[] := '{}'; v_board_cards uuid[] := '{}'; v_end_ids uuid[] := '{}';
  v_o_on boolean := false; v_o_plays uuid[] := '{}'; v_o_riders uuid[] := '{}'; v_o_end_ids uuid[] := '{}';
  v_ids_b uuid[] := '{}'; v_read acts_public[] := '{}'; v_on_posts acts_public[] := '{}'; v_ends acts_public[] := '{}';
  v_board_cards_json jsonb := '[]'; v_plays_json jsonb := '[]'; v_acts_json jsonb := '[]'; v_under jsonb := '[]';
  -- 4. what the posts make of them
  v_kr_thread jsonb; v_kr_authors jsonb; v_part jsonb; v_author uuid;
  v_lo timestamptz; v_hi timestamptz; v_authors uuid[] := '{}'; v_post_times timestamptz[] := '{}'; v_post_chars uuid[] := '{}';
  v_above jsonb := '[]'; v_kept jsonb := '[]'; v_kept_any boolean := false;
  v_played_ids uuid[] := '{}'; v_played_chars uuid[] := '{}'; v_played_sets uuid[] := '{}'; v_wanted uuid[] := '{}';
  -- 5. the origin box
  v_o_act_json jsonb; v_o_kind text; v_o_char uuid; v_o_target uuid; v_o_payload jsonb; v_o_shown acts_public[] := '{}'; v_o_ends acts_public[] := '{}'; v_o_cast uuid[] := '{}'; v_o_post uuid[] := '{}';
  v_o_plays_json jsonb := '[]'; v_o_counts jsonb := '[]'; v_o_at jsonb; v_o_q jsonb;
  -- 6. polls
  v_pl_post uuid[] := '{}'; v_has_poll boolean := false; v_pl_poll uuid[] := '{}'; v_pl_post_of uuid[] := '{}'; v_pl_ends timestamptz[] := '{}'; v_pl_secret boolean[] := '{}'; v_pl_cur uuid[] := '{}'; v_pl_close uuid[] := '{}'; v_pl_voter uuid[] := '{}'; v_pc jsonb := '[]'; v_p_read acts_public[] := '{}';
  v_polls jsonb := '[]'; v_polls_o jsonb := '[]'; v_more jsonb := '[]'; v_more_o jsonb := '[]'; v_voters jsonb := '[]'; v_voters_o jsonb := '[]'; v_pl_cast uuid[] := '{}'; v_pl_cast_o uuid[] := '{}';
  v_mine jsonb := '[]'; v_mine_o jsonb := '[]';
  -- 7. visits
  v_has_visit boolean := false; v_ans_visit uuid[] := '{}'; v_ans_post uuid[] := '{}'; v_ans_at timestamptz[] := '{}'; v_vis_posts uuid[] := '{}'; v_visits jsonb := '[]'; v_vis_chars uuid[] := '{}';
  v_v_ids uuid[] := '{}'; v_v_joins uuid[] := '{}'; v_v_ends uuid[] := '{}'; v_v_read acts_public[] := '{}'; v_v_infr acts_public[] := '{}'; v_v_infr_ids uuid[] := '{}'; v_v_rl uuid[] := '{}'; v_v_rl_read acts_public[] := '{}';
  -- 8. heads and the rest
  v_who uuid[] := '{}'; v_entr jsonb := '{}'; v_head_ids uuid[] := '{}'; v_heads jsonb[] := '{}'; v_people jsonb := '[]'; v_voter_cast jsonb := '[]'; v_o_cast_json jsonb := '[]';
  v_ids uuid[] := '{}'; v_tallies jsonb := '[]'; v_my_reactions jsonb := '[]'; v_faces jsonb := '[]'; v_veiled jsonb := '[]'; v_states jsonb := '[]'; v_releases jsonb := '[]'; v_spent jsonb := '[]'; v_surfaces jsonb := '{}';
  v_counts jsonb := '[]'; v_spun jsonb := '[]'; v_reading bigint; v_board_json jsonb; v_rw_plays uuid[] := '{}'; v_rw_at timestamptz[] := '{}'; v_rewinds jsonb := '[]';
  v_result jsonb; v_moves jsonb := '[]'; v_move_ids uuid[] := '{}';
begin
  -- 0. A page holds 1 to 100 posts.
  v_n := coalesce(per_page, (select ((x.settings ->> 'postsPerPage'))::integer from screen_settings x limit 1));
  if v_n is null or v_n < 1 or v_n > 100 then
    perform screen_refusal('a page holds 1 to 100 posts'::text);
  end if;

  -- 1. The range.
  select s.id, s.board, s.origin_act_id, s.first_act, s.origin_place, to_jsonb(s.*) - 'last_page'::text,
         least(s.last_page, greatest(1, coalesce(case when in_seq is not null then (greatest((1)::numeric, ceil(((in_seq)::numeric / (v_n)::numeric))))::integer else null::integer end, in_page, 1)))
    into v_thread, v_board, v_origin_act, v_first_act, v_origin_place, v_summary, v_page
    from (select o.id, o.board, o.title, o.origin_act_id, o.created_at, o.last_at, o.last_seq, o.replies, o.first_act, o.first_character, o.last_act, o.last_character, o.replies_this_week, o.origin_thread, o.origin_place,
                 (greatest((1)::numeric, ceil(((o.last_seq)::numeric / (v_n)::numeric))))::integer as last_page
            from thread_open o where o.id = in_thread) s;
  if not found then
    return null;
  end if;
  v_first_seq := ((v_page - 1) * v_n) + 1;
  v_end_seq := v_page * v_n;

  -- 2. The page's Acts (READ A of acts_public): the thread's seq range, minus edits and cards, and what is drawn under a post.
  select coalesce(array_agg(a), '{}') into v_range
    from acts_public a
   where a.thread = in_thread and a.seq >= v_first_seq and a.seq <= v_end_seq and a.kind <> all (array['edit'::text, 'card'::text]);
  -- A reply drawn under a post (by a card in force) is shown under it, not on the page: its Act is the page's `cut`, and the parent's seq (the parent need not be on this page) is read from acts, which is the view's own column.
  select coalesce(array_agg(d.id), '{}'),
         coalesce(jsonb_agg(jsonb_build_object('seq', d.seq, 'parent_seq', (select pa.seq from acts pa where pa.id = d.parent)) order by d.seq) filter (where d.kind = 'post'::text), '[]'::jsonb)
    into v_drawn_ids, v_cut
    from (select r.id, r.seq, r.kind, u.parent
            from unnest(v_range) r
            cross join lateral (select x.play, x.parent from post_under x where x.reply = r.id) u
           where not card_ended(u.play)) d;
  select coalesce(array_agg(r), '{}') into v_page_acts from unnest(v_range) r where r.id <> all (v_drawn_ids);
  select coalesce(array_agg(r.id), '{}') into v_post_ids from unnest(v_page_acts) r where post_kind(r.kind);
  -- The replies nested under the page's posts: ids from post_under (acts_public answers every Act exactly once, so each is read in B below).
  if cardinality(v_post_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', u.play, 'parent', u.parent, 'reply', u.reply)), '[]'::jsonb), coalesce(array_agg(u.reply), '{}')
      into v_nested, v_nested_ids
      from post_under u
     where u.parent = any (v_post_ids) and not card_ended(u.play);
  end if;
  select coalesce(array_agg(distinct u), '{}') into v_posts from unnest(v_post_ids || v_nested_ids) u;

  -- 3. The plays on the posts, their riders, the board cards written on this page, what ends them, the nested replies, and the origin box's own act, plays and ends: their ids, then one read of acts_public (READ B).
  if cardinality(v_posts) > 0 then
    select coalesce(array_agg(x.play), '{}') into v_on_plays from post_play_ids(v_posts) x;
  end if;
  if cardinality(v_on_plays) > 0 then
    select coalesce(array_agg(r.r), '{}') into v_riders from play_rider_ids(v_on_plays) r(r);
  end if;
  -- The board cards written in this thread, which sit on no post (target_act_id is null): from this page's first Act up to the next page's first (page 1 from the start, the last page to the end), at most 100.
  select coalesce(array_agg(b.b), '{}') into v_board_cards from board_card_ids(in_thread, v_page, v_first_seq, v_end_seq) b(b);
  if cardinality(v_on_plays) > 0 then
    select coalesce(array_agg(e.id), '{}') into v_end_ids
      from acts e
     where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id = any (v_on_plays || v_riders);
  end if;
  v_o_on := v_origin_act is not null and exists (select 1 from unnest(v_page_acts) a where a.id = v_first_act);
  if v_o_on then
    select coalesce(array_agg(x.play), '{}') into v_o_plays from post_play_ids(array[v_origin_act]) x;
    if cardinality(v_o_plays) > 0 then
      select coalesce(array_agg(r.r), '{}') into v_o_riders from play_rider_ids(v_o_plays) r(r);
      select coalesce(array_agg(e.id), '{}') into v_o_end_ids
        from acts e
       where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id = any (v_o_plays || v_o_riders);
    end if;
  end if;
  v_ids_b := v_on_plays || v_riders || v_board_cards || v_end_ids || v_nested_ids || v_o_plays || v_o_riders || v_o_end_ids;
  if v_o_on then
    v_ids_b := v_ids_b || v_origin_act;
  end if;
  if cardinality(v_ids_b) > 0 then
    select coalesce(array_agg(a), '{}') into v_read from acts_public a where a.id = any (v_ids_b);
  end if;
  -- The plays on the page (and its board cards) are the Acts of those four kinds among the ids; the ends of a play on a post are the card_end and open_gift Acts that target one.
  if cardinality(v_read) > 0 then
    select coalesce(array_agg(a), '{}') into v_on_posts
      from unnest(v_read) a
     where a.kind = any (array['card'::text, 'set'::text, 'spring'::text, 'take_back'::text]) and a.id = any (v_on_plays || v_riders || v_board_cards);
    select coalesce(array_agg(e), '{}') into v_ends
      from unnest(v_read) e
     where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id in (select o.id from unnest(v_on_posts) o where o.target_act_id is not null);
  end if;

  -- 4. What the page's posts make of them. The posts are the page's and the nested ones: their authors and their dates.
  select min(p.created_at), max(p.created_at), coalesce(array_agg(distinct p."character") filter (where p."character" is not null), '{}'), coalesce(array_agg(p.created_at), '{}'), coalesce(array_agg(p."character"), '{}')
    into v_lo, v_hi, v_authors, v_post_times, v_post_chars
    from (select a."character", a.created_at from unnest(v_page_acts) a where post_kind(a.kind)
          union all
          select a."character", a.created_at from unnest(v_read) a where a.id = any (v_nested_ids)) p;
  select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act) order by ((x.act ->> 'created_at'::text))::timestamp with time zone, x.play), '[]'::jsonb)
    into v_above
    from effects_above(v_authors, v_thread, v_board) x(play, reach, target, ends_at, act);
  -- The plays kept past their end (a card that keeps): the plays of this thread and of the page's authors whose lives overlap the page's span of dates and are over. Each is one probe of its GiST window index, by the
  -- thread and by each author in turn (joined in one statement to the array of authors, a generic plan, which knows no length of the array, prefers a hash join that reads the window's plays of every character, and its
  -- reads grow with the instance's history: 0303, 0294), and the statement that reads their Acts runs only when a probe found one.
  v_kr_thread := '[]'::jsonb; v_kr_authors := '[]'::jsonb;
  if v_lo is not null then
    select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', coalesce(x."character", x.thread, x.board), 'ends_at', x.ends_at)), '[]'::jsonb) into v_kr_thread
      from play_reach x
     where x.thread = v_thread and tstzrange(x.started_at, x.ends_at) && tstzrange(v_lo, v_hi, '[]'::text) and x.ends_at <= now();
    foreach v_author in array v_authors loop
      select coalesce(jsonb_agg(jsonb_build_object('play', r.play, 'reach', r.reach, 'target', r."character", 'ends_at', r.ends_at)), '[]'::jsonb) into v_part
        from play_reach r
       where r."character" = v_author and tstzrange(r.started_at, r.ends_at) && tstzrange(v_lo, v_hi, '[]'::text) and r.ends_at <= now();
      v_kr_authors := v_kr_authors || v_part;
    end loop;
    v_kept_any := jsonb_array_length(v_kr_thread) + jsonb_array_length(v_kr_authors) > 0;
  end if;
  if v_kept_any then
    with kr as materialized (
      select k.play, k.reach, k.target, k.ends_at from jsonb_to_recordset(v_kr_thread || v_kr_authors) k(play uuid, reach text, target uuid, ends_at timestamptz)
    ), kw as materialized (
      select r.play, r.reach, r.target, r.ends_at, a.created_at as started, to_jsonb(a.*) as act, (a.payload ->> 'card'::text) as card
        from kr r
        join acts_public a on a.id = r.play
       where a.created_at <= v_hi
         and exists (select 1 from unnest(v_post_times, v_post_chars) p(t, c) where a.created_at <= p.t and p.t < r.ends_at and (r.reach <> 'character'::text or p.c = r.target))
    ), k as materialized (
      select w.play, w.reach, w.target, w.ends_at, w.act
        from kw w
        join card_kinds ck on ck.key = w.card and ck.keeps
       where not card_ended(w.play)
       order by w.started, w.play
       limit 100
    )
    select coalesce(jsonb_agg(jsonb_build_object('play', x.play, 'reach', x.reach, 'target', x.target, 'ends_at', x.ends_at, 'act', x.act) order by ((x.act ->> 'created_at'::text))::timestamp with time zone, x.play), '[]'::jsonb)
      into v_kept
      from k x;
  end if;
  -- `played`: the plays on the posts, those above them and those kept; their ids, authors, the sets among them, and the ones whose card the caller wants effects for.
  if cardinality(v_on_posts) > 0 or jsonb_array_length(v_above) > 0 or jsonb_array_length(v_kept) > 0 then
    select coalesce(array_agg(p.id), '{}'), coalesce(array_agg(p."character"), '{}'), coalesce(array_agg(p.id) filter (where p.kind = 'set'::text), '{}'),
           coalesce(array_agg(p.id) filter (where p.card = any (coalesce(effect_cards, '{}'::text[]))), '{}')
      into v_played_ids, v_played_chars, v_played_sets, v_wanted
      from (select o.id, o.kind, o."character", (o.payload ->> 'card'::text) as card from unnest(v_on_posts) o
            union
            select ((x.act ->> 'id'::text))::uuid, (x.act ->> 'kind'::text), ((x.act ->> 'character'::text))::uuid, ((x.act -> 'payload'::text) ->> 'card'::text) from jsonb_array_elements(v_above) j(w), lateral (select j.w -> 'act') x(act)
            union
            select ((x.act ->> 'id'::text))::uuid, (x.act ->> 'kind'::text), ((x.act ->> 'character'::text))::uuid, ((x.act -> 'payload'::text) ->> 'card'::text) from jsonb_array_elements(v_kept) j(w), lateral (select j.w -> 'act') x(act)) p;
  end if;
  select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at, o.id) filter (where o.target_act_id is null), '[]'::jsonb)
    into v_board_cards_json
    from unnest(v_on_posts) o;
  select coalesce(jsonb_agg(x.j order by x.created_at, x.id), '[]'::jsonb)
    into v_plays_json
    from (select to_jsonb(o) as j, o.created_at, o.id from unnest(v_on_posts) o where o.target_act_id is not null
          union all
          select to_jsonb(e), e.created_at, e.id from unnest(v_ends) e) x;
  select coalesce(jsonb_agg((case when post_kind(a.kind) then to_jsonb(a) || jsonb_build_object('version', post_current_version(a.id)) else to_jsonb(a) end) order by a.seq), '[]'::jsonb)
    into v_acts_json
    from unnest(v_page_acts) a;
  if cardinality(v_nested_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('parent', n.parent, 'play', n.play, 'act', to_jsonb(a)) order by a.seq, a.id), '[]'::jsonb)
      into v_under
      from jsonb_to_recordset(v_nested) n(play uuid, parent uuid, reply uuid)
      join unnest(v_read) a on a.id = n.reply;
  end if;

  -- 5. The origin box.
  if v_o_on then
    select to_jsonb(a), a.kind, a."character", a.target_act_id, a.payload into v_o_act_json, v_o_kind, v_o_char, v_o_target, v_o_payload from unnest(v_read) a where a.id = v_origin_act;
    if cardinality(v_o_plays) > 0 then
      select coalesce(array_agg(a), '{}') into v_o_shown
        from unnest(v_read) a
       where a.kind = any (array['card'::text, 'set'::text, 'spring'::text, 'take_back'::text]) and a.id = any (v_o_plays || v_o_riders);
      select coalesce(array_agg(e), '{}') into v_o_ends
        from unnest(v_read) e
       where e.kind = any (array['card_end'::text, 'open_gift'::text]) and e.target_act_id in (select s.id from unnest(v_o_shown) s);
    end if;
    select coalesce(array_agg(distinct w.c) filter (where w.c is not null), '{}')
      into v_o_cast
      from (select v_o_char as c
            union select s."character" from unnest(v_o_shown) s
            union select case when v_o_kind = any (array['card'::text, 'set'::text, 'spring'::text]) and (v_o_payload ->> 'reach'::text) = 'character'::text then ((v_o_payload ->> 'character'::text))::uuid else null::uuid end) w;
    select coalesce(jsonb_agg(x.j order by x.grp, x.created_at, x.id), '[]'::jsonb)
      into v_o_plays_json
      from (select to_jsonb(s) as j, 0 as grp, s.created_at, s.id from unnest(v_o_shown) s
            union all
            select to_jsonb(e), 1, e.created_at, e.id from unnest(v_o_ends) e) x;
    select coalesce(jsonb_agg(jsonb_build_object('post', k.post, 'card', k.card, 'all', k.plays, 'took', k.took) order by k.post, k.card nulls first), '[]'::jsonb)
      into v_o_counts
      from post_kind_counts(array[v_origin_act]) k;
    -- The post the box's act is about: a post itself, a poll's post, or a ballot's poll's post.
    if v_o_kind is not null then
      if post_kind(v_o_kind) then v_o_post := array[v_origin_act];
      elsif v_o_kind = 'poll' and v_o_target is not null then v_o_post := array[v_o_target];
      elsif v_o_kind = 'ballot' then
        select coalesce(array_agg(q.target_act_id), '{}') into v_o_post from acts q where q.id = v_o_target and q.target_act_id is not null;
      end if;
    end if;
    v_o_q := case
               when (v_origin_place ->> 'kind'::text) = 'play'::text then coalesce(nullif((v_origin_place -> 'at'::text), 'null'::jsonb),
                 case when (v_origin_place #>> '{on,kind}'::text[]) = 'post'::text then (v_origin_place -> 'on'::text) else nullif((v_origin_place -> 'from'::text), 'null'::jsonb) end)
               when (v_origin_place ->> 'kind'::text) = any (array['poll'::text, 'ballot'::text]) then (v_origin_place -> 'on'::text)
               else null::jsonb end;
    if jsonb_typeof(v_o_q) = 'object'::text then
      v_o_at := jsonb_build_object('thread', (v_o_q ->> 'thread'::text), 'seq', ((v_o_q ->> 'seq'::text))::integer);
    end if;
  end if;

  -- 6. Polls: only when a poll Act targets a post of the page (or the origin box's post).
  select coalesce(array_agg(distinct u), '{}') into v_pl_post from unnest(v_posts || v_o_post) u;
  if cardinality(v_pl_post) > 0 then
    select exists (select 1 from acts a where a.kind = 'poll'::text and a.target_act_id = any (v_pl_post)) into v_has_poll;
  end if;
  if v_has_poll then
    -- The ids first, from the tables and definers that answer them: the newest poll of each post, the first close of each poll, and the voters each poll lists (poll_voter_acts answers none for a secret poll). acts_public is then
    -- read once, by all of them (READ P), and every piece below is taken from that variable.
    select coalesce(array_agg(l.id), '{}') into v_pl_cur from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'poll'::text and a.target_act_id = any (v_pl_post) order by a.target_act_id, a.created_at desc, a.id desc) l;
    select coalesce(array_agg(l.id), '{}') into v_pl_close from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'poll_close'::text and a.target_act_id = any (v_pl_cur) order by a.target_act_id, a.created_at, a.id) l;
    select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) into v_pc from poll_counts n where n.poll = any (v_pl_cur);
    select coalesce(array_agg(vv.act), '{}') into v_pl_voter from jsonb_to_recordset(v_pc) n(poll uuid, ends_at timestamptz) cross join lateral poll_voter_acts(n.poll, n.ends_at, 50) vv(act);
    select coalesce(array_agg(a), '{}') into v_p_read from acts_public a where a.id = any (v_pl_cur || v_pl_close || v_pl_voter);
    with cur as materialized (
      select x.id as post, l.id as poll, l.created_at, ((l.payload ->> 'secret'::text))::boolean as secret, to_jsonb(l.*) as act
        from unnest(v_pl_post) x(id)
        cross join lateral (select a.* from unnest(v_p_read) a where a.kind = 'poll'::text and a.target_act_id = x.id order by a.created_at desc, a.id desc limit 1) l
       where not (l.payload ? 'removed'::text)
    ), pl as materialized (
      select c.post, c.poll, c.created_at, c.secret, c.act, k.counts, k.voters, k.ends_at, k.closed, cl.j as close,
             exists (select 1 from acts b where b.kind = 'ballot'::text and b.target_act_id = c.poll) as balloted
        from cur c
        cross join lateral (select n.counts, n.voters, n.ends_at, n.closed from jsonb_to_recordset(v_pc) n(poll uuid, counts jsonb, voters integer, ends_at timestamptz, closed boolean) where n.poll = c.poll) k
        left join lateral (select to_jsonb(e.*) as j from unnest(v_p_read) e where e.kind = 'poll_close'::text and e.target_act_id = c.poll order by e.created_at, e.id limit 1) cl on true
    )
    select coalesce(array_agg(p.poll order by p.created_at, p.poll), '{}'), coalesce(array_agg(p.post order by p.created_at, p.poll), '{}'),
           coalesce(array_agg(p.ends_at order by p.created_at, p.poll), '{}'), coalesce(array_agg(p.secret order by p.created_at, p.poll), '{}'),
           coalesce(jsonb_agg(jsonb_build_object('post', p.post, 'act', p.act, 'counts', p.counts, 'voters', p.voters, 'ends_at', p.ends_at, 'closed', p.closed, 'close', p.close, 'balloted', p.balloted) order by p.created_at, p.poll), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('post', p.post, 'act', p.act, 'counts', p.counts, 'voters', p.voters, 'ends_at', p.ends_at, 'closed', p.closed, 'close', p.close, 'balloted', p.balloted) order by p.created_at, p.poll) filter (where p.post = any (v_o_post)), '[]'::jsonb),
           coalesce(jsonb_agg(p.poll order by p.created_at, p.poll) filter (where not p.secret and p.voters > 50), '[]'::jsonb),
           coalesce(jsonb_agg(p.poll order by p.created_at, p.poll) filter (where not p.secret and p.voters > 50 and p.post = any (v_o_post)), '[]'::jsonb)
      into v_pl_poll, v_pl_post_of, v_pl_ends, v_pl_secret, v_polls, v_polls_o, v_more, v_more_o
      from pl p;
    if exists (select 1 from unnest(v_pl_secret) s(x) where not s.x) then
      select coalesce(jsonb_agg(jsonb_build_object('poll', v.poll, 'act', v.act, 'character', v."character", 'picks', v.picks, 'at', v.created_at) order by v.poll, v.created_at desc, v.act desc), '[]'::jsonb),
             coalesce(jsonb_agg(jsonb_build_object('poll', v.poll, 'act', v.act, 'character', v."character", 'picks', v.picks, 'at', v.created_at) order by v.poll, v.created_at desc, v.act desc) filter (where v.post = any (v_o_post)), '[]'::jsonb),
             coalesce(array_agg(distinct v."character") filter (where v."character" is not null), '{}'),
             coalesce(array_agg(distinct v."character") filter (where v."character" is not null and v.post = any (v_o_post)), '{}')
        into v_voters, v_voters_o, v_pl_cast, v_pl_cast_o
        from (select p.post, p.poll, b.id as act, b."character", (b.payload -> 'picks'::text) as picks, b.created_at
                from unnest(v_pl_poll, v_pl_post_of, v_pl_secret) p(poll, post, secret)
                join unnest(v_p_read) b on b.kind = 'ballot'::text and b.target_act_id = p.poll and b.id = any (v_pl_voter)
               where not p.secret) v;
    end if;
    -- The caller's own latest ballot of each poll, whoever the caller is (before the poll ends; after it, the last one cast before).
    select coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'poll', m.poll, 'character', m."character", 'picks', m.picks, 'at', m.created_at) order by m.created_at, m.act), '[]'::jsonb),
           coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'poll', m.poll, 'character', m."character", 'picks', m.picks, 'at', m.created_at) order by m.created_at, m.act) filter (where m.post = any (v_o_post)), '[]'::jsonb)
      into v_mine, v_mine_o
      from (select m1.act, m1.poll, p.post, m1."character", m1.picks, m1.created_at
              from my_latest_ballots m1
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = m1.poll
             where m1.created_at < p.ends_at
            union all
            select b.act, l.poll, p.post, l."character", b.picks, b.created_at
              from my_latest_ballots l
              join unnest(v_pl_poll, v_pl_post_of, v_pl_ends) p(poll, post, ends_at) on p.poll = l.poll
              cross join lateral (select m2.act, m2.picks, m2.created_at from my_ballots m2
                                   where m2.poll = l.poll and m2."character" = l."character" and m2.created_at < p.ends_at order by m2.created_at desc, m2.act desc limit 1) b
             where l.created_at >= p.ends_at) m;
  end if;

  -- 7. Visits: only where a visit Act exists, and then only where one targets a post of the page or is answered by one.
  select exists (select 1 from acts a where a.kind = 'visit'::text) into v_has_visit;
  if v_has_visit then
    select coalesce(array_agg(o.visit_act), '{}'), coalesce(array_agg(o.post_act), '{}'), coalesce(array_agg(o.at), '{}')
      into v_ans_visit, v_ans_post, v_ans_at
      from outcome_page_rows(v_posts) o;
    select coalesce(array_agg(a.id), '{}') into v_vis_posts from unnest(v_page_acts) a where a.kind = any (array['post'::text, 'spin'::text]);
    v_vis_posts := v_vis_posts || v_nested_ids;
    if cardinality(v_ans_visit) = 0 then
      select exists (select 1 from acts v where v.kind = 'visit'::text and v.target_act_id = any (v_vis_posts)) into v_has_visit;
    end if;
  end if;
  if v_has_visit then
    -- The ids first: the newest visit on each post and the visits that answer a post, their joins, and the first end of each. acts_public is then read once, by all of them (READ V1).
    select coalesce(array_agg(distinct x), '{}') into v_v_ids
      from (select l.id as x from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'visit'::text and a.target_act_id = any (v_vis_posts) order by a.target_act_id, a.created_at desc, a.id desc) l
            union select u from unnest(v_ans_visit) u) w;
    select coalesce(array_agg(a.id), '{}') into v_v_joins from acts a where a.kind = 'visit_join'::text and a.target_act_id = any (v_v_ids);
    select coalesce(array_agg(l.id), '{}') into v_v_ends from (select distinct on (a.target_act_id) a.id from acts a where a.kind = 'visit_end'::text and a.target_act_id = any (v_v_ids) order by a.target_act_id, a.created_at, a.id) l;
    select coalesce(array_agg(a), '{}') into v_v_read from acts_public a where a.id = any (v_v_ids || v_v_joins || v_v_ends);
    -- A visit's ruling is the verdict of the ruling on an appeal of an infraction that names it, and an infraction names its visit only in its payload, which acts does not give: the infractions are read from acts_public
    -- (READ V2, only where an infraction names a visit of the page), and the rulings on their appeals by id (READ V3, only where one exists).
    select coalesce(array_agg(x.id), '{}') into v_v_infr_ids from visit_infractions(v_v_ids) x(id);
    if cardinality(v_v_infr_ids) > 0 then
      select coalesce(array_agg(i), '{}') into v_v_infr from acts_public i where i.id = any (v_v_infr_ids);
    end if;
    if cardinality(v_v_infr) > 0 then
      select coalesce(array_agg(r.id), '{}') into v_v_rl
        from acts r join acts ap on ap.kind = 'appeal'::text and ap.id = r.target_act_id join unnest(v_v_infr) i on i.id = ap.target_act_id
       where r.kind = 'appeal_ruling'::text;
      if cardinality(v_v_rl) > 0 then
        select coalesce(array_agg(r), '{}') into v_v_rl_read from acts_public r where r.id = any (v_v_rl);
      end if;
    end if;
    with vis as materialized (
      select v.id, v.target_act_id as post, v."character", v.created_at, v.payload from unnest(v_v_read) v where v.kind = 'visit'::text and v.id = any (v_v_ids)
    )
    select coalesce(jsonb_agg(jsonb_build_object('visit', v.id, 'post', v.post, 'mod', v."character", 'at', v.created_at, 'ends_at', (v.payload -> 'ends_at'::text), 'line', (v.payload -> 'line'::text),
             'charges', ((v.payload -> 'charges'::text) || coalesce((select jsonb_agg((j.payload -> 'charge'::text) order by j.created_at, j.id) from unnest(v_v_read) j where j.kind = 'visit_join'::text and j.target_act_id = v.id), '[]'::jsonb)),
             'challenge', (jsonb_strip_nulls(jsonb_build_object('kind', (v.payload #>> '{challenge,kind}'::text[]), 'question_index', (v.payload #> '{challenge,question_index}'::text[]), 'price', (v.payload #> '{challenge,price}'::text[]))) || coalesce(visit_quiz(v.id), '{}'::jsonb)),
             'end', (select jsonb_build_object('act', e.id, 'at', e.created_at, 'outcome', (e.payload ->> 'outcome'::text), 'by_act', (e.payload -> 'by_act'::text), 'line', (e.payload -> 'line'::text)) from unnest(v_v_read) e where e.kind = 'visit_end'::text and e.target_act_id = v.id order by e.created_at, e.id limit 1),
             'ruling', (select (r.payload ->> 'verdict'::text)
                          from unnest(v_v_infr) i
                          join acts ap on ap.kind = 'appeal'::text and ap.target_act_id = i.id
                          join unnest(v_v_rl_read) r on r.kind = 'appeal_ruling'::text and r.target_act_id = ap.id
                         where (i.payload ->> 'visit_act'::text) = (v.id)::text
                         limit 1),
             'answers', coalesce((select jsonb_agg(x.post_act order by x.t, x.post_act) from unnest(v_ans_visit, v_ans_post, v_ans_at) x(visit_act, post_act, t) where x.visit_act = v.id), '[]'::jsonb))
             order by v.created_at, v.id), '[]'::jsonb),
           coalesce(array_agg(v."character") filter (where v."character" is not null), '{}')
      into v_visits, v_vis_chars
      from vis v;
  end if;

  -- 8. The heads of every character shown (characters_public, once), what follows from them, the tallies and the caller's own reactions, the threads spun from what is shown, and the rewinds.
  select coalesce(array_agg(w.c), '{}')
    into v_who
    from (select a."character" as c from unnest(v_page_acts) a
          union select a."character" from unnest(v_read) a where a.id = any (v_nested_ids)
          union select p from unnest(v_played_chars) p
          union select v from unnest(v_vis_chars) v) w
   where w.c is not null;
  if cardinality(v_pl_cast) > 0 or cardinality(v_who) > 0 or cardinality(v_o_cast) > 0 then
    select coalesce(array_agg(c.id order by c.id), '{}'), coalesce(array_agg(
             jsonb_build_object('character', jsonb_build_object('id', c.id, 'name', c.name, 'joined', c.joined, 'staff', c.staff, 'office', c.office, 'warn_points', c.warn_points, 'banned_until', c.banned_until, 'locked_until', locked_out_until(c.id, in_thread), 'group', c."group"),
                                'profile', (select (jsonb_build_object('character', p."character", 'title', p.title, 'signature', p.signature, 'avatar_square', p.avatar_square, 'avatar_portrait', p.avatar_portrait, 'square_frame', p.square_frame, 'portrait_frame', p.portrait_frame, 'pip_style', p.pip_style, 'pronouns', p.pronouns) || profile_cosmetics(p."character"))
                                              from character_profiles p where p."character" = c.id)) order by c.id), '{}')
      into v_head_ids, v_heads
      from (select distinct k.id from (select unnest(v_who) union select unnest(v_o_cast) union select unnest(v_pl_cast)) k(id)) k
      cross join lateral (select x.* from characters_public x where x.id = k.id offset 0) c;
  end if;
  if cardinality(v_who) > 0 then
    -- Who has entered, and where: one call of character_entrances for every character shown, kept by character (the debut band plan, Task 1).
    select coalesce(jsonb_object_agg(e."character", jsonb_build_object('entrance', e.entrance, 'entered', e.entered)), '{}'::jsonb) into v_entr from character_entrances(v_who) e;
    select coalesce(jsonb_agg((h.head || jsonb_build_object('posts', coalesce((select n.posts from character_post_counts n where n."character" = h.id), 0), 'standing', coalesce((select st.standing from current_standings st where st."character" = h.id), 0),
             'reveals', (select coalesce(jsonb_agg(jsonb_build_object('act', r.act, 'character', r."character", 'class', r.class, 'at', r.at, 'via', r.via, 'thread', r.thread) order by r.at, r.act), '[]'::jsonb) from class_reveals r where r."character" = h.id),
             'turns', (select coalesce(jsonb_agg(jsonb_build_object('act', u.act, 'character', u."character", 'at', u.at, 'was', u.was) order by u.at, u.act), '[]'::jsonb) from turns_announced u where u."character" = h.id),
             'entrance', v_entr -> (h.id::text) -> 'entrance', 'entered', coalesce((v_entr -> (h.id::text) -> 'entered')::boolean, false))) order by h.id), '[]'::jsonb)
      into v_people
      from unnest(v_head_ids, v_heads) h(id, head)
     where h.id = any (v_who);
  end if;
  if cardinality(v_pl_cast) > 0 then
    select coalesce(jsonb_agg(h.head order by h.id), '[]'::jsonb) into v_voter_cast from unnest(v_head_ids, v_heads) h(id, head) where h.id = any (v_pl_cast);
  end if;
  if v_o_on then
    select coalesce(jsonb_agg(h.head order by h.id), '[]'::jsonb) into v_o_cast_json
      from unnest(v_head_ids, v_heads) h(id, head)
     where h.id = any (v_o_cast || case when v_o_kind = any (array['poll'::text, 'ballot'::text]) then v_pl_cast_o else '{}'::uuid[] end);
  end if;
  if cardinality(v_posts) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('post', k.post, 'card', k.card, 'all', k.plays, 'took', k.took) order by k.post, k.card nulls first), '[]'::jsonb)
      into v_counts
      from post_kind_counts(v_posts) k;
  end if;
  -- Every Act the page shows: its own, the nested, the plays, the origin box's and the polls'.
  select coalesce(array_agg(i.id), '{}')
    into v_ids
    from (select a.id from unnest(v_page_acts) a
          union select u from unnest(v_nested_ids) u
          union select u from unnest(v_played_ids) u
          union select v_origin_act where v_o_on and v_o_act_json is not null
          union select s.id from unnest(v_o_shown) s
          union select u from unnest(v_pl_poll) u) i;
  if cardinality(v_ids) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('act', t.act, 'kind', t.kind, 'count', t.count) order by t.act, t.kind), '[]'::jsonb) into v_tallies from reaction_tallies t where t.act = any (v_ids);
    select coalesce(jsonb_agg(jsonb_build_object('act', m.act, 'kind', m.kind, 'character', m."character") order by m.act, m.kind, m."character"), '[]'::jsonb) into v_my_reactions from my_reactions m where m.act = any (v_ids);
    if exists (select 1 from threads t where t.origin_act_id = any (v_ids)) then
      select coalesce(jsonb_agg((to_jsonb(l.*) - 'n'::text) order by l.created_at, l.id), '[]'::jsonb)
        into v_spun
        from (select t.id, t.board, t.title, t.origin_act_id, t.created_at, t.last_at, t.last_seq, t.replies, t.first_act, t.first_character, t.last_act, t.last_character, t.replies_this_week, t.origin_thread, t.origin_place,
                     row_number() over (partition by t.origin_act_id order by t.created_at, t.id) as n
                from thread_list t
               where t.origin_act_id = any (v_ids)) l
       where l.n <= 200;
    end if;
  end if;
  if cardinality(v_played_sets) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', f.play, 'card', f.card) order by f.play), '[]'::jsonb) into v_faces from my_face_down f where f.play = any (v_played_sets);
  end if;
  if cardinality(v_posts) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('post', v.post, 'character', v."character", 'play', v.play, 'ends_at', v.ends_at) order by v.post), '[]'::jsonb) into v_veiled from my_veiled_posts v where v.post = any (v_posts);
  end if;
  if cardinality(v_wanted) > 0 or cardinality(v_o_shown) > 0 then
    v_wanted := v_wanted || coalesce((select array_agg(s.id) from unnest(v_o_shown) s where (s.payload ->> 'card'::text) = any (coalesce(effect_cards, '{}'::text[]))), '{}'::uuid[]);
  end if;
  if cardinality(v_wanted) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('play', e.play, 'state', e.state, 'saved_at', e.saved_at) order by e.play), '[]'::jsonb) into v_states from effect_state e where e.play = any (v_wanted);
    select coalesce(jsonb_agg(r.play order by r.play), '[]'::jsonb) into v_releases from effect_releases r where r.play = any (v_wanted);
  end if;
  if cardinality(v_on_posts) > 0 then
    select coalesce(jsonb_agg(o.id order by o.created_at, o.id), '[]'::jsonb)
      into v_spent
      from unnest(v_on_posts) o
      join card_kinds ck on ck.key = (o.payload ->> 'card'::text) and (ck.discipline ->> 'kind'::text) = 'fall'::text
     where o.kind = 'card'::text and fall_spent(o.id);
    select coalesce(jsonb_object_agg((sf.play)::text, jsonb_build_object('covered', sf.covered, 'live', to_jsonb(sf.live))), '{}'::jsonb)
      into v_surfaces
      from surfaces sf
     where sf.play = any (array(select o.id from unnest(v_on_posts) o where o.kind = 'card'::text));
  end if;
  -- The live rewind plays of the page's posts (and the replies drawn under them) and of the ORIGIN post: only where post_rewind_plays answers a play.
  if cardinality(v_posts) > 0 or v_o_on then
    select coalesce(array_agg(r.play), '{}'), coalesce(array_agg(r.played_at), '{}') into v_rw_plays, v_rw_at from post_rewind_plays(array(select distinct u from unnest(v_posts || case when v_o_on then array[v_origin_act] else '{}'::uuid[] end) u)) r;
  end if;
  if cardinality(v_rw_plays) > 0 then
    select coalesce(jsonb_agg(w.view order by w.played_at desc, w.play desc), '[]'::jsonb)
      into v_rewinds
      from (select r.play, r.played_at, rewind_view_of(r.play, false) as view
              from unnest(v_rw_plays, v_rw_at) r(play, played_at)) w
     where w.view is not null;
  end if;
  select r.furthest_seq into v_reading from reading r where r.thread = in_thread limit 1;
  select jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'description', b.description, 'is_system', b.is_system, 'move_act', b.move_act) into v_board_json from boards_now b where b.id = v_board;

  -- 8b. The moves the page's bands draw: its own moves, and the move each of its ends and keeps is of (an end or a keep may sit on a page of its own, away from its move). moves_now answers the same for every caller.
  select coalesce(array_agg(distinct x.id), '{}') into v_move_ids
    from (select a.id from unnest(v_page_acts) a where a.kind = 'move'
          union select a.target_act_id from unnest(v_page_acts) a where a.kind in ('move_end', 'move_keep') and a.target_act_id is not null) x;
  if cardinality(v_move_ids) > 0 then v_moves := moves_now(v_move_ids); end if;

  -- 9. The assembly.
  v_result := jsonb_build_object('summary', v_summary, 'page', v_page, 'boardCards', v_board_cards_json, 'acts', v_acts_json, 'people', v_people, 'plays', v_plays_json, 'counts', v_counts, 'above', v_above, 'kept', v_kept,
    'under', v_under, 'cut', v_cut, 'visits', v_visits, 'faces', v_faces, 'veiled', v_veiled, 'states', v_states, 'releases', v_releases, 'spent', v_spent, 'surfaces', v_surfaces, 'tallies', v_tallies, 'mine', v_my_reactions,
    'polls', v_polls, 'voters', v_voters, 'votersMore', v_more, 'voterCast', v_voter_cast, 'myBallots', v_mine, 'spun', v_spun, 'reading', v_reading, 'board', v_board_json,
    'following', following_thread(in_thread), 'presence', presence_box('thread'::text, in_thread), 'unread', my_alerts_unread(), 'rewinds', v_rewinds, 'moves', v_moves);
  if v_o_on then
    v_result := v_result || jsonb_build_object('origin', jsonb_build_object('act', v_o_act_json, 'plays', v_o_plays_json, 'counts', v_o_counts, 'moment', origin_moment(in_thread), 'at', v_o_at, 'cast', v_o_cast_json)
      || case when v_o_kind = any (array['poll'::text, 'ballot'::text])
              then jsonb_build_object('polls', v_polls_o, 'voters', v_voters_o, 'votersMore', v_more_o, 'myBallots', v_mine_o)
              else '{}'::jsonb end);
  end if;
  return v_result;
end
$function$;
