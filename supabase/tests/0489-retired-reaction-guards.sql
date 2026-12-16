-- The builder's own case for retired reaction kinds (supabase/migrations/0489_retired_reactions.sql), beside the plan's acceptance file: the column itself, the flag a seed writes and clears,
-- the guard on a plain insert for an instance kind only (a post-local `x-` kind is untouched), and the refusal of a dropped used kind keeping its SQLSTATE.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create function pg_temp.payload(reactions jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'cards', '[]'::jsonb, 'boards', '[]'::jsonb)
    || case when reactions is null then '{}'::jsonb else jsonb_build_object('reactions', reactions) end
$$;

create function pg_temp.kind(key text, emoji text, quadrant text, retired boolean default null) returns jsonb language sql as $$
  select jsonb_build_object('key', key, 'emoji', emoji, 'quadrant', quadrant) || case when retired then '{"retired": true}'::jsonb else '{}'::jsonb end
$$;

savepoint guards_1;
do $$
declare
  ann uuid := tests.account('rg-ann');
  bob uuid := tests.account('rg-bob');
  a uuid := tests.character(ann, 'Rg Ann');
  b uuid := tests.character(bob, 'Rg Bob');
  t uuid := tests.thread('Rg thread');
  p uuid := tests.post(a, t);
  up jsonb := pg_temp.kind('up', '⬆️', 'excitedPositive');
  boo jsonb := pg_temp.kind('boo', '👻', 'excitedNegative');
  calm jsonb := pg_temp.kind('calm', '🌊', 'calmPositive');
  why text;
  hint text;
  p2 uuid := tests.post(a, t, 'A post standing in for the card that adds a local kind.');
begin
  -- A kind seeded without the flag is not retired; the column is false.
  perform seed_instance(pg_temp.payload(jsonb_build_array(up, boo, calm, pg_temp.kind('meh', '😑', 'boredNegative'))));
  if (select retired from reaction_kinds where key = 'meh') is distinct from false then raise exception 'a kind seeded with no flag was retired'; end if;
  -- The flag is written, and a later seed without it clears it.
  perform seed_instance(pg_temp.payload(jsonb_build_array(up, boo, calm, pg_temp.kind('meh', '😑', 'boredNegative', true))));
  if (select retired from reaction_kinds where key = 'meh') is distinct from true then raise exception 'the retired flag was not written'; end if;
  perform seed_instance(pg_temp.payload(jsonb_build_array(up, boo, calm, pg_temp.kind('meh', '😑', 'boredNegative'))));
  if (select retired from reaction_kinds where key = 'meh') is distinct from false then raise exception 'a seed without the flag did not clear it'; end if;
  perform seed_instance(pg_temp.payload(jsonb_build_array(up, boo, calm, pg_temp.kind('meh', '😑', 'boredNegative', true))));
  -- A plain insert naming the retired kind is refused with 22023, for a reaction and a tally.
  why := pg_temp.refusal(format('insert into reactions (act, reactor_account, reactor_character, kind, slot) values (%L, %L, %L, ''meh'', 1)', p, bob, b));
  if why is null or why not like '22023 %is retired%' then raise exception 'a reaction of a retired kind was not refused with 22023: %', why; end if;
  why := pg_temp.refusal(format('insert into reaction_tallies (act, kind, count) values (%L, ''meh'', 1)', p));
  if why is null or why not like '22023 %is retired%' then raise exception 'a tally of a retired kind was not refused with 22023: %', why; end if;
  -- An offered kind still goes in.
  insert into reactions (act, reactor_account, reactor_character, kind, slot) values (p, bob, b, 'up', 1);
  insert into reaction_tallies (act, kind, count) values (p, 'up', 1);
  -- react refuses it as a refusal (the hint the screens read), as the plan words it.
  perform tests.become(bob);
  begin
    perform react(p, b, 'meh');
    raise exception 'react of a retired kind went through';
  exception when others then
    get stacked diagnostics hint = pg_exception_hint;
    if sqlstate is distinct from '22023' or sqlerrm is distinct from 'the reaction "meh" is retired' then raise exception 'react of a retired kind was refused wrongly: % %', sqlstate, sqlerrm; end if;
  end;
  perform tests.unbecome();
  if hint is distinct from 'kayfabb.refusal' then raise exception 'react of a retired kind carried the hint %, not kayfabb.refusal', hint; end if;
  -- A post-local kind is not the instance's, so retirement does not touch it: one a card added to the post (its row, as 0359 writes it) goes in while meh is retired.
  insert into post_reaction_kinds (post, key, emoji, quadrant, play) values (p, 'x-1f480', '💀', 'excitedNegative', p2);
  insert into reactions (act, reactor_account, reactor_character, kind, slot) values (p, bob, b, 'x-1f480', 2);
  insert into reaction_tallies (act, kind, count) values (p, 'x-1f480', 1);
  -- An unknown kind keeps its own refusal.
  why := pg_temp.refusal(format('insert into reaction_tallies (act, kind, count) values (%L, ''nowhere'', 1)', p));
  if why is null or why not like '23503 %' then raise exception 'an unknown kind lost its refusal: %', why; end if;
  -- A used kind that the list drops is still refused, with its SQLSTATE and the kind named, and now says how to keep it.
  why := pg_temp.refusal(format('select seed_instance(%L::jsonb)', pg_temp.payload(jsonb_build_array(boo, calm))));
  if why is null or why not like '22023 %up (1 reactions)%' or why not like '%mark it retired instead' then raise exception 'a dropped used kind was not refused as planned: %', why; end if;
end $$;
rollback to savepoint guards_1;
