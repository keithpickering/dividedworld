-- A pitch keeps its link (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 2; boundary supabase/migrations/0501_pitch_source_url.sql): the column
-- staff_pitches.source_url and its checks, the trigger that never lets it change, and open_pitches listing it. One file, one case: it raises an exception
-- when a check fails. apply_meeting's part is 0501-pitch-source-url-apply.acceptance.sql; what must not change is 0501-pitch-source-url.holds.acceptance.sql.
--
-- Not decided by the Spec, so not asserted: the error code of a refused insert (any refusal counts, and each refusal below is shown against an accepted
-- row made the same way, so the refusal is the link's and no other), and the control characters the column does not name.
-- A pitch's other words are refused as 0495 refuses them (55000, "a pitch's words are never changed"); the link is held to that message and code.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The SQLSTATE and message a statement is refused with (null when it ran). The statement runs in a subtransaction, so a refused call leaves nothing behind.
create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create temp sequence su_slots;

-- A meeting, begun at the next slot (an hour after the last one).
create function pg_temp.newm() returns bigint language sql as $$
  select (begin_meeting('2031-03-01T00:00:00Z'::timestamptz + nextval('su_slots') * interval '1 hour') ->> 'meeting')::bigint
$$;

-- A pitch row for a new meeting with the given source and link, as an insert statement's text; `kind_` and `url_` are SQL literals (null, or a quoted string).
create function pg_temp.ins(kind_ text, text_ text, url_ text) returns text language sql as $$
  select format('insert into staff_pitches (meeting, staff, board, subject, source_kind, source_text, source_url) values (%s, ''su-mem'', '''', ''A subject'', %s, %s, %s) returning id',
    pg_temp.newm(), kind_, text_, url_)
$$;

-- The refusal (or null) of a feed pitch with the link given as plain text.
create function pg_temp.feed_url(url text) returns text language sql as $$
  select pg_temp.coded(pg_temp.ins('''feed''', '''A headline''', quote_literal(url)))
$$;

insert into characters (name, staff, staff_kind, debuted_at) values ('Su Member', 'su-mem', 'persona', now());

-- ---- The column: text, null by default ----
do $$
begin
  perform pg_temp.expect(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'staff_pitches' and column_name = 'source_url'
    and data_type = 'text' and is_nullable = 'YES' and column_default is null), 'staff_pitches has no nullable source_url text column with no default');
end $$;

-- ---- The column's checks ----
do $$
declare
  s text;
  good text[] := array[
    'https://a.example/1', 'http://a.example', 'https://a.example/a?b=1&c=2#frag', 'https://a.example/a.', 'https://a.example/a(b)',
    'https://a.example/' || repeat('x', 382)];
  bad text[] := array[
    'javascript:alert(1)', 'ftp://a.example/1', '/relative/path', 'a.example/1', 'https://', 'http://', 'HTTPS://a.example/1', '',
    'https://a.example/a b', E'https://a.example/a\tb', E'https://a.example/a\nb', 'https://a.example/ a', 'https://a.example/a ',
    'https://a.example/[b]', 'https://a.example/a[', 'https://a.example/a]', 'https://a.example/<b>', 'https://a.example/a<', 'https://a.example/a>',
    'https://a.example/"b"', E'https://a.example/a\\b', 'https://a.example/`b`',
    'https://a.example/' || repeat('x', 383)];
  u text;
begin
  -- What the checks let through: a feed pitch with each of these links is stored.
  foreach u in array good loop
    s := pg_temp.feed_url(u);
    perform pg_temp.expect(s is null, format('a feed pitch with the link %L was refused: %s', left(u, 60), s));
  end loop;
  -- A feed pitch with no link is stored, and keeps null.
  s := pg_temp.coded(pg_temp.ins('''feed''', '''A headline''', 'null'));
  perform pg_temp.expect(s is null, 'a feed pitch with no link was refused: ' || coalesce(s, ''));
  perform pg_temp.expect(exists (select 1 from staff_pitches where source_kind = 'feed' and source_url is null), 'a feed pitch with no link did not keep null');
  -- What they refuse.
  foreach u in array bad loop
    s := pg_temp.feed_url(u);
    perform pg_temp.expect(s is not null, format('a feed pitch with the link %L was stored (%s characters)', left(u, 60), char_length(u)));
  end loop;
  -- The link is for a feed pitch alone: a day's pitch, and a pitch with no source, are refused with one, and stored without.
  s := pg_temp.coded(pg_temp.ins('''day''', '''1996: X.''', '''https://a.example/1'''));
  perform pg_temp.expect(s is not null, 'a day pitch with a link was stored');
  s := pg_temp.coded(pg_temp.ins('null', 'null', '''https://a.example/1'''));
  perform pg_temp.expect(s is not null, 'a pitch with no source and a link was stored');
  s := pg_temp.coded(pg_temp.ins('''day''', '''1996: X.''', 'null'));
  perform pg_temp.expect(s is null, 'a day pitch with no link was refused: ' || coalesce(s, ''));
  s := pg_temp.coded(pg_temp.ins('null', 'null', 'null'));
  perform pg_temp.expect(s is null, 'a pitch with no source and no link was refused: ' || coalesce(s, ''));
end $$;

-- ---- The link is one of a pitch's words: it never changes ----
do $$
declare
  p bigint; q bigint; r bigint;
  words text; link_ text;
begin
  execute pg_temp.ins('''feed''', '''A headline''', '''https://a.example/1''') into p;
  execute pg_temp.ins('''feed''', '''A headline''', 'null') into q;
  execute pg_temp.ins('''feed''', '''A headline''', '''https://a.example/1''') into r;
  -- The message and code the pitch's other words are refused with.
  words := pg_temp.coded(format('update staff_pitches set subject = ''Another subject'' where id = %s', p));
  perform pg_temp.expect(words like '55000 %', 'changing a pitch''s subject was not refused with 55000: ' || coalesce(words, 'null'));
  link_ := pg_temp.coded(format('update staff_pitches set source_url = ''https://a.example/2'' where id = %s', p));
  perform pg_temp.expect(link_ = words, format('changing the link was not refused as the other words are (%L): %L', words, link_));
  link_ := pg_temp.coded(format('update staff_pitches set source_url = null where id = %s', p));
  perform pg_temp.expect(link_ = words, format('removing the link was not refused as the other words are (%L): %L', words, link_));
  link_ := pg_temp.coded(format('update staff_pitches set source_url = ''https://a.example/1'' where id = %s', q));
  perform pg_temp.expect(link_ like '55000 %', 'adding a link to a pitch with none was not refused with 55000: ' || coalesce(link_, 'null'));
  -- A pitch that ends in the same update, with its link as it was, is still ended.
  perform pg_temp.expect(pg_temp.coded(format('update staff_pitches set state = ''passed'', why = ''no'', ended_at = now() where id = %s', r)) is null, 'ending a pitch with a link was refused');
  perform pg_temp.expect((select source_url from staff_pitches where id = r) = 'https://a.example/1', 'ending a pitch changed its link');
  -- The refused updates left the link as it was.
  perform pg_temp.expect((select source_url from staff_pitches where id = p) = 'https://a.example/1' and (select source_url from staff_pitches where id = q) is null, 'a refused update changed a link');
end $$;

-- ---- open_pitches gives the key source_url on a pitch that has a link, and no key on one that has none ----
do $$
declare
  p bigint; q bigint;
  r jsonb;
  e jsonb;
begin
  delete from staff_pitches where true;
  execute pg_temp.ins('''feed''', '''A headline''', '''https://a.example/1''') into p;
  execute pg_temp.ins('''day''', '''1996: X.''', 'null') into q;
  r := open_pitches();
  perform pg_temp.expect(jsonb_array_length(r) = 2, 'open_pitches does not list the two open pitches: ' || r::text);
  select x into e from jsonb_array_elements(r) x where (x ->> 'id')::bigint = p;
  perform pg_temp.expect(e ? 'source_url' and e ->> 'source_url' = 'https://a.example/1', 'open_pitches does not list the link of a pitch that has one: ' || coalesce(e::text, 'none'));
  select x into e from jsonb_array_elements(r) x where (x ->> 'id')::bigint = q;
  perform pg_temp.expect(not (e ? 'source_url') and (select array_agg(k order by k) from jsonb_object_keys(e) k) = array['at', 'board', 'id', 'interest', 'meeting', 'source_kind', 'source_text', 'staff', 'subject'],
    'open_pitches lists a pitch with no link other than as today (the nine keys, no source_url): ' || e::text);
  select x into e from jsonb_array_elements(r) x where (x ->> 'id')::bigint = p;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['at', 'board', 'id', 'interest', 'meeting', 'source_kind', 'source_text', 'source_url', 'staff', 'subject'],
    'a pitch with a link has not the old nine keys and source_url: ' || e::text);
end $$;
