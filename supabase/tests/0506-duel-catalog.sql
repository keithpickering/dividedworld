-- The duel's catalog (supabase/migrations/0506_duel_catalog.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 2), beside the plan's 0506-duel-catalog.acceptance.sql, which holds the column's
-- constraint and what seed_instance writes and refuses. This file holds:
--   * card_kinds_problem's words for each refusal, the engine's (engine/rules/instance.ts, duelProblems), one line for each effect that stands beside a duel;
--   * the false the seed sends for what a card leaves out reads as left out, and an empty string or list does not;
--   * a JSON null written straight to the column is refused.
-- The cards are this file's own (du...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- ---- card_kinds_problem, word for word ----
do $$
declare
  good constant jsonb := '{"key": "dugood", "rarity": "legendary", "play": "cast", "reaches": ["character"], "lasts": {"unit": "day", "count": 2}, "duel": {"banDays": 3, "restDays": 7}}';
  object constant text := 'card "dugood" has a duel of %s; a duel is an object of banDays and restDays';
  days constant text := 'card "dugood" has a duel with %s of %s; %s is a whole number from 1 to 365';
  got text; bad record;
begin
  got := card_kinds_problem(jsonb_build_array(good));
  perform pg_temp.expect(got is null, format('a good duel card was refused: %s', got));
  got := card_kinds_problem(jsonb_build_array(good || '{"stack": 1, "pins": false, "writes": false, "replies": false, "keeps": false, "surface": false, "addsReaction": false, "duel": {"banDays": 1, "restDays": 365}}'));
  perform pg_temp.expect(got is null, format('a good duel card with the seed''s defaults was refused: %s', got));
  got := card_kinds_problem(jsonb_build_array(good || '{"duel": null}'));
  perform pg_temp.expect(got is null, format('a null duel is no duel: %s', got));

  for bad in select * from (values
      ('{"duel": true}', format(object, 'true')),
      ('{"duel": [3,7]}', format(object, '[3,7]')),
      ('{"duel": 3}', format(object, '3')),
      ('{"duel": "3"}', format(object, '"3"')),
      ('{"duel": false, "stack": 2}', format(object, 'false')),
      ('{"duel": {"banDays": 0, "restDays": 7}}', format(days, 'banDays', '0', 'banDays')),
      ('{"duel": {"banDays": 366, "restDays": 7}}', format(days, 'banDays', '366', 'banDays')),
      ('{"duel": {"banDays": "3", "restDays": 7}}', format(days, 'banDays', '"3"', 'banDays')),
      ('{"duel": {"banDays": null, "restDays": 7}}', format(days, 'banDays', 'null', 'banDays')),
      ('{"duel": {"restDays": 7}}', format(days, 'banDays', 'none', 'banDays')),
      ('{"duel": {"banDays": 3, "restDays": 1.5}}', format(days, 'restDays', '1.5', 'restDays')),
      ('{"duel": {}}', format(days, 'banDays', 'none', 'banDays') || '; ' || format(days, 'restDays', 'none', 'restDays')),
      ('{"duel": {"banDays": 3, "restDays": 7, "days": 1}}', 'card "dugood" has a duel with days; a duel is an object of banDays and restDays alone'),
      ('{"duel": {"banDays": 3, "restDays": 7, "days": 1, "stack": 1}}', 'card "dugood" has a duel with days and stack; a duel is an object of banDays and restDays alone'),
      ('{"stack": 2}', 'card "dugood" has a duel and a stack of 2; a duel has a stack of 1'),
      ('{"stack": 2.5}', 'card "dugood" has a duel and a stack of 2.5; a duel has a stack of 1'),
      ('{"stack": "2"}', 'card "dugood" has a duel and a stack of "2"; a duel has a stack of 1'),
      ('{"reaches": ["post", "character"]}', 'card "dugood" has a duel, and a duel reaches a character alone')
    ) v(extra, words)
  loop
    got := card_kinds_problem(jsonb_build_array(good || bad.extra::jsonb));
    perform pg_temp.expect(got = bad.words, format('%s: expected %s, got %s', bad.extra, bad.words, coalesce(got, 'nothing')));
  end loop;
  got := card_kinds_problem(jsonb_build_array(good - 'reaches'));
  perform pg_temp.expect(got = 'card "dugood" has a duel, and a duel reaches a character alone', format('a duel with no reaches: %s', got));
  got := card_kinds_problem(jsonb_build_array(good || '{"play": "use", "gimmick": {"kind": "ward", "upTo": "common"}}'));
  perform pg_temp.expect(got like '%card "dugood" has a duel, and only a cast card does%', format('a Use with a duel: %s', got));
  -- A stack that is no number is no cast error.
  got := card_kinds_problem(jsonb_build_array(good || '{"stack": "lots"}'));
  perform pg_temp.expect(got is null, format('a stack that is no number: %s', got));

  -- Every effect beside it, each said.
  for bad in select * from (values
      ('{"scoresAs": true}', 'scoresAs'), ('{"scoresAs": false}', 'scoresAs'),
      ('{"skim": {"share": 0.5}}', 'a skim'), ('{"gimmick": {"kind": "ward", "upTo": "common"}}', 'a gimmick'),
      ('{"discipline": {"kind": "relief"}}', 'a discipline'), ('{"cuts": {"upTo": "rare"}}', 'cuts'),
      ('{"writes": true}', 'writes'), ('{"replies": true}', 'replies'), ('{"keeps": true}', 'keeps'),
      ('{"draws": ["one"]}', 'draws'), ('{"draws": []}', 'draws'),
      ('{"needsMessage": "Say something."}', 'needsMessage'), ('{"needsMessage": ""}', 'needsMessage')
    ) v(extra, said)
  loop
    got := card_kinds_problem(jsonb_build_array(good || bad.extra::jsonb));
    perform pg_temp.expect(strpos(coalesce(got, ''), format('card "dugood" has a duel and %s; a duel has no other effect', bad.said)) > 0, format('%s beside a duel: %s', bad.extra, coalesce(got, 'nothing')));
  end loop;
  got := card_kinds_problem(jsonb_build_array(good || '{"cuts": {"upTo": "rare"}, "keeps": true, "draws": ["one"]}'));
  perform pg_temp.expect(got like '%has a duel and cuts;%has a duel and keeps;%has a duel and draws;%', format('three effects beside a duel, each said in order: %s', got));
end $$;

-- ---- A JSON null written straight to the column ----
do $$
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dunull', 'Du Null', 'salty', 'legendary', 'cast', '{character}', interval '2 days', 'null');
  raise exception 'a JSON null was let into card_kinds.duel';
exception when check_violation then null;
end $$;
