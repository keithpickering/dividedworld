-- Acceptance for Task 2 of docs/plans/2027-01-01-connected-accounts-plan.md, cases 1 to 12: the database holds connections. One file, one case: it raises an
-- exception, naming the case, when a check fails.
--
-- "Now" is fixed for the file's transaction, so what is "an hour on" is made by moving a row's own time back: connection_attempts.expires_at,
-- connection_claims.expires_at and connection_partings.at, the columns the plan gives.
--
-- Not decided by the Spec, so not asserted: what a disconnect's
-- flag or mail does for an account that is barred, the pruning of register_attempts, and the order among providers connected at one moment.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The service's calls, each made as the service.
create function pg_temp.connect(acct uuid, provider text, subject text, fp text default null) returns text language plpgsql as $$
declare r text;
begin
  perform tests.become_service();
  select connect_account(acct, provider, subject, coalesce(fp, 'connect:' || provider || ':' || subject)) into r;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.login_of(provider text, subject text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  select connection_login(provider, subject) into r;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.disconnect(acct uuid, provider text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform tests.become_service();
  select disconnect_account(acct, provider) into r;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.begin_(state_key text, hold_key text, purpose text default 'sign-in', acct uuid default null) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform begin_connection(state_key, hold_key, 'discord', purpose, acct, '{"verifier": "kept"}'::jsonb);
  perform tests.unbecome();
end $$;
create function pg_temp.take(state_key text, hold_key text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  select take_connection(state_key, hold_key) into r;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.hold(claim_key text, subject text) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform hold_claim(claim_key, 'discord', subject, 'connect:discord:' || subject);
  perform tests.unbecome();
end $$;
create function pg_temp.claim(acct uuid, claim_key text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  select claim_connection(acct, claim_key) into r;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.counted(ip_key text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform tests.become_service();
  select connection_counted(ip_key) into r;
  perform tests.unbecome();
  return r;
end $$;

create function pg_temp.mails(acct uuid, tmpl text) returns integer language sql as $$
  select count(*)::integer from mail_outbox where account = acct and template = tmpl
$$;
-- The open 'connection' flags of a pair, whichever order the two are given in.
create function pg_temp.flags(x uuid, y uuid) returns integer language sql as $$
  select count(*)::integer from link_flags f where f.signal = 'connection' and f.a = least(x, y) and f.b = greatest(x, y)
    and not exists (select 1 from link_flag_closes c where c.flag = f.id)
$$;
create function pg_temp.all_flags() returns integer language sql as $$ select count(*)::integer from link_flags where signal = 'connection' $$;

-- 1. Connect.
do $$
declare
  one uuid := tests.account('cn-one');
  got jsonb;
begin
  perform pg_temp.expect(pg_temp.connect(one, 'discord', '1001') = 'connected', '1: a free pair is not connected');
  got := pg_temp.login_of('discord', '1001');
  perform pg_temp.expect(got = jsonb_build_object('login', one, 'email', 'cn-one@test.invalid'), format('1: connection_login gave %s', got));
  update auth.users set email = 'cn-one-moved@test.invalid' where id = one;
  got := pg_temp.login_of('discord', '1001');
  perform pg_temp.expect(got ->> 'email' = 'cn-one-moved@test.invalid', format('1: a changed address does not show: %s', got));
  perform pg_temp.expect(pg_temp.login_of('discord', '1999') is null, '1: a subject nobody holds has a login');
end $$;

-- 2. Again and again.
do $$
declare
  two uuid := tests.account('cn-two');
  before jsonb;
begin
  perform pg_temp.expect(pg_temp.connect(two, 'discord', '2001') = 'connected', '2: not connected');
  update connections set at = now() - interval '5 days' where account = two;
  select to_jsonb(c) into before from connections c where c.account = two;
  perform pg_temp.expect(pg_temp.connect(two, 'discord', '2001') = 'same', '2: the same call is not same');
  perform pg_temp.expect((select to_jsonb(c) from connections c where c.account = two) = before, '2: the same call changed the connection');
  perform pg_temp.expect(pg_temp.connect(two, 'discord', '2002') = 'full', '2: a second subject of the provider is not full');
  perform pg_temp.expect(pg_temp.login_of('discord', '2001') ->> 'login' = two::text, '2: the first does not stand');
  perform pg_temp.expect(pg_temp.login_of('discord', '2002') is null, '2: the second was connected');
  perform pg_temp.expect(pg_temp.connect(two, 'atproto', 'did:plc:two') = 'connected', '2: another provider is not connected');
end $$;

-- 3. Held.
do $$
declare
  ann uuid := tests.account('cn-held-a');
  bee uuid := tests.account('cn-held-b');
  cat uuid := tests.account('cn-held-c');
  dot uuid := tests.account('cn-held-d');
  got jsonb;
begin
  perform pg_temp.connect(ann, 'discord', '3001');
  perform pg_temp.expect(pg_temp.connect(bee, 'discord', '3001') = 'held', '3: a held subject is not held');
  perform pg_temp.expect(pg_temp.login_of('discord', '3001') ->> 'login' = ann::text, '3: the holder changed');
  perform pg_temp.expect(not exists (select 1 from connections where account = bee), '3: the refused account has a connection');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 1, format('3: %s open flags for the pair', pg_temp.flags(ann, bee)));
  select f.evidence into got from link_flags f where f.signal = 'connection' and f.a = least(ann, bee) and f.b = greatest(ann, bee);
  perform pg_temp.expect(got = '{"provider": "discord"}'::jsonb, format('3: the evidence is %s', got));
  perform pg_temp.expect(pg_temp.connect(bee, 'discord', '3001') = 'held', '3: a second try is not held');
  perform pg_temp.expect((select count(*) from link_flags f where f.signal = 'connection' and f.a = least(ann, bee) and f.b = greatest(ann, bee)) = 1, '3: a second try raised another flag');

  insert into known_links (a, b) values (least(cat, dot), greatest(cat, dot));
  perform pg_temp.connect(cat, 'discord', '3002');
  perform pg_temp.expect(pg_temp.connect(dot, 'discord', '3002') = 'held', '3: a known pair is not held');
  perform pg_temp.expect(pg_temp.flags(cat, dot) = 0, '3: a known pair was flagged');
end $$;

-- 4. Disconnect.
do $$
declare
  one uuid := tests.account('cn-four');
  before integer := pg_temp.all_flags();
begin
  perform pg_temp.connect(one, 'discord', '4001');
  perform pg_temp.expect(pg_temp.disconnect(one, 'discord') is true, '4: a disconnect is not true');
  perform pg_temp.expect(pg_temp.login_of('discord', '4001') is null, '4: still signs in');
  perform pg_temp.expect(pg_temp.disconnect(one, 'discord') is false, '4: a second disconnect is not false');
  perform pg_temp.expect(pg_temp.connect(one, 'discord', '4001') = 'connected', '4: the same account cannot connect it again');
  perform pg_temp.expect(pg_temp.all_flags() = before, '4: connecting it again raised a flag');
end $$;

-- 5. Moved. The default linkSignals.networkDays is 30; then 5, from the settings.
do $$
declare
  ann uuid := tests.account('cn-moved-a');
  bee uuid := tests.account('cn-moved-b');
  pair record;
begin
  delete from settings where key = 'linkSignals';
  perform pg_temp.connect(ann, 'discord', '5001');
  perform pg_temp.disconnect(ann, 'discord');
  perform pg_temp.expect(pg_temp.connect(bee, 'discord', '5001') = 'connected', '5: a parted subject is not connected');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 1, format('5: %s flags for a move', pg_temp.flags(ann, bee)));
  perform pg_temp.expect((select f.evidence from link_flags f where f.signal = 'connection' and f.a = least(ann, bee) and f.b = greatest(ann, bee)) = '{"provider": "discord"}'::jsonb, '5: the evidence of a move');

  for pair in
    select * from (values (null::integer, 29, 1, '5002'), (null, 31, 0, '5003'), (5, 4, 1, '5004'), (5, 6, 0, '5005')) v (setting, ago, flagged, subject)
  loop
    ann := tests.account('cn-old-a-' || pair.subject);
    bee := tests.account('cn-old-b-' || pair.subject);
    delete from settings where key = 'linkSignals';
    if pair.setting is not null then
      insert into settings (key, value) values ('linkSignals', jsonb_build_object('votes', 10, 'days', 14, 'share', 0.5, 'networkDays', pair.setting));
    end if;
    perform pg_temp.connect(ann, 'discord', pair.subject);
    perform pg_temp.disconnect(ann, 'discord');
    update connection_partings set at = now() - pair.ago * interval '1 day' where account = ann;
    perform pg_temp.expect(pg_temp.connect(bee, 'discord', pair.subject) = 'connected', '5: not connected after a parting');
    perform pg_temp.expect(pg_temp.flags(ann, bee) = pair.flagged, format('5: a parting %s days old with networkDays %s raised %s flags', pair.ago, coalesce(pair.setting, 30), pg_temp.flags(ann, bee)));
  end loop;
  delete from settings where key = 'linkSignals';
end $$;

-- 6. Mail.
do $$
declare
  ann uuid := tests.account('cn-mail-a');
  bee uuid := tests.account('cn-mail-b');
  got jsonb;
begin
  perform pg_temp.connect(ann, 'discord', '6001');
  perform pg_temp.expect(pg_temp.mails(ann, 'signInConnected') = 1, format('6: %s mails for a connection', pg_temp.mails(ann, 'signInConnected')));
  select m.facts into got from mail_outbox m where m.account = ann and m.template = 'signInConnected';
  perform pg_temp.expect(got = '{"provider": "discord"}'::jsonb, format('6: the facts are %s', got));

  perform pg_temp.expect(pg_temp.connect(ann, 'discord', '6001') = 'same', '6: not same');
  perform pg_temp.expect(pg_temp.connect(ann, 'discord', '6002') = 'full', '6: not full');
  perform pg_temp.expect(pg_temp.connect(bee, 'discord', '6001') = 'held', '6: not held');
  perform pg_temp.expect(pg_temp.disconnect(bee, 'discord') is false, '6: an empty disconnect is not false');
  perform pg_temp.expect((select count(*) from mail_outbox where account = ann and template like 'signIn%') = 1, '6: same, held or full queued mail to the holder');
  perform pg_temp.expect((select count(*) from mail_outbox where account = bee and template like 'signIn%') = 0, '6: held or an empty disconnect queued mail');

  perform pg_temp.disconnect(ann, 'discord');
  perform pg_temp.expect(pg_temp.mails(ann, 'signInDisconnected') = 1, format('6: %s mails for a disconnect', pg_temp.mails(ann, 'signInDisconnected')));
  select m.facts into got from mail_outbox m where m.account = ann and m.template = 'signInDisconnected';
  perform pg_temp.expect(got = '{"provider": "discord"}'::jsonb, format('6: a disconnect''s facts are %s', got));
  perform pg_temp.disconnect(ann, 'discord');
  perform pg_temp.expect(pg_temp.mails(ann, 'signInDisconnected') = 1, '6: an empty disconnect queued mail');
end $$;

-- 6. Mail, by a claim.
do $$
declare
  claimer uuid := tests.account('cn-mail-claim');
  got jsonb;
begin
  perform pg_temp.hold('claim-mail', '6101');
  perform pg_temp.expect(pg_temp.claim(claimer, 'claim-mail') ->> 'outcome' = 'connected', '6: the claim did not connect');
  perform pg_temp.expect(pg_temp.mails(claimer, 'signInConnected') = 1, format('6: %s mails for a claim that connected', pg_temp.mails(claimer, 'signInConnected')));
  select m.facts into got from mail_outbox m where m.account = claimer and m.template = 'signInConnected';
  perform pg_temp.expect(got = '{"provider": "discord"}'::jsonb, format('6: a claim''s facts are %s', got));
end $$;

-- 7. Attempts.
do $$
declare
  one uuid := tests.account('cn-attempts');
  got jsonb;
begin
  perform pg_temp.begin_('state-1', 'hold-1', 'connect', one);
  got := pg_temp.take('state-1', 'hold-1');
  perform pg_temp.expect(got = jsonb_build_object('provider', 'discord', 'purpose', 'connect', 'account', one, 'data', jsonb_build_object('verifier', 'kept')), format('7: take_connection gave %s', got));
  perform pg_temp.expect(pg_temp.take('state-1', 'hold-1') is null, '7: an attempt is taken twice');

  perform pg_temp.begin_('state-2', 'hold-2');
  perform pg_temp.expect(pg_temp.take('state-2', 'another-hold') is null, '7: another hold takes it');
  got := pg_temp.take('state-2', 'hold-2');
  perform pg_temp.expect(got = jsonb_build_object('provider', 'discord', 'purpose', 'sign-in', 'account', null, 'data', jsonb_build_object('verifier', 'kept')), format('7: after a stranger''s try it gave %s', got));

  perform pg_temp.begin_('state-3', 'hold-3');
  update connection_attempts set expires_at = expires_at - interval '9 minutes' where state_key = 'state-3';
  perform pg_temp.expect(pg_temp.take('state-3', 'hold-3') is not null, '7: lapsed before ten minutes');
  perform pg_temp.begin_('state-4', 'hold-4');
  update connection_attempts set expires_at = expires_at - interval '10 minutes 1 second' where state_key = 'state-4';
  perform pg_temp.expect(pg_temp.take('state-4', 'hold-4') is null, '7: taken ten minutes on');

  perform pg_temp.begin_('state-5', 'hold-5');
  update connection_attempts set expires_at = now() - interval '1 minute' where state_key = 'state-5';
  perform pg_temp.begin_('state-6', 'hold-6');
  perform pg_temp.expect(not exists (select 1 from connection_attempts where state_key = 'state-5'), '7: a lapsed row was not removed');
  perform pg_temp.expect(exists (select 1 from connection_attempts where state_key = 'state-6'), '7: the new row is not there');
end $$;

-- 8. Claims.
do $$
declare
  ann uuid := tests.account('cn-claim-a');
  bee uuid := tests.account('cn-claim-b');
  cat uuid := tests.account('cn-claim-c');
  dot uuid := tests.account('cn-claim-d');
  got jsonb;
begin
  perform pg_temp.hold('claim-1', '8001');
  got := pg_temp.claim(ann, 'claim-1');
  perform pg_temp.expect(got = '{"provider": "discord", "outcome": "connected"}'::jsonb, format('8: claim_connection gave %s', got));
  perform pg_temp.expect(pg_temp.login_of('discord', '8001') ->> 'login' = ann::text, '8: the claim did not connect');
  perform pg_temp.expect(pg_temp.claim(ann, 'claim-1') is null, '8: a claim is taken twice');

  perform pg_temp.hold('claim-2', '8002');
  update connection_claims set expires_at = expires_at - interval '59 minutes' where claim_key = 'claim-2';
  perform pg_temp.expect(pg_temp.claim(bee, 'claim-2') ->> 'outcome' = 'connected', '8: lapsed before an hour');
  perform pg_temp.hold('claim-3', '8003');
  update connection_claims set expires_at = expires_at - interval '1 hour 1 second' where claim_key = 'claim-3';
  perform pg_temp.expect(pg_temp.claim(cat, 'claim-3') is null, '8: claimed an hour on');
  perform pg_temp.expect(pg_temp.login_of('discord', '8003') is null, '8: a lapsed claim connected');

  perform pg_temp.hold('claim-4', '8004');
  perform pg_temp.connect(cat, 'discord', '8004');
  got := pg_temp.claim(dot, 'claim-4');
  perform pg_temp.expect(got = '{"provider": "discord", "outcome": "held"}'::jsonb, format('8: a claim of a held subject gave %s', got));
  perform pg_temp.expect(pg_temp.claim(dot, 'claim-4') is null, '8: a held claim is still there');
end $$;

-- 9. The count.
do $$
declare
  i integer;
  ok boolean;
begin
  delete from register_attempts where true;
  insert into settings (key, value) values ('door', '{"ipHeader": null, "perIp": 2, "perAddress": 3, "minSeconds": 5, "throwaway": true}')
    on conflict (key) do update set value = excluded.value;
  for i in 1..6 loop
    perform pg_temp.expect(pg_temp.counted('ip:cn') is true, format('9: try %s of six is refused', i));
  end loop;
  perform pg_temp.expect(pg_temp.counted('ip:cn') is false, '9: the seventh is let through');
  perform pg_temp.expect(pg_temp.counted('ip:cn-other') is true, '9: another key is refused');
  perform tests.become_service();
  select register_attempt('ip:cn', 'cn-count@test.invalid') into ok;
  perform tests.unbecome();
  perform pg_temp.expect(ok is true, '9: the door refuses the first key');
  for i in 1..8 loop
    perform pg_temp.expect(pg_temp.counted(null) is true, '9: a null key is refused');
  end loop;
end $$;

-- 10. Mine.
do $$
declare
  ann uuid := tests.account('cn-mine-a');
  bee uuid := tests.account('cn-mine-b');
  got jsonb;
begin
  perform pg_temp.connect(ann, 'atproto', 'did:plc:mine-a');
  perform pg_temp.connect(ann, 'discord', '10001');
  perform pg_temp.connect(bee, 'discord', '10002');
  update connections set at = '2026-03-02T00:00:00Z' where account = ann and provider = 'atproto';
  update connections set at = '2026-03-01T00:00:00Z' where account = ann and provider = 'discord';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', ann, 'role', 'authenticated')::text, true);
  got := my_connections();
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.expect(jsonb_array_length(got) = 2, format('10: my_connections gave %s', got));
  perform pg_temp.expect(got -> 0 ->> 'provider' = 'discord' and got -> 1 ->> 'provider' = 'atproto', format('10: not oldest first: %s', got));
  perform pg_temp.expect((got -> 0 ->> 'at')::timestamptz = '2026-03-01T00:00:00Z' and (got -> 1 ->> 'at')::timestamptz = '2026-03-02T00:00:00Z', format('10: the dates: %s', got));
  perform pg_temp.expect(not exists (
    select 1 from jsonb_array_elements(got) e, jsonb_object_keys(e) k where k not in ('provider', 'at')), format('10: more than a provider and a date: %s', got));
end $$;

-- 11. Barred.
do $$
declare
  admin uuid := tests.account('cn-admin');
  barred uuid := tests.account('cn-barred');
  said text;
begin
  insert into admins (account) values (admin);
  perform pg_temp.hold('claim-barred', '11001');
  insert into conduct_decisions (account, admin, outcome, note) values (barred, admin, 'ban', 'for the test');

  said := null;
  begin
    perform pg_temp.connect(barred, 'discord', '11002');
  exception when others then said := sqlerrm;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(said = 'this account is banned', format('11: connect_account said %s', coalesce(said, 'nothing')));

  said := null;
  begin
    perform pg_temp.claim(barred, 'claim-barred');
  exception when others then said := sqlerrm;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(said = 'this account is banned', format('11: claim_connection said %s', coalesce(said, 'nothing')));
  perform pg_temp.expect(not exists (select 1 from connections where account = barred), '11: something was connected');
  -- The claim is not spent: with the ban lifted, the same key still connects.
  insert into conduct_decisions (account, admin, outcome, note) values (barred, admin, 'lift', 'for the test');
  perform pg_temp.expect(pg_temp.claim(barred, 'claim-barred') ->> 'outcome' = 'connected', '11: the barred account''s claim was spent');
end $$;

-- 12. Closed to everyone.
do $$
declare
  r text;
  t text;
  f text;
begin
  foreach f in array array[
    'public.connection_counted(text)', 'public.begin_connection(text, text, text, text, uuid, jsonb)', 'public.take_connection(text, text)',
    'public.connection_login(text, text)', 'public.hold_claim(text, text, text, text)', 'public.connect_account(uuid, text, text, text)',
    'public.claim_connection(uuid, text)', 'public.disconnect_account(uuid, text)'
  ] loop
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), '12: service_role cannot call ' || f);
    foreach r in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), format('12: %s can call %s', r, f));
    end loop;
  end loop;
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['connections', 'connection_attempts', 'connection_claims', 'connection_partings'] loop
      perform pg_temp.expect(not has_any_column_privilege(r, 'public.' || t, 'select'), format('12: %s can read %s', r, t));
    end loop;
  end loop;
end $$;
