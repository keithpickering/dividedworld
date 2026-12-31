-- Players from before are not welcomed again (docs/plans/2026-12-30-short-application-plan.md, Task 5). The welcome is now for every account with no welcomed_at (0068_tips.sql), with a character or not, where it was
-- only for one with none, and the tour waits on the welcome. So each account that holds a character, retired or waiting in the Pound included, and has no welcomed_at is marked as having seen it, with the tour's three
-- tips (the keys 0068's replay_tour forgets) beside what it had seen. An account with no preferences row gets one at the defaults. An account with no character is left for the welcome, and one already welcomed is left
-- wholly as it was, its tour included. A character is its owner's now (characters.owner, 0514): a player whose mask was adopted and who holds no other is not marked, and a staff character has no account.
--
-- tips_seen holds at most 64 keys (0068, tip_keys_ok): the tour's three go last, and where they would pass that the oldest of the others give way.
--
-- Run again it changes nothing: every account it marked has a welcomed_at. A project with no players has no character and nothing is written.
-- Ways out: welcomed_at has none and needs none (0068); the tour's tips come back by replay_tour (Settings).
-- Masks: who holds a character is private. It is read here once, to write each account's own row, which that account alone reads.
-- Busy instance: one pass over characters, and one row written for each account that holds one.

insert into account_preferences as p (account, welcomed_at, tips_seen)
select distinct c.owner, now(), array['tour-plate', 'tour-orbs', 'tour-hand'] from characters c where c.owner is not null
on conflict (account) do update set
  welcomed_at = excluded.welcomed_at,
  tips_seen = (
    select t.others[greatest(cardinality(t.others) - 60, 1):] || excluded.tips_seen
    from (select array(select k from unnest(p.tips_seen) with ordinality u(k, n) where k <> all (excluded.tips_seen) order by n) as others) t)
  where p.welcomed_at is null;
