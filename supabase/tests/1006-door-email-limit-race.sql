-- Sessions at once on the door's own count (supabase/migrations/1006_door_email_limit.sql). Each case's rows are committed first.
--
--  1. two counts at once on one address with two counted already: the second waits on the first's advisory lock, and exactly one is true
--  2. two prunes at once do not wait on each other: another door count's prune holds one expired row and waits for a second, and the
--     email count's, which reads the expired rows in the opposite order, ends without waiting. With register_attempt, then connection_counted.
--  3. an expired row of the address's own that another session holds does not count

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- Sends `q` on the dblink connection, marked, and watches it: 'ended' once it is no longer busy, or the kind of wait it is seen in.
create function pg_temp.sent(conn text, q text) returns text language plpgsql as $$
declare
  marker text := 'de-' || gen_random_uuid(); tries integer := 0; waited text;
begin
  perform extensions.dblink_send_query(conn, format('/* %s */ %s', marker, q));
  loop
    if extensions.dblink_is_busy(conn) = 0 then return 'ended'; end if;
    perform pg_stat_clear_snapshot();
    select s.wait_event into waited from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid()
      and s.query like '%' || marker || '%' and s.wait_event_type = 'Lock';
    if waited is not null then return waited; end if;
    tries := tries + 1;
    perform pg_temp.expect(tries < 400, q || ' neither ended nor waited');
    perform pg_sleep(0.025);
  end loop;
end $$;

-- What a sent query answered, or the words it raised.
create function pg_temp.answered(conn text) returns text language plpgsql as $$
declare said text; why text;
begin
  select r.said into said from extensions.dblink_get_result(conn, false) as r(said text);
  why := extensions.dblink_error_message(conn);
  perform * from extensions.dblink_get_result(conn, false) as r(said text);
  return case when why = 'OK' then said else 'raised: ' || why end;
end $$;

create function pg_temp.mine(address text) returns bigint language sql as $$
  select count(*) from public.register_attempts where key = 'mail:' || public.address_key(address)
$$;

-- 1. Two at once with two counted: one more, and only one.
do $$
declare
  url text := current_setting('kayfabb.scratch_url');
  ask text := 'select door_email_counted(''two@example.test'')::text';
  first text; second text; how text;
begin
  perform tests.commit('delete from register_attempts where true');
  perform tests.commit('do $c$ begin perform door_email_counted(''two@example.test''); perform door_email_counted(''two@example.test''); end $c$');
  perform extensions.dblink_connect('de_a', url);
  perform extensions.dblink_connect('de_b', url);
  perform extensions.dblink_exec('de_a', 'begin');
  select r.said into first from extensions.dblink('de_a', ask) as r(said text);
  how := pg_temp.sent('de_b', ask);
  perform pg_temp.expect(how = 'advisory', format('1: the second did not wait on the first''s lock: %s', how));
  perform extensions.dblink_exec('de_a', 'commit');
  second := pg_temp.answered('de_b');
  perform extensions.dblink_disconnect('de_a');
  perform extensions.dblink_disconnect('de_b');
  perform pg_temp.expect(first = 'true' and second = 'false', format('1: the two were told %s and %s', first, second));
  perform pg_temp.expect(pg_temp.mine('two@example.test') = 3, format('1: %s rows, not 3', pg_temp.mine('two@example.test')));
end $$;

-- 2. The rows' order in the table ('1', '2', '3') is the reverse of their order by age. C holds '2'. A's prune walks the table, takes '1' and waits
-- for '2'. B's walks the index on `at` from the oldest: a prune that waited on rows would take '3', wait for '2', and then deadlock with A.
do $$
declare
  url text := current_setting('kayfabb.scratch_url');
  other text; held text; how text; a_said text; b_said text;
begin
  foreach other in array array[
    'select register_attempt(''ip:prune'', ''other@example.test'')::text',
    'select connection_counted(''ip:prune'')::text'
  ] loop
    perform tests.commit('delete from register_attempts where true');
    perform tests.commit($c$insert into register_attempts (key, at) values ('1', now() - interval '2 hours'), ('2', now() - interval '3 hours'), ('3', now() - interval '4 hours')$c$);
    perform extensions.dblink_connect('de_c', url);
    perform extensions.dblink_connect('de_a', url);
    perform extensions.dblink_connect('de_b', url);
    perform extensions.dblink_exec('de_c', 'begin');
    select r.k into held from extensions.dblink('de_c', 'select key from register_attempts where key = ''2'' for update') as r(k text);
    perform pg_temp.expect(held = '2', '2: the row was not held');
    perform extensions.dblink_exec('de_a', 'set enable_indexscan = off; set enable_bitmapscan = off');
    perform extensions.dblink_exec('de_b', 'set enable_seqscan = off; set enable_bitmapscan = off');
    how := pg_temp.sent('de_a', other);
    perform pg_temp.expect(how <> 'ended', format('2: %s did not wait for the held row', other));
    how := pg_temp.sent('de_b', 'select door_email_counted(''prune@example.test'')::text');
    -- Everything is collected before anything is judged, so a failure says all of what each was told.
    perform extensions.dblink_exec('de_c', 'commit');
    a_said := pg_temp.answered('de_a');
    b_said := pg_temp.answered('de_b');
    perform extensions.dblink_disconnect('de_a');
    perform extensions.dblink_disconnect('de_b');
    perform extensions.dblink_disconnect('de_c');
    perform pg_temp.expect(how = 'ended' and a_said = 'true' and b_said = 'true',
      format('2: beside %s, the email count %s; they were told [%s] and [%s]', other, case when how = 'ended' then 'did not wait' else 'waited (' || how || ')' end, a_said, b_said));
    perform pg_temp.expect(not exists (select 1 from register_attempts where at < now() - interval '1 hour'), '2: an expired row was left');
  end loop;
end $$;

-- 3. Three of the address's own rows, expired and held elsewhere: the prune passes over them, and the count must too.
do $$
declare
  url text := current_setting('kayfabb.scratch_url');
  how text; said text; held bigint;
begin
  perform tests.commit('delete from register_attempts where true');
  perform tests.commit('do $c$ begin for i in 1..3 loop perform door_email_counted(''held@example.test''); end loop; end $c$');
  perform tests.commit('update register_attempts set at = now() - interval ''61 minutes'' where true');
  perform extensions.dblink_connect('de_c', url);
  perform extensions.dblink_connect('de_b', url);
  perform extensions.dblink_exec('de_c', 'begin');
  select count(*) into held from extensions.dblink('de_c', 'select key from register_attempts for update') as r(k text);
  perform pg_temp.expect(held = 3, format('3: %s rows held, not 3', held));
  how := pg_temp.sent('de_b', 'select door_email_counted(''held@example.test'')::text');
  perform extensions.dblink_exec('de_c', 'commit');
  said := pg_temp.answered('de_b');
  perform extensions.dblink_disconnect('de_b');
  perform extensions.dblink_disconnect('de_c');
  perform pg_temp.expect(how = 'ended' and said = 'true', format('3: with its three expired rows held, the next call %s and was told %s', how, said));
end $$;
