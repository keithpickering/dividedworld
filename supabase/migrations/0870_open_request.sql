-- Whether any of some posts has a request still waiting (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7). A request to the staff is never passed over, and most are not known to be requests until a turn
-- rules on one; a conferred one is on record, waiting on the Boss, and another Mod asked about the same post may still rule on it (staff_requests is unique by (staff, request_act)). The summons run offers no
-- pass to a turn that answers such a post. Additive: the deployed functions read nothing new.
--
-- The way in is the queue (staff_requests_open, 0424), which holds only what waits, and each row's request by its key: a post has no index of its own that leads to its requests (unique is (staff, request_act)).
-- At a busy instance's scale the cost is one probe for each request that waits, which the days a request waits (staffRequests.daysMost) bound, and nothing for any ruled in the past. A scalar subquery, so that no
-- stale statistic can turn it into a read of every request ever made. Masks: it says of public posts only whether a request on them waits; no asker is read.

create function public.open_request(answers uuid[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from staff_requests_open o where (select q.request_act from staff_requests q where q.id = o.request) = any (open_request.answers))
$$;
revoke all on function public.open_request(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.open_request(uuid[]) to service_role;
