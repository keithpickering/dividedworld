-- post_quotes (supabase/migrations/0689_post_quotes.sql): what the acceptance file beside this one does not hold. The grants, post_quotes_of called on its own, a restore with triggers disabled, a failing writer, and two posts by shapes it does not write.
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.rows(of_act uuid) returns text language sql as $$
  select coalesce(string_agg(p.n || ':' || p.quoted, ' ' order by p.n), '') from post_quotes p where p.act = of_act
$$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;

-- No API role reaches the table or the functions.
do $$
declare who text; f text;
begin
  perform pg_temp.expect((select c.relrowsecurity from pg_class c where c.oid = 'post_quotes'::regclass), 'post_quotes has no row-level security');
  perform pg_temp.expect(not exists (select 1 from pg_policies p where p.tablename = 'post_quotes'), 'post_quotes has a policy');
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_table_privilege(who, 'post_quotes', 'select,insert,update,delete,truncate,references,trigger'), who || ' holds a privilege on post_quotes');
    foreach f in array array['post_quotes_of(text,uuid,uuid[],boolean)', 'write_post_quotes(acts)', 'acts_post_quotes()', 'post_quotes_append_only()'] loop
      perform pg_temp.expect(not has_function_privilege(who, f, 'execute'), who || ' can execute ' || f);
    end loop;
  end loop;
end $$;

do $$
declare
  ann uuid := tests.account('pqo-ann'); bob uuid := tests.account('pqo-bob');
  a uuid := tests.character(ann, 'Pqo Ann'); b uuid := tests.character(bob, 'Pqo Bob');
  t uuid := tests.thread('Pqo thread');
  p uuid := tests.post(a, t, 'Alpha words.'); q uuid := tests.post(a, t, 'Bravo words.'); r uuid := tests.post(a, t, 'Charlie words.');
  ghost uuid := gen_random_uuid(); bot uuid; st uuid; w uuid; both_quotes text;
begin
  both_quotes := pg_temp.q(p) || ' ' || pg_temp.q(q);
  -- The list on its own, as it is asked before a post is written.
  perform pg_temp.expect(post_quotes_of(null, null, null, false) = '{}', 'no words and no target is not an empty list');
  perform pg_temp.expect(post_quotes_of('plain', null, '{}', false) = '{}', 'plain words are not an empty list');
  perform pg_temp.expect(post_quotes_of(both_quotes, null, null, false) = array[p, q], 'a null forged list does not read as none');
  perform pg_temp.expect(post_quotes_of('plain', p, null, false) = array[p], 'a target with no quote is not the list');
  perform pg_temp.expect(post_quotes_of(both_quotes, r, '{}', false) = array[r, p, q], 'a target that is not quoted is not first');
  perform pg_temp.expect(post_quotes_of(both_quotes, q, '{}', false) = array[p, q], 'a target that is quoted moved');
  perform pg_temp.expect(post_quotes_of(both_quotes, p, array[p], false) = array[q], 'a forged target or quote was listed');
  perform pg_temp.expect(post_quotes_of('plain', ghost, '{}', false) = '{}', 'a target that does not exist was listed');
  perform pg_temp.expect(post_quotes_of(format('[quote=%s]x[/quote] ', ghost) || pg_temp.q(q), null, '{}', false) = array[q], 'a quote of an Act that does not exist was listed');
  perform pg_temp.expect(post_quotes_of(pg_temp.q(q), p, '{}', true) = array[q], 'a staff target was listed');
  perform pg_temp.expect(post_quotes_of('plain', p, '{}', true) = '{}', 'a staff target with no quote was listed');
  perform pg_temp.expect(post_quotes_of(format('[quote=%s]%s[/quote]', q, format('[quote=%s]Alpha words.[/quote]', p)), p, '{}', false) = array[p, q], 'a target quoted only inside another quote is not first');
  perform pg_temp.expect(post_quotes_of('[QUOTE=' || upper(p::text) || ']x[/QUOTE]', null, '{}', false) = array[p], 'a tag and id in capitals are not read');

  -- The walk's column where the walk is also asked for an excerpt, and of no words.
  perform pg_temp.expect((select w.outer_quotes from bbcode_walk(both_quotes, q) w) = array[p, q]::text[], 'asked for an excerpt, the walk lists other outer quotes');
  perform pg_temp.expect((select w.outer_quotes from bbcode_walk('', null) w) = '{}', 'no words do not give an empty list of outer quotes');

  -- A forged quote between two real ones, on a written post.
  w := tests.post(b, t, pg_temp.q(p) || format(' [quote=%s]words nobody wrote[/quote] ', q) || pg_temp.q(r));
  perform pg_temp.expect((select x.payload -> 'forged' from acts x where x.id = w) = to_jsonb(array[q]), 'the case is wrong: the doctored quote has no verdict');
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p || ' 2:' || r, 'a forged quote between two real ones is not left out with n closed up: ' || pg_temp.rows(w));

  -- A real quote inside a doctored one, on a written post: the doctored one is no quote, so the real one stands in none.
  w := tests.post(b, t, format('[quote=%s]words nobody wrote %s[/quote]', q, pg_temp.q(p)));
  perform pg_temp.expect((select x.payload -> 'forged' from acts x where x.id = w) = to_jsonb(array[q]), 'the case is wrong: the outer quote is not the one doctored');
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p, 'a real quote inside a doctored one is not row 1: ' || pg_temp.rows(w));

  -- A tag in capitals, written with no target: the trigger's own test of the words lets it through.
  w := tests.post(b, t, format('[QUOTE=%s]Alpha words.[/QUOTE]', upper(p::text)));
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p, 'a written post whose tag is in capitals has no row: ' || pg_temp.rows(w));

  -- An Act the service role inserts itself is listed, though that role cannot reach the list.
  w := gen_random_uuid();
  perform set_config('role', 'service_role', true);
  insert into acts (id, character, kind, thread, payload) values (w, b, 'post', t, '{"body": "A plain reply."}');
  insert into acts (id, character, kind, thread, target_act_id, payload) values (ghost, b, 'post', t, w, '{"body": "Another."}');
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.rows(ghost) = '1:' || w, 'a post the service role inserted has no row: ' || pg_temp.rows(ghost));

  -- A staff spin, as 0393's staff rows are inserted: its words alone, though it names a target.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pqo Bot', 'pqo-bot', 'persona', now()) returning id into bot;
  perform set_config('kayfabb.staff_writer', 'on', true);
  st := tests.act(bot, 'spin', tests.thread('Pqo staff spin'), jsonb_build_object('body', pg_temp.q(q)), p);
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect(pg_temp.rows(st) = '1:' || q, 'a staff spin does not list its words alone: ' || pg_temp.rows(st));
  -- A body that is not a string is none.
  w := tests.act(b, 'post', t, '{"body": 7}', p);
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p, 'a body that is not a string did not read as none: ' || pg_temp.rows(w));
  w := tests.act(b, 'post', t, jsonb_build_object('body', jsonb_build_object('words', pg_temp.q(q))), p);
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p, 'the quote in a body that is an object was listed: ' || pg_temp.rows(w));
  -- Another kind of Act writes nothing.
  w := tests.act(b, 'card', t, jsonb_build_object('card', 'sweetie', 'body', both_quotes), p);
  perform pg_temp.expect(pg_temp.rows(w) = '', 'a card wrote rows: ' || pg_temp.rows(w));
  perform write_post_quotes(x) from acts x where x.id = w;
  perform pg_temp.expect(pg_temp.rows(w) = '', 'write_post_quotes wrote a card''s rows');
  -- Run again it writes nothing more: that is how a row missed is mended.
  perform write_post_quotes(x) from acts x where x.id = st;
  perform pg_temp.expect(pg_temp.rows(st) = '1:' || q, 'a second run changed the rows');
end $$;

-- The table's own rules: an Act quotes a post once, at one place, and the places count from 1.
do $$
declare
  a uuid := tests.character(tests.account('pqo-eve'), 'Pqo Eve');
  t uuid := tests.thread('Pqo keys');
  p uuid := tests.post(a, t, 'Keyed words.'); q uuid := tests.post(a, t, 'Other words.');
  w uuid := tests.post(a, t, format('[quote=%s]Keyed words.[/quote]', p));
  rule text;
begin
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p, 'the case is wrong: ' || pg_temp.rows(w));
  begin
    insert into post_quotes (act, n, quoted) values (w, 2, p);
    raise exception 'guard';
  exception when unique_violation then
    get stacked diagnostics rule = constraint_name;
    perform pg_temp.expect(rule = 'post_quotes_quoted_act_key', 'a post quoted twice is stopped by ' || rule);
  end;
  begin
    insert into post_quotes (act, n, quoted) values (w, 1, q);
    raise exception 'guard';
  exception when unique_violation then
    get stacked diagnostics rule = constraint_name;
    perform pg_temp.expect(rule = 'post_quotes_pkey', 'two posts in one place are stopped by ' || rule);
  end;
  begin
    insert into post_quotes (act, n, quoted) values (w, 0, q);
    raise exception 'guard';
  exception when check_violation then null;
  end;
end $$;

-- A restore with triggers disabled: the trigger does not run, rows go in as given, and they are still held.
do $$
declare
  a uuid := tests.character(tests.account('pqo-cat'), 'Pqo Cat');
  t uuid := tests.thread('Pqo restore');
  p uuid := tests.post(a, t, 'Restored words.');
  w uuid;
begin
  set local session_replication_role = replica;
  -- (a replica's insert carries the seq and id that the source instance gave)
  insert into acts (character, kind, thread, payload, seq) values (a, 'post', t, jsonb_build_object('body', format('[quote=%s]Restored words.[/quote]', p)), 2) returning id into w;
  perform pg_temp.expect(pg_temp.rows(w) = '', 'the trigger ran in a restore: ' || pg_temp.rows(w));
  -- (and a restored row its time, which no trigger sets in a restore: 0694)
  insert into post_quotes (act, n, quoted, at) select w, 1, p, x.created_at from acts x where x.id = w;
  perform pg_temp.expect(pg_temp.rows(w) = '1:' || p, 'a restored row did not go in');
  begin
    update post_quotes set n = 2 where act = w;
    raise exception 'guard';
  exception when others then
    perform pg_temp.expect(sqlerrm <> 'guard', 'a restore can update a row');
  end;
  begin
    delete from post_quotes where act = w;
    raise exception 'guard';
  exception when others then
    perform pg_temp.expect(sqlerrm <> 'guard', 'a restore can delete a row');
  end;
  begin
    truncate post_quotes;
    raise exception 'guard';
  exception when others then
    perform pg_temp.expect(sqlerrm <> 'guard', 'a restore can truncate');
  end;
  set local session_replication_role = origin;
end $$;

-- A writer that fails never loses a player's words, whatever the error.
create or replace function write_post_quotes(a acts) returns void language plpgsql as $$
begin raise exception 'boom' using errcode = 'division_by_zero'; end $$;
do $$
declare
  ann uuid := tests.account('pqo-dee');
  a uuid := tests.character(ann, 'Pqo Dee');
  t uuid := tests.thread('Pqo failing');
  p uuid := tests.post(a, t, 'Echo words.');
  got jsonb;
begin
  perform tests.become(ann);
  got := post(t, a, format('[quote=%s]Echo words.[/quote] kept', p), null);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from acts x where x.id = (got ->> 'id')::uuid and x.payload ->> 'body' like '%kept'), 'the post was lost when the list could not be written');
  perform pg_temp.expect(pg_temp.rows((got ->> 'id')::uuid) = '', 'the failing writer left rows');
end $$;
