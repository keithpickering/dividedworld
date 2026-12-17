-- The builder's case beside the acceptance (0492-sprite-trophies.acceptance.sql): what that file does not reach.
-- The table's own check on a picture's size, the four-argument call still made, the refusals' order, a size on a made kind carried to the shelf, and the grants.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare hint text; msg text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics hint = pg_exception_hint;
  msg := sqlerrm;
  if hint is distinct from 'kayfabb.refusal' then return 'NOT A REFUSAL (' || coalesce(hint, 'no hint') || '): ' || msg; end if;
  return msg;
end $$;

-- Any error at all, for the guards that raise no refusal of a player's.
create function pg_temp.error(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate;
end $$;

-- A kind's stored size, read as the owner (a signed-in role reads kinds through the shelf, not the table).
create function pg_temp.size_of(k text) returns table (art_width smallint, art_height smallint) language sql security definer as $$
  select t.art_width, t.art_height from public.trophy_kinds t where t.key = k
$$;
grant execute on function pg_temp.size_of(text) to public;
create function pg_temp.size_of_named(n text[]) returns table (art_width smallint) language sql security definer as $$
  select t.art_width from public.trophy_kinds t where t.name = any (n)
$$;
grant execute on function pg_temp.size_of_named(text[]) to public;

create function pg_temp.kind_sprite(kind text) returns jsonb language sql as $$
  select k -> 'sprite' from jsonb_array_elements(admin_awards(null, 50) -> 'kinds') k where k ->> 'key' = kind
$$;

select tests.unbecome();

do $$
declare
  adm uuid := tests.account('sb-adm'); plain uuid := tests.account('sb-plain');
  got text;
  kept record;
begin
  insert into admins (account) values (adm);
  insert into storage.objects (bucket_id, name) select 'trophies', n || '.webp' from unnest(array['a','b','c','d']) n;

  -- The table's check: both or neither, with a picture, each 1 to 48.
  insert into trophy_kinds (key, name, art, art_width, art_height) values ('sb-ok', 'Ok', 'a.webp', 1, 48);
  insert into trophy_kinds (key, name) values ('sb-none', 'None');
  if pg_temp.error($q$ insert into trophy_kinds (key, name, art, art_width) values ('sb-w', 'W', 'a.webp', 16) $q$) is distinct from '23514' then raise exception 'a width without a height is refused by the table'; end if;
  if pg_temp.error($q$ insert into trophy_kinds (key, name, art, art_height) values ('sb-h', 'H', 'a.webp', 16) $q$) is distinct from '23514' then raise exception 'a height without a width is refused by the table'; end if;
  if pg_temp.error($q$ insert into trophy_kinds (key, name, art_width, art_height) values ('sb-na', 'Na', 16, 16) $q$) is distinct from '23514' then raise exception 'a size with no picture is refused by the table'; end if;
  if pg_temp.error($q$ insert into trophy_kinds (key, name, art, art_width, art_height) values ('sb-0', 'Z', 'a.webp', 0, 16) $q$) is distinct from '23514' then raise exception 'a side of 0 is refused by the table'; end if;
  if pg_temp.error($q$ insert into trophy_kinds (key, name, art, art_width, art_height) values ('sb-49', 'Z', 'a.webp', 49, 16) $q$) is distinct from '23514' then raise exception 'a side of 49 is refused by the table'; end if;

  perform tests.become(adm);

  -- The four-argument call of the release before still makes a trophy, with no size.
  got := make_trophy('Four', null, 'a.webp', false) ->> 'trophy';
  select art_width, art_height into kept from pg_temp.size_of(got);
  if kept.art_width is not null or kept.art_height is not null then raise exception 'a trophy made with four arguments has no size: %', kept; end if;
  -- The size is stored as given, at both ends.
  got := make_trophy('Edges', null, 'b.webp', false, 48, 1) ->> 'trophy';
  select art_width, art_height into kept from pg_temp.size_of(got);
  if kept.art_width is distinct from 48 or kept.art_height is distinct from 1 then raise exception 'the size is stored as given: %', kept; end if;
  got := make_trophy('Named', null, 'c.webp', true, 1, 48) ->> 'trophy';
  select art_width, art_height into kept from pg_temp.size_of(got);
  if kept.art_width is distinct from 1 or kept.art_height is distinct from 48 then raise exception 'the size is stored as given on a belt: %', kept; end if;

  -- What admin_awards' kinds say: a four-argument kind reads sprite as JSON null, a 16 by 14 one as its size.
  perform tests.unbecome(); perform tests.become(adm);
  got := make_trophy('Old Four', null, 'd.webp', false) ->> 'trophy';
  if jsonb_typeof(pg_temp.kind_sprite(got)) is distinct from 'null' then raise exception 'an old four-argument kind reads sprite as JSON null: %', pg_temp.kind_sprite(got); end if;
  got := make_trophy('Sixteen', null, 'a.webp', false, 16, 14) ->> 'trophy';
  if pg_temp.kind_sprite(got) is distinct from '{"width": 16, "height": 14}'::jsonb then raise exception 'a 16 by 14 kind reads its size: %', pg_temp.kind_sprite(got); end if;

  -- The refusals, in the plan's order: one side first, then a size with no picture, then the range.
  got := pg_temp.refusal($q$ select make_trophy('Half', null, null, false, null, 16) $q$);
  if got is distinct from 'a picture''s size is its width and its height' then raise exception 'one side with no picture says the first: %', got; end if;
  got := pg_temp.refusal($q$ select make_trophy('Half', null, 'd.webp', false, 0, null) $q$);
  if got is distinct from 'a picture''s size is its width and its height' then raise exception 'one side out of range says the first: %', got; end if;
  got := pg_temp.refusal($q$ select make_trophy('Bare', null, null, false, 0, 0) $q$);
  if got is distinct from 'a picture''s size comes with its picture' then raise exception 'a size with no picture and out of range says the second: %', got; end if;
  got := pg_temp.refusal($q$ select make_trophy('Over', null, 'd.webp', false, 49, 49) $q$);
  if got is distinct from 'a trophy''s picture is 1 to 48 pixels a side' then raise exception 'out of range says the third: %', got; end if;
  got := pg_temp.refusal($q$ select make_trophy('Neg', null, 'd.webp', false, -1, 5) $q$);
  if got is distinct from 'a trophy''s picture is 1 to 48 pixels a side' then raise exception 'a negative side says the third: %', got; end if;
  if exists (select 1 from pg_temp.size_of_named(array['Half', 'Bare', 'Over', 'Neg'])) then raise exception 'a refused trophy leaves no kind'; end if;

  -- The old four-argument signature is gone and the new one is granted to signed-in players and nobody else.
  if to_regprocedure('make_trophy(text,text,text,boolean)') is not null then raise exception 'the four-argument make_trophy is dropped'; end if;
  if has_function_privilege('anon', 'make_trophy(text,text,text,boolean,integer,integer)', 'execute') then raise exception 'anon cannot make a trophy'; end if;
  if not has_function_privilege('authenticated', 'make_trophy(text,text,text,boolean,integer,integer)', 'execute') then raise exception 'authenticated can call make_trophy'; end if;

  -- A player who is no admin is refused.
  perform tests.become(plain);
  got := pg_temp.refusal($q$ select make_trophy('Nope', null, 'd.webp', false, 16, 16) $q$);
  if got is null then raise exception 'only admins make a trophy'; end if;
end $$;
