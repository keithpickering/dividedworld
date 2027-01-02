-- Two sessions at once on the connections (supabase/migrations/1000_connections.sql): the second waits on the first's lock and answers what is
-- true once the first has committed, and neither is given a unique violation. The first session holds its transaction open; the second must be seen
-- waiting on an advisory lock before the first commits. Each case's rows are committed first.
--
--  1. two accounts connect one subject: one connected, one held, one flag
--  2. one account connects two subjects of a provider: one connected, one full
--  3. one account connects one subject twice: one connected, one same, one mail
--  4. a disconnect waits for a running connect of that account, and removes what it made
--  5. a connect of a subject being disconnected waits, and is a move: connected, and one flag
--  6. two accounts each try the subject the other holds: both held, one flag for the pair

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- Runs `a` and holds its transaction, sends `b`, sees it wait on an advisory lock, commits `a`; what `b` answered, or the words it raised.
create function pg_temp.crossed(a text, b text) returns text language plpgsql as $$
declare
  marker text := 'cn-' || gen_random_uuid(); tries integer := 0; said text; why text; url text := current_setting('kayfabb.scratch_url');
begin
  perform extensions.dblink_connect('cn_a', url);
  perform extensions.dblink_connect('cn_b', url);
  perform extensions.dblink_exec('cn_a', 'begin');
  perform * from extensions.dblink('cn_a', a) as r(said text);
  perform extensions.dblink_send_query('cn_b', format('/* %s */ %s', marker, b));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid()
      and s.query like '%' || marker || '%' and s.wait_event = 'advisory');
    perform pg_temp.expect(extensions.dblink_is_busy('cn_b') = 1, format('%s did not wait for %s: it ended first', b, a));
    tries := tries + 1;
    perform pg_temp.expect(tries < 800, b || ' never waited');
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('cn_a', 'commit');
  select r.said into said from extensions.dblink_get_result('cn_b', false) as r(said text);
  why := extensions.dblink_error_message('cn_b');
  perform * from extensions.dblink_get_result('cn_b', false) as r(said text);
  perform extensions.dblink_disconnect('cn_a');
  perform extensions.dblink_disconnect('cn_b');
  return case when why = 'OK' then said else 'raised: ' || why end;
end $$;
create function pg_temp.connect(acct uuid, subject text) returns text language sql as $$
  select format('select connect_account(%L, ''discord'', %L, %L)', acct, subject, 'fp:' || subject)
$$;
create function pg_temp.disconnect(acct uuid) returns text language sql as $$
  select format('select disconnect_account(%L, ''discord'')::text', acct)
$$;

do $$
declare
  ids uuid[] := array(select gen_random_uuid() from generate_series(1, 9));
  i integer; said text;
begin
  for i in 1..9 loop
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'cn-race-%2$s@test.invalid');
      insert into accounts (id) values (%1$L);
    $sql$, ids[i], i));
  end loop;

  said := pg_temp.crossed(pg_temp.connect(ids[1], 'r-1'), pg_temp.connect(ids[2], 'r-1'));
  perform pg_temp.expect(said = 'held', '1: the second account was told ' || said);
  perform pg_temp.expect((select account from connections where subject = 'r-1') = ids[1], '1: the first does not hold it');
  perform pg_temp.expect((select count(*) from link_flags where signal = 'connection' and a = least(ids[1], ids[2]) and b = greatest(ids[1], ids[2])) = 1, '1: not one flag');

  said := pg_temp.crossed(pg_temp.connect(ids[3], 'r-2'), pg_temp.connect(ids[3], 'r-3'));
  perform pg_temp.expect(said = 'full', '2: the second subject was told ' || said);

  said := pg_temp.crossed(pg_temp.connect(ids[4], 'r-4'), pg_temp.connect(ids[4], 'r-4'));
  perform pg_temp.expect(said = 'same', '3: the second press was told ' || said);
  perform pg_temp.expect((select count(*) from mail_outbox where account = ids[4]) = 1, '3: not one mail');

  said := pg_temp.crossed(pg_temp.connect(ids[5], 'r-5'), pg_temp.disconnect(ids[5]));
  perform pg_temp.expect(said = 'true', '4: the disconnect was told ' || said);
  perform pg_temp.expect(not exists (select 1 from connections where account = ids[5]), '4: still connected');

  perform tests.commit(format('do $c$ begin perform connect_account(%L, ''discord'', ''r-6'', ''fp:r-6''); end $c$', ids[6]));
  said := pg_temp.crossed(pg_temp.disconnect(ids[6]), pg_temp.connect(ids[7], 'r-6'));
  perform pg_temp.expect(said = 'connected', '5: the move was told ' || said);
  perform pg_temp.expect((select count(*) from link_flags where signal = 'connection' and a = least(ids[6], ids[7]) and b = greatest(ids[6], ids[7])) = 1, '5: not one flag');

  perform tests.commit(format('do $c$ begin perform connect_account(%L, ''discord'', ''r-8'', ''fp:r-8''); perform connect_account(%L, ''discord'', ''r-9'', ''fp:r-9''); end $c$', ids[8], ids[9]));
  said := pg_temp.crossed(pg_temp.connect(ids[8], 'r-9'), pg_temp.connect(ids[9], 'r-8'));
  perform pg_temp.expect(said = 'held', '6: the second was told ' || said);
  perform pg_temp.expect((select count(*) from link_flags where signal = 'connection' and a = least(ids[8], ids[9]) and b = greatest(ids[8], ids[9])) = 1, '6: not one flag');
end $$;
