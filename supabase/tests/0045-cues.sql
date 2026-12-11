-- The account's two cue lists (supabase/migrations/0483_effect_cues.sql; effect-cues plan, Task 1): close_cue and
-- follow_cue keep a card's key in cues_closed and cues_followed, replacing meet_card and cards_met. A key is added once
-- to its own list, a malformed one or a 65th is refused by its words, one account never writes or reads another's, a
-- visitor cannot call either function, meet_card is gone, and restore_tips empties both lists alone.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

do $$
declare
  ann uuid := tests.account('met-ann');
  bob uuid := tests.account('met-bob');
  said jsonb;
  later jsonb;
  i integer;
  bad text;
begin
  perform tests.become(ann);
  -- A first close creates the row with every other preference at its default.
  said := close_cue('whoops');
  if said -> 'cues_closed' is distinct from '["whoops"]'::jsonb or said -> 'cues_followed' is distinct from '[]'::jsonb or said ->> 'theme' is distinct from 'default' then
    raise exception 'a first close keeps the key and the defaults: %', said;
  end if;
  if said ? 'cards_met' then raise exception 'no cards_met key: %', said; end if;
  later := close_cue('whoops');
  if later is distinct from said then raise exception 'closing again changes nothing: %', later; end if;
  said := follow_cue('stick-around');
  if said -> 'cues_followed' is distinct from '["stick-around"]'::jsonb or said -> 'cues_closed' is distinct from '["whoops"]'::jsonb then raise exception 'following is the other list: %', said; end if;
  if follow_cue('4d-chess') -> 'cues_followed' is distinct from '["stick-around", "4d-chess"]'::jsonb then raise exception 'a key may open with a digit'; end if;
  said := set_preferences(smoke => 'low');
  if said -> 'cues_closed' is distinct from '["whoops"]'::jsonb or said -> 'cues_followed' is distinct from '["stick-around", "4d-chess"]'::jsonb then raise exception 'set_preferences answers both lists: %', said; end if;
  if (select cues_closed from account_preferences) is distinct from array['whoops'] then raise exception 'set_preferences changed cues_closed'; end if;

  foreach bad in array array['Whoops', '', '-up', repeat('a', 41), 'bad key'] loop
    if pg_temp.refusal(format('select close_cue(%L)', bad)) is distinct from 'a card is named in lowercase words joined by hyphens' then raise exception 'close_cue accepted %', bad; end if;
    if pg_temp.refusal(format('select follow_cue(%L)', bad)) is distinct from 'a card is named in lowercase words joined by hyphens' then raise exception 'follow_cue accepted %', bad; end if;
  end loop;
  if pg_temp.refusal($q$select close_cue(null)$q$) is distinct from 'a card is named in lowercase words joined by hyphens' then raise exception 'a null key'; end if;
  if pg_temp.refusal($q$select follow_cue(null)$q$) is distinct from 'a card is named in lowercase words joined by hyphens' then raise exception 'a null key followed'; end if;

  -- The 65th key of each list is refused by its own words; a key already held still answers.
  for i in 2..64 loop perform close_cue('card-' || i); end loop;
  for i in 3..64 loop perform follow_cue('card-' || i); end loop;
  if cardinality((select cues_closed from account_preferences)) is distinct from 64 or cardinality((select cues_followed from account_preferences)) is distinct from 64 then raise exception 'each list holds 64'; end if;
  if pg_temp.refusal($q$select close_cue('one-too-many')$q$) is distinct from 'at most 64 cues are kept as closed' then raise exception 'the 65th closed'; end if;
  if pg_temp.refusal($q$select follow_cue('one-too-many')$q$) is distinct from 'at most 64 cues are kept as followed' then raise exception 'the 65th followed'; end if;
  if cardinality((select cues_closed from account_preferences)) is distinct from 64 then raise exception 'the refused key was kept'; end if;
  if close_cue('whoops') -> 'cues_closed' is null or follow_cue('4d-chess') -> 'cues_followed' is null then raise exception 'a held key is accepted at the cap'; end if;
  -- meet_card is gone.
  if pg_temp.refusal($q$select meet_card('whoops')$q$) not like '%function meet_card(unknown) does not exist%' then raise exception 'meet_card still exists'; end if;
  perform tests.unbecome();

  -- Another account: reads nothing of ann's, and its own meetings never touch hers.
  perform tests.become(bob);
  if exists (select 1 from account_preferences where account = ann) or (select count(*) from account_preferences) is distinct from 0 then raise exception 'another account read the cues'; end if;
  said := follow_cue('whoops');
  if said -> 'cues_followed' is distinct from '["whoops"]'::jsonb or said -> 'cues_closed' is distinct from '[]'::jsonb then raise exception 'bob followed one cue: %', said; end if;
  perform close_cue('autocorrect');
  -- Forgetting empties the caller's own set alone.
  said := restore_tips();
  if said -> 'cues_closed' is distinct from '[]'::jsonb or said -> 'cues_followed' is distinct from '[]'::jsonb or said ->> 'tips' is distinct from 'on' then raise exception 'restoring empties both lists: %', said; end if;
  if restore_tips() is distinct from said then raise exception 'forgetting an empty set answers the same'; end if;
  -- A key of 40 characters, the longest, is kept by each.
  if close_cue(repeat('a', 40)) -> 'cues_closed' is distinct from to_jsonb(array[repeat('a', 40)]) or follow_cue(repeat('b', 40)) -> 'cues_followed' is distinct from to_jsonb(array[repeat('b', 40)]) then raise exception 'a 40-character key is accepted'; end if;
  perform restore_tips();
  if (select count(*) from account_preferences) is distinct from 1 then raise exception 'an account reads its own row alone'; end if;
  perform tests.unbecome();
  if cardinality((select cues_closed from account_preferences where account = ann)) is distinct from 64 or cardinality((select cues_followed from account_preferences where account = ann)) is distinct from 64 then raise exception 'bob forgot ann''s cues'; end if;

  -- The column is read through the 0019 policy, by its own account alone.
  perform tests.become(ann);
  if (select count(*) from account_preferences where cues_closed is not null and cues_followed is not null) is distinct from 1 then raise exception 'ann reads her own row alone'; end if;
  perform tests.unbecome();

  -- A visitor cannot call either: refused by the grant.
  perform tests.become_anon();
  if pg_temp.refusal($q$select close_cue('whoops')$q$) is distinct from 'permission denied for function close_cue' then raise exception 'a visitor could call close_cue'; end if;
  if pg_temp.refusal($q$select follow_cue('whoops')$q$) is distinct from 'permission denied for function follow_cue' then raise exception 'a visitor could call follow_cue'; end if;
  if pg_temp.refusal($q$select restore_tips()$q$) is distinct from 'permission denied for function restore_tips' then raise exception 'a visitor could call restore_tips'; end if;
  perform tests.unbecome();
end $$;
