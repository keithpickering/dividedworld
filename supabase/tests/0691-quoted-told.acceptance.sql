-- Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 2): everyone quoted is told. An alert here is a row of `alerts` with the Act, the character it is about and that character's owner.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- The alerts about an Act of one kind: `<account>:<character>:<sub or ->`, in the account-name order.
create function pg_temp.told(act_id uuid, of_kind text default 'quote') returns text language sql as $$
  select coalesce(string_agg((select u.email from auth.users u where u.id = a.account) || ':' || (select c.name from characters c where c.id = a.character) || ':' || coalesce(a.sub, '-'), ', ' order by c2.name), '')
  from alerts a join characters c2 on c2.id = a.character where a.act = act_id and a.kind = of_kind
$$;
-- What `told` says when each named character (of the account `<name lowercased, spaces as hyphens>`) is told with `sub`.
create function pg_temp.line(name text, sub text default '-') returns text language sql as $$
  select replace(lower(name), ' ', '-') || '@test.invalid:' || name || ':' || sub
$$;
-- The characters an alert of another kind is for.
create function pg_temp.for_(act_id uuid, of_kind text) returns text language sql as $$
  select coalesce(string_agg(c.name, ', ' order by c.name), '') from alerts a join characters c on c.id = a.character where a.act = act_id and a.kind = of_kind
$$;
create function pg_temp.mk(name text) returns uuid language sql as $$ select tests.character(tests.account(replace(lower(name), ' ', '-')), name) $$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
create function pg_temp.reply(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(pg_temp.owner_of(through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;

-- ---- Players' posts ----
do $$
declare
  words text;
  t uuid := tests.thread('Qt players');
  w uuid := pg_temp.mk('Qt Writer');
  c uuid[] := array[pg_temp.mk('Qt One'), pg_temp.mk('Qt Two'), pg_temp.mk('Qt Three'), pg_temp.mk('Qt Four'), pg_temp.mk('Qt Five'), pg_temp.mk('Qt Six')];
  p uuid[] := '{}'; alt uuid; own_post uuid; alt_post uuid; staff_post uuid; second uuid; outer_post uuid; origin uuid;
  w1 uuid; made jsonb; i int; body text;
begin
  for i in 1..6 loop p := p || tests.post(c[i], t, 'Words of number ' || i || '.'); end loop;
  second := tests.post(c[1], t, 'A second post of number 1.');
  alt := tests.character(pg_temp.owner_of(w), 'Qt Alt');
  own_post := tests.post(w, t, 'My own words.');
  alt_post := tests.post(alt, t, 'My other mask''s words.');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qt Bot', 'qt-bot', 'persona', now());
  perform set_config('kayfabb.staff_writer', 'on', true);
  staff_post := tests.post((select id from characters where staff = 'qt-bot'), t, 'Staff words.');
  perform set_config('kayfabb.staff_writer', '', true);

  -- Three characters quoted: three alerts, sub null.
  w1 := pg_temp.reply(w, t, pg_temp.q(p[1]) || ' a ' || pg_temp.q(p[2]) || ' b ' || pg_temp.q(p[3]) || ' c', p[1]);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Three') || ', ' || pg_temp.line('Qt Two'), 'a post quoting three characters did not tell all three: ' || pg_temp.told(w1));

  -- So do the opening post of a new thread and a spun thread's.
  words := pg_temp.q(p[1]) || pg_temp.q(p[2]) || pg_temp.q(p[3]) || ' go';
  perform tests.become(pg_temp.owner_of(w));
  made := start_thread('general', w, 'Qt started', words);
  perform tests.unbecome();
  w1 := (made -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Three') || ', ' || pg_temp.line('Qt Two'), 'a new thread''s opening post did not tell the three it quotes: ' || pg_temp.told(w1));
  words := pg_temp.q(p[1]) || pg_temp.q(p[2]) || pg_temp.q(p[3]) || ' go';
  perform tests.become(pg_temp.owner_of(w));
  made := spin(own_post, w, 'Qt spun', words);
  perform tests.unbecome();
  w1 := (made -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Three') || ', ' || pg_temp.line('Qt Two'), 'a spun thread''s opening post did not tell the three it quotes: ' || pg_temp.told(w1));

  -- Two posts by one character: one alert.
  w1 := pg_temp.reply(w, t, pg_temp.q(p[1]) || ' a ' || pg_temp.q(second) || ' b ' || pg_temp.q(p[2]), p[1]);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Two'), 'two posts of one character: ' || pg_temp.told(w1));

  -- Five are all told; of six, the first five in the order quoted.
  body := '';
  for i in 1..5 loop body := body || pg_temp.q(p[i]) || ' ok '; end loop;
  w1 := pg_temp.reply(w, t, body, p[1]);
  perform pg_temp.expect((select count(*) from alerts where act = w1 and kind = 'quote') = 5, 'five characters quoted: ' || pg_temp.told(w1));
  body := '';
  for i in reverse 6..1 loop body := body || pg_temp.q(p[i]) || ' ok '; end loop;
  w1 := pg_temp.reply(w, t, body, p[6]);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt Five') || ', ' || pg_temp.line('Qt Four') || ', ' || pg_temp.line('Qt Six') || ', ' || pg_temp.line('Qt Three') || ', ' || pg_temp.line('Qt Two'),
    'six characters quoted did not tell the first five in the order quoted: ' || pg_temp.told(w1));

  -- The writer's own post, their other mask's and a staff post tell nobody, and each takes a place.
  w1 := pg_temp.reply(w, t, pg_temp.q(own_post) || pg_temp.q(alt_post) || pg_temp.q(staff_post) || pg_temp.q(p[1]) || pg_temp.q(p[2]) || pg_temp.q(p[3]) || ' all', own_post);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Two'), 'own, other mask and staff did not each take a place while telling nobody: ' || pg_temp.told(w1));

  -- Quoted and tagged: the quote alert alone. Only tagged: the mention alert.
  w1 := pg_temp.reply(w, t, pg_temp.q(p[1]) || ' ' || pg_temp.q(p[2]) || format(' @[Qt Two](%s) @[Qt Four](%s)', c[2], c[4]), p[1]);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Two'), 'the quoted: ' || pg_temp.told(w1));
  perform pg_temp.expect(pg_temp.for_(w1, 'mention') = 'Qt Four', 'a quoted and tagged character must have no mention alert, and one only tagged must have it: ' || pg_temp.for_(w1, 'mention'));

  -- A quote inside a quote tells nobody.
  outer_post := tests.post(c[5], t, pg_temp.q(p[4]) || ' Outer words.');
  w1 := pg_temp.reply(w, t, pg_temp.q(p[2]) || pg_temp.q(outer_post), p[2]);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt Five') || ', ' || pg_temp.line('Qt Two'), 'a quote inside a quote: ' || pg_temp.told(w1));

  -- A forged quote tells nobody by this kind, and its framed alert is as before.
  w1 := pg_temp.reply(w, t, format('[quote=%s]words nobody wrote[/quote] ', p[3]) || pg_temp.q(p[1]) || pg_temp.q(p[2]), p[1]);
  perform pg_temp.expect(pg_temp.told(w1) = pg_temp.line('Qt One') || ', ' || pg_temp.line('Qt Two'), 'a forged quote beside two real ones: ' || pg_temp.told(w1));
  perform pg_temp.expect(pg_temp.for_(w1, 'framed') = 'Qt Three', 'the framed alert: ' || pg_temp.for_(w1, 'framed'));

  -- A tagged character with no quote alert has the mention alert: one quoted sixth, only inside another quote, or only by a forged quote.
  body := '';
  for i in 1..6 loop body := body || pg_temp.q(p[i]) || ' ok '; end loop;
  w1 := pg_temp.reply(w, t, body || format('@[Qt Six](%s)', c[6]), p[1]);
  perform pg_temp.expect(position('Qt Six' in pg_temp.told(w1)) = 0 and position('Qt Five' in pg_temp.told(w1)) > 0, 'the sixth quoted was told by the quote, or the fifth was not: ' || pg_temp.told(w1));
  perform pg_temp.expect(pg_temp.for_(w1, 'mention') = 'Qt Six', 'a character quoted sixth and tagged has no mention alert: ' || pg_temp.for_(w1, 'mention'));
  w1 := pg_temp.reply(w, t, pg_temp.q(p[2]) || pg_temp.q(outer_post) || format(' @[Qt Four](%s)', c[4]), p[2]);
  perform pg_temp.expect(pg_temp.for_(w1, 'mention') = 'Qt Four', 'a character quoted only inside another quote and tagged has no mention alert: ' || pg_temp.for_(w1, 'mention'));
  w1 := pg_temp.reply(w, t, format('[quote=%s]words nobody wrote[/quote] ', p[3]) || pg_temp.q(p[1]) || format(' @[Qt Three](%s)', c[3]), p[1]);
  perform pg_temp.expect(pg_temp.for_(w1, 'mention') = 'Qt Three', 'a character quoted only by a forged quote and tagged has no mention alert: ' || pg_temp.for_(w1, 'mention'));
end $$;

-- ---- Staff posts ----
do $$
declare
  t uuid := tests.thread('Qt staff');
  ann uuid := pg_temp.mk('Qt Ann'); bea uuid := pg_temp.mk('Qt Bea');
  pa uuid := tests.post(ann, t, 'Ann says.'); pb uuid := tests.post(bea, t, 'Bea says.');
  made jsonb; w uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qt Judge', 'qt-judge', 'persona', now());

  -- A target it does not quote: `reply` to the target's author. The one quoted: sub null.
  made := write_staff_act('qt-judge', 'post', t, pa, jsonb_build_object('body', 'No quote here.', 'pool', '2041-03-01'));
  perform pg_temp.expect(pg_temp.told((made ->> 'id')::uuid) = pg_temp.line('Qt Ann', 'reply'), 'a staff post with a target it does not quote: ' || pg_temp.told((made ->> 'id')::uuid));
  made := write_staff_act('qt-judge', 'post', t, pa, jsonb_build_object('body', pg_temp.q(pb) || ' Noted.', 'pool', '2041-03-01'));
  perform pg_temp.expect(pg_temp.told((made ->> 'id')::uuid) = pg_temp.line('Qt Ann', 'reply') || ', ' || pg_temp.line('Qt Bea'), 'a staff post quoting another post than its target: ' || pg_temp.told((made ->> 'id')::uuid));
  -- One that quotes its target: sub null, once.
  made := write_staff_act('qt-judge', 'post', t, pa, jsonb_build_object('body', pg_temp.q(pa) || ' Yes. ' || pg_temp.q(pb) || ' No.', 'pool', '2041-03-01'));
  perform pg_temp.expect(pg_temp.told((made ->> 'id')::uuid) = pg_temp.line('Qt Ann') || ', ' || pg_temp.line('Qt Bea'), 'a staff post quoting its target and another: ' || pg_temp.told((made ->> 'id')::uuid));
end $$;

-- ---- A turn answering two replies ----
do $$
declare
  t uuid := tests.thread('Qt turns');
  cy uuid := pg_temp.mk('Qt Cy'); di uuid := pg_temp.mk('Qt Di');
  today date := (now() at time zone 'utc')::date;
  opener uuid; a1 uuid; a2 uuid; a3 uuid; a4 uuid; sid bigint; made jsonb; w uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qt Turner', 'qt-turner', 'persona', now());
  opener := (write_staff_act('qt-turner', 'post', t, null, jsonb_build_object('body', 'The bot speaks.')) ->> 'id')::uuid;
  a1 := pg_temp.reply(cy, t, 'Cy answers.', opener);
  a2 := pg_temp.reply(di, t, 'Di answers.', opener);
  perform tests.become_service();
  perform write_sessions(today, '[{"staff": "qt-turner", "start": 0, "end": 1440}]');
  perform tests.unbecome();
  sid := (select id from staff_sessions where staff = 'qt-turner' and day = today);
  perform tests.become_service();
  made := write_staff_turn('qt-turner', sid, t, a2, array[a1, a2], format('[quote=%s]Di answers.[/quote] Both heard.', a2), 0);
  perform tests.unbecome();
  w := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w) = pg_temp.line('Qt Cy', 'reply') || ', ' || pg_temp.line('Qt Di'), 'a turn quoting its target and answering another: ' || pg_temp.told(w));

  a3 := pg_temp.reply(cy, t, 'Cy again.', opener);
  a4 := pg_temp.reply(di, t, 'Di again.', opener);
  perform tests.become_service();
  made := write_staff_turn('qt-turner', sid, t, a4, array[a3, a4], format('[quote=%s]Cy again.[/quote] Both heard.', a3), 0);
  perform tests.unbecome();
  w := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w) = pg_temp.line('Qt Cy') || ', ' || pg_temp.line('Qt Di', 'reply'), 'a turn quoting an answered reply that is not its target: ' || pg_temp.told(w));

  -- A turn that quotes nobody tells the author of every reply it answers.
  a1 := pg_temp.reply(cy, t, 'Cy a third time.', opener);
  a2 := pg_temp.reply(di, t, 'Di a third time.', opener);
  perform tests.become_service();
  made := write_staff_turn('qt-turner', sid, t, a2, array[a1, a2], 'Both heard.', 0);
  perform tests.unbecome();
  w := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w) = pg_temp.line('Qt Cy', 'reply') || ', ' || pg_temp.line('Qt Di', 'reply'), 'a turn that quotes nobody: ' || pg_temp.told(w));
end $$;

-- ---- The five places are shared: the quoted, then the target's author, then the other answered replies' authors in the order given ----
do $$
declare
  t uuid := tests.thread('Qt places');
  k uuid[] := array[pg_temp.mk('Qt Ka'), pg_temp.mk('Qt Kb'), pg_temp.mk('Qt Kc'), pg_temp.mk('Qt Kd'), pg_temp.mk('Qt Ke'), pg_temp.mk('Qt Kf'), pg_temp.mk('Qt Kg')];
  today date := (now() at time zone 'utc')::date;
  q text[] := '{}'; opener uuid; e uuid; f uuid; g uuid; sid bigint; made jsonb; w uuid; i int;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qt Placer', 'qt-placer', 'persona', now());
  for i in 1..4 loop q := q || pg_temp.q(tests.post(k[i], t, 'Quotable ' || i || '.')); end loop;
  opener := (write_staff_act('qt-placer', 'post', t, null, jsonb_build_object('body', 'The bot speaks.')) ->> 'id')::uuid;
  perform tests.become_service();
  perform write_sessions(today, '[{"staff": "qt-placer", "start": 0, "end": 1440}]');
  perform tests.unbecome();
  sid := (select id from staff_sessions where staff = 'qt-placer' and day = today);

  e := pg_temp.reply(k[5], t, 'E answers.', opener);
  f := pg_temp.reply(k[6], t, 'F answers.', opener);
  g := pg_temp.reply(k[7], t, 'G answers.', opener);
  perform tests.become_service();
  made := write_staff_turn('qt-placer', sid, t, g, array[e, f, g], q[1] || q[2] || q[3] || q[4] || ' All heard.', 0);
  perform tests.unbecome();
  w := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w) = pg_temp.line('Qt Ka') || ', ' || pg_temp.line('Qt Kb') || ', ' || pg_temp.line('Qt Kc') || ', ' || pg_temp.line('Qt Kd') || ', ' || pg_temp.line('Qt Kg', 'reply'),
    'a turn that quotes four and answers three others does not tell the four and the target''s author: ' || pg_temp.told(w));

  e := pg_temp.reply(k[5], t, 'E again.', opener);
  f := pg_temp.reply(k[6], t, 'F again.', opener);
  g := pg_temp.reply(k[7], t, 'G again.', opener);
  perform tests.become_service();
  made := write_staff_turn('qt-placer', sid, t, g, array[f, e, g], q[1] || q[2] || q[3] || ' All heard.', 0);
  perform tests.unbecome();
  w := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(w) = pg_temp.line('Qt Ka') || ', ' || pg_temp.line('Qt Kb') || ', ' || pg_temp.line('Qt Kc') || ', ' || pg_temp.line('Qt Kf', 'reply') || ', ' || pg_temp.line('Qt Kg', 'reply'),
    'the last place does not go to the first of the other answered replies, in the order given, after the target: ' || pg_temp.told(w));
end $$;

-- ---- An outcome post still writes none ----
do $$
declare
  t uuid := tests.thread('Qt outcome');
  ev uuid := pg_temp.mk('Qt Eve');
  theirs uuid; said uuid; before_n bigint;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qt Mod', 'qt-mod', 'persona', now());
  theirs := tests.post(ev, t, 'Judge me.');
  before_n := (select count(*) from alerts);
  said := (post_outcome(theirs, 'filed', null, 'qt-mod', t, theirs, 'Dismissed.', 'stock') ->> 'post')::uuid;
  perform pg_temp.expect(said is not null and (select count(*) from alerts) = before_n, 'an outcome post wrote an alert');
end $$;
