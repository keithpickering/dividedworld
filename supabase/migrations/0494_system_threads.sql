-- Which threads are on The System's board (docs/plans/2026-12-17-system-thread-spins-plan.md, Task 1).
--
-- The chatter pool picks a signal to answer and asks which of its signals' threads are on The System's board, where it
-- never replies: a thread there is spun out of instead. system_threads(ids) answers that for a list of thread ids: the
-- distinct ids among them whose thread's board has is_system, in ascending uuid order. An id that is no thread, or is
-- on a board without is_system, is left out; a null inside the list is ignored; a null or empty list gives the empty
-- array, never SQL null. It reads threads and boards by primary key alone (the thread by its id, its board by the
-- board's id), so its cost grows with the length of the list and not with how many threads or Acts an instance holds.
-- Security definer, stable, the service role alone (the pool runs as it); anon and authenticated cannot execute it.
--
-- Masks: the answer is computed from a thread's board alone, which is public; nothing here reads a caller, a
-- character's owner, a class or who reacted. Ways out: it has no state, so there is no way out to name.

create function public.system_threads(ids uuid[]) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(t.id order by t.id), '{}'::uuid[])
    from threads t
    join boards b on b.id = t.board
   where t.id = any (coalesce(ids, '{}'::uuid[])) and b.is_system
$$;
revoke execute on function public.system_threads(uuid[]) from public, anon, authenticated;
grant execute on function public.system_threads(uuid[]) to service_role;
