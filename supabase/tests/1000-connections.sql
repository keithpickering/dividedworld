-- What the connections' acceptance file leaves out (supabase/tests/1000-connections.acceptance.sql, supabase/migrations/1000_connections.sql). A
-- call that raises answers 'raised: <words>', so a case fails on what it checks.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- One statement as the service, its one value as text.
create function pg_temp.svc(stmt text) returns text language plpgsql as $$
declare r text;
begin
  perform tests.become_service();
  begin
    execute stmt into r;
  exception when others then r := 'raised: ' || sqlerrm;
  end;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.connect(acct uuid, subject text, provider text default 'discord') returns text language sql as $$
  select pg_temp.svc(format('select connect_account(%L, %L, %L, %L)', acct, provider, subject, 'fp:' || subject))
$$;
create function pg_temp.disconnect(acct uuid, provider text default 'discord') returns text language sql as $$
  select pg_temp.svc(format('select disconnect_account(%L, %L)::text', acct, provider))
$$;
create function pg_temp.hold(claim_key text, subject text) returns text language sql as $$
  select pg_temp.svc(format('select hold_claim(%L, %L, %L, %L)::text', claim_key, 'discord', subject, 'fp:' || subject))
$$;
create function pg_temp.claim(acct uuid, claim_key text) returns text language sql as $$
  select pg_temp.svc(format('select claim_connection(%L, %L) ->> ''outcome''', acct, claim_key))
$$;
create function pg_temp.flags(x uuid, y uuid) returns integer language sql as $$
  select count(*)::integer from link_flags f where f.signal = 'connection' and f.a = least(x, y) and f.b = greatest(x, y)
$$;

-- my_connections is a signed-in player's alone (1021): not a visitor's, nor the service's.
do $$
declare r text;
begin
  foreach r in array array['anon', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(r, 'public.my_connections()', 'execute'), r || ' can call my_connections');
  end loop;
  perform pg_temp.expect((select p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) g where g.grantee = 0)
    from pg_proc p where p.oid = 'public.my_connections()'::regprocedure), 'PUBLIC can call my_connections');
end $$;

-- The four tables are reached through the functions alone: the service's own role can neither read nor write them.
do $$
declare t text;
begin
  foreach t in array array['connections', 'connection_attempts', 'connection_claims', 'connection_partings'] loop
    perform pg_temp.expect(not has_table_privilege('service_role', 'public.' || t, 'select, insert, update, delete'), 'service_role can reach ' || t);
  end loop;
end $$;

-- A disconnect removes the partings that are past networkDays, and keeps the rest.
do $$
declare one uuid := tests.account('own-prune');
begin
  delete from settings where key = 'linkSignals';
  insert into connection_partings (fingerprint, provider, account, at) values
    ('fp:old', 'discord', one, now() - interval '31 days'), ('fp:young', 'discord', one, now() - interval '29 days');
  perform pg_temp.connect(one, 'prune-1');
  perform pg_temp.expect(pg_temp.disconnect(one) = 'true', 'the disconnect is not true');
  perform pg_temp.expect((select string_agg(fingerprint, ' ' order by fingerprint) from connection_partings where account = one) = 'fp:prune-1 fp:young',
    format('the partings left are %s', (select string_agg(fingerprint, ' ' order by fingerprint) from connection_partings where account = one)));
end $$;

-- hold_claim removes the lapsed claims, and keeps the live ones.
do $$
begin
  insert into connection_claims (claim_key, provider, subject, fingerprint, expires_at) values
    ('own-lapsed', 'discord', 'c-1', 'fp:c-1', now() - interval '1 second'), ('own-live', 'discord', 'c-2', 'fp:c-2', now() + interval '1 minute');
  perform pg_temp.hold('own-new', 'c-3');
  perform pg_temp.expect((select string_agg(claim_key, ' ' order by claim_key) from connection_claims where claim_key like 'own-%') = 'own-live own-new',
    format('the claims left are %s', (select string_agg(claim_key, ' ' order by claim_key) from connection_claims where claim_key like 'own-%')));
end $$;

-- The count is of the past hour, and what is older is removed. perIp 1, so three asks an hour.
do $$
declare i integer;
begin
  insert into settings (key, value) values ('door', '{"ipHeader": null, "perIp": 1, "perAddress": 3, "minSeconds": 5, "throwaway": true}')
    on conflict (key) do update set value = excluded.value;
  delete from register_attempts where true;
  insert into register_attempts (key, at) select 'connect|own', now() - interval '61 minutes' from generate_series(1, 3);
  for i in 1..3 loop
    perform pg_temp.expect(pg_temp.svc($q$select connection_counted('own')::text$q$) = 'true', format('ask %s of three is refused', i));
  end loop;
  perform pg_temp.expect(pg_temp.svc($q$select connection_counted('own')::text$q$) = 'false', 'the fourth is let through');
  perform pg_temp.expect((select count(*) from register_attempts where key = 'connect|own') = 3, 'the old rows are still there, or the refused ask was written');
end $$;

-- A move between a known pair, or a pair with an open flag, raises nothing more; the same account back raises nothing; every account a subject has
-- parted from is paired with the one it moves to.
do $$
declare
  ann uuid := tests.account('own-m-a');
  bee uuid := tests.account('own-m-b');
  cat uuid := tests.account('own-m-c');
  dot uuid := tests.account('own-m-d');
  eve uuid := tests.account('own-m-e');
begin
  insert into known_links (a, b) values (least(ann, bee), greatest(ann, bee));
  perform pg_temp.connect(ann, 'm-1');
  perform pg_temp.disconnect(ann);
  perform pg_temp.expect(pg_temp.connect(bee, 'm-1') = 'connected', 'a move within a known pair is not connected');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 0, 'a move within a known pair was flagged');

  perform pg_temp.disconnect(bee);
  perform pg_temp.expect(pg_temp.connect(cat, 'm-1') = 'connected', 'a second move is not connected');
  perform pg_temp.expect(pg_temp.flags(ann, cat) = 1 and pg_temp.flags(bee, cat) = 1, format('two partings raised %s and %s flags', pg_temp.flags(ann, cat), pg_temp.flags(bee, cat)));
  perform pg_temp.disconnect(cat);
  perform pg_temp.expect(pg_temp.connect(cat, 'm-1') = 'connected', 'the same account back is not connected');
  perform pg_temp.expect((select count(*) from link_flags where signal = 'connection' and (a = cat or b = cat)) = 2, 'a pair with an open flag was flagged again');
  perform pg_temp.expect((select count(*) from link_flags where signal = 'connection' and a = b) = 0, 'an account was flagged with itself');

  -- A parting outlives its account: nothing to flag, and the connection is made.
  insert into connection_partings (fingerprint, provider, account) values ('fp:m-2', 'discord', gen_random_uuid());
  perform pg_temp.expect(pg_temp.connect(dot, 'm-2') = 'connected', 'a parting from an account that is gone stops the connection');
  -- A parting counts for its own provider alone.
  insert into connection_partings (fingerprint, provider, account) values ('fp:m-3', 'atproto', dot);
  perform pg_temp.expect(pg_temp.connect(eve, 'm-3') = 'connected' and pg_temp.flags(dot, eve) = 0, 'another provider''s parting raised a flag');
end $$;

-- A subject another account holds is held, even where this account has one of that provider already. A claim is spent whatever it answers.
do $$
declare
  ann uuid := tests.account('own-c-a');
  bee uuid := tests.account('own-c-b');
begin
  perform pg_temp.connect(ann, 'k-1');
  perform pg_temp.connect(bee, 'k-2');
  perform pg_temp.expect(pg_temp.connect(bee, 'k-1') = 'held', 'a held subject is not held for an account with one already');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 1, 'no flag');

  perform pg_temp.hold('own-full', 'k-3');
  perform pg_temp.expect(pg_temp.claim(ann, 'own-full') = 'full', 'the claim is not full');
  perform pg_temp.expect(not exists (select 1 from connection_claims where claim_key = 'own-full'), 'a full claim is still there');
  perform pg_temp.hold('own-same', 'k-1');
  perform pg_temp.expect(pg_temp.claim(ann, 'own-same') = 'same', 'the claim is not same');
  perform pg_temp.expect(not exists (select 1 from connection_claims where claim_key = 'own-same'), 'a same claim is still there');
end $$;

-- The purpose and the provider's shape are checked.
do $$
declare
  one uuid := tests.account('own-shape');
  said text;
begin
  said := pg_temp.svc($q$select begin_connection('own-s', 'own-h', 'discord', 'steal', null, null)::text$q$);
  perform pg_temp.expect(said like 'raised: %connection_attempts_purpose_check%', format('a purpose that is neither said %s', said));
  said := pg_temp.connect(one, 'shape-1', 'Dis cord');
  perform pg_temp.expect(said like 'raised: %connections_provider_check%', format('a provider with a space said %s', said));
end $$;

-- The outbox takes every template it took, and the two new ones, and no other.
do $$
declare
  one uuid := tests.account('own-templates');
  t text;
  said text;
begin
  foreach t in array array['reportRead', 'nudge', 'hidden', 'hiddenUntilEdited', 'hiddenMoved', 'suspended', 'banned', 'lifted', 'linkFlags', 'signInConnected', 'signInDisconnected'] loop
    insert into mail_outbox (account, template, facts) values (one, t, '{}');
  end loop;
  begin
    insert into mail_outbox (account, template, facts) values (one, 'signInLost', '{}');
    said := 'taken';
  exception when check_violation then said := 'refused';
  end;
  perform pg_temp.expect(said = 'refused', 'an unknown template is ' || said);
end $$;

-- Nobody signed in has no connections.
do $$
declare got jsonb;
begin
  perform set_config('request.jwt.claims', '', true);
  begin
    got := my_connections();
  exception when others then got := to_jsonb(sqlerrm);
  end;
  perform pg_temp.expect(got = '[]'::jsonb, format('with no caller my_connections gave %s', got));
end $$;


-- A disconnect ends the one provider it names.
do $$
declare
  one uuid := tests.account('own-both');
  said text;
begin
  perform pg_temp.connect(one, 'both-d');
  perform pg_temp.connect(one, 'both-a', 'atproto');
  said := pg_temp.disconnect(one);
  perform pg_temp.expect(said = 'true', 'with both providers the disconnect said ' || said);
  perform pg_temp.expect((select string_agg(provider, ' ') from connections where account = one) = 'atproto',
    format('after disconnecting discord the account has %s', (select string_agg(provider, ' ') from connections where account = one)));
end $$;

-- An account that parted from a subject twice is paired once with the account it moves to.
do $$
declare
  ann uuid := tests.account('own-twice-a');
  bee uuid := tests.account('own-twice-b');
begin
  for i in 1..2 loop
    perform pg_temp.connect(ann, 'twice');
    perform pg_temp.disconnect(ann);
  end loop;
  perform pg_temp.expect(pg_temp.connect(bee, 'twice') = 'connected', 'the move is not connected');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 1, format('two partings of one account raised %s flags', pg_temp.flags(ann, bee)));
end $$;

-- A flag an admin closed does not stop the pair being flagged again.
do $$
declare
  ann uuid := tests.account('own-closed-a');
  bee uuid := tests.account('own-closed-b');
begin
  perform pg_temp.connect(ann, 'closed');
  perform pg_temp.connect(bee, 'closed');
  insert into link_flag_closes (flag, as_) select f.id, 'dismissed' from link_flags f
    where f.signal = 'connection' and f.a = least(ann, bee) and f.b = greatest(ann, bee);
  perform pg_temp.connect(bee, 'closed');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 2, format('after the first flag was closed the pair has %s flags', pg_temp.flags(ann, bee)));
end $$;

-- A move made through a waiting claim is seen too.
do $$
declare
  ann uuid := tests.account('own-claimed-a');
  bee uuid := tests.account('own-claimed-b');
begin
  perform pg_temp.connect(ann, 'claimed');
  perform pg_temp.disconnect(ann);
  perform pg_temp.hold('own-claimed', 'claimed');
  perform pg_temp.expect(pg_temp.claim(bee, 'own-claimed') = 'connected', 'the claim is not connected');
  perform pg_temp.expect(pg_temp.flags(ann, bee) = 1, format('a move through a claim raised %s flags', pg_temp.flags(ann, bee)));
end $$;

-- A disconnect keeps partings as long as linkSignals.networkDays says.
do $$
declare one uuid := tests.account('own-days');
begin
  delete from settings where key = 'linkSignals';
  insert into settings (key, value) values ('linkSignals', '{"votes": 10, "days": 30, "share": 0.5, "networkDays": 60}');
  insert into connection_partings (fingerprint, provider, account, at) values ('fp:days-old', 'discord', one, now() - interval '31 days');
  perform pg_temp.connect(one, 'days');
  perform pg_temp.disconnect(one);
  perform pg_temp.expect(exists (select 1 from connection_partings where fingerprint = 'fp:days-old'),
    'a parting 31 days old is gone with networkDays 60');
  delete from settings where key = 'linkSignals';
end $$;

-- The same id at another provider is another account: nobody signs in by it.
do $$
declare
  ann uuid := tests.account('own-login');
  said text;
begin
  perform pg_temp.connect(ann, 'same-id');
  said := pg_temp.svc($q$select connection_login('atproto', 'same-id')::text$q$);
  perform pg_temp.expect(said is null, 'another provider''s id signs in ' || said);
end $$;

-- Nor is it held: another account may connect it, and no pair is flagged.
do $$
declare
  ann uuid := tests.account('own-holder-a');
  bee uuid := tests.account('own-holder-b');
  said text;
begin
  perform pg_temp.connect(ann, 'other-id');
  said := pg_temp.connect(bee, 'other-id', 'atproto');
  perform pg_temp.expect(said = 'connected' and pg_temp.flags(ann, bee) = 0, 'another provider''s id is ' || said);
end $$;

-- With no door setting the count's perIp is 10, so thirty asks an hour.
do $$
begin
  delete from settings where key = 'door';
  delete from register_attempts where true;
  for i in 1..30 loop
    perform pg_temp.expect(pg_temp.svc($q$select connection_counted('unset')::text$q$) = 'true', format('ask %s of thirty is refused', i));
  end loop;
  perform pg_temp.expect(pg_temp.svc($q$select connection_counted('unset')::text$q$) = 'false', 'the thirty-first is let through');
end $$;

-- An account's connections go with it.
do $$
declare one uuid := tests.account('own-gone');
begin
  insert into connections (account, provider, subject, fingerprint) values (one, 'discord', 'gone', 'fp:gone');
  delete from accounts where id = one;
  perform pg_temp.expect(not exists (select 1 from connections where account = one), 'a deleted account keeps its connection');
exception when foreign_key_violation then raise exception 'a connection stops its account being deleted';
end $$;
