-- The title bar's colors, saved (supabase/migrations/0482_titlebar_colors.sql; docs/plans/2026-12-10-window-titlebar-plan.md, Task 5; design section 6).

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
  ann uuid := tests.account('tb-ann');
  bea uuid := tests.account('tb-bea');
  said jsonb;
  booted jsonb;
begin
  perform tests.become(ann);

  -- A set color comes back lowercased.
  said := set_preferences(titlebar_from => '#AABBCC', titlebar_to => '#0A0b0C');
  if said ->> 'titlebar_from' is distinct from '#aabbcc' or said ->> 'titlebar_to' is distinct from '#0a0b0c' then raise exception 'titlebar: colors not kept lowercased: %', said; end if;

  -- A call that names neither keeps them; one that names one changes that one.
  said := set_preferences(theme => 'dusk');
  if said ->> 'titlebar_from' is distinct from '#aabbcc' or said ->> 'titlebar_to' is distinct from '#0a0b0c' then raise exception 'titlebar: a call naming neither lost them: %', said; end if;
  said := set_preferences(titlebar_to => '#112233');
  if said ->> 'titlebar_from' is distinct from '#aabbcc' or said ->> 'titlebar_to' is distinct from '#112233' then raise exception 'titlebar: one color did not change alone: %', said; end if;

  -- A bad color is refused with the hint, and nothing changes.
  if pg_temp.refusal($q$select set_preferences(titlebar_from => 'red')$q$) is distinct from 'a title bar color is #rrggbb|kayfabb.refusal' then raise exception 'titlebar: a bad color: %', pg_temp.refusal($q$select set_preferences(titlebar_from => 'red')$q$); end if;
  if pg_temp.refusal($q$select set_preferences(titlebar_to => '#12345')$q$) is distinct from 'a title bar color is #rrggbb|kayfabb.refusal' then raise exception 'titlebar: a short color was not refused'; end if;
  if pg_temp.refusal($q$select set_preferences(titlebar_from => '#12345g')$q$) is distinct from 'a title bar color is #rrggbb|kayfabb.refusal' then raise exception 'titlebar: a non-hex color was not refused'; end if;
  if (select titlebar_from from account_preferences) is distinct from '#aabbcc' then raise exception 'titlebar: a refused call changed a color'; end if;

  -- A color given with titlebar_default is refused.
  if pg_temp.refusal($q$select set_preferences(titlebar_from => '#112233', titlebar_default => true)$q$) is distinct from 'the title bar colors are chosen or put back to the defaults, not both|kayfabb.refusal' then raise exception 'titlebar: a color with titlebar_default: %', pg_temp.refusal($q$select set_preferences(titlebar_from => '#112233', titlebar_default => true)$q$); end if;
  if (select titlebar_from from account_preferences) is distinct from '#aabbcc' then raise exception 'titlebar: a refused call changed a color (default)'; end if;

  -- boot returns them, and another account cannot read them.
  booted := boot();
  if booted -> 'preferences' ->> 'titlebar_from' is distinct from '#aabbcc' or booted -> 'preferences' ->> 'titlebar_to' is distinct from '#112233' then raise exception 'titlebar: boot did not return them: %', booted -> 'preferences'; end if;
  perform tests.unbecome();
  perform tests.become(bea);
  if exists (select 1 from account_preferences where titlebar_from is not null or titlebar_to is not null) then raise exception 'titlebar: another account reads them'; end if;
  booted := boot();
  if booted -> 'preferences' ->> 'titlebar_from' is not null or booted -> 'preferences' ->> 'titlebar_to' is not null then raise exception 'titlebar: boot gave another account the colors: %', booted -> 'preferences'; end if;
  perform tests.unbecome();

  -- titlebar_default clears both.
  perform tests.become(ann);
  said := set_preferences(titlebar_default => true);
  if said -> 'titlebar_from' is distinct from 'null'::jsonb or said -> 'titlebar_to' is distinct from 'null'::jsonb then raise exception 'titlebar: titlebar_default did not clear both: %', said; end if;
  perform tests.unbecome();
end $$;
