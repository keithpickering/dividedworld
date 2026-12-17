-- A trophy's picture records its size, and every read of a trophy says whether it is a sprite (docs/plans/2026-12-16-sprite-trophies-plan.md, Task 1).
-- A picture 1 to 48 pixels a side is stored with its size; one no larger than 16 on either side is a sprite, drawn pixel for pixel, and every read says {width, height} or JSON null.
--
-- 1. trophy_kinds gains art_width and art_height, nullable: both null, or both set with a picture and each 1 to 48. Every kind before this has none, so every trophy before is smooth, as it is.
-- 2. make_trophy, copied whole from 0206_trophies.sql (no later migration redefines it), dropped and made again with two arguments that default to null, so the release before still calls it;
--    it refuses a size of one side, a size with no picture, and a side out of range, in that order, and writes both.
-- 3. trophy_item, copied whole from 0466_screen_helpers_keep_plans.sql (its settings kept), gains 'sprite'. trophy_shelf and trophies_of read it, so the postbit and the case carry it unchanged.
-- 4. admin_awards, copied whole from 0367_cursor_bounds.sql with the settings 0368_client_reads_plan_once.sql gave it, gains 'sprite' on each award and each kind.

-- ------------------------------------------------------------------------------------------------------------ 1. the columns ----

alter table trophy_kinds
  add column art_width smallint,
  add column art_height smallint,
  add constraint trophy_kinds_art_size check (
    (art_width is null and art_height is null)
    or (art_width is not null and art_height is not null and art is not null and art_width between 1 and 48 and art_height between 1 and 48));

-- ------------------------------------------------------------------------------------------------------------ 2. make_trophy ----

drop function make_trophy(text, text, text, boolean);

-- An admin makes a trophy of their own: a name, words, and a file the trophy-art function stored (its key; none for a kind with no picture), the picture's size, and whether it is a belt.
-- The key is generated, so it never meets an instance's.
create function make_trophy(trophy_name text, said text default null, art_key text default null, is_belt boolean default false, art_width integer default null, art_height integer default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  made text := 'made-' || gen_random_uuid();
  stored boolean := true;
begin
  perform only_admins('makes a trophy');
  trophy_name := btrim(trophy_name);
  if trophy_name is null or char_length(trophy_name) not between 1 and 60 then raise exception 'a trophy''s name is 1 to 60 characters' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  said := nullif(btrim(said), '');
  if char_length(said) > 200 then raise exception 'a trophy''s words are at most 200 characters' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if art_key is not null then
    if art_key !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$' then raise exception 'that is not the key of a stored picture' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- Where Storage is installed, the file is there. A database that cannot be asked takes the key as given: the picture is the admin's to check.
    if to_regclass('storage.objects') is not null then
      begin
        execute 'select exists (select 1 from storage.objects o where o.bucket_id = ''trophies'' and o.name = $1)' into stored using art_key;
      exception when insufficient_privilege then stored := true;
      end;
      if not stored then raise exception 'no picture is stored under that key' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    end if;
  end if;
  if (art_width is null) <> (art_height is null) then raise exception 'a picture''s size is its width and its height' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if art_width is not null and art_key is null then raise exception 'a picture''s size comes with its picture' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if art_width not between 1 and 48 or art_height not between 1 and 48 then raise exception 'a trophy''s picture is 1 to 48 pixels a side' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into trophy_kinds (key, name, line, belt, made_by, art, art_width, art_height) values (made, trophy_name, said, coalesce(is_belt, false), signed_in_account(), art_key, art_width, art_height);
  return jsonb_build_object('trophy', made);
end $$;
revoke execute on function make_trophy(text, text, text, boolean, integer, integer) from public, anon;
grant execute on function make_trophy(text, text, text, boolean, integer, integer) to authenticated;

-- ------------------------------------------------------------------------------------------------------------ 3. trophy_item ----

CREATE OR REPLACE FUNCTION public.trophy_item(a trophy_awards)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return (
  select jsonb_build_object('award', a.id, 'trophy', a.trophy, 'name', k.name, 'line', coalesce(a.line, k.line), 'art', k.art, 'belt', k.belt, 'at', a.at,
    'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width', k.art_width, 'height', k.art_height) end,
    'by', trophy_given_by(a),
    'season', (select s.number from seasons s where s.id = a.season),
    'move', (select jsonb_build_object('act', x.id, 'thread', x.thread, 'seq', x.seq) from acts_public x where x.id = a.act and x.kind = 'move'),
    'shown', exists (select 1 from trophies_shown s where s.award = a.id),
    'held', case when k.belt then a.id = (select x.id from trophy_awards x where x.trophy = a.trophy
                                            and not exists (select 1 from trophy_reversals r where r.award = x.id)
                                          order by x.at desc, x.id desc limit 1) end)
  from trophy_kinds k where k.key = a.trophy
  );
end
$function$;

-- ------------------------------------------------------------------------------------------------------------ 4. admin_awards ----

CREATE OR REPLACE FUNCTION public.admin_awards(before timestamp with time zone DEFAULT NULL::timestamp with time zone, most integer DEFAULT 20, before_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
declare
  size integer := least(greatest(coalesce(most, 20), 1), 100);
begin
  perform only_admins('reads the trophies given');
  return (
    with page as (
      select a as aw, row_number() over (order by a.at desc, a.id desc) as n from trophy_awards a
      -- `a.at > '-infinity'` is always true; it lets this page, and no other read, use the partial index trophy_awards_at_id.
      where a.at > '-infinity'::timestamptz and (a.at, a.id) < (coalesce(before, 'infinity'), coalesce(before_id, '00000000-0000-0000-0000-000000000000'::uuid))
      order by a.at desc, a.id desc
      limit size + 1
    )
    select jsonb_build_object(
      'awards', coalesce((select jsonb_agg(jsonb_build_object('award', (p.aw).id, 'trophy', (p.aw).trophy, 'name', k.name, 'art', k.art, 'belt', k.belt, 'character', (p.aw).character, 'to', c.name,
                            'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width', k.art_width, 'height', k.art_height) end,
                            'by', trophy_given_by(p.aw), 'at', (p.aw).at, 'line', (p.aw).line,
                            'reversed', exists (select 1 from trophy_reversals r where r.award = (p.aw).id)) order by p.n)
                          from page p join trophy_kinds k on k.key = (p.aw).trophy join characters c on c.id = (p.aw).character where p.n <= size), '[]'::jsonb),
      'kinds', coalesce((select jsonb_agg(jsonb_build_object('key', k.key, 'name', k.name, 'belt', k.belt, 'made', k.made_by is not null, 'art', k.art,
                            'sprite', case when k.art_width <= 16 and k.art_height <= 16 then jsonb_build_object('width', k.art_width, 'height', k.art_height) end) order by k.name, k.key) from trophy_kinds k), '[]'::jsonb),
      'more', exists (select 1 from page p where p.n > size)));
end $function$;
