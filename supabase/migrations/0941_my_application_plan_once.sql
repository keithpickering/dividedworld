-- my_application (0930) as every read the client calls is written: plpgsql with one kept plan and no JIT (docs/plans/2026-11-13-plan-once-design.md, section 3; its check is
-- supabase/tests/0320-client-reads-plan-once.sql). What it answers, whom it answers and the row it reads are 0930's. It is still granted to NOBODY: replacing a function keeps its
-- grants, and the lift (0950) grants it. Run again it changes nothing. Busy instance: one row by its account's index, as before.
create or replace function my_application() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (select jsonb_build_object('name', a.name, 'class', a.class, 'pronouns', a.pronouns) from applications a where a.account = auth.uid() and a.expires_at > now());
end $$;
