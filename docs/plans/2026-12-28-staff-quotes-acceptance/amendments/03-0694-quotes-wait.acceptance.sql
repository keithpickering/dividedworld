-- Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 4): a reply waits on every staff character it quotes.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'utc')::date $$;
create function pg_temp.reply(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(pg_temp.owner_of(through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;
-- A persona's post, dated an hour ago: a quote is compared with the words as they stood when the quoting post was written, and a test's players all write at the transaction's one instant.
create function pg_temp.bot(k text, in_thread uuid, body text, target uuid default null) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  made := write_staff_act(k, 'post', in_thread, target, jsonb_build_object('body', body));
  return (made ->> 'id')::uuid;
end $$;
-- How many times each persona waits on a post, as `key=n` in key order, read as the Edge Function reads it.
create function pg_temp.waits(r uuid) returns text language plpgsql as $$
declare all_ jsonb; out text;
begin
  perform tests.become_service();
  all_ := pool_waiting(array['qw-one', 'qw-two', 'qw-three'], now() - interval '1 day');
  perform tests.unbecome();
  select coalesce(string_agg(x.staff || '=' || x.n, ' ' order by x.staff), '') into out from (
    select e ->> 'staff' as staff, count(*) as n from jsonb_array_elements(all_) e, jsonb_array_elements(e -> 'replies') y where y ->> 'act' = r::text group by e ->> 'staff') x;
  return out;
end $$;
create function pg_temp.session(k text) returns bigint language sql as $$ select id from staff_sessions where staff = k and day = pg_temp.today() $$;
create function pg_temp.turn(k text, in_thread uuid, r uuid) returns text language plpgsql as $$
begin
  perform tests.become_service();
  perform write_staff_turn(k, pg_temp.session(k), in_thread, r, array[r], 'Answering.', 0);
  perform tests.unbecome();
  return null;
exception when others then
  return sqlerrm;
end $$;

do $$
declare
  a uuid := tests.character(tests.account('qw-ann'), 'Qw Ann');
  t uuid := tests.thread('Qw waits'); t2 uuid := tests.thread('Qw elsewhere');
  one1 uuid; one2 uuid; two1 uuid; three1 uuid; plain uuid; theirs uuid; r uuid; w uuid; outer_ uuid; before_n bigint; said text;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qw One', 'qw-one', 'persona', now()), ('Qw Two', 'qw-two', 'persona', now()), ('Qw Three', 'qw-three', 'persona', now());
  one1 := pg_temp.bot('qw-one', t, 'One speaks.'); one2 := pg_temp.bot('qw-one', t, 'One speaks again.');
  two1 := pg_temp.bot('qw-two', t, 'Two speaks.'); three1 := pg_temp.bot('qw-three', t, 'Three speaks.');
  perform tests.become_service();
  perform write_sessions(pg_temp.today(), '[{"staff": "qw-one", "start": 0, "end": 1440}, {"staff": "qw-two", "start": 0, "end": 1440}, {"staff": "qw-three", "start": 0, "end": 1440}]');
  perform tests.unbecome();

  -- Quoting two personas waits on both; the one that answers is done, the other may still answer.
  r := pg_temp.reply(a, t, pg_temp.q(one1) || ' hm ' || pg_temp.q(two1) || ' and you', one1);
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-one=1 qw-two=1', 'a post quoting two personas is not waiting on both: ' || pg_temp.waits(r));
  said := pg_temp.turn('qw-one', t, r);
  perform pg_temp.expect(said is null, 'the first persona''s turn was refused: ' || coalesce(said, ''));
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-two=1', 'after the first answered: ' || pg_temp.waits(r));
  before_n := (select count(*) from acts);
  said := pg_temp.turn('qw-one', t, r);
  perform tests.unbecome();
  perform pg_temp.expect(said is not null and (select count(*) from acts) = before_n, 'the same persona answered again');
  said := pg_temp.turn('qw-two', t, r);
  perform pg_temp.expect(said is null, 'the second persona''s turn was refused: ' || coalesce(said, ''));
  perform pg_temp.expect(pg_temp.waits(r) = '', 'after both answered: ' || pg_temp.waits(r));

  -- One persona's two posts: waiting once.
  r := pg_temp.reply(a, t, pg_temp.q(one1) || pg_temp.q(one2) || ' both yours', one1);
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-one=1', 'two posts of one persona quoted: ' || pg_temp.waits(r));

  -- A refusal by one persona leaves it waiting on the other.
  r := pg_temp.reply(a, t, pg_temp.q(two1) || pg_temp.q(three1) || ' refuse me', two1);
  perform tests.become_service();
  perform record_turn_attempt('qw-two', pg_temp.session('qw-two'), t, array[r], 'refused', true, 0);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-three=1', 'after one persona''s refusal: ' || pg_temp.waits(r));

  -- So does a reply rejected twice for one persona; rejected once, it still waits on both.
  r := pg_temp.reply(a, t, pg_temp.q(two1) || pg_temp.q(three1) || ' reject me', two1);
  perform tests.become_service();
  perform record_turn_attempt('qw-two', pg_temp.session('qw-two'), t, array[r], 'rejected', true, 0);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-three=1 qw-two=1', 'after one rejected attempt by one persona: ' || pg_temp.waits(r));
  perform tests.become_service();
  perform record_turn_attempt('qw-two', pg_temp.session('qw-two'), t, array[r], 'rejected', true, 0);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-three=1', 'after two rejected attempts by one persona: ' || pg_temp.waits(r));

  -- A quote inside a quote waits on nobody.
  outer_ := tests.post(a, t, pg_temp.q(three1) || ' said I.');
  r := pg_temp.reply(a, t, pg_temp.q(outer_) || ' look');
  perform pg_temp.expect(pg_temp.waits(r) = '', 'a quote inside a quote waits: ' || pg_temp.waits(r));
  r := pg_temp.reply(a, t, format('[quote=%s]never said[/quote] ha', three1));
  perform pg_temp.expect(pg_temp.waits(r) = '', 'a forged quote waits: ' || pg_temp.waits(r));
  -- Beside a forged quote, the real one alone waits.
  r := pg_temp.reply(a, t, format('[quote=%s]never said[/quote] ', three1) || pg_temp.q(two1), two1);
  perform pg_temp.expect(pg_temp.waits(r) = 'qw-two=1', 'a forged quote beside a real one: ' || pg_temp.waits(r));

  -- A post in another thread than the one it quotes waits on nobody.
  r := pg_temp.reply(a, t2, pg_temp.q(one1) || pg_temp.q(two1) || ' from over here', one1);
  perform pg_temp.expect(pg_temp.waits(r) = '', 'a quote from another thread waits: ' || pg_temp.waits(r));

  -- A staff character's post waits on nobody.
  r := pg_temp.bot('qw-three', t, pg_temp.q(one1) || pg_temp.q(two1) || ' colleagues', one1);
  perform pg_temp.expect(pg_temp.waits(r) = '', 'a staff post waits: ' || pg_temp.waits(r));
end $$;
