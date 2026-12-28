-- Staff quote (supabase/migrations/0750_staff_quotes_kept.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 6), beside the acceptance file: without_unquotable held to acts_quote_guard, its words kept whatever it takes, the time a
-- staff quote is judged at (#2759), that staff quoting staff ends, and what a staff turn whose words quote does. Its races are in e2e/0060-staff-quotes-races.ts.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
create function pg_temp.bot_id(k text) returns uuid language sql as $$ select id from characters where staff = k $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'utc')::date $$;
-- A persona's post, dated an hour ago where the test's players write at the transaction's one instant.
create function pg_temp.bot(k text, in_thread uuid, body text, target uuid default null) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  made := write_staff_act(k, 'post', in_thread, target, jsonb_build_object('body', body));
  return (made ->> 'id')::uuid;
end $$;
create function pg_temp.body_of(a uuid) returns text language sql as $$ select payload ->> 'body' from acts where id = a $$;
-- What acts_quote_guard says of a player's post with that body: null where it is written (and the post is left).
create function pg_temp.refused(by uuid, in_thread uuid, body text) returns text language plpgsql as $$
begin
  perform tests.post(by, in_thread, body);
  return null;
exception when others then
  return sqlerrm;
end $$;
create function pg_temp.pool_turn(k text, in_thread uuid, r uuid, answers uuid[], body text) returns jsonb language plpgsql as $$
declare made jsonb;
begin
  perform tests.become_service();
  made := write_staff_turn(k, (select id from staff_sessions where staff = k and day = pg_temp.today()), in_thread, r, answers, body, 0);
  perform tests.unbecome();
  return made;
end $$;
create function pg_temp.waiting(in_thread uuid) returns text language plpgsql as $$
declare all_ jsonb; out text;
begin
  perform tests.become_service();
  all_ := pool_waiting(array['qk-one', 'qk-two'], now() - interval '1 day');
  perform tests.unbecome();
  select coalesce(string_agg(e ->> 'staff' || '=' || jsonb_array_length(e -> 'replies'), ' ' order by e ->> 'staff'), '') into out from jsonb_array_elements(all_) e where e ->> 'thread' = in_thread::text;
  return out;
end $$;

insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values
  ('qknq', 'Qk Last Word', 'salty', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "noQuote"}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('qkback', 'Qk Back', 'salty', 'common', 'cast', '{post}', null), ('qksays', 'Qk Says', 'salty', 'common', 'cast', '{post}', null);
insert into characters (name, staff, staff_kind, debuted_at) values ('Qk One', 'qk-one', 'persona', now()), ('Qk Two', 'qk-two', 'persona', now());
do $$ begin
  perform tests.become_service();
  perform write_sessions(pg_temp.today(), '[{"staff": "qk-one", "start": 0, "end": 1440}, {"staff": "qk-two", "start": 0, "end": 1440}]');
  perform tests.unbecome();
end $$;

-- ---- without_unquotable is held to acts_quote_guard: whatever that would refuse it takes out, and what it would not refuse it gives back as given ----
do $$
declare
  a uuid := tests.character(tests.account('qk-par'), 'Qk Par');
  t uuid := tests.thread('Qk parity');
  s uuid := tests.post(a, t, 'Stopped words. x y'); o uuid := tests.post(a, t, 'Open words.');
  tpl text; b text; got text; was text; kept text; refusals integer := 0;
begin
  insert into card_ledger (account, card, kind, price) select pg_temp.owner_of(a), 'qknq', 'bought', 0;
  perform play_card(pg_temp.owner_of(a), 'qknq', a, s, '{}', 0, '');
  -- The body, and what without_unquotable gives (null: the body as given). {S} the stopped post, {O} the open one.
  for tpl, kept in select * from (values
    ('No quote at all, [b]bold[/b].', null),
    ('[quote={O}]Open words.[/quote] yes', null),
    ('[code][quote={S}]x[/quote][/code]', null),
    ('[noparse][quote={S}]x[/quote][/noparse] mine', null),
    ('mine [quote={S} and no bracket', null),
    ('[quote=Spritey]x[/quote] {S}', null),
    ('[quote={S}]Stopped words.[/quote]', 'Stopped words.'),
    ('[quote={S}]Stopped words.[/quote]' || E'\r\n\r\n', 'Stopped words.' || E'\r\n\r\n'),
    ('[QuOtE={S}]x[/QUOTE]' || E'\n' || 'mine', 'mine'),
    ('[quote="{S}" user={S}]x[/quote] mine', ' mine'),
    ('[quote={S}]a [noparse][/quote][/noparse] b[/quote]' || E'\n' || 'mine', 'mine'),
    ('[quote={S}]a [code][/quote][/code] b[/quote]' || E'\n' || 'mine', 'mine'),
    ('[quote={S}]a [quote={O}]b[/quote] c[/quote]' || E'\n' || 'z', 'z'),
    ('[quote={O}]a [quote={S}]b[/quote] c[/quote] z', '[quote={O}]a  c[/quote] z'),
    ('[quote={S}]a [quote={S}]b[/quote] c[/quote] z', ' z'),
    ('one' || E'\n\n' || '[quote={S}]x[/quote]' || E'\n\n' || 'two', 'one' || E'\n\n' || 'two'),
    ('one' || E'\n\n' || '[quote={S}]x[/quote]' || E'\n\n', 'one'),
    ('one [quote={S}]x[/quote] two', 'one  two'),
    -- A line drawn is the post's own, though it has no word: the stopped words do not stay for it.
    ('[quote={S}]x[/quote]' || E'\n' || '[HR]', '[HR]'),
    -- Never closed, or closed by an outer tag's closer: the tag goes and the words stay.
    ('mine [quote={S}]and more', 'mine and more'),
    ('[b][quote={S}]x[/b] y', '[b]x[/b] y'),
    -- Past the nesting cap, where a quote is cut and still refused.
    (repeat('[b]', 17) || '[quote={S}]x[/quote]' || repeat('[/b]', 17) || ' z', repeat('[b]', 17) || repeat('[/b]', 17) || ' z'),
    -- A removal that joins a new opener.
    ('mine [[quote={S}]x[/quote]quote={S}]y[/quote]', 'mine ')
  ) v loop
    b := replace(replace(tpl, '{S}', s::text), '{O}', o::text);
    got := without_unquotable(b);
    was := pg_temp.refused(a, t, b);
    perform pg_temp.expect(got = coalesce(replace(replace(kept, '{S}', s::text), '{O}', o::text), b), format('%s gave %s', tpl, got));
    perform pg_temp.expect(was is null or got <> b, format('the guard refuses %s and without_unquotable left it: %s', tpl, was));
    refusals := refusals + (was is not null)::integer;
    perform pg_temp.expect(pg_temp.refused(a, t, got) is null, format('what is left of %s is still refused: %s', tpl, got));
  end loop;
  perform pg_temp.expect(refusals >= 8, format('the guard refused only %s of these, so they hold the two to little', refusals));
  -- A quote the forged check would call a counterfeit is taken out too, though the guard would let it by.
  got := without_unquotable(format(E'[quote=%s]Words never said.[/quote]\nmine', s));
  perform pg_temp.expect(got = 'mine', 'a counterfeit quote of a stopped post stays: ' || got);
  perform pg_temp.expect(without_unquotable(null) is null and without_unquotable('') = '', 'null and empty');
  -- A staff post whose words are only a stopped quote keeps the words, so no paid answer is lost and no post is blank.
  got := pg_temp.body_of(pg_temp.bot('qk-one', t, format('[quote=%s]Stopped words.[/quote]', s), s));
  perform pg_temp.expect(got = 'Stopped words.', 'a post that was only a stopped quote: ' || got);
end $$;

do $$
declare who text;
begin
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(who, 'without_unquotable(text)', 'execute'), who || ' can run without_unquotable');
  end loop;
end $$;

-- ---- #2759 (a): a staff quote is judged at the clock's time, so a post committed after the run's transaction began is real to it ----
do $$
declare
  a uuid := tests.character(tests.account('qk-time'), 'Qk Time');
  t uuid := tests.thread('Qk time');
  p uuid; back uuid; made jsonb; body text;
begin
  p := tests.post(a, t, 'Written after the run began.', clock_timestamp() + interval '1 millisecond');
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(a), 'qkback', 'bought', 0);
  back := (set_card(pg_temp.owner_of(a), 'qkback', a, p, '{}', 0) ->> 'id')::uuid;
  perform pg_sleep(0.01);
  made := write_staff_act('qk-one', 'post', t, p, jsonb_build_object('body', pg_temp.q(p) || ' noted'));
  body := pg_temp.body_of((made ->> 'id')::uuid);
  perform pg_temp.expect(not (select payload ? 'forged' from acts where id = (made ->> 'id')::uuid), 'the quote was judged counterfeit');
  perform pg_temp.expect(exists (select 1 from acts where kind = 'spring' and payload ->> 'set' = back::text), 'the back of a post written after the run began did not spring');
end $$;

-- ---- Staff quoting staff ends ----
do $$
declare
  ann uuid := tests.character(tests.account('qk-ann2'), 'Qk Ann2');
  t uuid := tests.thread('Qk ends');
  one1 uuid; two1 uuid; r uuid; made jsonb; first_ uuid; second_ uuid; before_ bigint; back uuid; got jsonb;
begin
  one1 := pg_temp.bot('qk-one', t, 'One speaks.');
  two1 := pg_temp.bot('qk-two', t, 'Two speaks.');
  -- Each quotes the other: neither waits on either.
  first_ := pg_temp.bot('qk-one', t, pg_temp.q(two1) || E'\n' || 'One answers Two.', two1);
  second_ := pg_temp.bot('qk-two', t, pg_temp.q(first_) || E'\n' || 'Two answers One.', first_);
  perform pg_temp.expect((select count(*) from post_quotes where act in (first_, second_)) = 2, 'the staff posts'' quotes are not listed');
  perform pg_temp.expect(pg_temp.waiting(t) = '', 'staff quoting staff waits: ' || pg_temp.waiting(t));
  -- A player's post that quotes both is answered at most once by each.
  r := tests.post(ann, t, pg_temp.q(one1) || ' and ' || pg_temp.q(two1) || ' both of you');
  perform pg_temp.expect(pg_temp.waiting(t) = 'qk-one=1 qk-two=1', 'the player''s quote of both: ' || pg_temp.waiting(t));
  made := pg_temp.pool_turn('qk-one', t, r, array[r], pg_temp.q(r) || E'\n' || 'One replies.');
  first_ := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.waiting(t) = 'qk-two=1', 'after One''s answer: ' || pg_temp.waiting(t));
  -- Two answers, quoting the player and One's answer.
  made := pg_temp.pool_turn('qk-two', t, r, array[r], pg_temp.q(r) || E'\n' || pg_temp.q(first_) || E'\n' || 'Two replies.');
  second_ := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect((select count(*) from post_quotes where act = second_) = 2, 'Two''s answer lists what it quotes');
  -- The answers start no further turn.
  perform pg_temp.expect(pg_temp.waiting(t) = '', 'the answers started a turn: ' || pg_temp.waiting(t));
  begin
    perform pg_temp.pool_turn('qk-one', t, second_, array[second_], 'Again.');
    raise exception 'a turn answered a staff post';
  exception when others then
    perform pg_temp.expect(sqlerrm like 'a turn answers the replies waiting%' or sqlerrm like 'a reply is answered once', 'the turn on a staff post: ' || sqlerrm);
  end;
  -- A card sprung by a staff post, set by another staff character, writes the spring and the card and no post.
  perform set_config('kayfabb.staff_writer', 'on', true);
  back := (place_set(pg_temp.bot_id('qk-two'), 'qkback', two1, '{}', null, 0) ->> 'id')::uuid;
  perform set_config('kayfabb.staff_writer', '', true);
  before_ := (select count(*) from acts where kind in ('post', 'spin'));
  got := write_staff_act('qk-one', 'post', t, two1, jsonb_build_object('body', pg_temp.q(two1) || E'\n' || 'Spring it.'));
  perform pg_temp.expect(got ? 'sprung', 'the staff back did not spring');
  perform pg_temp.expect((select count(*) from acts where kind in ('post', 'spin')) = before_ + 1, 'a spring between staff wrote a post');
  perform pg_temp.expect(pg_temp.waiting(t) = '', 'the spring started a turn: ' || pg_temp.waiting(t));
end $$;

-- ---- A staff turn whose words quote: tags, alerts, springs, a post hidden or edited in between, and words the fold empties ----
do $$
declare
  u uuid := tests.account('qk-turn');
  ann uuid := tests.character(u, 'Qk Turn'); zed uuid := tests.character(tests.account('qk-zed'), 'Qk Zed');
  t uuid := tests.thread('Qk turn'); one1 uuid; p uuid; r uuid; made jsonb; post_ uuid; body text; back uuid; edited uuid; hid uuid; adm uuid;
begin
  one1 := pg_temp.bot('qk-one', t, 'One speaks.');
  p := tests.post(zed, t, 'Ask @Qk Turn about it.' || E'\n' || '[noparse][/quote][/noparse] and @Qk Turn too, [noparse]@Qk Turn[/noparse].');
  r := tests.post(ann, t, pg_temp.q(one1) || ' you there', now());
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(zed), 'qksays', 'bought', 0);
  back := (set_card(pg_temp.owner_of(zed), 'qksays', zed, p, '{}', 0) ->> 'id')::uuid;
  body := format(E'[quote=%s]Ask @Qk Turn about it.\n[noparse][/quote][/noparse] and @Qk Turn too, [noparse]@Qk Turn[/noparse].[/quote]\nHello @Qk Zed.', p);
  made := pg_temp.pool_turn('qk-one', t, r, array[r], body);
  post_ := (made -> 'post' ->> 'id')::uuid;
  -- The quote's words are left as written (a mention would make it read as doctored), and the tag in the persona's own words is resolved.
  perform pg_temp.expect(position(split_part(body, E'\nHello', 1) in pg_temp.body_of(post_)) = 1, 'resolve_tags changed a quote''s words: ' || pg_temp.body_of(post_));
  perform pg_temp.expect(pg_temp.body_of(post_) like '%Hello @[Qk Zed](%', 'the persona''s own tag is not resolved: ' || pg_temp.body_of(post_));
  perform pg_temp.expect(not (select payload ? 'forged' from acts where id = post_), 'the quote reads as doctored');
  -- Alerts, waiting and springs follow the real quotes.
  perform pg_temp.expect((select array_agg(quoted) from post_quotes where act = post_) = array[p], 'what the turn quotes');
  perform pg_temp.expect(exists (select 1 from alerts where act = post_ and kind = 'quote' and character = zed and sub is null), 'the quoted character is not told');
  perform pg_temp.expect(exists (select 1 from alerts where act = post_ and kind = 'quote' and character = ann and sub = 'reply'), 'the answered character is not told');
  perform pg_temp.expect(exists (select 1 from acts where kind = 'spring' and payload ->> 'set' = back::text), 'the quote sprang no back');

  -- A post edited while the model answered: the old words are a version, so the quote stands.
  edited := tests.post(zed, t, 'First words.', now() - interval '2 hours');
  insert into acts (character, kind, thread, target_act_id, payload) values (zed, 'edit', t, edited, '{"body": "Other words."}');
  r := tests.post(ann, t, pg_temp.q(one1) || ' again');
  made := pg_temp.pool_turn('qk-one', t, r, array[r], format(E'[quote=%s]First words.[/quote]\nSeen.', edited));
  post_ := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(not (select payload ? 'forged' from acts where id = post_) and exists (select 1 from post_quotes where act = post_ and quoted = edited), 'a quote of an edited post');

  -- A post hidden while the model answered: the turn is written and nothing raises. No version is left to hold the words, so the board draws the quote as a counterfeit and no one is told or sprung.
  hid := tests.post(zed, t, 'Soon hidden.', now() - interval '2 hours');
  adm := tests.account('qk-admin');
  insert into admins (account) values (adm);
  perform tests.become(adm);
  perform decide(null, hid, 'hide', null, 'qk');
  perform tests.unbecome();
  r := tests.post(ann, t, pg_temp.q(one1) || ' and again');
  made := pg_temp.pool_turn('qk-one', t, r, array[r], format(E'[quote=%s]Soon hidden.[/quote]\nSeen.', hid));
  post_ := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect((select payload -> 'forged' from acts where id = post_) = jsonb_build_array(hid), 'a quote of a hidden post is not marked: ' || (select payload::text from acts where id = post_));
  perform pg_temp.expect(not exists (select 1 from post_quotes where act = post_), 'a quote of a hidden post is listed');
  perform pg_temp.expect((select target_act_id from acts where id = post_) = r, 'the reply lost its target');

  -- Words the fold empties, and words in scripts with no spaces or no letters, with a Says back on the quoted post: nothing raises.
  for body in select unnest(array['…', '...', ' ', '🎉', '引用される言葉', '']) loop
    p := tests.post(zed, t, 'Words ' || body, now() - interval '2 hours');
    insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(zed), 'qksays', 'bought', 0);
    perform set_card(pg_temp.owner_of(zed), 'qksays', zed, p, '{}', 0, null, 'hello');
    r := tests.post(ann, t, pg_temp.q(one1) || ' more ' || body);
    made := pg_temp.pool_turn('qk-one', t, r, array[r], format(E'[quote=%s]%s[/quote]\nSeen.', p, body));
    perform pg_temp.expect(made -> 'post' ->> 'id' is not null, 'a turn quoting ' || body || ' was lost');
  end loop;
end $$;
