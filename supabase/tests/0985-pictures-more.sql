-- What the acceptance test of the pictures' functions leaves out (0985_pictures.sql).
-- kayfabb-sql: alone
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- Two claims at once keep to a character's limit: the second sees what the first took.
do $$
declare said text[];
begin
  perform tests.commit($c$
    insert into settings (key, value) values ('pictures', '{"dollarsPerDay": 1, "perCharacterPerDay": 1}') on conflict (key) do update set value = excluded.value;
    do $d$ begin
      perform tests.character(tests.account('pic-two'), 'Pic Two');
      perform pictures_read(1, gen_random_uuid(), (select id from characters where name = 'Pic Two'), array['https://two.example.com/1.png', 'https://two.example.com/2.png']);
    end $d$;
  $c$);
  said := tests.race_service('select picture_claim()', 'select picture_claim()');
  perform pg_temp.expect(said[1] is null and said[2] is null, 'a claim raised: ' || coalesce(said[1], '') || coalesce(said[2], ''));
  perform pg_temp.expect((select count(*) filter (where tries = 1) = 1 from pictures where address like 'https://two.%'), 'two claims at once pass a limit of one');
end $$;
delete from pictures where true;

do $$
declare
  ch uuid := tests.character(tests.account('pic-gus'), 'Pic Gus');
  a text := 'https://m.example.com/a.png';
begin
  delete from settings where key = 'pictures';
  perform pictures_read(0, gen_random_uuid(), ch, array[a, a]);
  perform pg_temp.expect((select count(*) = 1 from pictures), 'an address given twice is one row');
  perform pg_temp.expect(picture_claim() is null, 'with no setting nothing is claimed');
  insert into settings (key, value) values ('pictures', '{"dollarsPerDay": 0, "perCharacterPerDay": 10}');
  perform pg_temp.expect(picture_claim() is null, 'with dollarsPerDay 0 nothing is claimed');
  update settings set value = '{"dollarsPerDay": 1, "perCharacterPerDay": 10}' where key = 'pictures';
  perform pg_temp.expect(picture_claim() ->> 'address' = a, 'and with a dollar it is');

  -- A second look that fails keeps the words of the first.
  perform picture_described(a, 'h', 1, 'A hat.', '', '');
  update pictures set described_at = clock_timestamp() - interval '8 days', tried_at = clock_timestamp() - interval '8 days' where address = a;
  perform pictures_read(0, gen_random_uuid(), ch, array[a]);
  perform picture_claim();
  perform picture_failed(a, 'gone', false);
  perform pg_temp.expect((select why = 'gone' and claimed_until is null from pictures where address = a), 'why it failed is kept, and no claim is left');
  perform pg_temp.expect(picture_words(array[a]) -> 0 ->> 'description' = 'A hat.', 'the words stay');

  -- Posting it again does not have it tried without end: one try failed today, so the next waits a day.
  perform pictures_read(0, gen_random_uuid(), ch, array[a]);
  perform pg_temp.expect((select due_at is null from pictures where address = a), 'described long ago and failed today: not due');
  update pictures set tried_at = clock_timestamp() - interval '25 hours' where address = a;
  perform pictures_read(0, gen_random_uuid(), ch, array[a]);
  perform pg_temp.expect((select due_at <= clock_timestamp() and tries = 0 from pictures where address = a), 'and a day later it is');
  perform picture_claim();
  perform picture_described(a, 'h', 1, 'A hat.', '', '');
  perform pg_temp.expect((select why is null from pictures where address = a), 'described, it no longer says why it failed');

  -- Three claims that all died leave it due and never given; a day later a post has it tried again. While the third may still be at work, nothing is reset.
  delete from pictures where true;
  insert into pictures (address, asked_at, due_at, claimed_until, tried_at, tries)
    values (a, clock_timestamp(), clock_timestamp() - interval '26 hours', clock_timestamp() + interval '5 minutes', clock_timestamp() - interval '25 hours', 3);
  perform pictures_read(0, gen_random_uuid(), ch, array[a]);
  perform pg_temp.expect((select tries = 3 from pictures where address = a), 'a try still claimed is not reset');
  update pictures set claimed_until = clock_timestamp() - interval '24 hours' where address = a;
  perform pictures_read(0, gen_random_uuid(), ch, array[a]);
  perform pg_temp.expect((select tries = 0 from pictures where address = a), 'three claims that died are tried again a day later');

  -- A picture whose asking character is not known waits for no character's limit.
  delete from pictures where true;
  update settings set value = '{"dollarsPerDay": 1, "perCharacterPerDay": 1}' where key = 'pictures';
  perform pictures_read(0, gen_random_uuid(), null, array[a]);
  perform pg_temp.expect(picture_claim() ->> 'address' = a, 'no character, no limit');

  -- An ask of a post that is not there has no words, and is still taken out of the queue.
  insert into picture_asks (post) values ('00000000-0000-4000-8000-0000000000aa');
  perform pg_temp.expect(pictures_asked(10) -> 0 -> 'body' = 'null'::jsonb, 'a post not there has no body');
end $$;

-- A post whose quotes are still being concealed has no words for a minute: its ask waits, and is given with its words once they are.
do $$
declare
  admin uuid := tests.account('pic-conceal-admin');
  ch uuid := tests.character(tests.account('pic-hal'), 'Pic Hal');
  th uuid := tests.thread('Concealed pictures');
  p uuid := tests.post(ch, th, 'Words.');
  q uuid := tests.post(ch, th, format('[quote=%s]Words.[/quote] [img]https://c.example.com/1.png[/img]', p));
begin
  delete from picture_asks where true;
  insert into admins (account) values (admin);
  insert into picture_asks (post) values (q);
  perform tests.become(admin);
  perform decide(null, p, 'hide', null, 'pictures');
  perform tests.unbecome();
  perform pg_temp.expect(pictures_asked(10) = '[]'::jsonb, 'a post being concealed waits');
  perform record_layer(q, array[p], format('[quote=%s][/quote] [img]https://c.example.com/1.png[/img]', p));
  perform pg_temp.expect(pictures_asked(10) -> 0 ->> 'body' like '%c.example.com%', 'and is given once it is concealed');
end $$;

-- A post whose author is veiled asks as the one stand-in, never as the mask behind it: whose limit a picture counts against is kept, and when it is described can be seen.
do $$
declare
  ch uuid := tests.character(tests.account('pic-vera'), 'Pic Vera');
  p uuid := tests.post(ch, tests.thread('Veiled pictures'), '[img]https://v.example.com/1.png[/img]');
  stand uuid;
begin
  select c.id into stand from characters c where c.staff_kind = 'anonymous';
  if stand is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning id into stand; end if;
  delete from picture_asks where true;
  insert into picture_asks (post) values (p);
  perform pg_temp.expect(pictures_asked(10) -> 0 ->> 'by' = ch::text, 'its author while nothing veils it');
  insert into post_veils (play, post, veil, author, ends_at) values (p, p, 'author', ch, now() + interval '1 day');
  perform pg_temp.expect(pictures_asked(10) -> 0 ->> 'by' = stand::text, 'the stand-in while its author is veiled: ' || pictures_asked(10)::text);
  perform pg_temp.expect(pictures_asked(10) -> 0 ->> 'body' like '%v.example.com%', 'with its words');
end $$;

-- An idle minute reads by index: the due, the day's tried, the same file, and the day's picture calls.
do $$
declare
  want text;
begin
  foreach want in array array['pictures_due', 'pictures_tried', 'pictures_hash', 'picture_asks_post', 'model_calls_pictures'] loop
    perform pg_temp.expect(to_regclass('public.' || want) is not null, 'the index ' || want);
  end loop;
end $$;
