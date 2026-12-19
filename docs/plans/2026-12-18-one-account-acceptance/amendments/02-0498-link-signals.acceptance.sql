-- The network and vote-feeding signals, the admin reads, the alert (docs/plans/2026-12-18-one-account-plan.md, Task 2; boundary supabase/migrations/0498_link_signals.sql):
-- note_network, flag_vote_feeding, admin_links, close_link_flag, remove_known_link, the alert on link_flags and the doors. One file, one case: it raises an exception when a
-- check fails. The tables it reads from (link_flags, link_flag_closes, known_links) are migration 0497's.
--
-- How the file stands things up. Every scenario makes accounts of its own (a label each), so a flag one scenario raised is never another's. The scenarios that read the
-- whole of admin_links empty the flag and known-link tables first (`clear`). A vote is a row of `reactions` written by hand (`react`) with the created_at the case names,
-- against Acts that tests.post writes. The window's end is now(), which is fixed for the file's transaction, so "a day before it" is `now() - interval '1 day'`.
-- The settings rows a case writes are whole (0498 holds the shape of both), and are removed again after the case.
--
-- Not decided by the Spec, so not asserted: a reaction on an Act of a staff character (it has no account), what `by` is on a known link, the words of a refusal, what
-- as_ the other flags of a pair get when one closes it as known (only that they are closed), the shape of `at` in the page, the page when a flag's account has no character
-- beyond that it lists none, what admin_links does for the service role, and two sign-ins at once.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The SQLSTATE and the hint a statement is refused with (null when it ran), as 'sqlstate|hint'.
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare h text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return sqlstate || '|' || coalesce(h, '');
end $$;

create function pg_temp.clear() returns void language plpgsql as $$
begin
  delete from link_flag_closes where true;
  delete from link_flags where true;
  delete from known_links where true;
end $$;

-- An account with a character, and the two ids ordered (a < b), as a pair is stored.
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare made uuid := tests.account('ls-' || label);
begin
  perform tests.character(made, 'Ls ' || label);
  return made;
end $$;
create function pg_temp.char_of(acct uuid) returns uuid language sql as $$ select id from characters where owner = acct order by created_at, id limit 1 $$;

-- A vote: one reaction of the account's character on an Act, at a time.
create function pg_temp.react(reactor uuid, act uuid, kind text, slot integer, at timestamptz) returns void language sql as $$
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at) values (act, pg_temp.char_of(reactor), reactor, kind, slot, at)
$$;

-- n Acts by an author's character, in a thread of their own.
create function pg_temp.acts_of(author uuid, n integer) returns uuid[] language plpgsql as $$
declare t uuid := tests.thread('Ls thread ' || gen_random_uuid()); made uuid[] := '{}'; i integer;
begin
  for i in 1..n loop made := made || tests.post(pg_temp.char_of(author), t, 'Ls post ' || i); end loop;
  return made;
end $$;

-- The window's linkSignals, whole, as given (null: no row, so the defaults).
create function pg_temp.signals(votes integer, days integer, share numeric, network_days integer) returns void language plpgsql as $$
begin
  if votes is null then
    delete from settings where key = 'linkSignals';
  else
    insert into settings (key, value) values ('linkSignals', jsonb_build_object('votes', votes, 'days', days, 'share', share, 'networkDays', network_days))
    on conflict (key) do update set value = excluded.value;
  end if;
end $$;

create function pg_temp.flags_of(acct uuid, sig text) returns integer language sql as $$
  select count(*)::integer from link_flags where a = acct and signal = sig
$$;
create function pg_temp.open_flags(sig text) returns integer language sql as $$
  select count(*)::integer from link_flags f where f.signal = sig and not exists (select 1 from link_flag_closes c where c.flag = f.id)
$$;

-- The page as an admin reads it, and as any signed-in caller does.
create function pg_temp.links_as(who uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(who);
  select admin_links() into r;
  perform tests.unbecome();
  return r;
end $$;

-- ---- Who may reach what ----
do $$
declare
  t text;
  r text;
  p text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_function_privilege(r, 'public.note_network(uuid, text)', 'execute'), r || ' calls note_network');
    perform pg_temp.expect(not has_function_privilege(r, 'public.flag_vote_feeding(timestamptz)', 'execute'), r || ' calls flag_vote_feeding');
    foreach p in array array['select', 'insert', 'update', 'delete'] loop
      perform pg_temp.expect(not has_table_privilege(r, 'public.sign_in_networks', p), format('%s has %s on sign_in_networks', r, p));
    end loop;
  end loop;
  perform pg_temp.expect(has_function_privilege('service_role', 'public.note_network(uuid, text)', 'execute'), 'service_role cannot call note_network');
  perform pg_temp.expect(has_function_privilege('service_role', 'public.flag_vote_feeding(timestamptz)', 'execute'), 'service_role cannot call flag_vote_feeding');
  perform pg_temp.expect(not has_function_privilege('anon', 'public.admin_links()', 'execute'), 'anon calls admin_links');
  perform pg_temp.expect(not has_function_privilege('anon', 'public.close_link_flag(bigint, text)', 'execute'), 'anon calls close_link_flag');
  perform pg_temp.expect(not has_function_privilege('anon', 'public.remove_known_link(uuid, uuid)', 'execute'), 'anon calls remove_known_link');
  perform pg_temp.expect(has_function_privilege('authenticated', 'public.admin_links()', 'execute'), 'authenticated cannot call admin_links');
  perform pg_temp.expect(has_function_privilege('authenticated', 'public.close_link_flag(bigint, text)', 'execute'), 'authenticated cannot call close_link_flag');
  perform pg_temp.expect(has_function_privilege('authenticated', 'public.remove_known_link(uuid, uuid)', 'execute'), 'authenticated cannot call remove_known_link');
  perform pg_temp.expect((select relrowsecurity from pg_class where relname = 'sign_in_networks' and relnamespace = 'public'::regnamespace), 'sign_in_networks has no row-level security');
end $$;

-- ---- The alert ----
do $$
declare
  a1 uuid := tests.account('ls-alert-admin-1');
  a2 uuid := tests.account('ls-alert-admin-2');
  pl uuid := pg_temp.player('alert-player');
  subject uuid := pg_temp.player('alert-subject');
  one bigint;
  two bigint;
  facts jsonb;
begin
  insert into admins (account) values (a1), (a2);
  insert into link_flags (a, signal) select subject, 'door' from generate_series(1, 10);
  perform pg_temp.expect((select count(*) from mail_outbox where account = a1 and template = 'linkFlags') = 1, format('ten flags in one statement queued %s rows for an admin', (select count(*) from mail_outbox where account = a1 and template = 'linkFlags')));
  perform pg_temp.expect((select count(*) from mail_outbox where account = a2 and template = 'linkFlags') = 1, 'ten flags in one statement queued other than one row for the second admin');
  perform pg_temp.expect(not exists (select 1 from mail_outbox where account = pl and template = 'linkFlags'), 'a player was sent the alert');
  select o.facts into facts from mail_outbox o where o.account = a1 and o.template = 'linkFlags';
  perform pg_temp.expect(facts = '{}'::jsonb, format('the alert has facts %s', facts));
  select id into one from mail_outbox where account = a1 and template = 'linkFlags';
  select id into two from mail_outbox where account = a2 and template = 'linkFlags';

  insert into link_flags (a, signal) values (subject, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a1 and template = 'linkFlags') = 1 and (select count(*) from mail_outbox where account = a2 and template = 'linkFlags') = 1,
    'a flag while an alert waits unsent queued another');

  insert into mail_attempts (outbox, kind, provider_id) values (one, 'sent', 'p1');
  insert into link_flags (a, signal) values (subject, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a1 and template = 'linkFlags') = 2, 'a flag after the first admin''s alert was sent queued no new one for that admin');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a2 and template = 'linkFlags') = 1, 'a flag queued a new alert for an admin whose alert still waits');

  insert into mail_attempts (outbox, kind, error) values (two, 'failed', 'later');
  insert into link_flags (a, signal) values (subject, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a2 and template = 'linkFlags') = 1, 'a failed attempt counted as an alert delivered');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a1 and template = 'linkFlags') = 2, 'a flag queued a second alert for an admin whose new alert waits');

  insert into mail_attempts (outbox, kind, error) values (two, 'refused', 'no address');
  insert into link_flags (a, signal) values (subject, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a2 and template = 'linkFlags') = 2, 'a refused attempt did not end an alert');
  perform pg_temp.expect((select count(*) from mail_outbox where account = a1 and template = 'linkFlags') = 2, 'a flag queued a third alert for an admin whose second waits');
end $$;

-- ---- note_network ----
do $$
declare
  x uuid := pg_temp.player('net-x');
  y uuid := pg_temp.player('net-y');
  lo uuid := least(x, y);
  hi uuid := greatest(x, y);
  fid bigint;
  made integer;
begin
  perform pg_temp.signals(null, null, null, null);
  perform pg_temp.expect(note_network(x, 'k1') = 0, 'a first sign-in raised a flag');
  perform pg_temp.expect(note_network(x, 'k1') = 0, 'a second sign-in of one account on one network raised a flag');
  perform pg_temp.expect(note_network(y, 'k-other') = 0, 'another network raised a flag');
  perform pg_temp.expect((select count(*) from sign_in_networks where account = x and key = 'k1') = 2, 'a sign-in left no row');
  made := note_network(y, 'k1');
  perform pg_temp.expect(made = 1, format('the second account on one network raised %s flags', made));
  perform pg_temp.expect((select count(*) from link_flags where signal = 'network' and a in (x, y)) = 1, 'the network flag is not one');
  select id into fid from link_flags where signal = 'network' and a = lo and b = hi;
  perform pg_temp.expect(fid is not null, 'the network flag is not (a < b) for the pair');
  perform pg_temp.expect((select evidence from link_flags where id = fid) = '{"sign_ins": 3, "days": 30}'::jsonb, format('the evidence is %s', (select evidence from link_flags where id = fid)));
  -- A third sign-in while it is open raises nothing.
  perform pg_temp.expect(note_network(x, 'k1') = 0, 'a sign-in raised a flag while the pair''s network flag was open');
  perform pg_temp.expect((select count(*) from link_flags where signal = 'network' and a = lo and b = hi) = 1, 'a second network flag stands for the pair');
  -- Closed, the next sign-in raises a new one, with every row of the key counted.
  insert into link_flag_closes (flag, as_) values (fid, 'dismissed');
  perform pg_temp.expect(note_network(x, 'k1') = 1, 'a sign-in after the flag was closed raised none');
  perform pg_temp.expect((select count(*) from link_flags where signal = 'network' and a = lo and b = hi) = 2, 'the pair has not two network flags');
  perform pg_temp.expect((select max(evidence ->> 'sign_ins') from link_flags where signal = 'network' and a = lo and b = hi) = '5', 'the new flag counted other than the five rows of the key');
end $$;

do $$
declare
  p uuid := pg_temp.player('net3-p');
  q uuid := pg_temp.player('net3-q');
  r uuid := pg_temp.player('net3-r');
  made integer;
begin
  perform pg_temp.signals(null, null, null, null);
  perform note_network(p, 'k3');
  perform note_network(q, 'k3');
  made := note_network(r, 'k3');
  perform pg_temp.expect(made = 2, format('a third account on a network raised %s flags, not two', made));
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'network' and a = least(p, r) and b = greatest(p, r) and evidence = '{"sign_ins": 2, "days": 30}'::jsonb), 'the flag for p and r does not count only their two rows');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'network' and a = least(q, r) and b = greatest(q, r) and evidence = '{"sign_ins": 2, "days": 30}'::jsonb), 'the flag for q and r does not count only their two rows');
end $$;

do $$
declare
  p uuid := pg_temp.player('net4-p');
  q uuid := pg_temp.player('net4-q');
  r uuid := pg_temp.player('net4-r');
  s uuid := pg_temp.player('net4-s');
  nobody uuid;
begin
  perform pg_temp.signals(null, null, null, null);
  -- A known link: no flag, though the sign-ins are noted.
  insert into known_links (a, b) values (least(p, q), greatest(p, q));
  perform note_network(p, 'k4');
  perform pg_temp.expect(note_network(q, 'k4') = 0, 'a known link''s pair was flagged');
  perform pg_temp.expect((select count(*) from sign_in_networks where key = 'k4') = 2, 'a known link''s sign-in was not noted');
  -- Pruned at 31 days, counted at 29.
  insert into sign_in_networks (account, key, at) values (r, 'k5', now() - interval '31 days');
  perform pg_temp.expect(note_network(s, 'k5') = 0, 'a sign-in 31 days old counted');
  perform pg_temp.expect(not exists (select 1 from sign_in_networks where key = 'k5' and account = r), 'a row 31 days old was not pruned');
  insert into sign_in_networks (account, key, at) values (r, 'k6', now() - interval '29 days');
  perform pg_temp.expect(note_network(s, 'k6') = 1, 'a sign-in 29 days old did not count');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'network' and a = least(r, s) and b = greatest(r, s) and evidence = '{"sign_ins": 2, "days": 30}'::jsonb), 'the 29-day flag''s evidence');
  -- A login with no account records nothing.
  insert into auth.users (email) values ('ls-nobody@test.invalid') returning id into nobody;
  perform pg_temp.expect(note_network(nobody, 'k7') = 0, 'a login with no account raised a flag');
  perform pg_temp.expect(not exists (select 1 from sign_in_networks where key = 'k7'), 'a login with no account was recorded');
end $$;

do $$
declare
  p uuid := pg_temp.player('net5-p');
  q uuid := pg_temp.player('net5-q');
begin
  -- linkSignals.networkDays changes the window, and the evidence says it.
  perform pg_temp.signals(10, 14, 0.5, 2);
  insert into sign_in_networks (account, key, at) values (p, 'k8', now() - interval '3 days');
  perform pg_temp.expect(note_network(q, 'k8') = 0, 'a sign-in 3 days old counted in a window of 2 days');
  perform pg_temp.expect(not exists (select 1 from sign_in_networks where key = 'k8' and account = p), 'a row 3 days old was not pruned in a window of 2 days');
  insert into sign_in_networks (account, key, at) values (p, 'k9', now() - interval '1 day');
  perform pg_temp.expect(note_network(q, 'k9') = 1, 'a sign-in a day old did not count in a window of 2 days');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'network' and a = least(p, q) and b = greatest(p, q) and evidence = '{"sign_ins": 2, "days": 2}'::jsonb), 'the evidence of a window of 2 days');
  perform pg_temp.signals(null, null, null, null);
end $$;

-- ---- flag_vote_feeding ----
do $$
declare
  fan uuid := pg_temp.player('vf1-fan');
  fav uuid := pg_temp.player('vf1-fav');
  oth uuid := pg_temp.player('vf1-oth');
  by_fav uuid[] := pg_temp.acts_of(fav, 7);
  by_oth uuid[] := pg_temp.acts_of(oth, 5);
  every uuid[];
  i integer;
  made integer;
begin
  perform pg_temp.signals(null, null, null, null);
  every := by_fav || by_oth;
  for i in 1..array_length(every, 1) loop perform pg_temp.react(fan, every[i], 'up', 1, now() - interval '1 day'); end loop;
  made := flag_vote_feeding(now());
  perform pg_temp.expect(made = 1, format('12 votes, 7 to one author raised %s flags', made));
  perform pg_temp.expect(pg_temp.flags_of(fan, 'votes') = 1, 'the reactor has not one votes flag');
  perform pg_temp.expect(exists (select 1 from link_flags f where f.a = fan and f.signal = 'votes' and f.b = fav and f.evidence = '{"votes": 7, "of": 12, "days": 14}'::jsonb),
    format('the flag is (reactor, author) with evidence 7 of 12 in 14 days: %s', (select jsonb_agg(f.evidence) from link_flags f where f.a = fan)));
  perform pg_temp.expect(not exists (select 1 from link_flags f where f.a = fan and f.b = oth), 'five of twelve was flagged');
  perform pg_temp.expect(flag_vote_feeding(now()) = 0, 'a second run over the window raised a flag while the first was open');
  perform pg_temp.expect(pg_temp.flags_of(fan, 'votes') = 1, 'a second run left more than one flag');
  insert into link_flag_closes (flag, as_) select f.id, 'dismissed' from link_flags f where f.a = fan and f.signal = 'votes';
  perform pg_temp.expect(flag_vote_feeding(now()) = 1, 'a run after the flag was closed raised none');
end $$;

do $$
declare
  fan uuid := pg_temp.player('vf2-fan');
  fav uuid := pg_temp.player('vf2-fav');
  by_fav uuid[] := pg_temp.acts_of(fav, 9);
  i integer;
begin
  perform pg_temp.signals(null, null, null, null);
  for i in 1..9 loop perform pg_temp.react(fan, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform flag_vote_feeding(now());
  perform pg_temp.expect(pg_temp.flags_of(fan, 'votes') = 0, 'nine votes, all to one author, were flagged');
end $$;

do $$
declare
  fan uuid := pg_temp.player('vf3-fan');
  fav uuid := pg_temp.player('vf3-fav');
  oth uuid := pg_temp.player('vf3-oth');
  by_fav uuid[] := pg_temp.acts_of(fav, 6);
  by_oth uuid[] := pg_temp.acts_of(oth, 6);
  every uuid[];
  i integer;
  made integer;
begin
  perform pg_temp.signals(null, null, null, null);
  every := by_fav || by_oth;
  for i in 1..12 loop perform pg_temp.react(fan, every[i], 'up', 1, now() - interval '1 day'); end loop;
  made := flag_vote_feeding(now());
  perform pg_temp.expect(pg_temp.flags_of(fan, 'votes') = 2, format('twelve votes, six and six, are %s flags, not two (the run said %s)', pg_temp.flags_of(fan, 'votes'), made));
  perform pg_temp.expect((select count(*) from link_flags f where f.a = fan and f.signal = 'votes' and f.evidence = '{"votes": 6, "of": 12, "days": 14}'::jsonb) = 2, 'each of two flags says 6 of 12 in 14 days');
end $$;

do $$
declare
  one uuid := pg_temp.player('vf4-one');
  two uuid := pg_temp.player('vf4-two');
  fav uuid := pg_temp.player('vf4-fav');
  by_fav uuid[] := pg_temp.acts_of(fav, 10);
  i integer;
begin
  perform pg_temp.signals(null, null, null, null);
  -- Ten Acts, one with two reactions of two kinds: eleven reactions, ten votes.
  for i in 1..10 loop perform pg_temp.react(one, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform pg_temp.react(one, by_fav[10], 'boo', 2, now() - interval '1 day');
  -- Five Acts, two kinds each: ten reactions, five votes.
  for i in 1..5 loop
    perform pg_temp.react(two, by_fav[i], 'up', 1, now() - interval '1 day');
    perform pg_temp.react(two, by_fav[i], 'boo', 2, now() - interval '1 day');
  end loop;
  perform flag_vote_feeding(now());
  perform pg_temp.expect(exists (select 1 from link_flags f where f.a = one and f.signal = 'votes' and f.evidence = '{"votes": 10, "of": 10, "days": 14}'::jsonb),
    format('eleven reactions on ten Acts are ten votes: %s', (select jsonb_agg(f.evidence) from link_flags f where f.a = one)));
  perform pg_temp.expect(pg_temp.flags_of(two, 'votes') = 0, 'ten reactions on five Acts were counted as ten votes');
end $$;

do $$
declare
  early uuid := pg_temp.player('vf5-early');
  edge uuid := pg_temp.player('vf5-edge');
  late uuid := pg_temp.player('vf5-late');
  fav uuid := pg_temp.player('vf5-fav');
  by_fav uuid[] := pg_temp.acts_of(fav, 10);
  i integer;
begin
  perform pg_temp.signals(null, null, null, null);
  -- Before the window (5), inside it (4), at its end (1): four votes.
  for i in 1..5 loop perform pg_temp.react(early, by_fav[i], 'up', 1, now() - interval '15 days'); end loop;
  for i in 6..9 loop perform pg_temp.react(early, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform pg_temp.react(early, by_fav[10], 'up', 1, now());
  -- Nine inside the window and one exactly 14 days before its end: ten votes.
  for i in 1..9 loop perform pg_temp.react(edge, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform pg_temp.react(edge, by_fav[10], 'up', 1, now() - interval '14 days');
  -- Nine inside the window and one at its end: nine votes.
  for i in 1..9 loop perform pg_temp.react(late, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform pg_temp.react(late, by_fav[10], 'up', 1, now());
  perform flag_vote_feeding(now());
  perform pg_temp.expect(pg_temp.flags_of(early, 'votes') = 0, 'votes before the window or at its end counted');
  perform pg_temp.expect(pg_temp.flags_of(edge, 'votes') = 1, 'a vote exactly `days` before the end did not count');
  perform pg_temp.expect(pg_temp.flags_of(late, 'votes') = 0, 'a vote at the end of the window counted');
end $$;

do $$
declare
  fan uuid := pg_temp.player('vf6-fan');
  fav uuid := pg_temp.player('vf6-fav');
  by_fav uuid[] := pg_temp.acts_of(fav, 10);
  i integer;
begin
  perform pg_temp.signals(null, null, null, null);
  insert into known_links (a, b) values (least(fan, fav), greatest(fan, fav));
  for i in 1..10 loop perform pg_temp.react(fan, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform flag_vote_feeding(now());
  perform pg_temp.expect(pg_temp.flags_of(fan, 'votes') = 0, 'a known link''s pair was flagged for votes');
end $$;

do $$
declare
  fan uuid := pg_temp.player('vf7-fan');
  own uuid[] := pg_temp.acts_of(fan, 12);
  i integer;
begin
  perform pg_temp.signals(null, null, null, null);
  -- Reactions on one's own characters' Acts are no votes: nothing to count.
  for i in 1..12 loop perform pg_temp.react(fan, own[i], 'up', 1, now() - interval '1 day'); end loop;
  perform flag_vote_feeding(now());
  perform pg_temp.expect(pg_temp.flags_of(fan, 'votes') = 0 and not exists (select 1 from link_flags f where f.b = fan), 'reactions on one''s own Acts were flagged');
end $$;

do $$
declare
  three uuid := pg_temp.player('vf8-three');
  stale uuid := pg_temp.player('vf8-stale');
  split uuid := pg_temp.player('vf8-split');
  fav uuid := pg_temp.player('vf8-fav');
  oth uuid := pg_temp.player('vf8-oth');
  by_fav uuid[] := pg_temp.acts_of(fav, 4);
  by_oth uuid[] := pg_temp.acts_of(oth, 1);
  i integer;
begin
  -- votes 3, share 0.9, days 2.
  perform pg_temp.signals(3, 2, 0.9, 30);
  -- Three Acts of one author within the two days: a flag, and the evidence names the days.
  for i in 1..3 loop perform pg_temp.react(three, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  -- Two within the two days and one three days back: two votes, short of three.
  for i in 1..2 loop perform pg_temp.react(stale, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform pg_temp.react(stale, by_fav[3], 'up', 1, now() - interval '3 days');
  -- Four votes, three to one author: 0.75, short of 0.9.
  for i in 1..3 loop perform pg_temp.react(split, by_fav[i], 'up', 1, now() - interval '1 day'); end loop;
  perform pg_temp.react(split, by_oth[1], 'up', 1, now() - interval '1 day');
  perform flag_vote_feeding(now());
  perform pg_temp.expect(exists (select 1 from link_flags f where f.a = three and f.signal = 'votes' and f.evidence = '{"votes": 3, "of": 3, "days": 2}'::jsonb), 'votes 3, days 2: three votes in two days was not flagged with its evidence');
  perform pg_temp.expect(pg_temp.flags_of(stale, 'votes') = 0, 'a vote outside linkSignals.days counted');
  perform pg_temp.expect(pg_temp.flags_of(split, 'votes') = 0, 'a share of 0.75 passed linkSignals.share of 0.9');
  perform pg_temp.signals(null, null, null, null);
end $$;

-- ---- admin_links ----
do $$
declare
  adm uuid := tests.account('ls-links-admin');
  p uuid := tests.account('ls-links-p');
  q uuid := tests.account('ls-links-q');
  r uuid := tests.account('ls-links-r');
  bare uuid := tests.account('ls-links-bare');
  player uuid := pg_temp.player('links-player');
  f1 bigint; f2 bigint; f3 bigint; f4 bigint;
  page jsonb;
  flag jsonb;
begin
  perform pg_temp.clear();
  insert into admins (account) values (adm);
  -- p has two characters, the older named later in the alphabet; q one; r one; bare none.
  perform tests.character(p, 'Zed Pe', 'alpha', now() - interval '3 days');
  perform tests.character(p, 'Amy Pe', 'alpha', now() - interval '2 days');
  perform tests.character(q, 'Quinn Qe', 'alpha', now() - interval '3 days');
  perform tests.character(r, 'Rae Re', 'alpha', now() - interval '3 days');
  insert into link_flags (a, signal, at) values (p, 'door', now() - interval '3 hours') returning id into f1;
  insert into link_flags (a, b, signal, evidence, at) values (least(p, q), greatest(p, q), 'network', '{"sign_ins": 3, "days": 30}', now() - interval '2 hours') returning id into f2;
  insert into link_flags (a, b, signal, evidence, at) values (q, bare, 'votes', '{"votes": 7, "of": 12, "days": 14}', now() - interval '1 hour') returning id into f3;
  insert into link_flags (a, signal, at) values (r, 'door', now() - interval '30 minutes') returning id into f4;
  insert into link_flag_closes (flag, as_) values (f4, 'dismissed');
  insert into known_links (a, b, at) values (least(p, r), greatest(p, r), now() - interval '10 hours'), (least(q, r), greatest(q, r), now() - interval '5 hours');

  page := pg_temp.links_as(player);
  perform pg_temp.expect(page is null or page = 'null'::jsonb, format('a player read the links page: %s', left(page::text, 80)));
  page := pg_temp.links_as(adm);
  perform pg_temp.expect(page is not null and page <> 'null'::jsonb, 'an admin read no page');
  perform pg_temp.expect(jsonb_array_length(page -> 'flags') = 3, format('the open flags are %s, not three (the closed one is left out)', jsonb_array_length(page -> 'flags')));
  perform pg_temp.expect(page -> 'more' = 'false'::jsonb, 'more is not false');
  perform pg_temp.expect((select array_agg((e ->> 'id')::bigint) from jsonb_array_elements(page -> 'flags') e) = array[f3, f2, f1], 'the flags are not newest first');
  flag := page -> 'flags' -> 2;
  perform pg_temp.expect(flag ->> 'signal' = 'door' and flag -> 'evidence' = '{}'::jsonb and (flag ->> 'at') is not null, format('the door flag: %s', flag));
  perform pg_temp.expect(flag -> 'b' = 'null'::jsonb, format('a door flag''s b is not JSON null: %s', coalesce((flag -> 'b')::text, 'missing')));
  perform pg_temp.expect(flag -> 'a' ->> 'account' = p::text, 'the flag''s a has not the account');
  perform pg_temp.expect(flag -> 'a' -> 'characters' = '["Zed Pe", "Amy Pe"]'::jsonb, format('the characters are not the names, oldest first: %s', flag -> 'a' -> 'characters'));
  flag := page -> 'flags' -> 1;
  perform pg_temp.expect(flag ->> 'signal' = 'network' and flag -> 'evidence' = '{"sign_ins": 3, "days": 30}'::jsonb, format('the network flag: %s', flag));
  perform pg_temp.expect(flag -> 'a' ->> 'account' = least(p, q)::text and flag -> 'b' ->> 'account' = greatest(p, q)::text, 'the network flag''s a and b are not the pair, a first');
  flag := page -> 'flags' -> 0;
  perform pg_temp.expect(flag ->> 'signal' = 'votes' and flag -> 'evidence' = '{"votes": 7, "of": 12, "days": 14}'::jsonb and (flag ->> 'id')::bigint = f3, format('the votes flag: %s', flag));
  perform pg_temp.expect(flag -> 'b' ->> 'account' = bare::text and flag -> 'b' -> 'characters' = '[]'::jsonb, format('an account with no character lists none: %s', flag -> 'b'));
  perform pg_temp.expect(jsonb_array_length(page -> 'known') = 2, 'the known links are not two');
  perform pg_temp.expect(page -> 'known' -> 0 -> 'a' ->> 'account' = least(q, r)::text and page -> 'known' -> 0 -> 'b' ->> 'account' = greatest(q, r)::text, 'the known links are not newest first, a then b');
  perform pg_temp.expect(page -> 'known' -> 1 -> 'a' ->> 'account' = least(p, r)::text and (page -> 'known' -> 1 ->> 'at') is not null, 'the older known link');
  perform pg_temp.expect(page -> 'known' -> 0 -> 'b' -> 'characters' is not null, 'a known link''s account lists no characters');
end $$;

do $$
declare
  adm uuid := tests.account('ls-more-admin');
  subject uuid := pg_temp.player('more-subject');
  page jsonb;
  oldest bigint;
begin
  perform pg_temp.clear();
  insert into admins (account) values (adm);
  insert into link_flags (a, signal, at) select subject, 'door', now() - g * interval '1 minute' from generate_series(1, 200) g;
  page := pg_temp.links_as(adm);
  perform pg_temp.expect(jsonb_array_length(page -> 'flags') = 200 and page -> 'more' = 'false'::jsonb, format('200 open flags: %s listed, more %s', jsonb_array_length(page -> 'flags'), page -> 'more'));
  insert into link_flags (a, signal, at) values (subject, 'door', now() - interval '1000 minutes') returning id into oldest;
  page := pg_temp.links_as(adm);
  perform pg_temp.expect(jsonb_array_length(page -> 'flags') = 200 and page -> 'more' = 'true'::jsonb, format('201 open flags: %s listed, more %s', jsonb_array_length(page -> 'flags'), page -> 'more'));
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(page -> 'flags') e where (e ->> 'id')::bigint = oldest), 'the 201st, oldest, flag was listed');
end $$;

-- ---- close_link_flag ----
do $$
declare
  adm uuid := tests.account('ls-close-admin');
  player uuid := pg_temp.player('close-player');
  p uuid := pg_temp.player('close-p');
  q uuid := pg_temp.player('close-q');
  r uuid := pg_temp.player('close-r');
  door bigint; net bigint; vote bigint; other bigint; third bigint; plain bigint;
  said text;
  page jsonb;
begin
  perform pg_temp.clear();
  insert into admins (account) values (adm);
  insert into link_flags (a, signal) values (p, 'door') returning id into door;
  insert into link_flags (a, b, signal) values (least(p, q), greatest(p, q), 'network') returning id into net;
  insert into link_flags (a, b, signal) values (greatest(p, q), least(p, q), 'votes') returning id into vote;
  insert into link_flags (a, b, signal) values (p, r, 'network') returning id into other;
  insert into link_flags (a, signal) values (q, 'door') returning id into plain;
  insert into link_flags (a, signal) values (q, 'door') returning id into third;

  -- A player may not.
  perform tests.become(player);
  said := pg_temp.refusal(format('select close_link_flag(%s, %L)', plain, 'dismissed'));
  perform tests.unbecome();
  perform pg_temp.expect(said is not null and said like '%|kayfabb.refusal', format('a player closed a flag: %s', coalesce(said, 'no refusal')));
  perform pg_temp.expect(not exists (select 1 from link_flag_closes where flag = plain), 'a refused close left a row');

  perform tests.become(adm);
  perform close_link_flag(plain, 'dismissed');
  perform close_link_flag(third, 'acted');
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from link_flag_closes where flag = plain and as_ = 'dismissed' and by = adm), 'dismissed is not recorded with the admin');
  perform pg_temp.expect(exists (select 1 from link_flag_closes where flag = third and as_ = 'acted' and by = adm), 'acted is not recorded with the admin');

  perform tests.become(adm);
  said := pg_temp.refusal(format('select close_link_flag(%s, %L)', plain, 'dismissed'));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('a closed flag was closed again: %s', coalesce(said, 'no refusal')));
  perform tests.become(adm);
  said := pg_temp.refusal(format('select close_link_flag(%s, %L)', 999999999, 'dismissed'));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('a missing flag was closed: %s', coalesce(said, 'no refusal')));
  perform tests.become(adm);
  said := pg_temp.refusal(format('select close_link_flag(%s, %L)', door, 'known'));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('a door flag was closed as known: %s', coalesce(said, 'no refusal')));
  perform pg_temp.expect(not exists (select 1 from link_flag_closes where flag = door) and not exists (select 1 from known_links), 'a refused known close left something');

  -- Known: the pair's known link, and every open flag of the pair, either way round, of any signal; other pairs' and door flags stay.
  perform tests.become(adm);
  perform close_link_flag(vote, 'known');
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from known_links where a = least(p, q) and b = greatest(p, q)), 'the known link is not stored once with a < b');
  perform pg_temp.expect((select count(*) from known_links) = 1, 'known links are not one');
  perform pg_temp.expect(exists (select 1 from link_flag_closes where flag = vote and as_ = 'known' and by = adm), 'the named flag is not closed as known by the admin');
  perform pg_temp.expect(exists (select 1 from link_flag_closes where flag = net), 'the pair''s network flag was left open');
  perform pg_temp.expect(not exists (select 1 from link_flag_closes where flag in (door, other)), 'a flag of another pair, or a door flag, was closed');
  perform tests.become(adm);
  page := admin_links();
  perform tests.unbecome();
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(page -> 'flags') e where (e ->> 'id')::bigint in (vote, net)), 'the page lists a flag closed as known');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(page -> 'flags') e where (e ->> 'id')::bigint = other), 'the page lacks an open flag of another pair');
  perform pg_temp.expect(jsonb_array_length(page -> 'known') = 1, 'the page lacks the known link');
end $$;

-- ---- remove_known_link ----
do $$
declare
  adm uuid := tests.account('ls-remove-admin');
  player uuid := pg_temp.player('remove-player');
  p uuid := pg_temp.player('remove-p');
  q uuid := pg_temp.player('remove-q');
  r uuid := pg_temp.player('remove-r');
  said text;
begin
  perform pg_temp.clear();
  insert into admins (account) values (adm);
  insert into known_links (a, b) values (least(p, q), greatest(p, q)), (least(p, r), greatest(p, r));
  perform tests.become(player);
  said := pg_temp.refusal(format('select remove_known_link(%L, %L)', p, q));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('a player removed a known link: %s', coalesce(said, 'no refusal')));
  perform pg_temp.expect((select count(*) from known_links) = 2, 'a refused remove removed a link');
  -- In either order.
  perform tests.become(adm);
  perform remove_known_link(greatest(p, q), least(p, q));
  perform tests.unbecome();
  perform pg_temp.expect(not exists (select 1 from known_links where a = least(p, q) and b = greatest(p, q)) and (select count(*) from known_links) = 1, 'the link was not removed given b first');
  perform tests.become(adm);
  perform remove_known_link(least(p, r), greatest(p, r));
  perform tests.unbecome();
  perform pg_temp.expect(not exists (select 1 from known_links), 'the link was not removed given a first');
  perform tests.become(adm);
  said := pg_temp.refusal(format('select remove_known_link(%L, %L)', p, q));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('a pair with no link was removed: %s', coalesce(said, 'no refusal')));
end $$;
