-- landed: one row for each thing that landed on, or came of, a character, kept from one definition (docs/plans/2026-12-27-log-page-reads-plan.md, Task 1; design docs/plans/2026-12-27-log-page-reads-design.md, section 4).
-- The pattern is play_post's (0408): one function defines a row, triggers call one refresh, and the first fill and the drift check use the same function. No Act is touched ("Append-only"): a row says where a line of the log is, and the line's words
-- are read from the Acts. A later migration moves the log's views onto it; until then nothing a player reaches reads it.
--
--   1. landed               the table: (what, ref, character), when the log shows it (`at`), the moment that decides whose line it is (`held_at`), and, for the kinds that leave out a player's own doing, who did it and when (`by`, `by_at`).
--   2. landed_rows          the one definition: the rows of one name (what, ref), one branch a kind, so a call plans only its own and every branch is index probes. Taken from the views' own text (my_posts_played_on, my_effects_saved,
--                           my_posts_written_on, my_cards_ended, my_caught, my_face_down, my_duels, my_scored_as, my_poll_closes, my_threads_moved and cosmetic_log_rows), without the part that asks who the caller is.
--   3. landed_refs          every name that could have a row.
--   4. refresh_landed       makes the rows of one name what landed_rows says (refresh_landed_belt does it for the belt names one write can change).
--   5. landed_drift         every row that differs from the definition; granted to service_role alone, so an admin can ask a deployed instance.
--   6. the triggers         each names the rows its insert could complete, since several rows are written after the Act they belong to. They hold no rule.
--   7. the first fill, the catch-up, and the indexes of the log's other sources.
--
-- The failure policy: a trigger never stops a player's act for a reason the player cannot see. Each trigger function's body is one block that catches every error, writes `what`, `ref` and the SQLSTATE (never the character) to the server's
-- log (`raise log` never goes to a client), and lets the act land. The row is missing until it is mended; landed_drift() names it, and `select refresh_landed(what, ref) from landed_drift()` mends it. A timeout or a cancel
-- (query_canceled) is not caught by `others` and cancels the act as it does today.
--
-- No foreign keys: every row is derived, landed_drift() holds it to the Acts, and a key check is one more way to fail a player's act.
--
-- Ways out: nothing here is a state a player is in; the rows follow the Acts. Masks: nothing is granted. `character` and `by` are public ids of public Acts, but who held them is not read here.
-- Cost at a busy instance's scale: a write of one of these kinds refreshes at most a few names, each a handful of index probes; a post, a reaction or a ballot runs no trigger of this file (a WHEN clause). A belt's award or
-- reversal refreshes the awards of that belt at or after it, normally itself.
--
-- The migration on a live, slow server, in one transaction: the table and functions; the first fill (reads only, so players write on; it takes the cold reads); then `share row exclusive` on the trigger tables, acts first, so
-- reads go on and writes wait; the triggers; a catch-up of what was written during the fill (READ COMMITTED: each statement sees every commit up to the lock); and last the indexes. acts_fall_for, which one of them replaces, is
-- dropped by 0686, in a file of its own.
--
-- The lock order. Almost every writer writes acts before any other table locked here, so this waits at acts holding nothing such a writer wants. Two do not: apply_settlement (scored_as, then duel_results, and only then any
-- Act) and seed_instance (card_ledger and trophy_kinds, then an Act where it benches the seated Boss), and either would deadlock with the table locks in any order that serves the rest. Each takes an advisory lock before it
-- writes, so this takes both of those first: one in flight is waited for while this holds nothing it wants, and one that starts later waits for the commit.

begin;
set local statement_timeout = 0;

-- ---- 1. landed ----

create table public.landed (
  what text not null check (what in ('play', 'save', 'write', 'endCast', 'endMine', 'setEnd', 'caught', 'duel', 'scoredAs', 'close', 'moved', 'reversed', 'lost', 'beltBack')),
  ref text not null,
  "character" uuid not null,
  at timestamptz not null,
  held_at timestamptz not null,
  by uuid,
  by_at timestamptz,
  primary key (what, ref, "character")
);
alter table public.landed enable row level security;
revoke all on table public.landed from public, anon, authenticated, service_role;
create index landed_line on public.landed ("character", what, at desc);

-- ---- 2. landed_rows ----

-- `ref` is the play's Act, the end's Act, the set's Act, the card_texts row's id, the settlement's id, the move's Act or the award's id, by kind. A ref that is no such thing answers no row (or fails a cast, which only a hand edit makes).
create function public.landed_rows(what text, ref text) returns setof public.landed
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off
as $$
begin
  if landed_rows.what = 'play' then
    -- A card a character played on a post, a character or a thread: the post's author, the character, or the thread's starter. A board has no `play`.
    return query
    select 'play'::text, landed_rows.ref, t.who, k.created_at, k.created_at, k."character", k.created_at
    from acts k
    left join play_reach pr on pr.play = k.id
    cross join lateral (select case coalesce(pr.reach, 'post')
        when 'post' then (select p."character" from acts p where p.id = k.target_act_id)
        when 'character' then pr."character"
        when 'thread' then (select o."character" from acts o where o.thread = pr.thread and o.seq = 1)
      end as who) t
    where k.id = landed_rows.ref::uuid and k.kind = 'card' and k."character" is not null and t.who is not null
      and (pr.play is not null or coalesce(k.payload ->> 'reach', 'post') = 'post');
  elsif landed_rows.what = 'save' then
    return query
    select 'save'::text, landed_rows.ref, p."character", e.saved_at, e.saved_at, k."character", k.created_at
    from effect_state e
    join acts k on k.id = e.play
    join acts p on p.id = k.target_act_id
    where e.play = landed_rows.ref::uuid and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post' and post_kind(p.kind) and p."character" is not null and k."character" is not null;
  elsif landed_rows.what = 'write' then
    return query
    select 'write'::text, landed_rows.ref, p."character", x.created_at, x.created_at, null::uuid, null::timestamptz
    from card_texts x
    join acts k on k.id = x.play
    join acts p on p.id = k.target_act_id
    where x.id = landed_rows.ref::bigint and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post' and post_kind(p.kind) and p."character" is not null;
  elsif landed_rows.what = 'endCast' then
    -- An admin's end of a play (my_cards_ended's `cast` arms): whose line it is is the play's time; for a lockout's spring, its back's.
    return query
    select 'endCast'::text, landed_rows.ref, k."character", e.created_at, case when k.kind = 'card' then k.created_at else coalesce(st.created_at, k.created_at) end, null::uuid, null::timestamptz
    from acts e
    join acts k on k.id = e.target_act_id
    left join play_reach pr on pr.play = k.id and k.kind = 'card'
    left join acts st on st.id = case when k.kind = 'spring' then (k.payload ->> 'set')::uuid end
    where e.id = landed_rows.ref::uuid and e.kind = 'card_end' and k."character" is not null
      and ((k.kind = 'card' and (pr.play is not null or coalesce(k.payload ->> 'reach', 'post') = 'post'))
        or (k.kind = 'spring' and k.payload ->> 'did' = 'lockedOut'));
  elsif landed_rows.what = 'endMine' then
    -- The same end, for whom it was played on (the `onMine` arms), with the caster and the play's time. A play on a board has none; a lockout's is the character locked out.
    return query
    select 'endMine'::text, landed_rows.ref, t.who, e.created_at, e.created_at, k."character",
           case when k.kind = 'card' then k.created_at else coalesce(st.created_at, k.created_at) end
    from acts e
    join acts k on k.id = e.target_act_id
    left join play_reach pr on pr.play = k.id and k.kind = 'card'
    left join acts st on st.id = case when k.kind = 'spring' then (k.payload ->> 'set')::uuid end
    cross join lateral (select case
        when k.kind = 'spring' then (select c.id from characters c where k.payload ->> 'did' = 'lockedOut'
          and c.id = case when k.payload ->> 'locks' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (k.payload ->> 'locks')::uuid end)
        when pr.play is null then (select p."character" from acts p where p.id = k.target_act_id and post_kind(p.kind) and coalesce(k.payload ->> 'reach', 'post') = 'post')
        when pr."character" is not null then pr."character"
        else (select o."character" from acts o where o.thread = pr.thread and o.seq = 1)
      end as who) t
    where e.id = landed_rows.ref::uuid and e.kind = 'card_end' and k.kind in ('card', 'spring') and k."character" is not null and t.who is not null;
  elsif landed_rows.what = 'setEnd' then
    -- A back that sprang or was taken back; one whose time passed with neither has no row. The line is its setter's, held at the time it was set.
    return query
    select 'setEnd'::text, landed_rows.ref, a."character", coalesce(s.created_at, tb.created_at), a.created_at, null::uuid, null::timestamptz
    from acts a
    left join acts s on s.kind = 'spring' and (s.payload ->> 'set') = landed_rows.ref
    left join acts tb on tb.kind = 'take_back' and (tb.payload ->> 'set') = landed_rows.ref
    where a.id = landed_rows.ref::uuid and a.kind = 'set' and a."character" is not null and coalesce(s.created_at, tb.created_at) is not null;
  elsif landed_rows.what = 'caught' then
    -- A card a trap caught, once it has its `played` row. A play with a gift card has two, at one time: one row.
    return query
    select 'caught'::text, landed_rows.ref, k."character", l.at, k.created_at, null::uuid, null::timestamptz
    from acts k
    cross join lateral (select min(c.at) as at from card_ledger c where c.act = k.id and c.kind = 'played') l
    where k.id = landed_rows.ref::uuid and k.kind = 'card' and k.payload ? 'caught' and k."character" is not null and l.at is not null;
  elsif landed_rows.what = 'duel' then
    -- Both sides of a decided duel, from the result and its settlement alone, so it does not hang on the order duel_sides is written in.
    return query
    select 'duel'::text, landed_rows.ref, v.who, st.ends_at, st.applied_at, null::uuid, null::timestamptz
    from duel_results r
    join settlements st on st.id = r.settlement
    cross join lateral (values (r.caster), (r.target)) v(who)
    where r.play = landed_rows.ref::uuid;
  elsif landed_rows.what = 'scoredAs' then
    return query
    select 'scoredAs'::text, landed_rows.ref, s."character", st.ends_at, k.created_at, null::uuid, null::timestamptz
    from scored_as s
    join settlements st on st.id = s.settlement
    join acts k on k.id = s.play
    where s.settlement = landed_rows.ref::bigint;
  elsif landed_rows.what = 'close' then
    return query
    select 'close'::text, landed_rows.ref, p."character", k.created_at, k.created_at, null::uuid, null::timestamptz
    from acts k
    join acts p on p.id = k.target_act_id and p.kind = 'poll'
    where k.id = landed_rows.ref::uuid and k.kind = 'poll_close' and k.payload ->> 'by' = 'admin' and p."character" is not null;
  elsif landed_rows.what = 'moved' then
    return query
    select 'moved'::text, landed_rows.ref, s."character", m.created_at, m.created_at, null::uuid, null::timestamptz
    from thread_departures d
    join acts m on m.id = d.act and m.kind = 'move'
    join acts s on s.thread = d.thread and s.seq = 1
    where d.act = landed_rows.ref::uuid and s."character" is not null;
  elsif landed_rows.what = 'reversed' then
    return query
    select 'reversed'::text, landed_rows.ref, a."character", r.at, r.at, null::uuid, null::timestamptz
    from trophy_reversals r
    join trophy_awards a on a.id = r.award
    where r.award = landed_rows.ref::uuid;
  elsif landed_rows.what = 'lost' then
    -- A belt's award that another character held the belt before (cosmetic_log_rows' `lost`): the holder before is the latest earlier award not taken back as of this one.
    return query
    select 'lost'::text, landed_rows.ref, p."character", n.at, n.at, null::uuid, null::timestamptz
    from trophy_awards n
    join trophy_kinds k on k.key = n.trophy and k.belt
    cross join lateral (select x."character" from trophy_awards x
                        where x.trophy = n.trophy and (x.at, x.id) < (n.at, n.id) and not exists (select 1 from trophy_reversals r where r.award = x.id and r.at <= n.at)
                        order by x.at desc, x.id desc limit 1) p
    where n.id = landed_rows.ref::uuid and p."character" <> n."character";
  elsif landed_rows.what = 'beltBack' then
    -- A belt's award taken back that gave it back to the holder before (cosmetic_log_rows' `beltBack`), said as of the reversal, so a later one changes nothing of it.
    return query
    select 'beltBack'::text, landed_rows.ref, h."character", rv.at, rv.at, null::uuid, null::timestamptz
    from trophy_reversals rv
    join trophy_awards x on x.id = rv.award
    join trophy_kinds k on k.key = x.trophy and k.belt
    cross join lateral (select y."character" from trophy_awards y
                        where y.trophy = x.trophy and y.id <> x.id and (y.at, y.id) < (x.at, x.id) and not exists (select 1 from trophy_reversals r where r.award = y.id and r.at <= rv.at)
                        order by y.at desc, y.id desc limit 1) h
    where rv.award = landed_rows.ref::uuid and h."character" <> x."character"
      and not exists (select 1 from trophy_awards z
                      where z.trophy = x.trophy and z.id <> x.id and (z.at, z.id) > (x.at, x.id) and z.at <= rv.at and not exists (select 1 from trophy_reversals r where r.award = z.id and r.at <= rv.at));
  end if;
end $$;
revoke all on function public.landed_rows(text, text) from public, anon, authenticated, service_role;

-- ---- 3. landed_refs ----

-- Every name that could have a row, once each. Acts are read in one pass (a spring and a take-back of one back name its set once).
create function public.landed_refs() returns table (what text, ref text)
language sql stable security definer set search_path = public, pg_temp
as $$
  select v.what, v.ref
  from acts a
  cross join lateral (values
      ('play', case when a.kind = 'card' and a."character" is not null then a.id::text end),
      ('caught', case when a.kind = 'card' and a.payload ? 'caught' then a.id::text end),
      ('endCast', case when a.kind = 'card_end' then a.id::text end),
      ('endMine', case when a.kind = 'card_end' then a.id::text end),
      ('setEnd', case when a.kind = 'spring' then a.payload ->> 'set'
                      when a.kind = 'take_back' and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = (a.payload ->> 'set')) then a.payload ->> 'set' end),
      ('close', case when a.kind = 'poll_close' then a.id::text end)) v(what, ref)
  where a.kind in ('card', 'card_end', 'spring', 'take_back', 'poll_close') and v.ref is not null
  union all select 'save', e.play::text from effect_state e
  union all select 'write', x.id::text from card_texts x
  union all select 'duel', d.play::text from duel_results d
  union all select 'scoredAs', s.settlement::text from (select distinct settlement from scored_as) s
  union all select 'moved', d.act::text from thread_departures d
  union all select 'reversed', r.award::text from trophy_reversals r
  union all select 'lost', a.id::text from trophy_awards a join trophy_kinds k on k.key = a.trophy and k.belt
  union all select 'beltBack', r.award::text from trophy_reversals r join trophy_awards a on a.id = r.award join trophy_kinds k on k.key = a.trophy and k.belt
$$;
revoke all on function public.landed_refs() from public, anon, authenticated, service_role;

-- ---- 4. refresh_landed ----

-- Makes the rows of one name what landed_rows says: a row for a character it no longer gives is deleted, and each it gives is written (an unchanged one is left alone). Safe beside another run of the same name: the insert takes the
-- conflict. It lets errors rise; the triggers catch them.
create function public.refresh_landed(what text, ref text) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare given public.landed[];
begin
  given := array(select r from landed_rows(refresh_landed.what, refresh_landed.ref) r);
  delete from landed l
  where l.what = refresh_landed.what and l.ref = refresh_landed.ref and l."character" not in (select u."character" from unnest(given) u);
  insert into landed as l select * from unnest(given)
  on conflict (what, ref, "character") do update set at = excluded.at, held_at = excluded.held_at, by = excluded.by, by_at = excluded.by_at
    where (l.at, l.held_at, l.by, l.by_at) is distinct from (excluded.at, excluded.held_at, excluded.by, excluded.by_at);
end $$;
revoke all on function public.refresh_landed(text, text) from public, anon, authenticated, service_role;

-- The belt names a write dated `since` can change: `lost` of each of the trophy's awards at or after it, and `beltBack` of each of its reversals at or after it (or of an award at or after it). Call it holding the
-- trophy's lock (kayfabb.landed_belt), so two writes at once cannot each miss the other.
create function public.refresh_landed_belt(of_trophy text, since timestamptz) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  perform refresh_landed('lost', a.id::text) from trophy_awards a where a.trophy = of_trophy and a.at >= since;
  perform refresh_landed('beltBack', r.award::text) from trophy_awards a join trophy_reversals r on r.award = a.id where a.trophy = of_trophy and (r.at >= since or a.at >= since);
end $$;
revoke all on function public.refresh_landed_belt(text, timestamptz) from public, anon, authenticated, service_role;

-- ---- 5. landed_drift ----

-- Every row the table lacks, holds that no Act says, or holds otherwise. Empty when the triggers hold. The service role's alone: no client calls it.
create function public.landed_drift() returns table (what text, ref text, why text)
language sql stable security definer set search_path = public, pg_temp set jit = off
as $$
  with said as (
    select w.* from landed_refs() n cross join lateral landed_rows(n.what, n.ref) w
  )
  select coalesce(s.what, l.what), coalesce(s.ref, l.ref),
         case when l.what is null then 'the row is missing' when s.what is null then 'a row that nothing says' else 'the row differs from the definition' end
  from said s
  full join landed l on l.what = s.what and l.ref = s.ref and l."character" = s."character"
  where s.what is null or l.what is null or (s.at, s.held_at, s.by, s.by_at) is distinct from (l.at, l.held_at, l.by, l.by_at)
$$;
revoke all on function public.landed_drift() from public, anon, authenticated;
grant execute on function public.landed_drift() to service_role;

-- ---- 2 (the migration's). The first fill ----

-- Reads the game's tables only (access share), so players write on; this is where the cold reads of a live server are taken.
insert into public.landed select w.* from public.landed_refs() n cross join lateral public.landed_rows(n.what, n.ref) w;
analyze public.landed;

-- ---- 6. the triggers ----

-- The seed's and the settlement's own locks first, neither of which takes the other's (the header's lock order).
select pg_advisory_xact_lock(hashtext('kayfabb.seed_instance'));
select pg_advisory_xact_lock(hashtext('kayfabb.apply_settlement'));
-- No write until the triggers are in and caught up: reads go on. acts first.
lock table public.acts, public.play_reach, public.card_texts, public.effect_state, public.card_ledger, public.thread_departures, public.duel_results, public.scored_as, public.trophy_awards,
  public.trophy_reversals, public.trophy_kinds in share row exclusive mode;

-- On acts: only the kinds below, so a post, a reaction or a ballot runs nothing. A move's `moved` row follows its departure.
create function public.landed_on_act() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare w text; r text;
begin
  begin
    for w, r in
      select v.what, v.ref from (values
        ('play', case when new.kind = 'card' then new.id::text end),
        ('caught', case when new.kind = 'card' and new.payload ? 'caught' then new.id::text end),
        ('endCast', case when new.kind = 'card_end' then new.id::text end),
        ('endMine', case when new.kind = 'card_end' then new.id::text end),
        ('setEnd', case when new.kind in ('spring', 'take_back') then new.payload ->> 'set' end),
        ('close', case when new.kind = 'poll_close' then new.id::text end)) v(what, ref)
      where v.ref is not null
    loop
      perform refresh_landed(w, r);
    end loop;
  exception when others then
    raise log 'landed: % % was not kept (%)', w, r, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_act() from public, anon, authenticated, service_role;
create trigger landed_on_act after insert on public.acts for each row when (new.kind in ('card', 'card_end', 'spring', 'take_back', 'poll_close')) execute function public.landed_on_act();

-- A card beyond a post has its reach after its Act: the play, and the ends of it that are already written.
create function public.landed_on_reach() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare w text := 'play'; r text := new.play::text;
begin
  begin
    perform refresh_landed(w, r);
    for w, r in
      select v.what, e.id::text from acts e cross join (values ('endCast'), ('endMine')) v(what) where e.target_act_id = new.play and e.kind = 'card_end'
    loop
      perform refresh_landed(w, r);
    end loop;
  exception when others then
    raise log 'landed: % % was not kept (%)', w, r, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_reach() from public, anon, authenticated, service_role;
create trigger landed_on_reach after insert on public.play_reach for each row execute function public.landed_on_reach();

create function public.landed_on_text() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform refresh_landed('write', new.id::text);
  exception when others then
    raise log 'landed: write % was not kept (%)', new.id, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_text() from public, anon, authenticated, service_role;
create trigger landed_on_text after insert on public.card_texts for each row execute function public.landed_on_text();

-- A saved effect: its row's time is the save's, and it goes with the row.
create function public.landed_on_effect() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r text := case when tg_op = 'DELETE' then old.play::text else new.play::text end;
begin
  begin
    perform refresh_landed('save', r);
  exception when others then
    raise log 'landed: save % was not kept (%)', r, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_effect() from public, anon, authenticated, service_role;
create trigger landed_on_effect after insert or delete on public.effect_state for each row execute function public.landed_on_effect();
create trigger landed_on_effect_saved after update on public.effect_state for each row when (old.saved_at is distinct from new.saved_at) execute function public.landed_on_effect();

-- The `played` row is written after the caught card's Act.
create function public.landed_on_played() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform refresh_landed('caught', new.act::text);
  exception when others then
    raise log 'landed: caught % was not kept (%)', new.act, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_played() from public, anon, authenticated, service_role;
create trigger landed_on_played after insert on public.card_ledger for each row when (new.kind = 'played' and new.act is not null) execute function public.landed_on_played();

create function public.landed_on_departure() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform refresh_landed('moved', new.act::text);
  exception when others then
    raise log 'landed: moved % was not kept (%)', new.act, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_departure() from public, anon, authenticated, service_role;
create trigger landed_on_departure after insert on public.thread_departures for each row execute function public.landed_on_departure();

-- A settlement writes many rows with one name, so these two are statement triggers that refresh each name once.
create function public.landed_on_duels() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r text;
begin
  begin
    for r in select distinct n.play::text from new_rows n loop
      perform refresh_landed('duel', r);
    end loop;
  exception when others then
    raise log 'landed: duel % was not kept (%)', r, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_duels() from public, anon, authenticated, service_role;
create trigger landed_on_duels after insert on public.duel_results referencing new table as new_rows for each statement execute function public.landed_on_duels();

create function public.landed_on_scored() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r text;
begin
  begin
    for r in select distinct n.settlement::text from new_rows n loop
      perform refresh_landed('scoredAs', r);
    end loop;
  exception when others then
    raise log 'landed: scoredAs % was not kept (%)', r, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_scored() from public, anon, authenticated, service_role;
create trigger landed_on_scored after insert on public.scored_as referencing new table as new_rows for each statement execute function public.landed_on_scored();

-- A trophy. Statement triggers, so a statement writing many awards refreshes each belt once, from its earliest, and never once for each row. Every trophy written takes its lock, in key order, before it is read whether it is a belt, so a
-- change of `belt` at once with it cannot miss it (the change takes the same lock and then refreshes every award).
create function public.landed_on_award() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare of_trophy text; since timestamptz;
begin
  begin
    for of_trophy, since in select n.trophy, min(n.at) from new_rows n group by n.trophy order by n.trophy loop
      perform pg_advisory_xact_lock(hashtext('kayfabb.landed_belt'), hashtext(of_trophy));
      if exists (select 1 from trophy_kinds k where k.key = of_trophy and k.belt) then
        perform refresh_landed_belt(of_trophy, since);
      end if;
    end loop;
  exception when others then
    raise log 'landed: lost % was not kept (%)', of_trophy, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_award() from public, anon, authenticated, service_role;
create trigger landed_on_award after insert on public.trophy_awards referencing new table as new_rows for each statement execute function public.landed_on_award();

create function public.landed_on_reversal() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare of_trophy text; since timestamptz; r text;
begin
  begin
    for r in select n.award::text from new_rows n loop
      perform refresh_landed('reversed', r);
    end loop;
    for of_trophy, since in select a.trophy, min(n.at) from new_rows n join trophy_awards a on a.id = n.award group by a.trophy order by a.trophy loop
      perform pg_advisory_xact_lock(hashtext('kayfabb.landed_belt'), hashtext(of_trophy));
      if exists (select 1 from trophy_kinds k where k.key = of_trophy and k.belt) then
        perform refresh_landed_belt(of_trophy, since);
      end if;
    end loop;
  exception when others then
    raise log 'landed: reversed % % was not kept (%)', r, of_trophy, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_reversal() from public, anon, authenticated, service_role;
create trigger landed_on_reversal after insert on public.trophy_reversals referencing new table as new_rows for each statement execute function public.landed_on_reversal();

-- A trophy that becomes a belt, or stops being one (seed_instance writes it), changes which of its awards are lines.
create function public.landed_on_belt() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform pg_advisory_xact_lock(hashtext('kayfabb.landed_belt'), hashtext(new.key));
    perform refresh_landed_belt(new.key, '-infinity');
  exception when others then
    raise log 'landed: lost % was not kept (%)', new.key, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.landed_on_belt() from public, anon, authenticated, service_role;
create trigger landed_on_belt after update of belt on public.trophy_kinds for each row when (old.belt is distinct from new.belt) execute function public.landed_on_belt();

-- ---- The catch-up: what was written during the first fill ----

-- Writes wait here, so nothing is missed between the fill and the triggers. Only what a write during the fill can have changed is looked at, not the whole definition again (which would hold the writers as long as the fill took):
-- a name with no row (every new line has a new name, and the rows of one name are written in one transaction), a save made again or taken away, and the belt names, which a later award or a changed `belt` can alter.
with names as materialized (select n.what, n.ref from public.landed_refs() n),
late as (
  select n.what, n.ref from names n where not exists (select 1 from public.landed l where l.what = n.what and l.ref = n.ref)
  union select l.what, l.ref from public.landed l left join public.effect_state e on e.play::text = l.ref where l.what = 'save' and l.at is distinct from e.saved_at
  union select n.what, n.ref from names n where n.what in ('lost', 'beltBack')
  union select l.what, l.ref from public.landed l where l.what in ('lost', 'beltBack')
)
select public.refresh_landed(d.what, d.ref) from late d;

-- ---- 7. The indexes of the log's other sources (design, section 4) ----

create index card_ledger_line on public.card_ledger (account, at desc, id desc) where offer is null;
create index face_down_line on public.face_down (account, ends_at desc);
create index acts_ballot_line on public.acts ("character", created_at desc, id desc) where kind = 'ballot';
create index acts_appeal_line on public.acts ("character", created_at desc, id desc) where kind = 'appeal';
-- In place of acts_fall_for (0361, dropped by 0686), with its predicate and the falls of one character in time order.
create index acts_fall_for_at on public.acts ((payload ->> 'fall_for'), created_at desc) where kind = 'infraction' and payload ? 'fall_for';

commit;
