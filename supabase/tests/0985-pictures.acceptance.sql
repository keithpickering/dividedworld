-- Acceptance for Task 3 of docs/plans/2027-01-01-picture-descriptions-plan.md: the setting, the queue, the pictures, and who may call what.
-- kayfabb-sql: alone
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- Two claims at once never give the same picture (rule 9). What the racers read is committed first; this runs before the file touches the settings.
do $$
declare said text[];
begin
  perform tests.commit($c$
    insert into settings (key, value) values ('pictures', '{"dollarsPerDay": 100, "perCharacterPerDay": 1000}') on conflict (key) do update set value = excluded.value;
    do $d$ begin
      perform tests.character(tests.account('pic-race'), 'Pic Racer');
      perform pictures_read(1, gen_random_uuid(), (select id from characters where name = 'Pic Racer'), array['https://race.example.com/1.png', 'https://race.example.com/2.png']);
    end $d$;
  $c$);
  said := tests.race_service('select picture_claim()', 'select picture_claim()');
  perform pg_temp.expect(said[1] is null and said[2] is null, '9. a claim raised: ' || coalesce(said[1], '') || coalesce(said[2], ''));
  perform pg_temp.expect((select count(*) = 2 and bool_and(tries = 1) from pictures where address like 'https://race.%'), '9. two claims at once take one picture each');
end $$;
delete from pictures where true;

insert into settings (key, value) values ('pictures', '{"dollarsPerDay": 100, "perCharacterPerDay": 1000}') on conflict (key) do update set value = excluded.value;

-- Whether the setting takes a value.
create function pg_temp.takes(v jsonb) returns boolean language plpgsql as $$
begin
  update settings set value = v where key = 'pictures';
  return true;
exception when others then
  return false;
end $$;

do $$
declare v jsonb;
begin
  foreach v in array array['{"dollarsPerDay": 0, "perCharacterPerDay": 1}', '{"dollarsPerDay": 100, "perCharacterPerDay": 1000}', '{"dollarsPerDay": 0.07, "perCharacterPerDay": 20}']::jsonb[] loop
    perform pg_temp.expect(pg_temp.takes(v), '6. settings_held takes ' || v::text);
  end loop;
  foreach v in array array[
    '{"dollarsPerDay": -0.01, "perCharacterPerDay": 20}', '{"dollarsPerDay": 100.01, "perCharacterPerDay": 20}', '{"dollarsPerDay": 1.005, "perCharacterPerDay": 20}', '{"dollarsPerDay": "1", "perCharacterPerDay": 20}',
    '{"dollarsPerDay": 1, "perCharacterPerDay": 0}', '{"dollarsPerDay": 1, "perCharacterPerDay": 1001}', '{"dollarsPerDay": 1, "perCharacterPerDay": 1.5}', '{"dollarsPerDay": 1, "perCharacterPerDay": "2"}',
    '{"dollarsPerDay": 1}', '{"perCharacterPerDay": 20}', '{}', '{"dollarsPerDay": 1, "perCharacterPerDay": 20, "extra": 1}', '5', '"on"', '[]']::jsonb[] loop
    perform pg_temp.expect(not pg_temp.takes(v), '6. settings_held refuses ' || v::text);
  end loop;
end $$;
update settings set value = '{"dollarsPerDay": 100, "perCharacterPerDay": 1000}' where key = 'pictures';

-- The queue (rules 7 and 8).
do $$
declare
  admin uuid := tests.account('pic-admin');
  ch uuid := tests.character(tests.account('pic-ada'), 'Pic Ada');
  other uuid := tests.character(tests.account('pic-bo'), 'Pic Bo');
  th uuid := tests.thread('Pictures');
  p1 uuid; p2 uuid; p3 uuid;
  n1 bigint; n2 bigint; n3 bigint; n4 bigint;
  got jsonb;
  long text := 'https://x.example.com/' || repeat('a', 2048 - 22);
  row pictures;
  a text := 'https://x.example.com/a.png';
begin
  insert into admins (account) values (admin);
  p1 := tests.post(ch, th, '[img]https://x.example.com/one.png[/img]');
  p2 := tests.post(other, th, '[img]https://x.example.com/old.png[/img]');
  p3 := tests.post(ch, th, '[img]https://x.example.com/hidden.png[/img]');
  perform tests.act(other, 'edit', th, '{"body": "[img]https://x.example.com/new.png[/img]"}', p2);
  delete from picture_asks where true;
  insert into picture_asks (post) values (p1) returning n into n1;
  insert into picture_asks (post) values (p2) returning n into n2;
  insert into picture_asks (post) values (p1) returning n into n3;
  insert into picture_asks (post) values (p3) returning n into n4;
  perform tests.become(admin);
  perform decide(null, p3, 'hide', null, 'pictures');
  perform tests.unbecome();

  got := pictures_asked(10);
  perform pg_temp.expect(got = jsonb_build_array(
    jsonb_build_object('n', n4, 'post', p3, 'by', ch, 'body', null),
    jsonb_build_object('n', n3, 'post', p1, 'by', ch, 'body', '[img]https://x.example.com/one.png[/img]'),
    jsonb_build_object('n', n2, 'post', p2, 'by', other, 'body', '[img]https://x.example.com/new.png[/img]')), '7. the asks, newest first, each post once, its words as shown: ' || got::text);
  got := pictures_asked(2);
  perform pg_temp.expect(jsonb_array_length(got) = 2 and (got -> 0 ->> 'n')::bigint = n4 and (got -> 1 ->> 'n')::bigint = n3, '7. no more than asked for: ' || got::text);

  -- Reading p1 up to its first ask keeps the later one, and other posts' asks.
  perform pictures_read(n1, p1, ch, array[a, long, long || 'a', 'http://x.example.com/plain.png', 'ftp://x.example.com/f.png']);
  perform pg_temp.expect((select array_agg(k.n order by k.n) from picture_asks k) = array[n2, n3, n4], '8. that post''s asks up to n are deleted, and a later one is kept');
  perform pg_temp.expect((select array_agg(address order by address) from pictures) = (select array_agg(u order by u) from unnest(array[a, long]) u), '8. a row for each https address of 2,048 characters or fewer');
  select * into row from pictures where address = a;
  perform pg_temp.expect(row.due_at <= clock_timestamp() and row.asked_by = ch and row.asked_at > clock_timestamp() - interval '1 minute', '8. a new address is due now');
  perform pictures_read(n3, p1, ch, '{}');
  perform pg_temp.expect((select array_agg(k.n order by k.n) from picture_asks k) = array[n2, n4], '8. with no addresses the asks are still deleted');

  -- Asked again after it was described.
  perform picture_described(a, 'h1', 1, 'A hat.', '', '');
  update pictures set described_at = clock_timestamp() - interval '6 days', tried_at = clock_timestamp() - interval '6 days', asked_at = clock_timestamp() - interval '6 days' where address = a;
  perform pictures_read(0, p1, other, array[a]);
  select * into row from pictures where address = a;
  perform pg_temp.expect(row.due_at is null and row.asked_by = other and row.asked_at > clock_timestamp() - interval '1 minute', '8. described under a week ago: asked by the newest, not due');
  update pictures set described_at = clock_timestamp() - interval '8 days', tries = 2 where address = a;
  perform pictures_read(0, p1, ch, array[a]);
  select * into row from pictures where address = a;
  perform pg_temp.expect(row.due_at <= clock_timestamp() and row.tries = 0, '8. described a week ago or more: due now with no tries');

  -- Asked again after it stopped trying.
  update pictures set description = null, motion = null, words = null, described_at = null, hash = null, due_at = null, claimed_until = null, tries = 3, why = 'gone', tried_at = clock_timestamp() - interval '23 hours' where address = a;
  perform pictures_read(0, p1, ch, array[a]);
  perform pg_temp.expect((select due_at is null and tries = 3 from pictures where address = a), '8. stopped under a day ago: not due');
  update pictures set tried_at = clock_timestamp() - interval '25 hours' where address = a;
  perform pictures_read(0, p1, ch, array[a]);
  perform pg_temp.expect((select due_at <= clock_timestamp() and tries = 0 from pictures where address = a), '8. stopped with no description a day ago or more: due now with no tries');
  update pictures set description = 'A hat.', described_at = clock_timestamp() - interval '2 days', due_at = null, tries = 3, tried_at = clock_timestamp() - interval '25 hours' where address = a;
  perform pictures_read(0, p1, ch, array[a]);
  perform pg_temp.expect((select due_at is null from pictures where address = a), '8. stopped, but described under a week ago: not due');
end $$;
delete from pictures where true;

-- Claims and what comes of them (rules 9 and 11 to 14).
do $$
declare
  ch uuid := tests.character(tests.account('pic-cy'), 'Pic Cy');
  old text := 'https://y.example.com/old.png';
  new text := 'https://y.example.com/new.png';
  third text := 'https://y.example.com/third.png';
  row pictures;
  before pictures;
  got jsonb;
begin
  perform pictures_read(0, gen_random_uuid(), ch, array[old, new]);
  update pictures set asked_at = clock_timestamp() - interval '1 hour' where address = old;
  got := picture_claim();
  perform pg_temp.expect(got = jsonb_build_object('address', new), '9. the newest asked first, its address alone: ' || coalesce(got::text, 'null'));
  select * into row from pictures where address = new;
  perform pg_temp.expect(row.tries = 1 and row.tried_at > clock_timestamp() - interval '1 minute'
    and row.claimed_until between clock_timestamp() + interval '9 minutes' and clock_timestamp() + interval '10 minutes', '9. a claim sets claimed_until, tried_at and tries');
  perform pg_temp.expect(picture_claim() ->> 'address' = old, '9. a claimed one is not given again');
  perform pg_temp.expect(picture_claim() is null, '9. none due is null');

  perform picture_described(new, 'hash-new', 4, 'A hat.', 'It spins.', 'GO');
  select * into row from pictures where address = new;
  perform pg_temp.expect(row.hash = 'hash-new' and row.frames = 4 and row.description = 'A hat.' and row.motion = 'It spins.' and row.words = 'GO'
    and row.described_at > clock_timestamp() - interval '1 minute' and row.tries = 0 and row.due_at is null and row.claimed_until is null, '11. what was described is kept, and nothing is due');

  -- The same file.
  select * into before from pictures where address = old;
  perform pg_temp.expect(picture_same(old, 'no-such-hash') is false, '12. an unknown file answers false');
  select * into row from pictures where address = old;
  perform pg_temp.expect(to_jsonb(row) = to_jsonb(before), '12. and changes nothing');
  perform pg_temp.expect(picture_same(old, 'hash-new') is true, '12. a file seen at another address answers true');
  select * into row from pictures where address = old;
  perform pg_temp.expect(row.hash = 'hash-new' and row.frames = 4 and row.description = 'A hat.' and row.motion = 'It spins.' and row.words = 'GO'
    and row.described_at > clock_timestamp() - interval '1 minute' and row.tries = 0 and row.due_at is null and row.claimed_until is null, '12. and this address takes its words');
  update pictures set described_at = clock_timestamp() - interval '9 days', due_at = clock_timestamp() where address = new;
  perform pg_temp.expect(picture_same(new, 'hash-new') is true, '12. a file unchanged at its own address answers true');
  select * into row from pictures where address = new;
  perform pg_temp.expect(row.described_at > clock_timestamp() - interval '1 minute' and row.due_at is null and row.description = 'A hat.', '12. and its words stand, described now');
  perform picture_described(old, 'hash-two', 1, 'The older words.', '', '');
  perform picture_described(new, 'hash-two', 1, 'The newer words.', '', '');
  update pictures set described_at = clock_timestamp() - interval '1 day' where address = old;
  perform pictures_read(0, gen_random_uuid(), ch, array[third]);
  perform pg_temp.expect(picture_same(third, 'hash-two') is true, '12. where two had the file');
  perform pg_temp.expect((select description from pictures where address = third) = 'The newer words.', '12. the newest described gives its words');

  -- Failures.
  delete from pictures where true;
  perform pictures_read(0, gen_random_uuid(), ch, array[old]);
  perform picture_claim();
  perform picture_failed(old, 'network', true);
  perform pg_temp.expect((select due_at between clock_timestamp() + interval '9 minutes' and clock_timestamp() + interval '10 minutes' from pictures where address = old), '13. due ten minutes after a first try');
  perform pg_temp.expect(picture_claim() is null, '13. not claimed before it is due');
  update pictures set due_at = clock_timestamp(), claimed_until = null where address = old;
  perform picture_claim();
  perform picture_failed(old, 'network', true);
  perform pg_temp.expect((select due_at between clock_timestamp() + interval '179 minutes' and clock_timestamp() + interval '180 minutes' from pictures where address = old), '13. due three hours after a second');
  update pictures set due_at = clock_timestamp(), claimed_until = null where address = old;
  perform picture_claim();
  perform picture_failed(old, 'network', true);
  perform pg_temp.expect((select due_at is null and tries = 3 from pictures where address = old), '13. nothing due after a third');
  perform picture_described(old, 'h', 1, 'A hat.', '', '');
  update pictures set due_at = clock_timestamp() where address = old;
  perform picture_claim();
  perform picture_failed(old, 'gone', false);
  perform pg_temp.expect((select due_at is null and description = 'A hat.' from pictures where address = old), '13. without again nothing is due, and a description stays');

  -- A run that died.
  delete from pictures where true;
  perform pictures_read(0, gen_random_uuid(), ch, array[old]);
  perform pg_temp.expect(picture_claim() is not null, '14. the first claim');
  update pictures set claimed_until = clock_timestamp() - interval '1 second' where address = old;
  perform pg_temp.expect(picture_claim() ->> 'address' = old, '14. given again once its ten minutes are past');
  update pictures set claimed_until = clock_timestamp() - interval '1 second' where address = old;
  perform pg_temp.expect(picture_claim() ->> 'address' = old, '14. and a third time');
  update pictures set claimed_until = clock_timestamp() - interval '1 second' where address = old;
  perform pg_temp.expect(picture_claim() is null, '14. and no more once three tries are spent');
end $$;
delete from pictures where true;

-- The day's limits (rule 10). The day is the UTC day.
do $$
declare
  ada uuid := tests.character(tests.account('pic-dee'), 'Pic Dee');
  bo uuid := tests.character(tests.account('pic-eli'), 'Pic Eli');
  yesterday timestamptz := (date_trunc('day', clock_timestamp() at time zone 'utc') at time zone 'utc') - interval '1 minute';
  i integer;
begin
  update settings set value = '{"dollarsPerDay": 1, "perCharacterPerDay": 2}' where key = 'pictures';
  perform pictures_read(0, gen_random_uuid(), bo, array['https://z.example.com/bo.png']);
  perform pictures_read(0, gen_random_uuid(), ada, array['https://z.example.com/1.png', 'https://z.example.com/2.png', 'https://z.example.com/3.png']);
  update pictures set asked_at = clock_timestamp() - interval '1 hour' where asked_by = bo;
  for i in 1..3 loop
    update pictures set asked_at = clock_timestamp() - make_interval(mins => i) where address = format('https://z.example.com/%s.png', i);
  end loop;

  insert into model_calls (at, duty, provider, model, cost_microdollars, outcome) values
    (yesterday, 'picture', 'test', 'test', 5000000, 'ok'), (clock_timestamp(), 'filing', 'test', 'test', 5000000, 'ok'), (clock_timestamp(), 'picture', 'test', 'test', 999999, 'ok');
  perform pg_temp.expect(picture_claim() ->> 'address' = 'https://z.example.com/1.png', '10. under the dollars, yesterday''s and other duties not counted');
  insert into model_calls (duty, provider, model, cost_microdollars, outcome) values ('picture', 'test', 'test', 1, 'ok');
  perform pg_temp.expect(picture_claim() is null, '10. null once today''s picture calls come to dollarsPerDay');

  update settings set value = '{"dollarsPerDay": 100, "perCharacterPerDay": 2}' where key = 'pictures';
  perform pg_temp.expect(picture_claim() ->> 'address' = 'https://z.example.com/2.png', '10. given again under the limit');
  perform pg_temp.expect(picture_claim() ->> 'address' = 'https://z.example.com/bo.png', '10. a character at its limit is passed over');
  perform pg_temp.expect(picture_claim() is null, '10. and waits');
  update pictures set tried_at = yesterday where tried_at is not null;
  perform pg_temp.expect(picture_claim() ->> 'address' = 'https://z.example.com/3.png', '10. and is given the next day');
end $$;
delete from pictures where true;

-- The words (rule 15).
do $$
declare
  ch uuid := tests.character(tests.account('pic-fay'), 'Pic Fay');
  a text := 'https://w.example.com/a.png';
  b text := 'https://w.example.com/b.png';
  waiting text := 'https://w.example.com/waiting.png';
  unknown text[] := array(select 'https://w.example.com/none/' || g from generate_series(1, 199) g);
  got jsonb;
begin
  perform pictures_read(0, gen_random_uuid(), ch, array[a, b, waiting]);
  perform picture_described(a, 'ha', 1, 'A hat.', 'It spins.', 'GO');
  perform picture_described(b, 'hb', 1, 'A shoe.', '', '');
  got := picture_words(array[waiting, 'https://w.example.com/unknown.png', a]);
  perform pg_temp.expect(got = jsonb_build_array(jsonb_build_object('address', a, 'description', 'A hat.', 'motion', 'It spins.', 'words', 'GO')), '15. the described alone: ' || got::text);
  got := picture_words(unknown || array[a, b]);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 ->> 'address' = a, '15. the first 200 addresses alone: ' || got::text);
end $$;

-- Who may (rule 15, and the tables).
do $$
declare
  f text;
begin
  foreach f in array array['pictures_asked(integer)', 'pictures_read(bigint, uuid, uuid, text[])', 'picture_claim()', 'picture_described(text, text, integer, text, text, text)',
    'picture_same(text, text)', 'picture_failed(text, text, boolean)', 'picture_words(text[])'] loop
    perform pg_temp.expect(has_function_privilege('service_role', 'public.' || f, 'execute'), '15. service_role may call ' || f);
    perform pg_temp.expect(not has_function_privilege('anon', 'public.' || f, 'execute') and (f = 'picture_words(text[])') = has_function_privilege('authenticated', 'public.' || f, 'execute'), '15. no player may call ' || f);
    perform pg_temp.expect((select prosecdef from pg_proc where oid = ('public.' || f)::regprocedure), '15. security definer: ' || f);
  end loop;
  foreach f in array array['picture_asks', 'pictures'] loop
    perform pg_temp.expect((select relrowsecurity from pg_class where oid = ('public.' || f)::regclass), 'row security on ' || f);
    perform pg_temp.expect(not exists (select 1 from pg_policies where tablename = f), 'no policy on ' || f);
    perform pg_temp.expect(not has_table_privilege('anon', 'public.' || f, 'select, insert, update, delete') and not has_table_privilege('authenticated', 'public.' || f, 'select, insert, update, delete'), 'no grant on ' || f);
  end loop;
end $$;
