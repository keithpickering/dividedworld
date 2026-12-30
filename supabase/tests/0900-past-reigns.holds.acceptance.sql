-- A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 1): what show_trophies already does and keeps doing, spec 9 (a held belt is taken) and spec 10
-- (an award both of a lost belt and taken back is refused as taken back).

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

select tests.unbecome();
insert into settings (key, value) values ('cosmetics', '{"gear": {"wornMost": 3, "reach": 0.4}, "trophies": {"shownMost": 3}, "events": {"windowMinutes": 15, "dayMost": 4, "outcomes": {"line": 70, "gear": 20, "card": 10}, "gearRarity": {"common": 80}, "cardRarity": {"common": 80}}}')
  on conflict (key) do update set value = excluded.value;
insert into trophy_kinds (key, name, line, belt) values ('ph-belt', 'The Belt', 'One at a time.', true), ('ph-pet', 'Pet', null, false);

do $$
declare
  ann uuid := tests.account('ph-ann'); bob uuid := tests.account('ph-bob'); boss uuid := tests.account('ph-boss');
  a uuid := tests.character(ann, 'Ph Ann'); b uuid := tests.character(bob, 'Ph Bob');
  belt uuid; pet uuid; said text;
begin
  insert into admins (account) values (boss);
  perform tests.become(boss);
  belt := (award_trophy('ph-belt', a) ->> 'award')::uuid;
  pet := (award_trophy('ph-pet', a) ->> 'award')::uuid;
  perform tests.become_service();
  perform show_trophies(ann, a, array[belt, pet]);
  perform tests.unbecome();
  if (select string_agg(s.award::text, ',' order by s.position) from trophies_shown s where s.character = a) is distinct from belt::text || ',' || pet::text then
    raise exception 'a held belt is taken into the saved choice';
  end if;

  perform tests.become(boss);
  perform award_trophy('ph-belt', b);
  perform reverse_award(belt);
  perform tests.become_service();
  said := pg_temp.refusal(format('select show_trophies(%L, %L, %L)', ann, a, array[belt]));
  if said is distinct from 'that trophy has been taken back' then raise exception 'a lost belt that was taken back is refused as taken back: %', coalesce(said, '(it was taken)'); end if;
  perform tests.unbecome();
end $$;
