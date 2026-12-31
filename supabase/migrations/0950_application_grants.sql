-- The application lights (docs/plans/2026-12-30-short-application-plan.md, Task 7). my_application() (0930), the one read of an application, is granted to a signed-in
-- player: New character fills itself in from their own marked row, where the name they applied for was taken by the time their code was used. It takes no argument and
-- reads auth.uid()'s row alone, so it says nothing of an address or of anyone else's application. Nobody else is granted it, and no grant on the table changes.
-- It is written again here in PL/pgSQL with one kept plan and no JIT, as every read a client calls is (docs/plans/2026-11-13-plan-once-design.md); its answer is 0930's.
-- save_application and name_open stay the account function's (the service role's).
-- Ways out: it adds no state; a marked row ends as 0930 says.
-- A busy instance: one row read by its account, by the index on it (0930).

create or replace function my_application() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (select jsonb_build_object('name', a.name, 'class', a.class, 'pronouns', a.pronouns) from applications a where a.account = auth.uid() and a.expires_at > now());
end $$;
grant execute on function my_application() to authenticated;
