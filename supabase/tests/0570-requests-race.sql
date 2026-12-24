-- One press happens once, two sessions at once (supabase/migrations/0570_requests.sql). Each case's rows are committed first; the file's own transaction holds nothing the sessions wait on.
--
--  1. two copies at once run once, and both are given the first's answer
--  2. request_answer and settle_request each wait for a running copy, and see what it did
--  3. a copy waits for a settling that is running, and is then called off
--  4. a settle racing a press ends with exactly one outcome
--  5. a first copy that is refused while the second waits lets the second run

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
-- A session of its own, signed in as `who`.
create function pg_temp.open(conn text, who uuid) returns void language plpgsql as $$
begin
  perform extensions.dblink_connect(conn, current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec(conn, format('set request.jwt.claims = %L', jsonb_build_object('sub', who, 'role', 'authenticated')));
  perform extensions.dblink_exec(conn, 'set role authenticated');
end $$;
-- Sends `stmt` (one jsonb answer) on `conn` and returns once it waits on `event`; fails where it finishes first.
create function pg_temp.send(conn text, stmt text, event text) returns void language plpgsql as $$
declare
  marker text := 'rq-' || conn || '-' || gen_random_uuid(); tries integer := 0;
begin
  perform extensions.dblink_send_query(conn, format('/* %s */ %s', marker, stmt));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid() and s.query like '%' || marker || '%' and s.wait_event = event);
    perform pg_temp.expect(extensions.dblink_is_busy(conn) = 1, format('%s did not wait (%s): it ended first', stmt, event));
    tries := tries + 1;
    perform pg_temp.expect(tries < 800, stmt || ' never waited on ' || event);
    perform pg_sleep(0.025);
  end loop;
end $$;
create function pg_temp.got(conn text) returns text language plpgsql as $$
declare
  said text; why text;
begin
  select r.said into said from extensions.dblink_get_result(conn, false) as r(said text);
  why := extensions.dblink_error_message(conn);
  perform * from extensions.dblink_get_result(conn, false) as r(said text);
  return case when why = 'OK' then said else why end;
end $$;

do $$
declare
  ann uuid := gen_random_uuid(); a uuid := gen_random_uuid(); t uuid := gen_random_uuid();
  req uuid; said text[]; answer text; settled text; first_post text; n bigint; i integer; landed integer := 0; off integer := 0;
  press text;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'rq-race@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into characters (id, owner, name, debuted_at) values (%2$L, %1$L, 'Rq Racer', now());
    insert into class_history (character, class_key) values (%2$L, 'alpha');
    insert into threads (id, board, title) select %3$L, id, 'Rq race' from boards where slug = 'general';
    create table public.t_said (said jsonb);
    grant insert on public.t_said to authenticated, service_role;
    create table public.t_ran (at timestamptz default clock_timestamp());
    create function public.t_slow(fail boolean) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $f$
    begin
      perform pg_sleep(1.5);
      if fail then raise exception 'refused after a while'; end if;
      insert into t_ran default values;
      return jsonb_build_object('ran', gen_random_uuid());
    end $f$;
  $sql$, ann, a, t));
  press := 'select act_once(%L, ''d'', ''post'', ' || quote_literal(jsonb_build_object('in_thread', t, 'through', a, 'body', 'Race me.')::text) || '::jsonb)';

  -- 1. Two copies at once: the slow function holds the first open while the second looks.
  req := gen_random_uuid();
  said := tests.race(ann, format('insert into t_said select act_once(%L, ''d'', ''t_slow'', ''{"fail": false}'')', req),
                     ann, format('insert into t_said select act_once(%L, ''d'', ''t_slow'', ''{"fail": false}'')', req));
  perform pg_temp.expect(said[1] is null and said[2] is null, format('two copies at once: %s', said));
  select count(*) into n from t_ran;
  perform pg_temp.expect(n = 1, format('two copies at once ran %s times', n));
  perform pg_temp.expect((select count(*) = 2 and count(distinct s.said -> 'answer') = 1 and count(*) filter (where s.said -> 'again' = 'true') = 1 from t_said s),
    'two copies at once did not both get the first answer: ' || (select string_agg(s.said::text, ' and ') from t_said s));

  -- 2. request_answer and settle_request wait for a copy still running.
  perform pg_temp.open('rq_a', ann);
  perform pg_temp.open('rq_b', ann);
  foreach answer in array array['request_answer(%L, ''d'')', 'settle_request(%L)'] loop
    req := gen_random_uuid();
    perform extensions.dblink_exec('rq_a', 'begin');
    select r.said::jsonb -> 'answer' ->> 'id' into first_post from extensions.dblink('rq_a', format(press, req)) as r(said text);
    perform pg_temp.send('rq_b', 'select ' || format(answer, req), 'advisory');
    perform extensions.dblink_exec('rq_a', 'commit');
    settled := pg_temp.got('rq_b');
    perform pg_temp.expect(settled::jsonb -> 'answer' ->> 'id' = first_post, format('%s after a running copy answered %s', answer, settled));
  end loop;

  -- 3. A copy waits for a settling still running, then is called off.
  req := gen_random_uuid();
  select count(*) into n from acts where thread = t;
  perform extensions.dblink_exec('rq_a', 'begin');
  perform * from extensions.dblink('rq_a', format('select settle_request(%L)', req)) as r(said jsonb);
  perform pg_temp.send('rq_b', format(press, req), 'advisory');
  perform extensions.dblink_exec('rq_a', 'commit');
  settled := pg_temp.got('rq_b');
  perform pg_temp.expect(settled like '%that was called off; press again%', 'a copy behind a settling answered ' || settled);
  perform pg_temp.expect((select count(*) from acts where thread = t) = n, 'a called-off copy posted');

  -- 5. The first is refused while the second waits: the second runs.
  req := gen_random_uuid();
  perform pg_temp.send('rq_a', format('select act_once(%L, ''d'', ''t_slow'', ''{"fail": true}'')', req), 'PgSleep');
  perform pg_temp.send('rq_b', format('select act_once(%L, ''d'', ''t_slow'', ''{"fail": false}'')', req), 'advisory');
  answer := pg_temp.got('rq_a');
  settled := pg_temp.got('rq_b');
  perform pg_temp.expect(answer like '%refused after a while%', 'the first copy answered ' || answer);
  perform pg_temp.expect(settled like '%"again": false%', 'the second copy, behind a refused one, answered ' || settled);
  perform extensions.dblink_disconnect('rq_a');
  perform extensions.dblink_disconnect('rq_b');

  -- 4. A settle racing a press: landed and one post, or nothing and none.
  for i in 1..12 loop
    req := gen_random_uuid();
    select count(*) into n from acts where thread = t;
    said := tests.race(ann, format(press, req), ann, format('insert into t_said select settle_request(%L) || jsonb_build_object(''round'', %s)', req, i));
    perform pg_temp.expect(said[2] is null, 'the settle was refused: ' || coalesce(said[2], ''));
    select s.said ->> 'did' into settled from t_said s where (s.said ->> 'round')::integer = i;
    if settled = 'landed' then
      landed := landed + 1;
      perform pg_temp.expect(said[1] is null and (select count(*) from acts where thread = t) = n + 1, format('round %s: settled as landed, the press said %s', i, said[1]));
    else
      off := off + 1;
      perform pg_temp.expect(settled = 'nothing' and said[1] = 'that was called off; press again' and (select count(*) from acts where thread = t) = n, format('round %s: settled %s, the press said %s', i, settled, said[1]));
    end if;
  end loop;
  raise notice 'a settle racing a press: % landed, % called off', landed, off;
end $$;
