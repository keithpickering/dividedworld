-- The log's read by pages goes to players (docs/plans/2026-12-27-log-page-reads-plan.md, Task 3): log_page(in_before, in_most) and the two helpers it calls as its caller, log_keys and log_reached, are granted to authenticated
-- and to no other role. Before the grant, log_keys is made again from 0690's text with one change: the key of a wallet row, of a card_ledger row and of a granted gear carries no ref.
--
-- Why. Those three ids (wallet_events.id, card_ledger.id, gear_ledger.id) are counters the whole instance shares. A player who takes one of their own from another counts the rows written between them, and so the accounts a
-- settlement paid ("A response never proves a private fact"). log_page asks only whether such a key is there, and how many the cosmetics are (a null ref is counted), so no page changes. Every other ref is the id of an Act or of a row
-- with a random id, or a settlement's id, which is public; the Pound's waiting reclaim has its kind.
--
-- log_keys(in_before, in_most): the names of the caller's newest lines at or before the cursor, (what, ref, at), of at most in_most + 1 lines, or of every line of one instant where those are all one. ref is null for `wallet`,
-- `cards` and a granted gear's `cosmetics`. It takes no account and answers for auth.uid() alone.
--
-- Nothing is a new state, so there is no way out to name. No Act is touched, and no table, view or index.
create or replace function public.log_keys(in_before timestamptz, in_most integer)
returns table (what text, ref text, at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  v_most integer := least(greatest(coalesce(log_keys.in_most, 200), 1), 200);
  v_n integer := least(greatest(coalesce(log_keys.in_most, 200), 1), 200) + 1;
  v_lo timestamptz := '-infinity';
  v_hi timestamptz := coalesce(log_keys.in_before, 'infinity');
  -- the settlement ids the window can hold; ids rise with ends_at
  v_s_lo bigint := 0;
  v_s_hi bigint := 9223372036854775807;
  -- a source of 0555 is for a reader who may read its view
  v_role text := coalesce(nullif(current_setting('role', true), 'none'), session_user);
  v_letters boolean;
  v_pound boolean;
  v_what text[]; v_ref text[]; v_at timestamptz[];
  v_instant boolean := false;
begin
  if me is null then return; end if;
  v_letters := has_table_privilege(v_role, 'public.my_letters', 'select');
  v_pound := has_table_privilege(v_role, 'public.my_pound', 'select');
  if v_hi < 'infinity' then
    v_s_hi := coalesce((select t.id from settlements t where t.ends_at <= v_hi order by t.ends_at desc limit 1), 0);
  end if;
  loop
    with mine as materialized (
      select s."character" as c, s.from_at, s.until from stretches_of(me) s
    )
    select array_agg(k.what order by k.at desc), array_agg(k.ref order by k.at desc), array_agg(k.at order by k.at desc)
      into v_what, v_ref, v_at
    from (
      select u.what, u.ref, u.at from (
        -- a settlement the caller has ledger lines in: one key, its lines and shares with it
        (select 'ledger'::text as what, d.settlement::text as ref, t.ends_at as at
           from (select distinct l.settlement from ledger l where l.account = me and l.settlement >= v_s_lo and l.settlement <= v_s_hi order by l.settlement desc limit v_n) d
           join settlements t on t.id = d.settlement
          where t.ends_at >= v_lo and t.ends_at <= v_hi)
        union all
        (select 'wallet', null::text, w.at from wallet_events w where w.account = me and w.at >= v_lo and w.at <= v_hi order by w.at desc limit v_n)
        union all
        (select 'cards', null::text, l.at from card_ledger l where l.account = me and l.offer is null and l.at >= v_lo and l.at <= v_hi order by l.at desc limit v_n)
        union all
        -- a back whose time passed: its returned card (where my_card_ledger gives one) and its setEnds row, one line
        (select 'back', f.play::text, f.ends_at from face_down f
          where f.account = me and f.ends_at >= v_lo and f.ends_at <= least(v_hi, now())
            and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
            and not exists (select 1 from acts s where s.kind = 'take_back' and (s.payload ->> 'set') = f.play::text)
          order by f.ends_at desc limit v_n)
        union all
        -- packs as my_packs dates them: one bought at its time, one received in trade at its month
        (select 'packs', p.id::text, p.bought_at from packs p where p.account = me and p.bought_at >= v_lo and p.bought_at <= v_hi order by p.bought_at desc limit v_n)
        union all
        (select 'packs', p.id::text, m.at
           from (select distinct pm.pack from pack_moves pm where pm.to_account = me) g
           join packs p on p.id = g.pack
           cross join lateral (select date_trunc('month', p.bought_at at time zone 'UTC') at time zone 'UTC' as at) m
          where p.account is distinct from me and m.at >= v_lo and m.at <= v_hi
          order by m.at desc limit v_n)
        union all
        -- the surface: draws and cuts of the caller's drawings, and others' marks on the caller's posts (one key for a wash that cut several of a character's drawings)
        (select 'draws', x.ref, x.at from mine s cross join lateral (
           select m.act::text as ref, m.at from surface_marks m
            where m."character" = s.c and m.kind = 'draw' and m.at >= greatest(v_lo, s.from_at) and m.at <= v_hi and m.at < s.until
            order by m.at desc limit v_n) x)
        union all
        (select 'draws', x.ref, x.at from mine s cross join lateral (
           select u.wash::text as ref, u.at from surface_cuts u
            where u.drawer = s.c and u.at >= greatest(v_lo, s.from_at) and u.at <= v_hi and u.at < s.until
              and not exists (select 1 from mine y where y.c = u.washer and u.at >= y.from_at and u.at < y.until)
            group by u.at, u.wash, u.play, u.post, u.washer
            order by u.at desc limit v_n) x)
        union all
        (select 'wallsDrawn', x.ref, x.at from mine s cross join lateral (
           select m.act::text as ref, m.at from surface_marks m
            where m.author = s.c and m.at >= greatest(v_lo, s.from_at) and m.at <= v_hi and m.at < s.until
              and (m.kind = 'wash' or not exists (select 1 from mine y where y.c = m."character" and m.at >= y.from_at and m.at < y.until))
            order by m.at desc limit v_n) x)
        union all
        -- the kept list: a row a character of a stretch, by (character, what, at). held_at <= at for every kind but a duel (applied_at), so the stretch's start bounds the range; for the kinds where held_at = at, so does its end.
        -- (a written text's key names its play: my_posts_written_on has no row id)
        (select w.src, case when w.what = 'write' then (select t.play::text from card_texts t where t.id = x.ref::bigint) else x.ref end, x.at from mine s
           cross join (values ('play', 'playsOnMine'), ('save', 'saves'), ('write', 'writes'), ('endCast', 'ended'), ('endMine', 'ended'), ('setEnd', 'setEnds'), ('duel', 'duels'), ('scoredAs', 'scoredAs'),
                              ('close', 'pollCloses'), ('moved', 'moved'), ('reversed', 'cosmetics'), ('lost', 'cosmetics'), ('beltBack', 'cosmetics')) w(what, src)
           cross join lateral (
             select l.ref, l.at from landed l
              where l."character" = s.c and l.what = w.what
                and l.at >= greatest(v_lo, case when w.what = 'duel' then '-infinity'::timestamptz else s.from_at end)
                and l.at <= least(v_hi, case when w.what in ('play', 'save', 'write', 'endMine', 'close', 'moved', 'reversed', 'lost', 'beltBack') then s.until else 'infinity'::timestamptz end)
                and l.held_at >= s.from_at and l.held_at < s.until
                and (l.by is null or not exists (select 1 from mine y where y.c = l.by and l.by_at >= y.from_at and l.by_at < y.until))
              order by l.at desc limit v_n) x)
        union all
        -- a caught play has a row of my_caught for each of the caller's `played` rows (two with a gift card), where the kept list has one row
        (select 'caught', x.ref, k.at from mine s
           cross join lateral (
             select l.ref, l.at from landed l
              where l."character" = s.c and l.what = 'caught' and l.at >= greatest(v_lo, s.from_at) and l.at <= v_hi and l.held_at >= s.from_at and l.held_at < s.until
              order by l.at desc limit v_n) x
           join card_ledger k on k.act = x.ref::uuid and k.kind = 'played' and k.account = me and k.at >= v_lo and k.at <= v_hi
          where exists (select 1 from acts p join acts t on t.kind = 'spring' and (t.payload ->> 'set') = (p.payload ->> 'caught') where p.id = k.act))
        union all
        -- the cosmetic log, as cosmetic_log_rows reads it (reversed, lost and beltBack are the kept list's, above)
        (select 'cosmetics', e.id::text, e.at from random_events e where e.account = me and e.at >= v_lo and e.at <= v_hi order by e.at desc limit v_n)
        union all
        (select 'cosmetics', null::text, g.at from gear_ledger g where g.kind = 'granted' and g.account = me and g.at >= v_lo and g.at <= v_hi
          group by g.at, g.gear, g.through order by g.at desc limit v_n)
        union all
        (select 'cosmetics', g.act::text, g.at from gear_ledger g where g.kind in ('given', 'unwrapped') and g.account = me and g.act is not null and g.at >= v_lo and g.at <= v_hi order by g.at desc limit v_n)
        union all
        (select 'cosmetics', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.at from trophy_awards a where a."character" = s.c and a.at >= greatest(v_lo, s.from_at) and a.at <= v_hi and a.at < s.until order by a.at desc limit v_n) x)
        union all
        (select 'trades', o.id::text, o.posted_at from trade_offers o where o.account = me and o.posted_at >= v_lo and o.posted_at <= v_hi order by o.posted_at desc limit v_n)
        union all
        (select 'trades', e.offer::text, e.at from trade_ends e where e.account = me and e.at >= v_lo and e.at <= v_hi order by e.at desc limit v_n)
        union all
        (select 'trades', e.offer::text, e.at from trade_ends e where e.taker = me and e.at >= v_lo and e.at <= v_hi order by e.at desc limit v_n)
        union all
        -- the Acts of the caller's characters, each by its own index
        (select 'ballots', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'ballot' and a."character" = s.c and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        (select 'reports', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'report' and a."character" = s.c and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        (select 'appeals', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'appeal' and a."character" = s.c and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
              and exists (select 1 from acts p where p.id = a.target_act_id)
            order by a.created_at desc limit v_n) x)
        union all
        (select 'infractions', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'infraction' and (a.payload ->> 'character') = s.c::text and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        -- a ban's line is held at its duel's settling, not at the Act's time, so the stretch is asked before the limit (my_bans)
        (select 'bans', x.ref, x.at from mine s cross join lateral (
           select b.id::text as ref, b.created_at as at from acts b
            cross join lateral (select case when b.payload ? 'duel' then coalesce((select st.applied_at from duel_results dr join settlements st on st.id = dr.settlement
                                                                                   where dr.play = (b.payload ->> 'play_act')::uuid), b.created_at) else b.created_at end as held_at) h
            where b.kind = 'ban' and (b.payload ->> 'character') = s.c::text and b.created_at >= v_lo and b.created_at <= v_hi and h.held_at >= s.from_at and h.held_at < s.until
            order by b.created_at desc limit v_n) x)
        union all
        (select 'falls', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'infraction' and a.payload ? 'fall_for' and (a.payload ->> 'fall_for') = s.c::text and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
              and exists (select 1 from acts p where p.id = (a.payload ->> 'about_act')::uuid)
            order by a.created_at desc limit v_n) x)
        union all
        (select 'groupMoves', x.ref, x.at from mine s cross join lateral (
           select a.id::text as ref, a.created_at as at from acts a
            where a.kind = 'move' and (a.payload ->> 'kind') = 'conferGroup' and (a.payload #>> '{params,character}') = s.c::text
              and a.created_at >= greatest(v_lo, s.from_at) and a.created_at <= v_hi and a.created_at < s.until
            order by a.created_at desc limit v_n) x)
        union all
        (select 'letters', l.letter::text, l.at from my_letters l where v_letters and l.at >= v_lo and l.at <= v_hi order by l.at desc limit v_n)
        union all
        (select 'pound', coalesce(p.act::text, p.kind), p.at from my_pound p where v_pound and p.at >= v_lo and p.at <= v_hi order by p.at desc limit v_n)
      ) u
      order by u.at desc
      limit case when v_instant then null else v_n end
    ) k;
    exit when v_instant or coalesce(cardinality(v_at), 0) <= v_most or v_at[1] <> v_at[v_n];
    -- the newest in_most + 1 are one instant: every key of that instant
    v_instant := true;
    v_lo := v_at[1];
    v_hi := v_at[1];
    v_n := null;
    v_s_lo := coalesce((select t.id from settlements t where t.ends_at = v_hi), 0);
    v_s_hi := v_s_lo;
  end loop;
  return query select u.w, u.r, u.a from unnest(v_what, v_ref, v_at) u(w, r, a);
end $$;

grant execute on function public.log_page(timestamptz, integer), public.log_keys(timestamptz, integer), public.log_reached(uuid[]) to authenticated;
