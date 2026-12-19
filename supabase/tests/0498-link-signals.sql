-- The builder's own cases for migration 0498 (the acceptance file, 0498-link-signals.acceptance.sql, holds the plan's): what the Spec leaves to the build.
-- A burst of flags across two settlement runs while the first alert is unsent is one email an admin; a vote's direction; a flag with no row inserted queues
-- nothing; a close with an unknown word is refused; the helper behind the page is no API role's.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare h text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return sqlstate || '|' || coalesce(h, '');
end $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare made uuid := tests.account('lo-' || label);
begin
  perform tests.character(made, 'Lo ' || label);
  return made;
end $$;
create function pg_temp.char_of(acct uuid) returns uuid language sql as $$ select id from characters where owner = acct order by created_at, id limit 1 $$;
create function pg_temp.vote(reactor uuid, author uuid, n integer) returns void language plpgsql as $$
declare t uuid := tests.thread('Lo thread ' || gen_random_uuid()); act uuid; i integer;
begin
  for i in 1..n loop
    act := tests.post(pg_temp.char_of(author), t, 'Lo post ' || i);
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      values (act, pg_temp.char_of(reactor), reactor, 'up', 1, now() - interval '1 day');
  end loop;
end $$;

-- ---- the alert across two settlement runs ----
do $$
declare
  adm uuid := tests.account('lo-alert-admin');
  fan uuid := pg_temp.player('alert-fan');
  one uuid := pg_temp.player('alert-one');
  two uuid := pg_temp.player('alert-two');
  first_mail bigint;
begin
  insert into admins (account) values (adm);
  perform pg_temp.vote(fan, one, 10);
  perform pg_temp.expect(flag_vote_feeding(now()) = 1, 'the first run raised other than one flag');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 1, 'the first run did not queue one alert');
  perform pg_temp.vote(fan, two, 20);
  perform pg_temp.expect(flag_vote_feeding(now()) >= 1, 'the second run raised none');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 1, 'two runs while the alert was unsent queued more than one email');
  select id into first_mail from mail_outbox where account = adm and template = 'linkFlags';
  insert into mail_attempts (outbox, kind, provider_id) values (first_mail, 'sent', 'p');
  insert into link_flags (a, signal) values (one, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 2, 'a flag after the alert was sent queued none');
  -- No row inserted, no mail.
  insert into link_flags (a, signal) select one, 'door' where false;
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 2, 'an insert of no rows queued an alert');
end $$;

-- ---- direction, staff Acts, a bad word ----
do $$
declare
  fan uuid := pg_temp.player('dir-fan');
  fav uuid := pg_temp.player('dir-fav');
  adm uuid := tests.account('lo-dir-admin');
  fid bigint;
  said text;
begin
  insert into admins (account) values (adm);
  perform pg_temp.vote(fan, fav, 10);
  perform pg_temp.vote(fav, fan, 10);
  perform pg_temp.expect(flag_vote_feeding(now()) = 2, 'votes each way were not two flags');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'votes' and a = fan and b = fav) and exists (select 1 from link_flags where signal = 'votes' and a = fav and b = fan), 'a flag does not name the reactor first');
  select id into fid from link_flags where signal = 'votes' and a = fan and b = fav;
  perform tests.become(adm);
  said := pg_temp.refusal(format('select close_link_flag(%s, %L)', fid, 'forgiven'));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('an unknown close word was taken: %s', coalesce(said, 'no refusal')));
  -- Closed as known, the other direction's flag of the pair closes too and neither is raised again.
  perform tests.become(adm);
  perform close_link_flag(fid, 'known');
  perform tests.unbecome();
  perform pg_temp.expect((select count(*) from link_flag_closes c join link_flags f on f.id = c.flag where f.a in (fan, fav) and f.signal = 'votes') = 2, 'a known close left the reverse flag open');
  perform pg_temp.expect(flag_vote_feeding(now()) = 0, 'a known pair was flagged again');
end $$;

-- ---- who may reach what ----
do $$
begin
  perform pg_temp.expect(not has_function_privilege('authenticated', 'public.link_party(uuid)', 'execute') and not has_function_privilege('anon', 'public.link_party(uuid)', 'execute'), 'a player calls link_party');
  perform pg_temp.expect(not has_function_privilege('authenticated', 'public.link_flags_alert()', 'execute'), 'a player calls the alert trigger');
  perform pg_temp.expect(not has_function_privilege('service_role', 'public.link_party(uuid)', 'execute') and not has_function_privilege('service_role', 'public.link_flags_alert()', 'execute'), 'service_role calls a helper it was never granted');
  perform pg_temp.expect((select count(*) from pg_indexes where tablename = 'sign_in_networks') = 2, 'sign_in_networks lacks its two indexes');
  perform pg_temp.expect(not has_function_privilege('anon', 'public.admin_links()', 'execute'), 'anon calls admin_links');
end $$;

-- ---- a door flag beside an open network or votes flag ----
-- door_check's guard looks only at the account's own open `door` flags, so another signal's open flag never hides a variant ask.
do $$
declare
  holder uuid := tests.account('lo-door-holder');
  other uuid := pg_temp.player('door-other');
begin
  insert into link_flags (a, b, signal) values (least(holder, other), greatest(holder, other), 'network');
  insert into link_flags (a, b, signal) values (holder, other, 'votes');
  perform pg_temp.expect(door_check('lo-door-holder+again@test.invalid') = 'variant', 'a variant of the holder''s address was not a variant');
  perform pg_temp.expect((select count(*) from link_flags where a = holder and signal = 'door') = 1, 'an open network or votes flag stopped the door flag');
  perform pg_temp.expect(door_check('lo-door-holder+twice@test.invalid') = 'variant' and (select count(*) from link_flags where a = holder and signal = 'door') = 1, 'a second variant ask raised a second door flag while one is open');
end $$;
