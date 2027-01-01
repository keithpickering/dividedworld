-- What the acceptance test of the pictures' functions leaves out (0985_pictures.sql).
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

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
  update pictures set described_at = clock_timestamp() - interval '8 days' where address = a;
  perform pictures_read(0, gen_random_uuid(), ch, array[a]);
  perform picture_claim();
  perform picture_failed(a, 'gone', false);
  perform pg_temp.expect(picture_words(array[a]) -> 0 ->> 'description' = 'A hat.', 'the words stay');

  -- A picture whose asking character is not known waits for no character's limit.
  delete from pictures where true;
  update settings set value = '{"dollarsPerDay": 1, "perCharacterPerDay": 1}' where key = 'pictures';
  perform pictures_read(0, gen_random_uuid(), null, array[a]);
  perform pg_temp.expect(picture_claim() ->> 'address' = a, 'no character, no limit');

  -- An ask of a post that is not there has no words, and is still taken out of the queue.
  insert into picture_asks (post) values ('00000000-0000-4000-8000-0000000000aa');
  perform pg_temp.expect(pictures_asked(10) -> 0 -> 'body' = 'null'::jsonb, 'a post not there has no body');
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
