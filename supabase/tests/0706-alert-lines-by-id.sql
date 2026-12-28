-- alert_line_refs looks each Act an alert's line names up by its id (supabase/migrations/0706_alert_lines_by_id.sql; #2717).
--
-- 1. The same answers as before: it is held to a copy of its old definition (0507's, below). For a warning, a fall taken, a gift and a card that drew, each about a plain post, an edited one, a hidden one, one shown again,
--    one under a live author veil, one whose veil ended, the reader's own, and a secret ballot; for a ban from a match and one from the bar, and a moved thread; and for lines that name nothing, a malformed id or an id no Act
--    has. One alert at a time, the whole page, no alert, and a page that already holds some of the Acts, read by four players. The old answers are checked to hold each of those, so that the Acts, the people, the board and the thread compared are never two empty lists.
--    An infraction with a malformed about_act or character is not among them: acts_infraction_payload refuses the row, so the function's guards against one meet none.
-- 2. The cost, in rows of `acts` and entries of its indexes read (never in seconds), for a page of 30 alerts, with true statistics and with none: one ceiling, far under the history, holds with 6,000 posts and with 12,000.
--    alerts_page, which calls it, is held so with true statistics alone (#2802).
-- 3. The poison: on the same meter the old definition reads the whole of `acts` twice, in both regimes, so the ceiling can fail.

CREATE OR REPLACE FUNCTION public.alert_line_refs_before(doc jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  with l as materialized (
    select j ->> 'kind' as line, j ->> 'sub' as sub, x.kind, x."character", x.target_act_id, x.payload
    from jsonb_array_elements(doc -> 'alerts') j join acts_public x on x.id = case when j ->> 'act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (j ->> 'act')::uuid end
    where j ->> 'kind' in ('ruling', 'gift') or (j ->> 'kind' = 'cardOnYours' and j ->> 'sub' = 'drew')
  ),
  -- The third link of a gift's or a drew's chain: the target of the Act the alert's Act targets.
  deep as materialized (
    select y.target_act_id as id from l join acts_public y on y.id = l.target_act_id
    where l.line in ('gift', 'cardOnYours') and y.target_act_id is not null
  ),
  ac as materialized (
          SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE a.id IN (SELECT d.id FROM deep d)
              OR a.id IN (SELECT (l.payload ->> 'about_act')::uuid FROM l
                          WHERE l.line = 'ruling' AND l.kind = 'infraction' AND l.payload ->> 'about_act' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ),
  pe as (
    select a."character" as id from ac a where a.id in (select d.id from deep d)
    union select l."character" from l where l.line = 'cardOnYours'
    union select case when l.payload ->> 'character' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (l.payload ->> 'character')::uuid end from l
          where l.line = 'ruling' and l.sub = 'fallTaken' and l.kind = 'infraction'
    -- The other side of the match a play's ban came from.
    union select x.id::uuid from l cross join lateral (values (l.payload #>> '{duel,caster}'), (l.payload #>> '{duel,target}')) x(id)
          where l.line = 'ruling' and l.sub = 'ban' and l.kind = 'ban' and l.payload ? 'duel' and x.id is distinct from l.payload ->> 'character'
    union select c.id from characters_public c
          where c.staff in (select l.payload ->> 'staff' from l where l.line = 'ruling' and l.sub = 'warning' and l.kind = 'infraction')
  ),
  moved as (
    select case when l.payload #>> '{params,board}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (l.payload #>> '{params,board}')::uuid end as board,
           case when l.payload #>> '{params,thread}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (l.payload #>> '{params,thread}')::uuid end as thread
    from l where l.line = 'ruling' and l.sub = 'threadMoved' and l.kind = 'move'
  )
  select doc || jsonb_build_object(
    'acts', (select coalesce(jsonb_agg(u.v order by (u.v ->> 'created_at')::timestamptz, (u.v ->> 'id') collate "C"), '[]')
             from (select distinct on (e.v ->> 'id') e.v from (select v from jsonb_array_elements(doc -> 'acts') v union all select to_jsonb(a.*) from ac a) e) u),
    'people', (select coalesce(jsonb_agg(u.v order by u.v ->> 'name'), '[]')
               from (select distinct on (e.v ->> 'id') e.v from (select v from jsonb_array_elements(doc -> 'people') v union all select f.face from ( SELECT cp.name,
                     (to_jsonb(cp.*) || jsonb_build_object('profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
                            FROM ( SELECT r."character",
                                     r.title,
                                     r.signature,
                                     r.avatar_square,
                                     r.avatar_portrait,
                                     r.square_frame,
                                     r.portrait_frame,
                                     r.pip_style,
                                     r.pronouns
                                    FROM character_profiles r
                                   WHERE (r."character" = cp.id)) p))) AS face
                    FROM ( SELECT c.id,
                             c.name,
                             c.joined,
                             c.staff,
                             c.office,
                             c."group"
                            FROM characters_public c
                           WHERE c.id IN (SELECT p.id FROM pe p)) cp) f) e) u),
    'boards', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.id::text collate "C") from boards_now b
                        where b.id in (select m.board from moved m)), '[]'),
    'threads', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title) order by t.id::text collate "C") from threads t
                         where t.id in (select m.thread from moved m) and t.id is distinct from search_updates_thread()), '[]'))
  );
end
$function$;

grant execute on function alert_line_refs_before(jsonb) to authenticated;

-- ---- the world ----
create temp table who (k text primary key, id uuid not null);
create temp table targets (k text primary key, id uuid not null);
create temp table lines (n integer primary key generated always as identity, k text not null unique, alert jsonb not null);
grant select on who, targets, lines to authenticated;

-- Plain posts, one an hour back from `back`: the instance's history. Bulk rows, written with the triggers off as a restore writes them.
create function pg_temp.history(posts integer, back interval) returns void language plpgsql as $$
declare c uuid := (select id from who where k = 'plain'); t uuid := tests.thread('Al2 history ' || back);
begin
  set local session_replication_role = replica;
  insert into acts ("character", kind, thread, payload, seq, created_at) select c, 'post', t, jsonb_build_object('body', 'Post ' || g), g, now() - back - g * interval '1 hour' from generate_series(1, posts) g;
  set local session_replication_role = origin;
end $$;

-- An infraction as the game writes one, about an Act.
create function pg_temp.infraction(of_character uuid, about uuid, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('character', of_character, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', (select id from who where k = 'board'), 'about_act', about, 'visit_act', null, 'staff', 'al2-mod',
                            'expires_at', (now() + interval '30 days')::text) || more
$$;

do $$
declare
  reader uuid := tests.account('al2-reader'); author uuid := tests.account('al2-author'); other uuid := tests.account('al2-other'); admin uuid := tests.account('al2-admin');
  mine uuid := tests.character(reader, 'Al2 Mine', 'alpha', '2001-01-01'); plain uuid := tests.character(author, 'Al2 Author', 'alpha', '2001-01-01'); drawer uuid := tests.character(other, 'Al2 Drawer', 'alpha', '2001-01-01');
  taker uuid := tests.character(other, 'Al2 Taker', 'alpha', '2001-01-01'); rival uuid := tests.character(other, 'Al2 Rival', 'alpha', '2001-01-01'); mod uuid;
  t uuid := tests.thread('Al2 thread'); moved_to uuid := tests.thread('Al2 moved'); bd uuid; poll uuid; p uuid; play uuid; wall uuid; a uuid; k text; nm text; at timestamptz := now() - interval '2 days';
begin
  insert into admins (account) values (admin);
  insert into move_kinds (key, structural, shapes_board, lasting, offices, derived) values ('moveThread', false, false, true, '{boss}', '{}') on conflict (key) do nothing;
  insert into boards (slug, name) values ('al2-board', 'Al2 board') returning id into bd;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Al2 Mod', 'al2-mod', 'persona', '2001-01-01') returning id into mod;
  if not exists (select 1 from characters where staff_kind = 'anonymous') then insert into characters (name, staff, staff_kind, debuted_at) values ('Al2 Anonymous', 'al2-anonymous', 'anonymous', '2001-01-01'); end if;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('al2veil', 'Al2 Veil', 'salty', 'rare', 'cast', '{post}', '3 days', 'author', 1);
  insert into who values ('reader', reader), ('author', author), ('other', other), ('admin', admin), ('mine', mine), ('plain', plain), ('drawer', drawer), ('taker', taker), ('rival', rival), ('mod', mod), ('board', bd), ('moved', moved_to);

  -- What a line can lead to, each shown by the public view its own way.
  foreach k in array array['plain', 'edited', 'hidden', 'shown', 'veiled', 'unveiled', 'own'] loop
    insert into targets values (k, tests.post(case when k = 'own' then mine else plain end, t, 'Al2 ' || k, at));
  end loop;
  insert into acts ("character", kind, thread, target_act_id, payload, created_at) values (plain, 'edit', t, (select id from targets x where x.k = 'edited'), '{"body": "Al2 reworded"}', at + interval '1 hour');
  insert into conduct_decisions (version_act, post, admin, outcome) select x.id, x.id, admin, 'hide' from targets x where x.k in ('hidden', 'shown');
  insert into conduct_decisions (version_act, post, admin, outcome) select x.id, x.id, admin, 'unhide' from targets x where x.k = 'shown';
  foreach nm in array array['veiled', 'unveiled'] loop
    select x.id into p from targets x where x.k = nm;
    play := tests.act(drawer, 'card', t, '{"card": "al2veil", "message": "", "config": {}, "layer": 1}', p, at + interval '1 hour');
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', plain, now() + interval '1 day');
    if nm = 'unveiled' then
      perform set_config('kayfabb.card_end_writer', 'on', true);
      insert into acts (kind, thread, target_act_id, payload) values ('card_end', t, play, '{"why": "reversed", "by": "admin"}');
      perform set_config('kayfabb.card_end_writer', '', true);
    end if;
  end loop;

  poll := tests.act(plain, 'poll', t, jsonb_build_object('question', 'Al2', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', true, 'closes_at', to_char(now() + interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), (select id from targets x where x.k = 'plain'), at);
  perform set_config('kayfabb.staff_writer', 'on', true);
  a := tests.act(mod, 'move', t, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('board', bd, 'thread', moved_to), 'demand', null, 'expires_at', null), null, at);
  insert into lines (k, alert) values ('threadMoved', jsonb_build_object('kind', 'ruling', 'sub', 'threadMoved', 'act', a));
  a := tests.act(mod, 'move', t, '{"kind": "moveThread", "params": {"board": "x", "thread": 3}, "demand": null, "expires_at": null}', null, at);
  insert into lines (k, alert) values ('threadMoved, malformed', jsonb_build_object('kind', 'ruling', 'sub', 'threadMoved', 'act', a));
  perform set_config('kayfabb.staff_writer', '', true);

  -- The Acts the alerts are about are the game's own machinery's, written here as the rows it leaves, with the triggers off.
  set local session_replication_role = replica;
  insert into targets values ('ballot', tests.act(plain, 'ballot', t, '{"picks": [0]}', poll, at));
  for k, p in select x.k, x.id from targets x order by x.k loop
    wall := tests.act(drawer, 'card', t, '{"card": "splat"}', p, at + interval '2 hours');
    a := tests.act(drawer, 'draw', t, jsonb_build_object('groups', '[]'::jsonb, 'coats', repeat('0', 10000)), wall, at + interval '3 hours');
    insert into lines (k, alert) values ('drew ' || k, jsonb_build_object('kind', 'cardOnYours', 'sub', 'drew', 'act', a));
    a := tests.act(drawer, 'donation', t, '{"amount": 5, "overhead": 1, "arrives": 4}', wall, at + interval '3 hours');
    insert into lines (k, alert) values ('gift ' || k, jsonb_build_object('kind', 'gift', 'act', a));
    a := tests.act(null, 'infraction', t, pg_temp.infraction(mine, p), null, at + interval '3 hours');
    insert into lines (k, alert) values ('warning ' || k, jsonb_build_object('kind', 'ruling', 'sub', 'warning', 'act', a));
    a := tests.act(null, 'infraction', t, pg_temp.infraction(taker, p, jsonb_build_object('fall_play', wall, 'fall_for', mine)), null, at + interval '3 hours');
    insert into lines (k, alert) values ('fallTaken ' || k, jsonb_build_object('kind', 'ruling', 'sub', 'fallTaken', 'act', a));
  end loop;
  -- Lines that name nothing: an infraction about an id no Act has, a gift on a post, and one on a card that targets nothing. And the bans.
  insert into lines (k, alert) values
    ('gift on a post', jsonb_build_object('kind', 'gift', 'act', tests.act(drawer, 'donation', t, '{"amount": 5, "overhead": 1, "arrives": 4}', (select id from targets x where x.k = 'plain'), at))),
    ('gift on a card on a board', jsonb_build_object('kind', 'gift', 'act', tests.act(drawer, 'donation', t, '{"amount": 5, "overhead": 1, "arrives": 4}', tests.act(drawer, 'card', t, '{"card": "splat", "reach": "board"}', null, at), at))),
    ('warning about a missing Act', jsonb_build_object('kind', 'ruling', 'sub', 'warning', 'act', tests.act(null, 'infraction', t, pg_temp.infraction(mine, gen_random_uuid()), null, at))),
    ('ban by a match', jsonb_build_object('kind', 'ruling', 'sub', 'ban', 'act', tests.act(null, 'ban', t, jsonb_build_object('character', mine, 'days', 3, 'until', (now() + interval '3 days')::text, 'season', 1, 'play_act', wall, 'duel', jsonb_build_object('card', 'dbx', 'caster', mine, 'target', rival, 'caster_amount', 1, 'target_amount', 2)), null, at))),
    ('ban by the bar', jsonb_build_object('kind', 'ruling', 'sub', 'ban', 'act', tests.act(null, 'ban', t, jsonb_build_object('character', mine, 'days', 3, 'until', (now() + interval '3 days')::text, 'season', 1, 'infraction_act', (select (l.alert ->> 'act')::uuid from lines l where l.k = 'warning plain')), null, at))),
    ('ruling, no Act', '{"kind": "ruling", "sub": "warning", "act": null}'), ('ruling, a malformed Act', '{"kind": "ruling", "sub": "warning", "act": "nope"}'),
    ('gift, a missing Act', jsonb_build_object('kind', 'gift', 'act', gen_random_uuid())),
    ('a card, not a draw', jsonb_build_object('kind', 'cardOnYours', 'act', wall)), ('hint', '{"kind": "hint"}');
  -- The reader's own alerts, for alerts_page.
  insert into alerts (account, kind, sub, act, character, at) select reader, l.alert ->> 'kind', l.alert ->> 'sub', (l.alert ->> 'act')::uuid, mine, at + l.n * interval '1 minute' from lines l where l.n <= 30;
  set local session_replication_role = origin;
end $$;

select pg_temp.history(6000, interval '3 days');

-- ---- 1. the same answers ----
create function pg_temp.doc_of(alerts jsonb, acts jsonb default '[]', people jsonb default '[]') returns jsonb language sql as $$
  select jsonb_build_object('alerts', alerts, 'seenAt', null, 'acts', acts, 'people', people, 'openings', '[]'::jsonb)
$$;
do $$
declare all_lines jsonb := (select jsonb_agg(alert order by n) from lines); r record; d record; a jsonb; b jsonb; whole jsonb; docs jsonb; target_id uuid; v jsonb; anonymous uuid := (select id from characters where staff_kind = 'anonymous'); compared integer := 0; f text;
begin
  for r in select w.k, w.id from who w where w.k in ('reader', 'author', 'other', 'admin') order by w.k loop
    perform tests.become(r.id); whole := alert_line_refs_before(jsonb_build_object('alerts', all_lines, 'acts', '[]'::jsonb, 'people', '[]'::jsonb)); perform tests.unbecome();
    docs := (select jsonb_agg(jsonb_build_object('k', l.k, 'doc', pg_temp.doc_of(jsonb_build_array(l.alert))) order by l.n) from lines l)
      || jsonb_build_object('k', 'the whole page', 'doc', pg_temp.doc_of(all_lines)) || jsonb_build_object('k', 'no alert', 'doc', pg_temp.doc_of('[]'))
      || jsonb_build_object('k', 'a page that holds some already', 'doc', pg_temp.doc_of(all_lines, jsonb_build_array(whole #> '{acts,0}', whole #> '{acts,3}'), jsonb_build_array(whole #> '{people,1}')));
    for d in select x ->> 'k' as k, x -> 'doc' as doc from jsonb_array_elements(docs) x loop
      perform tests.become(r.id); b := alert_line_refs_before(d.doc); a := alert_line_refs(d.doc); perform tests.unbecome();
      if a is distinct from b then raise exception 'SAME read by the %, "%" answers % and answered %', r.k, d.k, a, b; end if;
      compared := compared + 1;
      -- What the old answer holds, so that an empty one is never what was compared.
      if d.k ~ '^(drew|gift|warning|fallTaken) [a-z]+$' then
        target_id := (select x.id from targets x where x.k = split_part(d.k, ' ', 2));
        if jsonb_array_length(b -> 'acts') is distinct from 1 or b #>> '{acts,0,id}' is distinct from target_id::text then raise exception 'HOLDS "%" does not name its Act: %', d.k, b -> 'acts'; end if;
      end if;
    end loop;
    -- Each Act as the public view shows it.
    foreach f in array array['plain', 'edited', 'hidden', 'shown', 'veiled', 'unveiled', 'own', 'ballot'] loop
      v := (select x from jsonb_array_elements(whole -> 'acts') x where x ->> 'id' = (select t.id::text from targets t where t.k = f));
      if v is null then raise exception 'HOLDS the page lacks the % Act', f; end if;
      if (v ->> 'hidden')::boolean is distinct from (f = 'hidden') then raise exception 'HOLDS the % post''s hidden is %', f, v ->> 'hidden'; end if;
      if v ->> 'character' is distinct from (case f when 'veiled' then anonymous when 'ballot' then null when 'own' then (select id from who where k = 'mine') else (select id from who where k = 'plain') end)::text then raise exception 'HOLDS the % Act is by %', f, v ->> 'character'; end if;
      if (v ->> 'edited_at' is not null) is distinct from (f = 'edited') then raise exception 'HOLDS the % post''s edited_at is %', f, v ->> 'edited_at'; end if;
    end loop;
    foreach f in array array['plain', 'drawer', 'taker', 'rival', 'mod', 'mine'] loop
      if not exists (select 1 from jsonb_array_elements(whole -> 'people') x where x ->> 'id' = (select w.id::text from who w where w.k = f)) then raise exception 'HOLDS the page''s people lack the %', f; end if;
    end loop;
    if whole #>> '{boards,0,id}' is distinct from (select id::text from who where k = 'board') or whole #>> '{threads,0,id}' is distinct from (select id::text from who where k = 'moved') then raise exception 'HOLDS the page lacks the moved thread or its board'; end if;
  end loop;
  if compared is distinct from 4 * ((select count(*) from lines)::integer + 3) then raise exception 'compared % pages', compared; end if;
end $$;

-- ---- 2. the cost ----
create function pg_temp.regime(which text) returns void language plpgsql as $$
begin
  if which = 'true' then
    analyze acts; analyze threads; analyze characters; analyze alerts; analyze post_veils; analyze post_veil_cover; analyze conduct_decisions;
  else
    -- As a database nothing has analyzed: no column statistics, and no row count.
    delete from pg_statistic s using pg_class c where c.oid = s.starelid and c.relnamespace = 'public'::regnamespace;
    update pg_class set relpages = 0, reltuples = -1 where relnamespace = 'public'::regnamespace and relkind in ('r', 'i');
  end if;
  discard plans;
end $$;

-- The rows of `acts` and the entries of its indexes a call reads, as the reader, once an earlier call has planned it. Not pages: those a call touches in the catalog hang on how often the statistics above were dropped.
create function pg_temp.acts_read(stmt text) returns bigint language plpgsql as $$
declare n bigint[] := '{}'; i integer;
begin
  for i in 1..3 loop
    n := n || (select sum(x.entries + x.fetched)::bigint from tests.xstats() x where x.rel = 'acts' or x.rel in (select c.relname from pg_index d join pg_class c on c.oid = d.indexrelid where d.indrelid = 'acts'::regclass));
    exit when i = 3;
    perform tests.become((select id from who where k = 'reader'));
    execute stmt;
    perform tests.unbecome();
  end loop;
  return n[3] - n[2];
end $$;

create temp table measured (history integer, regime text, call text, acts_read bigint, primary key (history, regime, call));
create function pg_temp.measure(of_history integer) returns void language plpgsql as $$
declare doc jsonb := (select pg_temp.doc_of(jsonb_agg(l.alert order by l.n)) from lines l where l.n <= 30); r text; f text;
begin
  foreach r in array array['true', 'none'] loop
    perform pg_temp.regime(r);
    foreach f in array array['alert_line_refs', 'alert_line_refs_before'] loop
      insert into measured values (of_history, r, f, pg_temp.acts_read(format('select %s(%L::jsonb)', f, doc)));
    end loop;
    insert into measured values (of_history, r, 'alerts_page', pg_temp.acts_read('select alerts_page(null)'));
  end loop;
end $$;
select pg_temp.measure(6000);
select pg_temp.history(6000, interval '400 days');
select pg_temp.measure(12000);

-- The ceilings, for 30 alerts and whatever the history. Measured on Postgres 16: alert_line_refs 330 to 490 from run to run, alerts_page about 1,000 with true statistics; the old definition 12,500 to 24,550.
do $$
declare m record; line text := ''; most bigint;
begin
  for m in select * from measured order by call, regime, history loop line := line || format(E'\n  %s, %s posts, statistics %s: %s', m.call, m.history, m.regime, m.acts_read); end loop;
  raise notice 'rows of acts and entries of its indexes read for a page of 30 alerts:%', line;
  for m in select * from measured order by call, regime, history loop
    most := case m.call when 'alerts_page' then 2000 else 1000 end;
    if m.call = 'alert_line_refs_before' then
      -- 3. The poison: the old definition reads every Act, twice.
      if m.acts_read < 2 * m.history then raise exception 'the old definition with % posts and statistics % read % of acts, less than all of it twice: the ceiling cannot fail', m.history, m.regime, m.acts_read; end if;
    -- alerts_page with no statistics reads every Act in a step of its own (#2802), so only its read with true statistics is held.
    elsif m.acts_read > most and not (m.call = 'alerts_page' and m.regime = 'none') then
      raise exception 'READS % with % posts and statistics % read % of acts for 30 alerts, over its ceiling of %', m.call, m.history, m.regime, m.acts_read, most;
    end if;
  end loop;
end $$;
