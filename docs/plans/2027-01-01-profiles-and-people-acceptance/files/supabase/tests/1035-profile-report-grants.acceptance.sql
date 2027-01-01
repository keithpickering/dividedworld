-- Acceptance for Task 4 of docs/plans/2027-01-01-profiles-and-people-plan.md, case 1: who can call the five functions, and the holder's
-- Alerts.
--
-- The Spec does not decide, so not asserted: what Act, if any, an Alert points at; whether anyone but the holder and the reporter gets one;
-- and an Alert for a nudge.

do $$
declare
  admin_a uuid := tests.account('admin-a');
  holder uuid := tests.account('holder');
  rep uuid := tests.account('reporter');
  ch uuid := tests.character(holder, 'Spritey');
  five text[] := array['report_profile', 'decide_profile_report', 'put_back_profile', 'admin_profile_reports', 'my_profile_conduct_log'];
  f text;
  r bigint;
  d bigint;
begin
  insert into admins (account) values (admin_a);
  foreach f in array five loop
    if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f)
       or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f
                    and not has_function_privilege('authenticated', p.oid, 'execute')) then
      raise exception '1. authenticated cannot call %', f;
    end if;
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f and has_function_privilege('anon', p.oid, 'execute')) then
      raise exception '1. anon can call %', f;
    end if;
  end loop;

  perform tests.become(holder);
  perform set_profile(ch, 'Duke of Spoons', 'I collect teaspoons.', null);
  perform tests.unbecome();
  perform tests.become(rep);
  r := report_profile(ch, 'mask');
  perform tests.unbecome();
  perform tests.become(admin_a);
  perform decide_profile_report(r, '[{"outcome": "takeDown"}]', '{signature}');
  d := (select (e ->> 'decision')::bigint from jsonb_array_elements(admin_profile_reports() -> 'taken_down') e where e ->> 'character' = ch::text);
  perform tests.unbecome();
  if (select count(*) from alerts a where a.account = holder and a.kind = 'conduct') is distinct from 1
     or not exists (select 1 from alerts a where a.account = holder and a.kind = 'conduct' and a.sub = 'profileTakenDown' and a.character = ch) then
    raise exception '1. a take-down did not leave the holder one profileTakenDown Alert naming the character';
  end if;

  perform tests.become(admin_a);
  perform put_back_profile(d, 'signature');
  perform tests.unbecome();
  if (select count(*) from alerts a where a.account = holder and a.kind = 'conduct' and a.sub = 'profilePutBack' and a.character = ch) is distinct from 1 then
    raise exception '1. a put-back did not leave the holder a profilePutBack Alert';
  end if;
  if exists (select 1 from alerts a where a.account = rep and a.kind = 'conduct') then
    raise exception '1. the reporter has an Alert';
  end if;
end $$;
