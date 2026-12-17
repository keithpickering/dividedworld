-- Acceptance (Task 1): a trophy's picture records its size, and every read of a trophy says whether it is a sprite.
-- A picture 1 to 48 pixels a side, 16 by 14 or smaller in neither side exceeding 16, is a sprite; every read says {width, height} or JSON null.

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

-- A kind's `sprite` in admin_awards' kinds, as the JSON the read gave (SQL null when the key is missing).
create function pg_temp.kind_sprite(kind text) returns jsonb language sql as $$
  select k -> 'sprite' from jsonb_array_elements(admin_awards(null, 50) -> 'kinds') k where k ->> 'key' = kind
$$;

select tests.unbecome();

do $$
declare
  adm uuid := tests.account('sp-adm'); ann uuid := tests.account('sp-ann');
  a uuid := tests.character(ann, 'Sp Ann');
  pixel text; square text; tall text; big text; wide text; old text; plain text; said text; item jsonb; award jsonb;
begin
  insert into admins (account) values (adm);
  update characters set debuted_at = coalesce(debuted_at, now() - interval '1 day') where id = a;
  insert into trophy_kinds (key, name) values ('sp-instance', 'Instance Kind');
  -- This test database does have Storage's table, and make_trophy asks it for the file, so each picture the case names is stored first.
  insert into storage.objects (bucket_id, name) select 'trophies', n || '.webp' from unnest(array['a','b','c','d','e','f','g','h','i']) n;
  perform tests.become(adm);

  pixel := make_trophy('Pixel Cup', null, 'a.webp', false, 16, 14) ->> 'trophy';
  if pg_temp.kind_sprite(pixel) is distinct from '{"width": 16, "height": 14}'::jsonb then raise exception 'a 16 by 14 picture is a sprite: %', pg_temp.kind_sprite(pixel); end if;

  square := make_trophy('Square', null, 'h.webp', false, 16, 16) ->> 'trophy';
  if pg_temp.kind_sprite(square) is distinct from '{"width": 16, "height": 16}'::jsonb then raise exception '16 by 16 is a sprite: %', pg_temp.kind_sprite(square); end if;
  tall := make_trophy('Tall', null, 'i.webp', false, 16, 17) ->> 'trophy';
  if jsonb_typeof(pg_temp.kind_sprite(tall)) is distinct from 'null' then raise exception '16 by 17 is not a sprite: %', pg_temp.kind_sprite(tall); end if;

  big := make_trophy('Big', null, 'b.webp', false, 48, 20) ->> 'trophy';
  if jsonb_typeof(pg_temp.kind_sprite(big)) is distinct from 'null' then raise exception '48 by 20 is not a sprite, and its sprite is JSON null: %', pg_temp.kind_sprite(big); end if;
  wide := make_trophy('Wide', null, 'c.webp', false, 17, 16) ->> 'trophy';
  if jsonb_typeof(pg_temp.kind_sprite(wide)) is distinct from 'null' then raise exception '17 by 16 is not a sprite: %', pg_temp.kind_sprite(wide); end if;
  old := make_trophy('Old', null, 'd.webp', false) ->> 'trophy';
  if jsonb_typeof(pg_temp.kind_sprite(old)) is distinct from 'null' then raise exception 'a trophy with no size is not a sprite: %', pg_temp.kind_sprite(old); end if;

  plain := make_trophy('None', null, null, false) ->> 'trophy';
  if plain is null then raise exception 'a trophy with no picture is made'; end if;

  -- Awarded: trophies_of and admin_awards' award say the same.
  award := award_trophy(pixel, a);
  item := (select t from jsonb_array_elements(trophies_of(a) -> 'awards') t where t ->> 'trophy' = pixel);
  if item -> 'sprite' is distinct from '{"width": 16, "height": 14}'::jsonb then raise exception 'trophies_of says the sprite: %', item; end if;
  item := (select x from jsonb_array_elements(admin_awards(null, 50) -> 'awards') x where x ->> 'trophy' = pixel);
  if item -> 'sprite' is distinct from '{"width": 16, "height": 14}'::jsonb then raise exception 'admin_awards'' award says the sprite: %', item; end if;

  -- An instance kind (art null) is not a sprite.
  perform award_trophy('sp-instance', a);
  item := (select t from jsonb_array_elements(trophies_of(a) -> 'awards') t where t ->> 'trophy' = 'sp-instance');
  if item is null or jsonb_typeof(item -> 'sprite') is distinct from 'null' then raise exception 'an instance kind is no sprite: %', item; end if;

  -- Refusals, in the database's own words.
  said := pg_temp.refusal($q$select make_trophy('Half', null, 'e.webp', false, 16, null)$q$);
  if said is distinct from 'a picture''s size is its width and its height' then raise exception 'half a size: %', said; end if;
  said := pg_temp.refusal($q$select make_trophy('Bare', null, null, false, 16, 16)$q$);
  if said is distinct from 'a picture''s size comes with its picture' then raise exception 'a size with no picture: %', said; end if;
  said := pg_temp.refusal($q$select make_trophy('Zero', null, 'f.webp', false, 0, 16)$q$);
  if said is distinct from 'a trophy''s picture is 1 to 48 pixels a side' then raise exception 'zero: %', said; end if;
  said := pg_temp.refusal($q$select make_trophy('Huge', null, 'g.webp', false, 16, 49)$q$);
  if said is distinct from 'a trophy''s picture is 1 to 48 pixels a side' then raise exception '49: %', said; end if;
end $$;
