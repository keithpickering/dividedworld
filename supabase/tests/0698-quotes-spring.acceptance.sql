-- Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 3): every quoted post's face-down card can spring. A back springs when a `spring` Act names it. The cards are this file's own (qs...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
-- A back on `post`, set by its author with `card`, with a Says phrase or not. Returns the set's id.
create function pg_temp.back(setter uuid, post uuid, card text, phrase text default null) returns uuid language plpgsql as $$
declare who uuid := pg_temp.owner_of(setter);
begin
  insert into card_ledger (account, card, kind, price) values (who, card, 'bought', 0);
  return (set_card(who, card, setter, post, '{}', 0, null, phrase) ->> 'id')::uuid;
end $$;
create function pg_temp.sprung(back uuid) returns boolean language sql as $$
  select exists (select 1 from acts where kind = 'spring' and payload ->> 'set' = back::text)
$$;
-- The cards that sprang onto `by`, by key.
create function pg_temp.landed(by uuid) returns text language sql as $$
  select coalesce(string_agg(payload ->> 'card', ' ' order by payload ->> 'card'), '') from acts where kind = 'card' and target_act_id = by and payload ? 'spring'
$$;
create function pg_temp.reply(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(pg_temp.owner_of(through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;

insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values
  ('qsa', 'Qs A', 'salty', 'common', 'cast', null, '{post}', null),
  ('qsb', 'Qs B', 'salty', 'common', 'cast', null, '{post}', null),
  ('qsc', 'Qs C', 'salty', 'common', 'cast', null, '{post}', null);
insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values
  ('qsnq', 'Qs Last Word', 'salty', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "noQuote"}');

-- ---- A player's post that quotes several posts ----
do $$
declare
  a uuid := tests.character(tests.account('qs-ann'), 'Qs Ann'); b uuid := tests.character(tests.account('qs-bob'), 'Qs Bob');
  t uuid := tests.thread('Qs replies'); t2 uuid := tests.thread('Qs elsewhere');
  p1 uuid; p2 uuid; p3 uuid; s1 uuid; s2 uuid; s3 uuid; w uuid;
begin
  -- Three posts, three backs: all spring, and each lands its card.
  p1 := tests.post(a, t, 'One trapped.'); p2 := tests.post(a, t, 'Two trapped.'); p3 := tests.post(a, t, 'Three trapped.');
  s1 := pg_temp.back(a, p1, 'qsa'); s2 := pg_temp.back(a, p2, 'qsb'); s3 := pg_temp.back(a, p3, 'qsc');
  w := pg_temp.reply(b, t, pg_temp.q(p1) || pg_temp.q(p2) || pg_temp.q(p3) || ' all three', p1);
  perform pg_temp.expect(pg_temp.sprung(s1) and pg_temp.sprung(s2) and pg_temp.sprung(s3), format('three quoted backs did not all spring: %s %s %s', pg_temp.sprung(s1), pg_temp.sprung(s2), pg_temp.sprung(s3)));
  perform pg_temp.expect(pg_temp.landed(w) = 'qsa qsb qsc', 'each sprung back did not land its card on the quoting post: ' || pg_temp.landed(w));

  -- A post with no back first, then one with a back.
  p1 := tests.post(a, t, 'Harmless.'); p2 := tests.post(a, t, 'Armed.');
  s2 := pg_temp.back(a, p2, 'qsa');
  w := pg_temp.reply(b, t, pg_temp.q(p1) || pg_temp.q(p2) || ' both', p1);
  perform pg_temp.expect(pg_temp.sprung(s2) and pg_temp.landed(w) = 'qsa', 'the back on the second quoted post did not spring');

  -- A back whose condition the post does not meet stays set, and the others spring.
  p1 := tests.post(a, t, 'Fussy.'); p2 := tests.post(a, t, 'Easy.'); p3 := tests.post(a, t, 'Easier.');
  s1 := pg_temp.back(a, p1, 'qsa', 'open sesame'); s2 := pg_temp.back(a, p2, 'qsb'); s3 := pg_temp.back(a, p3, 'qsc');
  w := pg_temp.reply(b, t, pg_temp.q(p1) || pg_temp.q(p2) || pg_temp.q(p3) || ' no magic word', p1);
  perform pg_temp.expect(pg_temp.sprung(s2) and pg_temp.sprung(s3), 'the backs whose conditions were met did not spring');
  perform pg_temp.expect(not pg_temp.sprung(s1), 'a back whose phrase the post does not say sprang');

  -- A post in another thread than the ones it quotes.
  p1 := tests.post(a, t, 'Far one.'); p2 := tests.post(a, t, 'Far two.');
  s1 := pg_temp.back(a, p1, 'qsa'); s2 := pg_temp.back(a, p2, 'qsb');
  w := pg_temp.reply(b, t2, pg_temp.q(p1) || pg_temp.q(p2) || ' from afar');
  perform pg_temp.expect(pg_temp.sprung(s1) and pg_temp.sprung(s2), 'a quote with no target, posted in another thread, did not spring the backs it quotes');

  -- Two backs whose cards both take the quoting post's last place: the first quoted lands, the second stays set.
  p1 := tests.post(a, t, 'Set first.'); p2 := tests.post(a, t, 'Set second.');
  s1 := pg_temp.back(a, p1, 'qsa'); s2 := pg_temp.back(a, p2, 'qsa');
  w := pg_temp.reply(b, t, pg_temp.q(p2) || pg_temp.q(p1) || ' one place', p2);
  perform pg_temp.expect(pg_temp.sprung(s2) and pg_temp.landed(w) = 'qsa', 'the first quoted back did not take the place');
  perform pg_temp.expect(not pg_temp.sprung(s1), 'the second quoted back did not stay set when the place was taken');

  -- A quote inside a quote, and a forged quote, spring nothing.
  p1 := tests.post(a, t, 'Buried.');
  s1 := pg_temp.back(a, p1, 'qsa');
  p2 := tests.post(a, t, pg_temp.q(p1) || ' on top.');
  w := pg_temp.reply(b, t, pg_temp.q(p2) || ' nested', p2);
  perform pg_temp.expect(not pg_temp.sprung(s1), 'a quote inside a quote sprang a back');
  w := pg_temp.reply(b, t, format('[quote=%s]never said[/quote] ha', p1));
  perform pg_temp.expect(not pg_temp.sprung(s1), 'a forged quote sprang a back');
end $$;

-- ---- The opening post of a new thread, and of a spun one ----
do $$
declare
  words text;
  a uuid := tests.character(tests.account('qs-op-ann'), 'Qs Op Ann'); b uuid := tests.character(tests.account('qs-op-bob'), 'Qs Op Bob');
  t uuid := tests.thread('Qs openers');
  p1 uuid; p2 uuid; o uuid; s1 uuid; s2 uuid; so uuid; made jsonb; w uuid;
begin
  p1 := tests.post(a, t, 'Open one.'); p2 := tests.post(a, t, 'Open two.');
  s1 := pg_temp.back(a, p1, 'qsa'); s2 := pg_temp.back(a, p2, 'qsb');
  words := pg_temp.q(p1) || pg_temp.q(p2) || ' go';
  perform tests.become(pg_temp.owner_of(b));
  made := start_thread('general', b, 'Qs started', words);
  perform tests.unbecome();
  w := (made -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.sprung(s1) and pg_temp.sprung(s2), 'a new thread''s opening post did not spring the backs it quotes');
  perform pg_temp.expect(pg_temp.landed(w) = 'qsa qsb', 'the opening post did not take the cards: ' || pg_temp.landed(w));

  p1 := tests.post(a, t, 'Spin one.'); o := tests.post(a, t, 'The origin.');
  s1 := pg_temp.back(a, p1, 'qsa'); so := pg_temp.back(a, o, 'qsb');
  words := pg_temp.q(p1) || ' spun';
  perform tests.become(pg_temp.owner_of(b));
  made := spin(o, b, 'Qs spun', words);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.sprung(s1), 'a spun thread''s opening post did not spring the back it quotes');
  perform pg_temp.expect(pg_temp.landed((made -> 'act' ->> 'id')::uuid) = 'qsa', 'the spun opening post did not take the card: ' || pg_temp.landed((made -> 'act' ->> 'id')::uuid));
  perform pg_temp.expect(not pg_temp.sprung(so), 'spinning a post sprang its back, though the spin does not quote it');
end $$;

-- ---- Staff posts ----
do $$
declare
  a uuid := tests.character(tests.account('qs-st-ann'), 'Qs St Ann');
  t uuid := tests.thread('Qs staff');
  p1 uuid; p2 uuid; s1 uuid; s2 uuid; made jsonb; w uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qs Bot', 'qs-bot', 'persona', now());

  -- A target and no quote in the words: nothing on the target springs.
  p1 := tests.post(a, t, 'Only answered.'); s1 := pg_temp.back(a, p1, 'qsa');
  made := write_staff_act('qs-bot', 'post', t, p1, jsonb_build_object('body', 'I hear you.'));
  perform pg_temp.expect(not pg_temp.sprung(s1), 'a staff post with a target and no quote sprang the target''s back');
  -- One that quotes the target springs it.
  made := write_staff_act('qs-bot', 'post', t, p1, jsonb_build_object('body', pg_temp.q(p1) || ' Quoted.'));
  perform pg_temp.expect(pg_temp.sprung(s1) and pg_temp.landed((made ->> 'id')::uuid) = 'qsa', 'a staff post that quotes its target did not spring its back');

  -- One that quotes another post, with a target or with none.
  p1 := tests.post(a, t, 'Target words.'); p2 := tests.post(a, t, 'Other words.');
  s2 := pg_temp.back(a, p2, 'qsa');
  made := write_staff_act('qs-bot', 'post', t, p1, jsonb_build_object('body', pg_temp.q(p2) || ' Quoted.'));
  perform pg_temp.expect(pg_temp.sprung(s2), 'a staff post did not spring the back of a post it quotes that is not its target');
  p2 := tests.post(a, t, 'Third words.'); s2 := pg_temp.back(a, p2, 'qsa');
  made := write_staff_act('qs-bot', 'post', t, null, jsonb_build_object('body', pg_temp.q(p2) || ' Quoted.'));
  perform pg_temp.expect(pg_temp.sprung(s2), 'a staff post with no target did not spring the back of the post it quotes');

  -- A staff post with no quote whose target has a live No quote is written, with its target.
  p1 := tests.post(a, t, 'Stopped.');
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(a), 'qsnq', 'bought', 0);
  perform play_card(pg_temp.owner_of(a), 'qsnq', a, p1, '{}', 0, '');
  made := write_staff_act('qs-bot', 'post', t, p1, jsonb_build_object('body', 'Answering all the same.'));
  perform pg_temp.expect((select target_act_id from acts where id = (made ->> 'id')::uuid) = p1, 'a staff post with no quote of a stopped target lost its target');
end $$;

-- ---- A player's post that quotes a stopped post is refused, whichever quote it is ----
do $$
declare
  a uuid := tests.character(tests.account('qs-nq-ann'), 'Qs Nq Ann'); b uuid := tests.character(tests.account('qs-nq-bob'), 'Qs Nq Bob');
  t uuid := tests.thread('Qs stopped');
  p1 uuid := tests.post(a, t, 'Armed words.'); p2 uuid := tests.post(a, t, 'Stopped words.');
  s1 uuid; code text := null; before_n bigint;
begin
  s1 := pg_temp.back(a, p1, 'qsa');
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(a), 'qsnq', 'bought', 0);
  perform play_card(pg_temp.owner_of(a), 'qsnq', a, p2, '{}', 0, '');
  before_n := (select count(*) from acts);
  begin
    perform pg_temp.reply(b, t, pg_temp.q(p1) || pg_temp.q(p2) || ' both', p1);
  exception when others then
    code := sqlstate;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(code = '42501', 'a post whose second quote is of a stopped post was not refused: ' || coalesce(code, 'written'));
  perform pg_temp.expect((select count(*) from acts) = before_n and not pg_temp.sprung(s1), 'the refused post wrote or sprang something');
end $$;
