-- The member list and last active (supabase/migrations/1025_members.sql and 1024_last_active_index.sql), what the acceptance beside this file leaves open: every page of each order against a plain reference over
-- character_counts_shown with live author veils moving counts across page borders; profile_page's last_active against members_page's; the stand-in and a sprung card; the arguments and the row's keys; that
-- the reads walk their indexes; and the grants.

create function pg_temp.page(reader uuid, sort text, page integer) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := members_page(sort, page);
  perform tests.unbecome();
  return x;
end $$;

create function pg_temp.profile(reader uuid, of_character uuid) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := profile_page(of_character);
  perform tests.unbecome();
  return x;
end $$;

create function pg_temp.member(c public.characters) returns boolean language sql as $$
  select c.debuted_at is not null and coalesce(c.staff_kind, '') not in ('developer', 'anonymous', 'agency')
$$;

-- Every page of an order, as ids in order; each page but the last has 50 rows.
create function pg_temp.walk(reader uuid, sort text) returns uuid[] language plpgsql as $$
declare out uuid[] := '{}'; x jsonb; n integer; total integer;
begin
  for n in 1..40 loop
    x := pg_temp.page(reader, sort, n);
    total := (x ->> 'total')::integer;
    if jsonb_array_length(x -> 'rows') <> greatest(0, least(50, total - (n - 1) * 50)) then
      raise exception '%: page % of % members has % rows', sort, n, total, jsonb_array_length(x -> 'rows');
    end if;
    exit when jsonb_array_length(x -> 'rows') = 0;
    out := out || array(select (r ->> 'id')::uuid from jsonb_array_elements(x -> 'rows') with ordinality t(r, i) order by i);
  end loop;
  return out;
end $$;

-- The plain reference: the orders as the spec words them, over character_counts_shown.
create function pg_temp.want(sort text) returns uuid[] language sql as $$
  select array(select c.id from characters c left join character_counts_shown s on s."character" = c.id
               where pg_temp.member(c)
               order by case when sort = 'posts' then coalesce(s.posts, 0) end desc,
                        case when sort = 'joined' then date_trunc('month', c.debuted_at at time zone 'UTC') end desc, lower(c.name) collate "C", c.name_key collate "C")
$$;

create function pg_temp.same(reader uuid, label text) returns void language plpgsql as $$
declare k text; got uuid[]; want uuid[]; i integer;
begin
  foreach k in array array['name', 'joined', 'posts'] loop
    got := pg_temp.walk(reader, k);
    want := pg_temp.want(k);
    if got is distinct from want then
      select min(n) into i from generate_subscripts(want, 1) n where got[n] is distinct from want[n];
      raise exception '% (%): the pages are not the reference: % ids of %, first differing at %', k, label, cardinality(got), cardinality(want), i;
    end if;
  end loop;
end $$;

-- A veil ends early by its card's end, as an admin's reversal ends it (a veil is never edited).
create function pg_temp.end_veil(veiled uuid) returns void language plpgsql as $$
begin
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload)
    select null, 'card_end', a.thread, v.play, '{"why": "reversed", "by": "admin"}' from post_veils v join acts a on a.id = v.play where v.post = veiled;
  perform set_config('kayfabb.card_end_writer', '', true);
end $$;

do $$
#variable_conflict use_variable
declare
  viewer uuid := tests.account('mx-viewer'); t uuid := tests.thread('Mx thread');
  caster uuid; c uuid[] := '{}'; ids uuid[]; want uuid[]; before uuid[]; id uuid; p uuid; play uuid; veiled uuid[] := '{}'; posts_of integer; i integer; n integer; moved integer := 0;
  stand uuid; base timestamptz := date_trunc('second', now()) - interval '40 days';
  x jsonb; y jsonb; alike uuid[]; label text; waiting uuid; poster uuid; persona uuid; old timestamptz; hidden uuid; sprung uuid; keys text[];
begin
  select k.id into stand from characters k where k.staff_kind = 'anonymous';
  if stand is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning characters.id into stand;
    insert into character_profiles (character, title, signature) values (stand, 'Could be anyone.', '');
  end if;
  caster := tests.character(tests.account('mx-caster'), 'Mx Caster');

  -- 130 members. The first 60 post i%4+1 times (ties all through the order), the next 10 once, and the other 60 have no count row. Names are made so that the name order is not the order of making.
  for i in 1..130 loop
    id := tests.character(tests.account('mx-m' || i), 'Mx ' || chr(65 + (i * 37 % 26)) || lpad((i * 911 % 1000)::text, 3, '0'), at => '2025-01-03T12:00:00Z'::timestamptz + (i % 6) * interval '31 days' + (i * 7 % 11) * interval '1 day');
    c := c || id;
    n := case when i <= 60 then i % 4 + 1 when i <= 70 then 1 else 0 end;
    for posts_of in 1..n loop perform tests.post(id, t, 'Post.', base + i * interval '1 minute' + posts_of * interval '1 second'); end loop;
  end loop;
  if (select count(*) from character_post_counts_base b where b."character" = any (c)) is distinct from 70 then raise exception 'fixture: 70 of them have a count row'; end if;
  -- By name whatever the letters' case, and by the letters as written: an M stands between an L and a P, in name order and among equal counts and one month's members (name_key reads "m" as "rn", which would put it last).
  alike := '{}';
  foreach label in array array['Mz Lantern', 'Mz Mrs Hooligan', 'Mz Pipewrench'] loop
    id := tests.character(tests.account('mx-' || label), label, at => '2025-02-10T12:00:00Z');
    alike := alike || id;
    for posts_of in 1..2 loop perform tests.post(id, t, 'Post.', base - interval '1 day' + posts_of * interval '1 second'); end loop;
  end loop;
  -- "İ" lowers to "i" but has a name_key of its own, so two characters can share a lower(name): the name_key places them, the same way on every page. The later of the two by name_key is made first.
  perform tests.character(tests.account('mx-dotted'), 'Mz İx', at => '2025-02-10T12:00:00Z');
  perform tests.character(tests.account('mx-dotless'), 'Mz Ix', at => '2025-02-10T12:00:00Z');
  if (select count(distinct lower(k.name)) <> 1 or count(distinct k.name_key) <> 2 from characters k where k.name in ('Mz İx', 'Mz Ix')) then raise exception 'fixture: one lower(name), two name keys'; end if;
  analyze characters, character_post_counts_base, acts;
  foreach label in array array['name', 'joined', 'posts'] loop
    ids := pg_temp.walk(viewer, label);
    if not (array_position(ids, alike[1]) < array_position(ids, alike[2]) and array_position(ids, alike[2]) < array_position(ids, alike[3])) then
      raise exception '% order: Mrs Hooligan does not stand between Lantern and Pipewrench (places %, %, %)', label, array_position(ids, alike[1]), array_position(ids, alike[2]), array_position(ids, alike[3]);
    end if;
  end loop;
  perform pg_temp.same(viewer, 'no veil');

  -- Live author veils: on the characters at and next to the page borders of the posts order, on one whose only post it is (1 to 0), and on one of the top.
  before := pg_temp.want('posts');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('mxveil', 'Mx Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  select array_agg(distinct q.who) into veiled from (
    select before[k] as who from unnest(array[1, 2, 49, 50, 51, 52, 99, 100, 101]) k where exists (select 1 from acts a where a."character" = before[k] and a.kind = 'post')
    union all (select c[g] from generate_series(61, 63) g)) q;
  foreach id in array veiled loop
    select a.id into p from acts a where a."character" = id and a.kind = 'post' order by a.created_at desc limit 1;
    play := tests.act(caster, 'card', t, jsonb_build_object('card', 'mxveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p);
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', id, now() + interval '1 day');
  end loop;
  if (select count(*) from character_count_moves m where m."character" = any (veiled)) < 6 then raise exception 'fixture: the veils move counts'; end if;
  if not exists (select 1 from character_counts_shown s where s."character" = c[61] and s.posts = 0) then raise exception 'fixture: a character goes from 1 post to 0'; end if;
  want := pg_temp.want('posts');
  select count(*) into moved from unnest(veiled) v where (array_position(before, v) - 1) / 50 <> (array_position(want, v) - 1) / 50;
  if moved is not distinct from 0 then raise exception 'fixture: no veil moves a character to another page'; end if;
  perform pg_temp.same(viewer, 'veils live');
  -- The row's posts is the number shown.
  x := pg_temp.page(viewer, 'posts', 1);
  if exists (select 1 from jsonb_array_elements((x -> 'rows') || (pg_temp.page(viewer, 'posts', 2) -> 'rows') || (pg_temp.page(viewer, 'posts', 3) -> 'rows')) r
             where (r ->> 'posts')::integer is distinct from coalesce((select s.posts from character_counts_shown s where s."character" = (r ->> 'id')::uuid), 0)) then
    raise exception 'a row''s posts is not character_counts_shown''s';
  end if;

  -- The arguments.
  if pg_temp.page(viewer, null, null) is distinct from pg_temp.page(viewer, 'name', 1) then raise exception 'null arguments are the name order''s page 1'; end if;
  if pg_temp.page(viewer, 'name', -5) is distinct from pg_temp.page(viewer, 'name', 1) then raise exception 'page -5 is page 1'; end if;
  y := pg_temp.page(viewer, 'posts', 99999999);
  if y -> 'rows' <> '[]'::jsonb or y ->> 'page' <> '10000' or y ->> 'sort' <> 'posts' then raise exception 'page 99999999 is page 10000, with no rows: %', y; end if;
  select array_agg(k order by k) into keys from jsonb_object_keys(x) k;
  if keys is distinct from array['page', 'rows', 'sort', 'total'] then raise exception 'the answer''s keys: %', keys; end if;
  select array_agg(k order by k) into keys from jsonb_object_keys(x -> 'rows' -> 0) k;
  if keys is distinct from array['group', 'id', 'in_pound', 'joined', 'last_active', 'name', 'office', 'posts', 'staff'] then raise exception 'a row''s keys: %', keys; end if;
  -- staff, office, group and joined are characters_public's.
  if exists (select 1 from jsonb_array_elements(x -> 'rows') r where not exists (select 1 from characters_public q where q.id = (r ->> 'id')::uuid
             and r ->> 'name' = q.name and r -> 'staff' is not distinct from coalesce(to_jsonb(q.staff), 'null') and r -> 'office' is not distinct from coalesce(to_jsonb(q.office), 'null')
             and r -> 'group' is not distinct from coalesce(to_jsonb(q."group"), 'null') and r -> 'joined' = to_jsonb(q.joined))) then
    raise exception 'a row''s name, staff, office, group and joined are characters_public''s';
  end if;

  -- The veils end: the orders are the counts' again.
  perform pg_temp.end_veil(v.post) from post_veils v where v.author = any (veiled);
  if exists (select 1 from character_count_moves m where m."character" = any (veiled)) then raise exception 'fixture: the veils ended'; end if;
  perform pg_temp.same(viewer, 'veils ended');

  -- in_pound, read from the open stay.
  id := tests.account('mx-pound');
  poster := tests.character(id, 'AAA Pounded');
  perform tests.become(id);
  perform give_up(poster);
  perform tests.unbecome();
  x := pg_temp.page(viewer, 'name', 1);
  if x -> 'rows' -> 0 ->> 'name' <> 'AAA Pounded' or x -> 'rows' -> 0 -> 'in_pound' <> 'true'::jsonb then raise exception 'the first by name is in the Pound: %', x -> 'rows' -> 0; end if;

  -- last_active: profile_page's equals the member list's, for a player and a staff character, and a veil that ended gives the time back.
  insert into characters (name, staff, staff_kind, debuted_at) values ('AAB Mod', 'mx-mod', 'persona', now()) returning characters.id into persona;
  old := base + interval '3 days';
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(persona, t, 'Staff says.', old);
  perform set_config('kayfabb.staff_writer', '', true);
  poster := tests.character(tests.account('mx-la'), 'AAC Poster');
  perform tests.post(poster, t, 'Old.', base + interval '4 days');
  hidden := tests.post(poster, t, 'New.', base + interval '5 days');
  play := tests.act(caster, 'card', t, jsonb_build_object('card', 'mxveil', 'message', '', 'config', '{}'::jsonb, 'layer', 2, 'ends', now() + interval '1 day'), hidden);
  insert into post_veils (play, post, veil, author, ends_at) values (play, hidden, 'author', poster, now() + interval '1 day');
  foreach id in array array[persona, poster] loop
    x := pg_temp.profile(viewer, id);
    select r into y from jsonb_array_elements(pg_temp.page(viewer, 'name', 1) -> 'rows') r where r ->> 'id' = id::text;
    if x -> 'last_active' = 'null'::jsonb or x -> 'last_active' is distinct from y -> 'last_active' then raise exception 'profile_page''s last_active is members_page''s: % and %', x -> 'last_active', y -> 'last_active'; end if;
  end loop;
  if (pg_temp.profile(viewer, persona) ->> 'last_active')::timestamptz is distinct from old then raise exception 'a staff character''s last_active'; end if;
  if (pg_temp.profile(viewer, poster) ->> 'last_active')::timestamptz is distinct from base + interval '4 days' then raise exception 'under the veil it is the post before: %', pg_temp.profile(viewer, poster) -> 'last_active'; end if;

  -- The stand-in: a sprung card the veil covers, newer than the veiled post, does not count.
  sprung := tests.act(caster, 'card', t, jsonb_build_object('card', 'mxveil', 'layer', 3, 'message', '', 'spring', gen_random_uuid()::text), hidden, base + interval '30 days');
  insert into post_veil_cover (act, play) values (sprung, play) on conflict do nothing;
  if not sprung = any (stand_in_acts(stand, array['post', 'spin', 'card'], 0, 100)) then raise exception 'fixture: the stand-in''s Acts hold the sprung card'; end if;
  if (pg_temp.profile(viewer, stand) ->> 'last_active')::timestamptz is distinct from base + interval '5 days' then raise exception 'the stand-in''s last_active is its newest unsprung Act: %', pg_temp.profile(viewer, stand) -> 'last_active'; end if;
  -- The same card on an ordinary character does not count either.
  id := tests.character(tests.account('mx-trapper'), 'AAE Trapper');
  perform tests.post(id, t, 'Before the trap.', base);
  perform tests.act(id, 'card', t, jsonb_build_object('card', 'mxveil', 'layer', 4, 'message', '', 'spring', gen_random_uuid()::text), hidden, base + interval '30 days');
  if last_active(id) is distinct from base then raise exception 'a sprung card does not move last_active: %', last_active(id); end if;

  perform pg_temp.end_veil(hidden);
  if (pg_temp.profile(viewer, poster) ->> 'last_active')::timestamptz is distinct from base + interval '5 days' then raise exception 'the veil ended and the time came back'; end if;

  -- Asked directly, by a signed-in reader: a waiting or unknown character, or none, has no time.
  waiting := tests.character(tests.account('mx-w'), 'AAD Waiting');
  perform tests.post(waiting, t, 'Not yet.', base);
  update characters set debuted_at = null where characters.id = waiting;
  perform tests.become(viewer);
  if last_active(waiting) is not null or last_active(gen_random_uuid()) is not null or last_active(null) is not null then raise exception 'last_active is null for a character that has not debuted, one unknown and none'; end if;
  perform tests.unbecome();

  -- The grants and the indexes.
  if has_function_privilege('anon', 'public.last_active(uuid)', 'execute') or not has_function_privilege('authenticated', 'public.last_active(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.last_active(uuid)', 'execute') then raise exception 'last_active is for signed-in players and the service, never anon'; end if;
  for keys in select array[i2] from unnest(array['acts_last_active', 'characters_members_name', 'characters_members_joined', 'character_post_counts_posts']) i2 loop
    if not exists (select 1 from pg_index i3 join pg_class k on k.oid = i3.indexrelid where k.relname = keys[1] and i3.indisvalid) then raise exception 'index % is missing or invalid', keys[1]; end if;
  end loop;
end $$;

-- ---- the reads are bounded ----
-- 1,500 members with distinct counts and months, one of them with 3,000 posts and 3,000 ballots; each read's rows of the big tables stay far under a scan of them.
create function pg_temp.read_of(rel text) returns bigint language sql as $$
  select coalesce((select seq_tup_read from pg_stat_xact_all_tables where relid = ('public.' || rel)::regclass), 0)::bigint
       + coalesce((select sum(pg_stat_get_xact_tuples_returned(indexrelid)) from pg_index where indrelid = ('public.' || rel)::regclass), 0)::bigint
$$;

do $$
declare
  viewer uuid := tests.account('mx-bound-viewer'); acc uuid := tests.account('mx-bound'); t uuid := tests.thread('Mx bound');
  many uuid; k text; pg integer; c0 bigint; b0 bigint; a0 bigint; c1 bigint; b1 bigint; x jsonb; got timestamptz; base timestamptz := now() - interval '20 days';
begin
  set local session_replication_role = replica;
  insert into characters (owner, name, name_key, name_look, created_at, debuted_at)
    select acc, 'Bd ' || g, 'bd ' || lpad(g::text, 5, '0'), 'bd ' || g, '2020-01-01'::timestamptz + g * interval '1 day', '2020-01-01'::timestamptz + g * interval '1 day' from generate_series(1, 1500) g;
  insert into class_history (character, class_key, started_at) select id, 'alpha', debuted_at from characters where owner = acc;
  insert into character_post_counts_base (character, posts) select id, row_number() over (order by name_key) from characters where owner = acc;
  select id into many from characters where owner = acc order by name_key limit 1;
  insert into acts (character, kind, thread, payload, seq, created_at)
    select many, 'post', t, '{"body": "x"}', g, base + g * interval '1 second' from generate_series(1, 3000) g;
  insert into acts (character, kind, thread, payload, target_act_id, seq, created_at)
    select many, 'ballot', t, '{"picks": [0]}', (select a.id from acts a where a.thread = t limit 1), 3000 + g, base + interval '1 day' + g * interval '1 second' from generate_series(1, 3000) g;
  set local session_replication_role = origin;
  analyze acts, characters, character_post_counts_base;

  perform tests.become(viewer);
  a0 := pg_temp.read_of('acts');
  got := last_active(many);
  a0 := pg_temp.read_of('acts') - a0;
  perform tests.unbecome();
  if got is distinct from base + interval '3000 seconds' or a0 > 10 then raise exception 'last_active of a character with 6000 Acts reads % rows of acts (%)', a0, got; end if;

  foreach k in array array['name', 'joined', 'posts'] loop
    foreach pg in array array[1, 3] loop
      c0 := pg_temp.read_of('characters'); b0 := pg_temp.read_of('character_post_counts_base'); a0 := pg_temp.read_of('acts');
      x := pg_temp.page(viewer, k, pg);
      c1 := pg_temp.read_of('characters') - c0; b1 := pg_temp.read_of('character_post_counts_base') - b0; a0 := pg_temp.read_of('acts') - a0;
      if jsonb_array_length(x -> 'rows') <> 50 then raise exception '% page %: % rows', k, pg, jsonb_array_length(x -> 'rows'); end if;
      -- 50 rows a page, each with a few lookups by key (characters_public, group_now, the count): page 3 walks 150. A scan of the members would be over 1500.
      if c1 > 900 or b1 > 450 or a0 > 300 then raise exception '% page % reads % rows of characters, % of the counts and % of acts', k, pg, c1, b1, a0; end if;
      raise notice '% page %: % characters, % counts, % acts', k, pg, c1, b1, a0;
    end loop;
  end loop;
end $$;
