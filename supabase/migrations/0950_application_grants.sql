-- The application lights (docs/plans/2026-12-30-short-application-plan.md, Task 7). my_application() (0930, kept to one plan in 0941), the one read of an application, is
-- granted to a signed-in player: New character fills itself in from their own marked row, where the name they applied for was taken by the time their code was used. It takes
-- no argument and reads auth.uid()'s row alone, so it says nothing of an address or of anyone else's application. Nobody else is granted it, and no grant on the table changes.
-- save_application and name_open stay the account function's (the service role's).
-- Ways out: it adds no state; a marked row ends as 0930 says.
-- A busy instance: one row read by its account, by the index on it (0930).

grant execute on function my_application() to authenticated;
