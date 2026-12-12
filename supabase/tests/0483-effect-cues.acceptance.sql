-- The account's two cue lists (the effect-cues plan, Task 1): close_cue and follow_cue keep a card's key in
-- account_preferences.cues_closed and cues_followed, replacing meet_card and cards_met. A key is added once, a malformed
-- one or a 65th is refused by its words, set_preferences leaves both lists alone, restore_tips empties them, boot() holds
-- them, a visitor cannot call either function, and one account never reads or writes another's.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

do $$
declare
  ann uuid := tests.account('cue-ann');
  bob uuid := tests.account('cue-bob');
  said jsonb;
  later jsonb;
  base jsonb;
  booted jsonb;
  i integer;
  malformed constant text := 'a card is named in lowercase words joined by hyphens';
  bad text;
begin
  perform tests.become(ann);
  -- A first close creates the row: the key in cues_closed, nothing followed, every other preference at its default, and no cards_met.
  said := close_cue('whoops');
  if said -> 'cues_closed' is distinct from '["whoops"]'::jsonb then raise exception 'a first close keeps the key: %', said; end if;
  if said -> 'cues_followed' is distinct from '[]'::jsonb then raise exception 'a first close follows nothing: %', said; end if;
  if said ? 'cards_met' then raise exception 'the answer has no cards_met key: %', said; end if;
  -- The other keys are at their defaults: another fresh account's answer, less the two lists, is the same.
  perform tests.unbecome();
  perform tests.become(bob);
  base := set_preferences();
  perform tests.unbecome();
  if base ? 'cards_met' then raise exception 'a fresh account answers no cards_met: %', base; end if;
  if (said - 'cues_closed' - 'cues_followed') is distinct from (base - 'cues_closed' - 'cues_followed') then raise exception 'every other key is at its default: % against %', said, base; end if;
  perform tests.become(ann);

  -- Closing again changes nothing, and answers the same.
  later := close_cue('whoops');
  if later is distinct from said then raise exception 'closing a cue again answers the same: %', later; end if;
  if (select cues_closed from account_preferences) is distinct from array['whoops'] then raise exception 'a key closed twice is kept once'; end if;

  -- Following is the other list, and leaves the first alone.
  said := follow_cue('autocorrect');
  if said -> 'cues_followed' is distinct from '["autocorrect"]'::jsonb then raise exception 'following keeps the key: %', said; end if;
  if said -> 'cues_closed' is distinct from '["whoops"]'::jsonb then raise exception 'following leaves the closed list as it was: %', said; end if;
  -- A key may open with a digit.
  said := follow_cue('4d-chess');
  if said -> 'cues_followed' is distinct from '["autocorrect", "4d-chess"]'::jsonb then raise exception 'a key opening with a digit is kept: %', said; end if;

  -- set_preferences leaves both lists as they were, and answers them.
  said := set_preferences(smoke => 'low');
  if said -> 'cues_closed' is distinct from '["whoops"]'::jsonb or said -> 'cues_followed' is distinct from '["autocorrect", "4d-chess"]'::jsonb then
    raise exception 'set_preferences answers both lists as they were: %', said;
  end if;
  if (select cues_closed from account_preferences) is distinct from array['whoops'] or (select cues_followed from account_preferences) is distinct from array['autocorrect', '4d-chess'] then
    raise exception 'set_preferences changed a list';
  end if;

  -- A malformed key is refused by its words, by either function.
  foreach bad in array array[$q$'Whoops'$q$, $q$''$q$, 'null', $q$'-up'$q$, $q$repeat('a', 41)$q$, $q$'bad key'$q$] loop
    if pg_temp.refusal('select close_cue(' || bad || ')') is distinct from malformed then raise exception 'close_cue(%) was not refused by its words', bad; end if;
    if pg_temp.refusal('select follow_cue(' || bad || ')') is distinct from malformed then raise exception 'follow_cue(%) was not refused by its words', bad; end if;
  end loop;

  -- The 65th closed key is refused; the list stays at 64, and a key already held still answers.
  for i in 2..64 loop perform close_cue('card-' || i); end loop;
  if cardinality((select cues_closed from account_preferences)) is distinct from 64 then raise exception 'the closed list holds 64'; end if;
  if pg_temp.refusal($q$select close_cue('one-too-many')$q$) is distinct from 'at most 64 cues are kept as closed' then raise exception 'the 65th closed key was not refused by its words'; end if;
  if cardinality((select cues_closed from account_preferences)) is distinct from 64 then raise exception 'the refused key was kept as closed'; end if;
  if close_cue('whoops') -> 'cues_closed' is null then raise exception 'a closed key already held is still accepted at the cap'; end if;
  -- The followed list has its own cap.
  for i in 3..64 loop perform follow_cue('card-' || i); end loop;
  if cardinality((select cues_followed from account_preferences)) is distinct from 64 then raise exception 'the followed list holds 64'; end if;
  if pg_temp.refusal($q$select follow_cue('one-too-many')$q$) is distinct from 'at most 64 cues are kept as followed' then raise exception 'the 65th followed key was not refused by its words'; end if;
  if cardinality((select cues_followed from account_preferences)) is distinct from 64 then raise exception 'the refused key was kept as followed'; end if;
  if follow_cue('autocorrect') -> 'cues_followed' is null then raise exception 'a followed key already held is still accepted at the cap'; end if;

  -- boot() holds both lists as the row holds them, and no cards_met.
  booted := boot() -> 'preferences';
  if booted -> 'cues_closed' is distinct from to_jsonb((select cues_closed from account_preferences)) then raise exception 'boot holds the closed list as the row holds it: %', booted -> 'cues_closed'; end if;
  if booted -> 'cues_followed' is distinct from to_jsonb((select cues_followed from account_preferences)) then raise exception 'boot holds the followed list as the row holds it'; end if;
  if booted ? 'cards_met' then raise exception 'boot holds no cards_met'; end if;
  perform tests.unbecome();

  -- Another account (what it can do is [holds]-shaped as a whole: it is asserted here with the rest of the one case).
  perform tests.become(bob);
  if exists (select 1 from account_preferences where account = ann) then raise exception 'another account read the cue lists'; end if;
  said := close_cue('whoops');
  if said -> 'cues_closed' is distinct from '["whoops"]'::jsonb or said -> 'cues_followed' is distinct from '[]'::jsonb then raise exception 'bob closed one cue, and has followed none: %', said; end if;
  said := follow_cue('graffiti');
  if said -> 'cues_followed' is distinct from '["graffiti"]'::jsonb then raise exception 'bob followed one cue: %', said; end if;
  -- Putting the tips back empties the caller's own lists alone.
  said := restore_tips();
  if said -> 'cues_closed' is distinct from '[]'::jsonb or said -> 'cues_followed' is distinct from '[]'::jsonb then raise exception 'restoring the tips empties both lists: %', said; end if;
  if said ->> 'tips' is distinct from 'on' or said -> 'tips_seen' is distinct from '[]'::jsonb then raise exception 'restoring the tips turns them on and forgets what was seen: %', said; end if;
  if restore_tips() is distinct from said then raise exception 'restoring again answers the same'; end if;
  if (select count(*) from account_preferences) is distinct from 1 then raise exception 'an account reads its own row alone'; end if;
  perform tests.unbecome();
  if cardinality((select cues_closed from account_preferences where account = ann)) is distinct from 64 or cardinality((select cues_followed from account_preferences where account = ann)) is distinct from 64 then
    raise exception 'bob changed ann''s lists';
  end if;

  -- meet_card and the column are gone.
  begin
    perform meet_card('whoops');
    raise exception 'meet_card still answers';
  exception when undefined_function then null;
  end;
  if exists (select 1 from information_schema.columns where table_name = 'account_preferences' and column_name = 'cards_met') then raise exception 'account_preferences.cards_met is gone'; end if;

  -- A visitor cannot call either: refused by the grant.
  perform tests.become_anon();
  if pg_temp.refusal($q$select close_cue('whoops')$q$) is distinct from 'permission denied for function close_cue' then raise exception 'a visitor could call close_cue'; end if;
  if pg_temp.refusal($q$select follow_cue('whoops')$q$) is distinct from 'permission denied for function follow_cue' then raise exception 'a visitor could call follow_cue'; end if;
  perform tests.unbecome();
end $$;
