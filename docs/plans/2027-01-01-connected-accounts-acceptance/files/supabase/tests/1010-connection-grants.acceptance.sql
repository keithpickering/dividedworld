-- Acceptance for Task 8 of docs/plans/2027-01-01-connected-accounts-plan.md, case 4: a player can call my_connections(), a visitor cannot, and neither can call
-- any other function of migration 1000.

do $$
declare
  player uuid := tests.account('cg-player');
  r text;
  f text;
begin
  if not has_function_privilege('authenticated', 'public.my_connections()', 'execute') then raise exception '4: authenticated cannot call my_connections'; end if;
  if has_function_privilege('anon', 'public.my_connections()', 'execute') then raise exception '4: anon can call my_connections'; end if;
  foreach r in array array['anon', 'authenticated'] loop
    foreach f in array array[
      'public.connection_counted(text)', 'public.begin_connection(text, text, text, text, uuid, jsonb)', 'public.take_connection(text, text)',
      'public.connection_login(text, text)', 'public.hold_claim(text, text, text, text)', 'public.connect_account(uuid, text, text, text)',
      'public.claim_connection(uuid, text)', 'public.disconnect_account(uuid, text)'
    ] loop
      if has_function_privilege(r, f, 'execute') then raise exception '4: % can call %', r, f; end if;
    end loop;
  end loop;

  perform tests.become(player);
  perform my_connections();
  perform tests.unbecome();

  perform tests.become_anon();
  begin
    perform my_connections();
    raise exception '4: anon called my_connections';
  exception when insufficient_privilege then null;
  end;
  perform tests.unbecome();
end $$;
