-- The Captions preference, saved (supabase/migrations/0483_caption_levels.sql; docs/plans/2026-12-11-caption-levels-design.md, sections 2.2, 2.6 and 4).

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare hint text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics hint = pg_exception_hint;
  return sqlerrm || '|' || coalesce(hint, '');
end $$;

do $$
declare
  ann uuid := tests.account('cap-ann');
  bea uuid := tests.account('cap-bea');
  said jsonb;
  v text;
begin
  perform tests.become(ann);

  -- The first save, naming nothing about captions, lands on the default.
  said := set_preferences(theme => 'dusk');
  if said ->> 'captions' is distinct from 'important' then raise exception 'captions: the default is important: %', said; end if;

  -- Each value is saved and answered.
  foreach v in array array['off', 'all', 'important'] loop
    said := set_preferences(captions => v);
    if said ->> 'captions' is distinct from v or (select captions from account_preferences) is distinct from v then raise exception 'captions: % not saved: %', v, said; end if;
  end loop;

  -- A value that is not a level is refused with the hint, and nothing changes.
  perform set_preferences(captions => 'all');
  if pg_temp.refusal($q$select set_preferences(captions => 'loud')$q$) is distinct from 'captions are off, important or all|kayfabb.refusal' then raise exception 'captions: a bad value: %', pg_temp.refusal($q$select set_preferences(captions => 'loud')$q$); end if;
  if (select captions from account_preferences) is distinct from 'all' then raise exception 'captions: a refused call changed it'; end if;

  -- A call with no captions keeps the saved one.
  said := set_preferences(motion => 'reduce');
  if said ->> 'captions' is distinct from 'all' then raise exception 'captions: a call naming neither lost it: %', said; end if;

  -- The table refuses a value outside the three, whatever wrote it.
  if pg_temp.refusal($q$update account_preferences set captions = 'loud'$q$) is null then raise exception 'captions: the column took a bad value'; end if;

  -- boot returns it to its own account only.
  if boot() -> 'preferences' ->> 'captions' is distinct from 'all' then raise exception 'captions: boot did not return it: %', boot() -> 'preferences'; end if;
  perform tests.unbecome();
  perform tests.become(bea);
  if exists (select 1 from account_preferences where captions <> 'important') then raise exception 'captions: another account reads them'; end if;
  if boot() -> 'preferences' ->> 'captions' is not null and boot() -> 'preferences' ->> 'captions' <> 'important' then raise exception 'captions: boot gave another account the level'; end if;
  perform tests.unbecome();
end $$;
