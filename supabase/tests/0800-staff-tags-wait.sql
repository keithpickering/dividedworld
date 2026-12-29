-- A tag waits on a persona as a reply does (supabase/migrations/0800_staff_tags_wait.sql; docs/plans/2026-12-29-summoned-staff-plan.md, Task 1), beside its acceptance file: what counts as a tag, the persona_tags
-- table, every filter of a waiting reply on the tag branch, the four reads and both writes, a ruling on a tag, the thread that takes no post, the presence box, and the plan of the tag read on a busy instance.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.persona(k text, name text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (name, k, 'persona', now()) returning id
$$;
create function pg_temp.tag(k text) returns text language sql as $$ select format('@[%s](%s)', name, id) from characters where staff = k $$;
create function pg_temp.player(k text) returns uuid language sql as $$ select tests.character(tests.account(k), 'P ' || k) $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'utc')::date $$;
create function pg_temp.session(k text) returns bigint language sql as $$ select id from staff_sessions where staff = k and day = pg_temp.today() $$;
create function pg_temp.open_sessions(keys text[]) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform write_sessions(pg_temp.today(), (select jsonb_agg(jsonb_build_object('staff', k, 'start', 0, 'end', 1440)) from unnest(keys) k));
  perform tests.unbecome();
end $$;
create function pg_temp.bot(k text, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  made := write_staff_act(k, 'post', in_thread, quoting, jsonb_build_object('body', body));
  perform set_config('kayfabb.staff_act_at', '', true);
  return (made ->> 'id')::uuid;
end $$;
create function pg_temp.say(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select owner from characters where id = through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;
-- The keys (of the ones named) whose persona the post waits on, in pool_waiting.
create function pg_temp.on_(r uuid, keys text[]) returns text language sql as $$
  select coalesce(string_agg(distinct g ->> 'staff', ',' order by g ->> 'staff'), '')
  from jsonb_array_elements(pool_waiting(keys, now() - interval '2 days')) g, jsonb_array_elements(g -> 'replies') y where y ->> 'act' = r::text
$$;
-- How often each read lists the post for the persona.
create function pg_temp.seen(r uuid, k text) returns text language sql as $$
  with x as (select a.thread, t.board from acts a join threads t on t.id = a.thread where a.id = r), since as (select now() - interval '2 days' as s)
  select format('rows=%s thread=%s board=%s all=%s',
    (select count(distinct w.act) from pool_waiting_rows(array[k], s) w where w.act = r),
    (select count(distinct w.act) from x, pool_waiting_in_thread(x.thread, array[k], s) w where w.act = r),
    (select count(distinct w.act) from x, pool_waiting_in_board(x.board, array[k], s) w where w.act = r),
    (select count(*) from jsonb_array_elements(pool_waiting(array[k], s)) e, jsonb_array_elements(e -> 'replies') y where e ->> 'staff' = k and y ->> 'act' = r::text))
  from since
$$;
create function pg_temp.waits(r uuid, k text) returns boolean language sql as $$ select pg_temp.seen(r, k) = 'rows=1 thread=1 board=1 all=1' $$;
create function pg_temp.none(r uuid, k text) returns boolean language sql as $$ select pg_temp.seen(r, k) = 'rows=0 thread=0 board=0 all=0' $$;
create function pg_temp.turn(k text, r uuid, ruling jsonb default null) returns jsonb language plpgsql as $$
declare said jsonb;
begin
  perform tests.become_service();
  begin
    said := write_staff_turn(k, pg_temp.session(k), (select thread from acts where id = r), r, array[r], 'Answering.', 0, ruling);
  exception when others then said := jsonb_build_object('error', sqlerrm);
  end;
  perform tests.unbecome();
  return said;
end $$;
create function pg_temp.attempt(k text, r uuid, outcome text) returns text language plpgsql as $$
declare said text;
begin
  perform tests.become_service();
  said := pg_temp.refused(format('select record_turn_attempt(%L, %L, %L, %L::uuid[], %L, true, 0)', k, pg_temp.session(k), (select thread from acts where id = r), array[r], outcome));
  perform tests.unbecome();
  return said;
end $$;

-- ---- A tag in a thread the persona never posted in: named in pool_read, a spin's opening Act, and what is no tag ----
do $$
declare
  a uuid := pg_temp.player('tw-ann'); other uuid := pg_temp.player('tw-other');
  t uuid := tests.thread('Tw untouched'); spun uuid := tests.thread('Tw spun'); seen_ jsonb; r uuid; s uuid; one uuid; e uuid;
begin
  perform pg_temp.persona('tw-one', 'Tw One');
  r := pg_temp.say(a, t, 'Over here ' || pg_temp.tag('tw-one'));
  perform pg_temp.expect(pg_temp.waits(r, 'tw-one'), 'a tag in a thread the persona never posted in does not wait: ' || pg_temp.seen(r, 'tw-one'));
  perform tests.become_service();
  seen_ := pool_read(t, 'tw-one', array[r], 10);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(seen_ -> 'posts') p where p ->> 'act' = r::text), 'pool_read does not return the tagging post: ' || seen_::text);

  -- A spin's opening Act waits, and only the opening one.
  s := tests.act(a, 'spin', spun, jsonb_build_object('title', 'T', 'body', 'Spun at ' || pg_temp.tag('tw-one')), r);
  perform pg_temp.expect(pg_temp.waits(s, 'tw-one'), 'a spin that tags does not wait: ' || pg_temp.seen(s, 'tw-one'));
  s := tests.act(a, 'spin', spun, jsonb_build_object('title', 'T', 'body', 'Again ' || pg_temp.tag('tw-one')), r);
  perform pg_temp.expect((select seq from acts where id = s) > 1 and pg_temp.none(s, 'tw-one'), 'a spin that is not its thread''s opening waits: ' || pg_temp.seen(s, 'tw-one'));

  -- The row: the Act, the character, the Act's own time; none for another kind, for words with no tag, or for a tag of a player.
  e := tests.act(a, 'edit', t, jsonb_build_object('body', 'Now ' || pg_temp.tag('tw-one')), r);
  perform pg_temp.expect(not exists (select 1 from persona_tags where act = e), 'an edit wrote a tag');
  e := pg_temp.say(a, t, format('@[x](%s) and Tw One', other));
  perform pg_temp.expect(not exists (select 1 from persona_tags where act = e), 'a tag of a player wrote a row');
  perform pg_temp.expect((select string_agg((g.at = a2.created_at)::text || ' ' || c.staff, ',') from persona_tags g join acts a2 on a2.id = g.act join characters c on c.id = g.tagged where g.act = r) = 'true tw-one', 'the row of a tag is not its Act''s time and persona');
  e := tests.act(a, 'post', t, jsonb_build_object('body', pg_temp.tag('tw-one')), null, now() - interval '30 hours');
  perform pg_temp.expect((select at from persona_tags where act = e) = now() - interval '30 hours', 'a row''s time is the insert''s, not the Act''s');
  -- Older than the reads' since: none of them lists it, a thread's and a board's included.
  declare old uuid;
  begin
    old := tests.act(pg_temp.player('tw-old'), 'post', tests.thread('Tw old'), jsonb_build_object('body', pg_temp.tag('tw-one')), null, now() - interval '49 hours');
    perform pg_temp.expect(pg_temp.none(old, 'tw-one'), 'a tag older than the wait waits: ' || pg_temp.seen(old, 'tw-one'));
  end;
end $$;

-- ---- Which words are read ----
do $$
declare
  a uuid := pg_temp.player('tw-words'); t uuid := tests.thread('Tw words'); c record; r uuid; six text;
begin
  perform pg_temp.persona('tw-w', 'Tw W');
  for c in select * from (values
      ('[b]%s[/b]', true), ('[url=https://example.com]%s[/url]', true), ('[spoiler]%s[/spoiler]', true), ('[ispoiler]%s[/ispoiler]', true), ('[list][*]%s[/list]', true),
      ('[center][color=red]%s[/color][/center]', true), ('[code]x[/code] %s', true), ('[noparse]x[/noparse]%s', true), ('[code] %s', true), ('[noparse] %s', true),
      ('[quote]x[/quote] %s', true), ('[quoted]%s', true), ('a[code]x[/code]%s', true),
      ('[quote]%s[/quote]', false), ('[QUOTE]%s[/QUOTE]', false), ('[quote="Bob"]%s[/quote]', false), ('[quote=Bob]%s[/quote]', false), ('[quote][quote]x[/quote]%s[/quote]', false), ('[quote]%s', false), ('[b][quote]%s[/b]', false),
      ('[code]%s[/code]', false), ('[CODE]a [quote] %s[/CODE]', false), ('[noparse]%s[/noparse]', false), ('[noparse][/code]%s[/noparse]', false), ('[noparse][code][/noparse] [code]%s[/code]', false),
      ('[quote][code][/quote]%s[/code]', false), ('[quote]a[code][/quote][/code] %s', false)
    ) v(shape, counts)
  loop
    r := tests.act(a, 'post', t, jsonb_build_object('body', format(c.shape, pg_temp.tag('tw-w'))));
    perform pg_temp.expect(exists (select 1 from persona_tags where act = r) = c.counts, format('the shape %s %s', c.shape, case when c.counts then 'tags nobody' else 'tags someone' end));
  end loop;
  -- Another mention's typed name is only a name: one that reads as an opener or a closer opens and closes nothing, before the persona's tag or around it.
  for c in select * from (values
      ('@[quote](%2$s) and %1$s', true), ('@[Quote Master](%2$s) and %1$s', true), ('@[code](%2$s) %1$s [/code]', true), ('@[noparse](%2$s) %1$s [/noparse]', true),
      ('[quote] @[/quote](%2$s) %1$s', false), ('@[[quote](%2$s) %1$s', true),
      ('[code]@[x](%2$s) %1$s[/code]', false), ('[code] @[/code](%2$s) %1$s', true), ('[noparse]@[quote](%2$s) %1$s[/noparse]', false), ('[quote]@[quote](%2$s) %1$s[/quote]', false),
      ('hey@[quote]%1$s[/quote]', false), ('hey@[code]%1$s[/code]', false), ('@[a[code]x[/code]b](%2$s) %1$s', true),
      ('[code]%1$s @[/code](%2$s)', false), ('hey@[quote](%2$s) %1$s', false),
      -- What the site shows as plain words opens no quote.
      ('[quote' || repeat(' ', 3000) || 'user=00000000-0000-0000-0000-000000000001]%1$s[/quote]', true),
      ('[quote user=abc]%1$s[/quote]', true), (E'[quote\n]%1$s[/quote]', true), ('[quote=' || repeat('x', 3000) || ']%1$s', true), ('[quote=""]%1$s[/quote]', true),
      ('[quote="Bob" user=00000000-0000-0000-0000-000000000001]%1$s[/quote]', false), ('[quote user=00000000-0000-0000-0000-000000000001]%1$s[/quote]', false)
    ) v(shape, counts)
  loop
    r := tests.act(a, 'post', t, jsonb_build_object('body', format(c.shape, pg_temp.tag('tw-w'), '11111111-1111-1111-1111-111111111111')));
    perform pg_temp.expect(exists (select 1 from persona_tags where act = r) = c.counts, format('the shape %s %s', left(c.shape, 80), case when c.counts then 'tags nobody' else 'tags someone' end));
  end loop;
  -- A masked name keeps its place among the first five.
  perform pg_temp.expect((select string_agg(right(g.tagged::text, 1), '' order by g.n) from persona_tags_of('@[quote](11111111-1111-1111-1111-000000000001) @[b](11111111-1111-1111-1111-000000000002) @[code](11111111-1111-1111-1111-000000000003) [/code]')
    with ordinality g(tagged, n)) = '123', 'the named mentions are not read in order');
  -- A real quote's words are another's.
  r := tests.act(a, 'post', t, jsonb_build_object('body', format('[quote=%s]%s[/quote] ok', r, pg_temp.tag('tw-w'))));
  perform pg_temp.expect(not exists (select 1 from persona_tags where act = r), 'a tag inside a real quote counts');
  -- A tag cut out by words that are joined by the cut is no tag.
  r := tests.act(a, 'post', t, jsonb_build_object('body', format('@[code]x[/code][Tw W](%s)', (select id from characters where staff = 'tw-w'))));
  perform pg_temp.expect(not exists (select 1 from persona_tags where act = r), 'cutting words out made a tag');
end $$;

-- ---- The first five distinct characters tagged, in the words read, personas or not ----
do $$
declare
  a uuid := pg_temp.player('tw-five'); p uuid := pg_temp.player('tw-five-p'); t uuid := tests.thread('Tw five'); r uuid; body_ text;
begin
  for i in 1..6 loop perform pg_temp.persona('tw-f' || i, 'Tw F' || i); end loop;
  select string_agg(pg_temp.tag('tw-f' || i), ' ' order by i) into body_ from generate_series(1, 6) i;
  r := pg_temp.say(a, t, pg_temp.tag('tw-f1') || ' ' || body_);
  perform pg_temp.expect((select string_agg(c.staff, ',' order by c.staff) from persona_tags g join characters c on c.id = g.tagged where g.act = r) = 'tw-f1,tw-f2,tw-f3,tw-f4,tw-f5', 'the first five distinct');
  -- A player takes a place; a tag in a quote takes none.
  r := pg_temp.say(a, t, format('[quote]%s[/quote] @[p](%s) %s', pg_temp.tag('tw-f6'), p, body_));
  perform pg_temp.expect((select string_agg(c.staff, ',' order by c.staff) from persona_tags g join characters c on c.id = g.tagged where g.act = r) = 'tw-f1,tw-f2,tw-f3,tw-f4', 'a player takes one of the five: ' || coalesce((select string_agg(c.staff, ',') from persona_tags g join characters c on c.id = g.tagged where g.act = r), ''));
end $$;

-- ---- Every filter of a waiting reply holds for a tag, in all the reads and writes ----
do $$
declare
  a uuid := pg_temp.player('tw-flt'); bob uuid := tests.account('tw-bob'); b uuid := tests.character(bob, 'Tw Bob');
  t uuid := tests.thread('Tw filters'); one uuid; boss uuid; r uuid; vplay uuid; sset uuid; said jsonb; msg text; before_ bigint;
begin
  boss := pg_temp.persona('tw-fa', 'Tw Fa'); perform pg_temp.persona('tw-fb', 'Tw Fb');
  -- The stand-in a veiled post reads as.
  if stand_in() is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Tw Anon', 'tw-anon', 'anonymous', now()); end if;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('twveil', 'Tw Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict (key) do nothing;
  one := pg_temp.bot('tw-fa', t, 'Fa speaks.');
  perform pg_temp.open_sessions(array['tw-fa', 'tw-fb']);

  -- A quote and a tag of one persona: one summons, counted once by the writers.
  r := pg_temp.say(a, t, format('[quote=%s]Fa speaks.[/quote] %s', one, pg_temp.tag('tw-fa')), one);
  perform pg_temp.expect(pg_temp.waits(r, 'tw-fa'), 'quote and tag: ' || pg_temp.seen(r, 'tw-fa'));
  msg := pg_temp.attempt('tw-fa', r, 'failed');
  perform pg_temp.expect(msg is null, 'an attempt on a quote-and-tag was refused: ' || msg);
  said := pg_temp.turn('tw-fa', r);
  perform pg_temp.expect(said -> 'error' is null and pg_temp.none(r, 'tw-fa'), 'a turn on a quote-and-tag: ' || said::text);
  said := pg_temp.turn('tw-fa', r);
  perform pg_temp.expect(said ->> 'error' ~ 'answered once', 'answered twice: ' || said::text);

  -- A turn and an attempt on a tag alone; the other persona it tags still waits.
  r := pg_temp.say(a, t, pg_temp.tag('tw-fa') || ' ' || pg_temp.tag('tw-fb'));
  msg := pg_temp.attempt('tw-fa', r, 'failed');
  perform pg_temp.expect(msg is null and pg_temp.waits(r, 'tw-fa'), 'a failed attempt on a tag: ' || coalesce(msg, pg_temp.seen(r, 'tw-fa')));
  msg := pg_temp.attempt('tw-fa', r, 'rejected');
  perform pg_temp.expect(msg is null and pg_temp.waits(r, 'tw-fa'), 'one rejection gave up on a tag');
  msg := pg_temp.attempt('tw-fa', r, 'rejected');
  perform pg_temp.expect(msg is null and pg_temp.none(r, 'tw-fa') and pg_temp.waits(r, 'tw-fb'), 'two rejections of a tag: ' || pg_temp.seen(r, 'tw-fa') || ' / ' || pg_temp.seen(r, 'tw-fb'));
  msg := pg_temp.attempt('tw-fb', r, 'refused');
  perform pg_temp.expect(msg is null and pg_temp.none(r, 'tw-fb'), 'a refusal of a tag: ' || coalesce(msg, pg_temp.seen(r, 'tw-fb')));

  -- A staff character's tag waits on nobody and writes its row all the same or none: it must not be listed.
  r := pg_temp.bot('tw-fa', t, 'Ask ' || pg_temp.tag('tw-fb'));
  perform pg_temp.expect(pg_temp.none(r, 'tw-fb'), 'a staff tag waits: ' || pg_temp.seen(r, 'tw-fb'));

  -- A player's post under a live author veil waits on nobody.
  r := pg_temp.say(b, t, 'Veiled ' || pg_temp.tag('tw-fb'));
  vplay := tests.act(a, 'card', t, '{"card": "twveil", "reach": "post"}', r);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (vplay, r, 'author', b, bob, now() + interval '1 day', 'post');
  perform pg_temp.expect(pg_temp.none(r, 'tw-fb'), 'a veiled tag waits: ' || pg_temp.seen(r, 'tw-fb'));
  -- Nor is it a staff character's tag for reading as the stand-in that wrote it.
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(pool_mentioned(now() - interval '1 day', now() + interval '1 day')) m where m ->> 'act' = r::text), 'a veiled player''s tag is mentioned');

  -- A persona locked out of the thread does not wait; the other tagged still does.
  r := pg_temp.say(a, t, pg_temp.tag('tw-fa') || ' ' || pg_temp.tag('tw-fb'));
  perform set_config('kayfabb.staff_writer', 'on', true);
  sset := tests.act(boss, 'set', t, '{}', one);
  perform tests.act(boss, 'spring', t, jsonb_build_object('card', 'twback', 'trigger', 'cast', 'did', 'lockedOut', 'set', sset::text, 'locks', boss::text, 'until', (now() + interval '1 day')::text), one);
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect(pg_temp.none(r, 'tw-fa') and pg_temp.waits(r, 'tw-fb'), 'a locked-out tag: ' || pg_temp.seen(r, 'tw-fa') || ' / ' || pg_temp.seen(r, 'tw-fb'));

  -- A player's tag is no `named` reason.
  r := pg_temp.say(a, t, 'Tw Fb, ' || pg_temp.tag('tw-fb'));
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(pool_named(now() - interval '1 day', now() + interval '1 day')) m where m ->> 'act' = r::text), 'a player''s tagging post is named');
end $$;

-- ---- A ruling on a tag: a reply or an opening post that tags the one who rules may be ruled on ----
do $$
declare
  a uuid := pg_temp.player('tw-rule'); t uuid := tests.thread('Tw ruling'); spun uuid := tests.thread('Tw ruling spun'); r uuid; s uuid; said jsonb; boss uuid;
begin
  boss := pg_temp.persona('tw-boss', 'Tw Boss'); perform pg_temp.persona('tw-other', 'Tw Other');
  insert into staff_offices (staff, office, cause) values ('tw-boss', 'mod', 'admin');
  perform pg_temp.open_sessions(array['tw-boss', 'tw-other']);
  r := pg_temp.say(a, t, pg_temp.tag('tw-boss') || ' grant me a thing');
  said := pg_temp.turn('tw-boss', r, jsonb_build_object('reply', r, 'ruling', 'reject'));
  perform pg_temp.expect(said #>> '{ruling,ruling}' = 'reject', 'a ruling on a tagging reply: ' || said::text);
  s := tests.act(a, 'spin', spun, jsonb_build_object('title', 'T', 'body', pg_temp.tag('tw-boss') || ' grant me another'), r);
  said := pg_temp.turn('tw-boss', s, jsonb_build_object('reply', s, 'ruling', 'confer'));
  perform pg_temp.expect(said #>> '{ruling,ruling}' = 'confer', 'a ruling on a tagging spin: ' || said::text);
  -- A tag of another is no request of the Boss.
  r := pg_temp.say(a, t, pg_temp.tag('tw-other') || ' not you');
  perform tests.become_service();
  perform pg_temp.expect(pg_temp.refused(format('select rule_request(%L, %L, %L, %L, null)', 'tw-boss', r, said #>> '{post,id}', 'reject')) ~ 'a request is a reply', 'a post tagging another was ruled on');
  perform tests.unbecome();
end $$;

-- ---- A thread that takes no post from the persona: The System's board and a closed one, for tags and replies ----
do $$
declare
  a uuid := pg_temp.player('tw-shut'); sys uuid; t uuid; one uuid; r uuid; q uuid; shut uuid; spare uuid; t2 uuid; q2 uuid; r2 uuid;
begin
  perform pg_temp.persona('tw-sys', 'Tw Sys');
  select id into sys from boards where is_system;
  if sys is null then insert into boards (slug, name, is_system) values ('tw-system', 'Tw System', true) returning id into sys; end if;
  insert into threads (board, title) values (sys, 'Tw on the system board') returning id into t;
  one := pg_temp.bot('tw-sys', t, 'Staff here.');
  r := tests.act(a, 'post', t, jsonb_build_object('body', pg_temp.tag('tw-sys')));
  q := tests.act(a, 'post', t, jsonb_build_object('body', format('[quote=%s]Staff here.[/quote] q', one)), one);
  perform pg_temp.expect(pg_temp.none(r, 'tw-sys'), 'a tag on The System''s board waits: ' || pg_temp.seen(r, 'tw-sys'));
  perform pg_temp.expect(pg_temp.none(q, 'tw-sys'), 'a reply on The System''s board waits: ' || pg_temp.seen(q, 'tw-sys'));

  -- A board merged away is closed.
  insert into boards (slug, name) values ('tw-made', 'Tw Made') returning id into shut;
  insert into boards (slug, name) values ('tw-spare', 'Tw Spare') returning id into spare;
  insert into threads (board, title) values (shut, 'Tw made thread') returning id into t2;
  one := pg_temp.bot('tw-sys', t2, 'Made here.');
  r2 := pg_temp.say(a, t2, pg_temp.tag('tw-sys'));
  q2 := pg_temp.say(a, t2, format('[quote=%s]Made here.[/quote] q', one), one);
  perform pg_temp.expect(pg_temp.waits(r2, 'tw-sys') and pg_temp.waits(q2, 'tw-sys'), 'the world: an open board''s summons does not wait');
  insert into move_kinds (key, structural, shapes_board, lasting) values ('mergeBoard', true, true, true) on conflict do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values ((select id from characters where staff = 'tw-sys'), 'move', t2, jsonb_build_object('kind', 'mergeBoard', 'params', jsonb_build_object('board', shut, 'into', spare)));
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut), 'the world: the board did not close');
  perform pg_temp.expect(pg_temp.none(r2, 'tw-sys') and pg_temp.none(q2, 'tw-sys'), 'a summons on a closed board waits: ' || pg_temp.seen(r2, 'tw-sys') || ' / ' || pg_temp.seen(q2, 'tw-sys'));

  -- A board whose creating move ended is closed too.
  declare made uuid; mv uuid; t3 uuid; r3 uuid;
  begin
    insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict do nothing;
    perform set_config('kayfabb.staff_writer', 'on', true);
    insert into acts (character, kind, thread, payload) values ((select id from characters where staff = 'tw-sys'), 'move', t2, jsonb_build_object('kind', 'createBoard', 'params', '{}'::jsonb)) returning id into mv;
    perform set_config('kayfabb.staff_writer', '', true);
    insert into boards (slug, name, created_by_act) values ('tw-ended', 'Tw Ended', mv) returning id into made;
    insert into threads (board, title) values (made, 'Tw ended thread') returning id into t3;
    r3 := tests.act(a, 'post', t3, jsonb_build_object('body', pg_temp.tag('tw-sys')));
    perform pg_temp.expect(pg_temp.waits(r3, 'tw-sys'), 'a tag on a board a move made does not wait: ' || pg_temp.seen(r3, 'tw-sys'));
    perform set_config('kayfabb.move_end_writer', 'on', true);
    insert into acts (kind, thread, target_act_id, payload) values ('move_end', t2, mv, '{"why": "reversed", "by": "admin"}');
    perform set_config('kayfabb.move_end_writer', '', true);
    perform pg_temp.expect(pg_temp.none(r3, 'tw-sys'), 'a summons on a board whose move ended waits: ' || pg_temp.seen(r3, 'tw-sys'));
  end;
end $$;

-- ---- The presence box lists a persona where only a tag waits ----
do $$
declare
  a uuid := pg_temp.player('tw-pres'); t uuid := tests.thread('Tw presence'); p uuid; board_ uuid;
begin
  p := pg_temp.persona('tw-pr', 'Tw Pr');
  perform pg_temp.say(a, t, pg_temp.tag('tw-pr'));
  select board into board_ from threads where id = t;
  perform pg_temp.expect(presence_staff_in_thread(t, p, 'tw-pr', now() + interval '1 second', interval '2 days'), 'a tag lists nobody in the thread');
  perform pg_temp.expect(presence_staff_in_board(board_, p, 'tw-pr', now() + interval '1 second', interval '2 days'), 'a tag lists nobody in the board');
end $$;

-- ---- The table: append-only firing always, row-level security, keys, the functions no API role's ----
do $$
declare who text; f text;
begin
  perform pg_temp.expect((select count(*) from pg_trigger g where g.tgrelid = 'public.persona_tags'::regclass and g.tgname in ('persona_tags_no_update', 'persona_tags_no_truncate') and g.tgenabled = 'A') = 2, 'persona_tags: the append-only triggers do not fire always');
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'public.persona_tags'::regclass), 'persona_tags has no row-level security');
  perform pg_temp.expect((select string_agg(indexdef, ' | ' order by indexname) from pg_indexes where tablename = 'persona_tags') ~ 'USING btree \(act, tagged\).*USING btree \(tagged, at DESC.*USING btree \(tagged, thread, at DESC', 'persona_tags'' indexes');
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_table_privilege(who, 'persona_tags', 'select,insert,update,delete,truncate'), who || ' can reach persona_tags');
    foreach f in array array['persona_tags_of(text)', 'write_persona_tags(acts)', 'acts_persona_tags()', 'persona_tags_append_only()'] loop
      perform pg_temp.expect(not has_function_privilege(who, f, 'execute'), who || ' can execute ' || f);
    end loop;
  end loop;
  -- A player's post lands though its tags cannot be listed, as post_quotes' does (the replacement is rolled back with this block).
  create or replace function public.write_persona_tags(a public.acts) returns void language plpgsql as $f$ begin raise exception 'broken on purpose'; end $f$;
  perform pg_temp.expect(tests.act(pg_temp.player('tw-unlisted'), 'post', tests.thread('Tw unlisted'), jsonb_build_object('body', '@[X](11111111-1111-1111-1111-111111111111)')) is not null, 'a post is lost when its tags cannot be listed');
  -- The trigger runs as its owner: the service key inserts Acts and may call nothing of this file.
  perform pg_temp.expect((select prosecdef from pg_proc where oid = 'public.acts_persona_tags()'::regprocedure), 'the insert trigger is not security definer');
end $$;

-- ---- At a busy instance's scale the tag read probes by (tagged, at) and reads one thread's tags for one thread ----
do $$
declare
  a uuid := pg_temp.player('tw-busy'); boss uuid; th uuid[]; long uuid := tests.thread('Tw long'); got json; plan text; ln record; q text; buffers bigint; board_ uuid;
begin
  boss := pg_temp.persona('tw-big', 'Tw Big');
  select array_agg(tests.thread('Tw big ' || i)) into th from generate_series(1, 500) i;
  select board into board_ from threads where id = long;
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, seq, created_at)
  select md5('twbig' || i)::uuid, a, 'post', th[1 + (i % 500)], jsonb_build_object('body', 'Tag ' || i), i / 500 + 1, now() - (i % 4000) * interval '40 seconds' from generate_series(1, 5000) i;
  insert into persona_tags (act, tagged, thread, at) select md5('twbig' || i)::uuid, boss, th[1 + (i % 500)], now() - (i % 4000) * interval '40 seconds' from generate_series(1, 5000) i;
  set local session_replication_role = origin;
  analyze acts; analyze persona_tags;
  set local enable_seqscan = off;
  foreach q in array array[
    format('select * from pool_waiting_rows(array[%L], now() - interval ''2 days'')', 'tw-big'),
    format('select * from pool_waiting_in_thread(%L, array[%L], now() - interval ''2 days'')', th[1], 'tw-big'),
    format('select * from pool_waiting_in_board(%L, array[%L], now() - interval ''2 days'')', board_, 'tw-big')] loop
    plan := '';
    for ln in execute 'explain ' || q loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
    perform pg_temp.expect(plan ~ 'persona_tags_tagged_(thread_)?at' and plan ~ 'tagged = [^)]*\.id\)', 'the tag branch does not probe by the persona tagged: ' || plan);
    perform pg_temp.expect(plan !~ 'Seq Scan on (acts|persona_tags)\M', 'the tag read scans: ' || plan);
  end loop;
  -- A thread with no tag reads nothing of the persona's other tags.
  execute format('explain (analyze, buffers, format json) select * from pool_waiting_in_thread(%L, array[%L], now() - interval ''2 days'')', long, 'tw-big') into got;
  buffers := (got -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (got -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
  perform pg_temp.expect(buffers <= 100, format('a thread with no tag read %s buffers: %s', buffers, got));
  -- Each read keeps the newest 200 waiting tags of a persona: one thread's (given 250 more here) and one board's too.
  set local session_replication_role = replica;
  insert into acts (id, character, kind, thread, payload, seq, created_at)
  select md5('twcap' || i)::uuid, a, 'post', th[2], jsonb_build_object('body', 'Tag ' || i), 1000 + i, now() - i * interval '1 second' from generate_series(1, 250) i;
  insert into persona_tags (act, tagged, thread, at) select md5('twcap' || i)::uuid, boss, th[2], now() - i * interval '1 second' from generate_series(1, 250) i;
  set local session_replication_role = origin;
  perform pg_temp.expect((select count(*) from pool_waiting_in_thread(th[2], array['tw-big'], now() - interval '2 days')) = 200, 'a thread''s tags are not capped at 200');
  perform pg_temp.expect((select count(*) from pool_waiting_in_board(board_, array['tw-big'], now() - interval '2 days')) = 200, 'a board''s tags are not capped at 200');
  -- A read of every thread stops at the newest 200 that wait, and reads the Acts of no tag past them.
  set local enable_seqscan = on;
  execute format('explain (analyze, buffers, format json) select * from pool_waiting_rows(array[%L], now() - interval ''2 days'')', 'tw-big') into got;
  buffers := (got -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (got -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
  perform pg_temp.expect(buffers <= 6000, format('the read of every thread touched %s buffers for its newest 200: %s', buffers, got));
end $$;
