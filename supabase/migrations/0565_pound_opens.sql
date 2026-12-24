-- The Pound opens (docs/plans/2026-12-21-the-pound-plan.md, Task 16; design docs/plans/2026-12-21-the-pound-design.md, sections 1, 4 and 5). Grants only, to signed-in players. No table, function or view changes.
--
--   give_up, reclaim (0550)        the caller's own character into the Pound and back. Each asks who owns the character before anything else.
--   write_letter (0545)            a letter for a waiting character, from a player who may adopt it.
--   pound_page (0555)              the characters waiting, the same for every caller.
--   punishments_now (0555, #2467)  the bans and bars on a character, for whoever holds it now.
--   placements_public (0555)       the adoptions, a character and a time, both public on the Act.
--   my_letters, my_pound (0555)    the caller's own letters and give-ups.
--
-- The page functions (0555) already ask whether their caller may read each of the three views, so they fill with no change to them.
--
-- Masks: give_up and reclaim refuse another player's character in the words they refuse no character. pound_page reads no caller, and no answer of it depends on who wrote, gave up or holds a character.
-- placements_public never says who took a character. my_letters and my_pound are filtered by auth.uid(). punishments_now answers the holder alone, and empty lists to anyone else.
-- Ways out: a waiting character is taken back by its player, adopted, or retired by an admin (0540). A letter's price comes back where its file is not ruled on (0545). Nothing here adds a state.
-- Busy instance: each read was measured with these grants on (supabase/tests/e2e/0028-cold-read-budget.ts); pound_page reads the stays open now, never the instance's past ones.
--
-- anon gets nothing. What the service alone runs (close_file, file_letters, files_due, refund_stale_files, move_mask, the adoption reads) and the Pound's tables stay as they were.

grant execute on function give_up(uuid), reclaim(uuid), write_letter(uuid, text, text), pound_page(timestamptz, uuid), punishments_now(uuid) to authenticated;
grant select on placements_public, my_letters, my_pound to authenticated;
