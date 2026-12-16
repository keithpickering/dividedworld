-- Acceptance: a retired reaction kind (docs/plans/2026-12-15-reaction-grid-plan.md, Task 2). Written from the plan's Spec before
-- the code; laid in unchanged by the build. One case, through seed_instance, react and plain inserts; it never reads the new column.
--
-- A seed that marks `meh` retired keeps its tallies and reactions, react refuses it, a plain insert of a tally or a reaction
-- naming it is refused, a seed that leaves it out says to mark it retired instead, and a seed that drops the mark offers it again.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.payload(reactions jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'cards', '[]'::jsonb, 'boards', '[]'::jsonb)
    || case when reactions is null then '{}'::jsonb else jsonb_build_object('reactions', reactions) end
$$;

create function pg_temp.kind(key text, emoji text, quadrant text, retired boolean default null) returns jsonb language sql as $$
  select jsonb_build_object('key', key, 'emoji', emoji, 'quadrant', quadrant) || case when retired then '{"retired": true}'::jsonb else '{}'::jsonb end
$$;

savepoint retired_1;
do $$
declare
  ann uuid := tests.account('rr-ann');
  bob uuid := tests.account('rr-bob');
  cat uuid := tests.account('rr-cat');
  a uuid := tests.character(ann, 'Rr Ann');
  b uuid := tests.character(bob, 'Rr Bob');
  c uuid := tests.character(cat, 'Rr Cat');
  t uuid := tests.thread('Rr thread');
  p uuid := tests.post(a, t);
  p2 uuid := tests.post(a, t);
  offered jsonb := jsonb_build_array(pg_temp.kind('up', '⬆️', 'excitedPositive'), pg_temp.kind('boo', '👻', 'excitedNegative'),
    pg_temp.kind('calm', '🌊', 'calmPositive'), pg_temp.kind('meh', '😑', 'boredNegative'), pg_temp.kind('wow', '🎆', 'excitedPositive'));
  retired jsonb := jsonb_build_array(pg_temp.kind('up', '⬆️', 'excitedPositive'), pg_temp.kind('boo', '👻', 'excitedNegative'),
    pg_temp.kind('calm', '🌊', 'calmPositive'), pg_temp.kind('meh', '😑', 'boredNegative', true), pg_temp.kind('wow', '🎆', 'excitedPositive'));
  without jsonb := jsonb_build_array(pg_temp.kind('up', '⬆️', 'excitedPositive'), pg_temp.kind('boo', '👻', 'excitedNegative'),
    pg_temp.kind('calm', '🌊', 'calmPositive'), pg_temp.kind('wow', '🎆', 'excitedPositive'));
  why text;
begin
  -- meh is offered: one player reacts to another's post, and the tally says 1.
  perform seed_instance(pg_temp.payload(offered));
  perform tests.become(bob);
  perform react(p, b, 'meh');
  perform tests.unbecome();
  if (select count from reaction_tallies where act = p and kind = 'meh') is distinct from 1 then
    raise exception 'an offered kind did not tally 1 after a reaction';
  end if;

  -- meh is retired: the seed returns, and the tally is still 1.
  perform seed_instance(pg_temp.payload(retired));
  if (select count from reaction_tallies where act = p and kind = 'meh') is distinct from 1 then
    raise exception 'seeding a kind retired changed its tally';
  end if;

  -- A third player is refused, in the words the plan names.
  perform tests.become(cat);
  why := pg_temp.refusal(format('select react(%L, %L, %L)', p, c, 'meh'));
  perform tests.unbecome();
  if why is distinct from 'the reaction "meh" is retired' then
    raise exception 'react on a retired kind was not refused in the plan''s words: %', coalesce(why, '(it went through)');
  end if;

  -- The service role or superuser cannot write a tally or a reaction naming it.
  why := pg_temp.refusal(format('insert into reaction_tallies (act, kind, count) values (%L, %L, 1)', p2, 'meh'));
  if why is null or why not like '%is retired%' then
    raise exception 'a tally insert naming a retired kind was not refused with "is retired": %', coalesce(why, '(it went through)');
  end if;
  why := pg_temp.refusal(format('insert into reactions (act, reactor_account, reactor_character, kind, slot) values (%L, %L, %L, %L, 1)', p2, cat, c, 'meh'));
  if why is null or why not like '%is retired%' then
    raise exception 'a reactions insert naming a retired kind was not refused with "is retired": %', coalesce(why, '(it went through)');
  end if;

  -- A seed that leaves meh out entirely says to retire it instead.
  why := pg_temp.refusal(format('select seed_instance(%L::jsonb)', pg_temp.payload(without)));
  if why is null or why not like '%mark it retired instead%' then
    raise exception 'a seed that dropped a used kind did not say to mark it retired instead: %', coalesce(why, '(it went through)');
  end if;

  -- Seed it again with no retired: the third player's react now goes through.
  perform seed_instance(pg_temp.payload(offered));
  perform tests.become(cat);
  why := pg_temp.refusal(format('select react(%L, %L, %L)', p, c, 'meh'));
  perform tests.unbecome();
  if why is not null then raise exception 'a kind that is offered again was still refused: %', why; end if;
end $$;
rollback to savepoint retired_1;
