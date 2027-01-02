-- Acceptance for Task 3 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 1 to 12: what the database keeps of a profile, how one
-- is reported, what an admin decides and can put back, and that none of it is a player's yet.
--
-- Calls are made with the caller's claims set and the role left alone, since nothing is granted ("As an admin" is an account with a row in
-- `admins`).
--
-- The Spec does not decide, so not asserted: the words or codes of any refusal it does not quote; the facts the queued emails carry; what
-- `decisions` and `put_back_profile` answer; the order of the admin's lists and their 50-row pages; the fields of a listed report other than
-- `id`, `character`'s parts' `part`, `words` and `changed`, and of a taken-down entry other than `decision`, `character` and `part`; what an
-- admin's past shows; whether a take-down of a picture takes off what is worn; and the signatures of `profile_part` and `set_profile_part`.

-- What a statement raises, as 'sqlstate|hint|message', or null when it ran.
create function tests.refusal(stmt text) returns text language plpgsql as $$
declare state text; hint text; msg text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics state = returned_sqlstate, hint = pg_exception_hint, msg = message_text;
  return state || '|' || coalesce(hint, '') || '|' || msg;
end $$;

-- An account's claims, the role left alone.
create function tests.claims(account uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', account, 'role', 'authenticated')::text, true);
end $$;

-- The listed report of that id, or null.
create function tests.listed(page jsonb, report bigint) returns jsonb language sql as $$
  select e from jsonb_array_elements(page -> 'reports') e where (e ->> 'id')::bigint = report
$$;

-- One part of a listed report.
create function tests.part(listed jsonb, wanted text) returns jsonb language sql as $$
  select e from jsonb_array_elements(listed -> 'parts') e where e ->> 'part' = wanted
$$;

-- The taken-down entry for a character's part, or null.
create function tests.down(page jsonb, of_character uuid, wanted text) returns jsonb language sql as $$
  select e from jsonb_array_elements(page -> 'taken_down') e
  where e ->> 'character' = of_character::text and e ->> 'part' = wanted
$$;

do $$
declare
  admin_a uuid := tests.account('admin-a');
  h1 uuid := tests.account('h1');
  h2 uuid := tests.account('h2');
  h4 uuid := tests.account('h4');
  h5 uuid := tests.account('h5');
  h6 uuid := tests.account('h6');
  h7 uuid := tests.account('h7');
  h8 uuid := tests.account('h8');
  h10 uuid := tests.account('h10');
  a1 uuid := tests.account('first-one');
  a2 uuid := tests.account('second-one');
  b1 uuid := tests.account('first-two');
  b2 uuid := tests.account('second-two');
  z uuid := tests.account('unknown-writer');
  rep uuid := tests.account('rep');
  rep2 uuid := tests.account('rep-two');
  rep3 uuid := tests.account('rep-three');
  rep4 uuid := tests.account('rep-four');
  rep5 uuid := tests.account('rep-five');
  rep6 uuid := tests.account('rep-six');
  rep7 uuid := tests.account('rep-seven');
  asker uuid := tests.account('asker');
  limited uuid := tests.account('limited');
  other uuid := tests.account('other');
  c1 uuid := tests.character(h1, 'Ada');
  c2 uuid := tests.character(h2, 'Spritey');
  bare uuid := tests.character(h2, 'Bare');
  c4 uuid := tests.character(h4, 'Dot');
  c5 uuid := tests.character(h5, 'Eve');
  c5b uuid := tests.character(h5, 'Fay');
  c6 uuid := tests.character(h6, 'Gus');
  c7 uuid := tests.character(h7, 'Hal');
  c8 uuid := tests.character(h8, 'Ivy');
  c10 uuid := tests.character(h10, 'Jan');
  c10b uuid := tests.character(h10, 'Kit');
  cx uuid := tests.character(a1, 'Lou');
  cy uuid := tests.character(b1, 'Mo');
  cz uuid := tests.character(z, 'Ned');
  waiting uuid := tests.waiting(h1, 'Waits');
  th uuid := tests.thread('Profiles');
  frame_a jsonb := '{"x": 0, "y": 0, "w": 1, "h": 1}';
  frame_b jsonb := '{"x": 0.1, "y": 0.2, "w": 0.5, "h": 0.6}';
  bot uuid;
  post_a uuid;
  r2 bigint; r_bare bigint; r_post bigint; r4 bigint; r5 bigint; r5b bigint; r6 bigint; r7 bigint; rx bigint; ry bigint; rz bigint;
  r8 bigint; r9 bigint; r10 bigint;
  d4 bigint; d5 bigint; d8 bigint;
  got jsonb;
  listed jsonb;
  before_picture jsonb;
  after_picture jsonb;
  seen text;
  ask text;
  n integer;
  mark bigint;
  writers uuid[];
  said text[];
begin
  insert into admins (account) values (admin_a);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Acc Bot', 'acc-bot', 'persona', now()) returning id into bot;
  post_a := tests.post(c1, th, 'A post to report.');

  -- ---- 1. Versions ----
  perform tests.claims(h1);
  perform set_profile(c1, 'First title', '', null);
  perform set_profile(c1, 'First title', '', null);
  perform set_profile(c1, 'Second title', '', null);
  perform set_profile(c1, 'Second title', '', null);
  perform set_profile(c1, '', '', null);
  perform set_profile(c1, '', '', null);
  perform tests.unbecome();
  select array_agg(coalesce(v.words, '') order by v.id), array_agg(v.writer order by v.id) into said, writers
    from profile_versions v where v."character" = c1 and v.part = 'title';
  if said is distinct from array['First title', 'Second title', ''] then
    raise exception '1. a title, another and none did not leave three versions, oldest first: %', coalesce(said::text, 'no version was kept');
  end if;
  if writers is distinct from array[h1, h1, h1] then raise exception '1. a version does not name the holder as its writer'; end if;
  perform set_avatar(h1, c1, 'c1-sq', 'c1-po', frame_a, frame_a, 1.5);
  select count(*) into n from profile_versions v where v."character" = c1 and v.part = 'picture' and v.writer = h1 and v.avatar_square = 'c1-sq';
  if n is distinct from 1 or (select count(*) from profile_versions v where v."character" = c1 and v.part = 'picture') is distinct from 1 then
    raise exception '1. set_avatar did not add one picture version';
  end if;
  insert into character_profiles (character, title, signature) values (bot, 'Bot title', 'Bot signature');
  update character_profiles set title = 'Bot title two' where character = bot;
  if exists (select 1 from profile_versions v where v."character" = bot) then raise exception '1. a staff character''s profile added a version'; end if;
  seen := tests.refusal(format('update profile_versions set words = %L where "character" = %L', 'rewritten', c1));
  if seen is null then raise exception '1. a version was updated'; end if;
  seen := tests.refusal(format('delete from profile_versions where "character" = %L', c1));
  if seen is null then raise exception '1. a version was deleted'; end if;

  -- ---- 2. Reporting ----
  perform tests.claims(h2);
  perform set_profile(c2, 'Old title', 'Soon gone', null);
  perform set_profile(c2, 'Duke of Spoons', '', null);
  perform tests.unbecome();
  perform set_avatar(h2, c2, 'c2-sq', 'c2-po', frame_a, frame_a, 1.5);
  perform tests.claims(rep);
  r2 := report_profile(c2, 'mask', 'look at this');
  r_bare := report_profile(bare, 'mask');
  perform tests.unbecome();
  if not exists (select 1 from conduct_reports r where r.id = r2 and r."character" = c2 and r.version_act is null and r.reporter = rep) then
    raise exception '2. the report does not name the character';
  end if;
  if (select array_agg(p.version order by p.version) from conduct_report_parts p where p.report = r2)
     is distinct from (select array_agg(m.id order by m.id) from (
        select max(v.id) as id from profile_versions v where v."character" = c2 and v.part in ('title', 'picture') group by v.part) m) then
    raise exception '2. the report''s parts are not the newest versions of what is not empty';
  end if;
  if (select count(*) from conduct_report_parts p where p.report = r2) is distinct from 2 then raise exception '2. the report does not hold the title and the picture'; end if;
  if r_bare is null or exists (select 1 from conduct_report_parts p where p.report = r_bare) then
    raise exception '2. a character with nothing set was not reported with no parts';
  end if;
  n := (select count(*) from conduct_reports);
  perform tests.claims(asker);
  seen := tests.refusal(format('select report_profile(%L, %L)', bot, 'mask'));
  if seen is null or seen not like '%only a player''s character can be reported%' then raise exception '2. a staff character: %', coalesce(seen, 'reported'); end if;
  seen := tests.refusal(format('select report_profile(%L, %L)', waiting, 'mask'));
  if seen is null or seen not like '%there is no such character%' then raise exception '2. a character that has not debuted: %', coalesce(seen, 'reported'); end if;
  seen := tests.refusal(format('select report_profile(%L, %L)', gen_random_uuid(), 'mask'));
  if seen is null or seen not like '%there is no such character%' then raise exception '2. an unknown id: %', coalesce(seen, 'reported'); end if;
  if tests.refusal(format('select report_profile(%L, %L)', c2, 'no-such-section')) is null then raise exception '2. a section not in the code was taken'; end if;
  if tests.refusal(format('select report_profile(%L, %L, %L)', c2, 'mask', repeat('x', 1001))) is null then raise exception '2. a note over 1000 characters was taken'; end if;
  perform tests.unbecome();
  if (select count(*) from conduct_reports) is distinct from n then raise exception '2. a refused report was written'; end if;
  -- The fixtures' openReportsMost is 3, and a post's report counts beside a profile's.
  perform tests.claims(limited);
  r_post := report_post(post_a, 'mask');
  perform report_profile(c2, 'mask');
  perform report_profile(c1, 'mask');
  if tests.refusal(format('select report_profile(%L, %L)', c4, 'mask')) is null then raise exception '2. a profile report past the limit was taken'; end if;
  if tests.refusal(format('select report_post(%L, %L)', post_a, 'mask')) is null then raise exception '2. a post report past the limit, two of it profiles'', was taken'; end if;
  perform tests.unbecome();
  if (select count(*) from conduct_reports r where r.reporter = limited) is distinct from 3 then raise exception '2. the limit did not hold three reports'; end if;

  -- ---- 3. What the admin sees ----
  perform tests.claims(admin_a);
  listed := tests.listed(admin_profile_reports(), r2);
  perform tests.unbecome();
  if listed is null then raise exception '3. the report is not listed'; end if;
  if tests.part(listed, 'title') ->> 'words' is distinct from 'Duke of Spoons' or (tests.part(listed, 'title') ->> 'changed')::boolean is distinct from false then
    raise exception '3. an unchanged part: %', tests.part(listed, 'title');
  end if;
  perform tests.claims(h2);
  perform set_profile(c2, 'Newer title', '', null);
  perform tests.claims(admin_a);
  listed := tests.listed(admin_profile_reports(), r2);
  if tests.part(listed, 'title') ->> 'words' is distinct from 'Duke of Spoons' or (tests.part(listed, 'title') ->> 'changed')::boolean is distinct from true then
    raise exception '3. a changed part does not show the words as reported with changed true: %', tests.part(listed, 'title');
  end if;
  if (tests.part(listed, 'picture') ->> 'changed')::boolean is distinct from false then raise exception '3. the picture reads as changed'; end if;
  perform tests.claims(h2);
  perform set_profile(c2, 'Duke of Spoons', '', null);
  perform tests.claims(admin_a);
  if (tests.part(tests.listed(admin_profile_reports(), r2), 'title') ->> 'changed')::boolean is distinct from false then
    raise exception '3. changed and changed back reads as changed';
  end if;
  got := admin_reports();
  if tests.listed(got, r2) is not null or tests.listed(got, r_bare) is not null then raise exception '3. admin_reports lists a profile''s report'; end if;
  if tests.listed(got, r_post) is null then raise exception '3. admin_reports no longer lists a post''s report'; end if;
  perform tests.claims(other);
  if tests.refusal('select admin_profile_reports()') is null then raise exception '3. a player read the profile reports'; end if;
  perform tests.unbecome();

  -- ---- 4. Taking down ----
  perform tests.claims(h4);
  perform set_profile(c4, 'Keeper of keys', 'I collect teaspoons.', null);
  perform tests.unbecome();
  perform set_avatar(h4, c4, 'c4-sq', 'c4-po', frame_a, frame_a, 1.5);
  perform tests.claims(rep2);
  r4 := report_profile(c4, 'mask');
  perform tests.unbecome();
  mark := coalesce((select max(id) from mail_outbox), 0);
  perform tests.claims(admin_a);
  got := decide_profile_report(r4, '[{"outcome": "takeDown", "note": "n"}]', '{signature}');
  perform tests.unbecome();
  if got -> 'left' is distinct from '[]'::jsonb then raise exception '4. left is %', got -> 'left'; end if;
  if not exists (select 1 from character_profiles p where p.character = c4 and p.signature = '' and p.title = 'Keeper of keys'
                   and p.avatar_square = 'c4-sq' and p.avatar_portrait = 'c4-po') then
    raise exception '4. the take-down did not empty the signature and nothing else';
  end if;
  if (select count(*) from mail_outbox m where m.id > mark and m.template = 'profileTakenDown' and m.account = h4) is distinct from 1
     or (select count(*) from mail_outbox m where m.id > mark and m.template = 'reportRead' and m.account = rep2) is distinct from 1
     or (select count(*) from mail_outbox m where m.id > mark) is distinct from 2 then
    raise exception '4. the take-down did not queue profileTakenDown for the holder and reportRead for the reporter';
  end if;
  perform tests.claims(admin_a);
  if tests.listed(admin_profile_reports(), r4) is not null then raise exception '4. the decided report is still open'; end if;
  if tests.refusal(format('select decide_profile_report(%s, %L, %L)', r4, '[{"outcome": "takeDown"}]', '{title}')) is null then
    raise exception '4. a decided report was decided again';
  end if;
  perform tests.unbecome();

  -- ---- 5. Changed since ----
  perform tests.claims(h5);
  perform set_profile(c5, 'Title one', 'Signature one', null);
  perform set_profile(c5b, 'Title one', 'Signature one', null);
  perform tests.claims(rep3);
  r5 := report_profile(c5, 'mask');
  r5b := report_profile(c5b, 'mask');
  perform tests.claims(h5);
  perform set_profile(c5, 'Title two', 'Signature one', null);
  perform set_profile(c5b, 'Title two', 'Signature two', null);
  perform tests.claims(admin_a);
  got := decide_profile_report(r5, '[{"outcome": "takeDown"}]', '{title,signature}');
  if got -> 'left' is distinct from '["title"]'::jsonb then raise exception '5. left is %', got -> 'left'; end if;
  mark := coalesce((select max(id) from mail_outbox), 0);
  seen := tests.refusal(format('select decide_profile_report(%s, %L, %L)', r5b, '[{"outcome": "takeDown"}]', '{title,signature}'));
  if seen is null or seen not like '%nothing picked is still as it was reported%' then raise exception '5. everything picked changed: %', coalesce(seen, 'taken'); end if;
  if tests.listed(admin_profile_reports(), r5b) is null then raise exception '5. the refused report did not stay open'; end if;
  perform tests.unbecome();
  if not exists (select 1 from character_profiles p where p.character = c5 and p.title = 'Title two' and p.signature = '') then
    raise exception '5. the signature was not emptied, or the changed title did not stand';
  end if;
  if not exists (select 1 from character_profiles p where p.character = c5b and p.title = 'Title two' and p.signature = 'Signature two')
     or exists (select 1 from conduct_decisions d where d.report = r5b) or exists (select 1 from mail_outbox m where m.id > mark) then
    raise exception '5. the refused decision did something';
  end if;

  -- ---- 6. Bad asks ----
  perform tests.claims(h6);
  perform set_profile(c6, 'Only a title', '', null);
  perform tests.claims(rep4);
  r6 := report_profile(c6, 'mask');
  mark := coalesce((select max(id) from mail_outbox), 0);
  perform tests.claims(admin_a);
  foreach ask in array array[
    format('select decide_profile_report(%s, %L)', r6, '[{"outcome": "takeDown"}]'),
    format('select decide_profile_report(%s, %L, %L)', r6, '[{"outcome": "takeDown"}]', '{signature}'),
    format('select decide_profile_report(%s, %L, %L)', r6, '[{"outcome": "none"}, {"outcome": "takeDown"}]', '{title}'),
    format('select decide_profile_report(%s, %L, %L)', r6, '[{"outcome": "close"}, {"outcome": "nudge"}]', '{title}'),
    format('select decide_profile_report(%s, %L, %L)', r6, format('[{"outcome": "suspend", "until": "%s"}, {"outcome": "ban"}]', (now() + interval '7 days')::text), '{title}'),
    format('select decide_profile_report(%s, %L, %L)', r6, '[{"outcome": "hide"}]', '{title}')
  ] loop
    if tests.refusal(ask) is null then raise exception '6. not refused: %', ask; end if;
  end loop;
  perform tests.claims(other);
  if tests.refusal(format('select decide_profile_report(%s, %L, %L)', r6, '[{"outcome": "takeDown"}]', '{title}')) is null then
    raise exception '6. a caller who is no admin decided';
  end if;
  perform tests.unbecome();
  if exists (select 1 from conduct_decisions d where d.report = r6) or exists (select 1 from mail_outbox m where m.id > mark)
     or not exists (select 1 from character_profiles p where p.character = c6 and p.title = 'Only a title') then
    raise exception '6. a refused ask did something';
  end if;

  -- ---- 7. Accounts ----
  perform tests.claims(h7);
  perform set_profile(c7, 'Hal''s title', '', null);
  perform tests.claims(rep5);
  r7 := report_profile(c7, 'mask');
  mark := coalesce((select max(id) from mail_outbox), 0);
  perform tests.claims(admin_a);
  perform decide_profile_report(r7, '[{"outcome": "nudge"}]');
  perform tests.unbecome();
  if (select count(*) from mail_outbox m where m.id > mark and m.template = 'profileNudge') is distinct from 1
     or (select count(*) from mail_outbox m where m.id > mark and m.template = 'profileNudge' and m.account = h7) is distinct from 1 then
    raise exception '7. a nudge with no part did not send the holder one profileNudge';
  end if;
  -- Two characters that changed hands: the title is the first player's, the signature the second's.
  perform tests.claims(a1);
  perform set_profile(cx, 'By the first', '', null);
  perform tests.claims(b1);
  perform set_profile(cy, 'By the first', '', null);
  perform tests.unbecome();
  perform move_mask(cx, a2, null, now());
  perform move_mask(cy, b2, null, now());
  perform tests.claims(a2);
  perform set_profile(cx, 'By the first', 'By the second', null);
  perform tests.claims(b2);
  perform set_profile(cy, 'By the first', 'By the second', null);
  perform tests.claims(rep5);
  rx := report_profile(cx, 'mask');
  ry := report_profile(cy, 'mask');
  mark := coalesce((select max(id) from mail_outbox), 0);
  perform tests.claims(admin_a);
  perform decide_profile_report(rx, '[{"outcome": "ban"}]', '{title,signature}');
  perform decide_profile_report(ry, '[{"outcome": "takeDown"}, {"outcome": "ban"}]', '{title}');
  perform tests.unbecome();
  if account_bar(a1) ->> 'kind' is distinct from 'banned' or account_bar(a2) ->> 'kind' is distinct from 'banned' then
    raise exception '7. a ban with both parts picked did not bar both writers';
  end if;
  if account_bar(b1) ->> 'kind' is distinct from 'banned' or account_bar(b2) is not null then
    raise exception '7. a ban with the title picked did not bar its writer alone';
  end if;
  if not exists (select 1 from mail_outbox m where m.id > mark and m.template = 'profileTakenDown' and m.account = b2)
     or exists (select 1 from mail_outbox m where m.id > mark and m.template = 'profileTakenDown' and m.account = b1) then
    raise exception '7. the take-down of the title was not told to the second player';
  end if;
  -- A part with no known writer.
  perform tests.claims(z);
  perform set_profile(cz, 'Whose is this', '', null);
  perform tests.unbecome();
  insert into profile_versions ("character", part, words, writer, at) values (cz, 'title', 'Whose is this', null, now());
  perform tests.claims(rep6);
  rz := report_profile(cz, 'mask');
  perform tests.claims(admin_a);
  foreach ask in array array[
    '[{"outcome": "nudge"}]',
    format('[{"outcome": "suspend", "until": "%s"}]', (now() + interval '7 days')::text),
    '[{"outcome": "ban"}]'
  ] loop
    if tests.refusal(format('select decide_profile_report(%s, %L, %L)', rz, ask, '{title}')) is null then
      raise exception '7. a part with no known writer took %', ask;
    end if;
  end loop;
  perform tests.unbecome();
  if exists (select 1 from conduct_decisions d where d.report = rz) or account_bar(z) is not null then raise exception '7. a refused outcome did something'; end if;

  -- ---- 8. Putting back ----
  perform tests.claims(admin_a);
  d4 := (tests.down(admin_profile_reports(), c4, 'signature') ->> 'decision')::bigint;
  d5 := (tests.down(admin_profile_reports(), c5, 'signature') ->> 'decision')::bigint;
  if d4 is null or d5 is null then raise exception '8. what was taken down is not listed'; end if;
  perform put_back_profile(d4, 'signature');
  if (select p.signature from character_profiles p where p.character = c4) is distinct from 'I collect teaspoons.' then
    raise exception '8. the signature did not come back as it was';
  end if;
  if tests.down(admin_profile_reports(), c4, 'signature') is not null then raise exception '8. what was put back is still listed'; end if;
  if tests.refusal(format('select put_back_profile(%s, %L)', d4, 'signature')) is null then raise exception '8. it was put back twice'; end if;
  perform tests.claims(h5);
  perform set_profile(c5, 'Title two', 'A new signature', null);
  perform tests.claims(admin_a);
  if tests.down(admin_profile_reports(), c5, 'signature') is not null then raise exception '8. a part written anew is still listed'; end if;
  if tests.refusal(format('select put_back_profile(%s, %L)', d5, 'signature')) is null then raise exception '8. put back over what the player wrote'; end if;
  perform tests.unbecome();
  if (select p.signature from character_profiles p where p.character = c5) is distinct from 'A new signature' then
    raise exception '8. the new signature did not stand';
  end if;
  perform set_avatar(h8, c8, 'c8-sq', 'c8-po', frame_a, frame_b, 1.25);
  select jsonb_build_object('sq', p.avatar_square, 'po', p.avatar_portrait, 'sf', p.square_frame, 'pf', p.portrait_frame, 'tall', p.portrait_tallness)
    into before_picture from character_profiles p where p.character = c8;
  perform tests.claims(rep7);
  r8 := report_profile(c8, 'mask');
  perform tests.claims(admin_a);
  perform decide_profile_report(r8, '[{"outcome": "takeDown"}]', '{picture}');
  if not exists (select 1 from character_profiles p where p.character = c8 and p.avatar_square is null and p.avatar_portrait is null) then
    raise exception '8. the picture was not taken down';
  end if;
  d8 := (tests.down(admin_profile_reports(), c8, 'picture') ->> 'decision')::bigint;
  perform put_back_profile(d8, 'picture');
  perform tests.unbecome();
  select jsonb_build_object('sq', p.avatar_square, 'po', p.avatar_portrait, 'sf', p.square_frame, 'pf', p.portrait_frame, 'tall', p.portrait_tallness)
    into after_picture from character_profiles p where p.character = c8;
  if after_picture is distinct from before_picture then raise exception '8. the picture came back as %, not %', after_picture, before_picture; end if;

  -- ---- 9. At once ----
  perform tests.claims(rep7);
  r9 := report_profile(c6, 'mask');
  perform tests.claims(admin_a);
  perform decide_profile_report(r9, '[{"outcome": "takeDown"}]', '{title}');
  perform decide_profile_report(r6, '[{"outcome": "none"}]');
  perform tests.claims(h6);
  perform set_profile(c6, 'Written at once', '', null);
  perform tests.claims(admin_a);
  if (select p.title from character_profiles p where p.character = c6) is distinct from 'Written at once' then
    raise exception '9. the new words did not hold';
  end if;
  got := admin_profile_reports();
  if exists (select 1 from jsonb_array_elements(got -> 'reports') e where e ->> 'character' = c6::text)
     or jsonb_array_length(admin_reports() -> 'reviews') is distinct from 0 then
    raise exception '9. the new words wait for an admin';
  end if;
  perform tests.unbecome();

  -- ---- 10. Kept files ----
  perform set_avatar(h10, c10, 'kept-sq', 'kept-po', frame_a, frame_a, 1.5);
  perform set_avatar(h10, c10b, 'free-sq', 'free-po', frame_a, frame_a, 1.5);
  perform tests.claims(rep7);
  r10 := report_profile(c10, 'mask');
  perform tests.unbecome();
  got := set_avatar(h10, c10, 'next-sq', 'next-po', frame_a, frame_a, 1.5);
  if (got -> 'replaced') ?| array['kept-sq', 'kept-po'] then raise exception '10. a reported picture''s files are listed in replaced: %', got -> 'replaced'; end if;
  got := set_avatar(h10, c10b, 'more-sq', 'more-po', frame_a, frame_a, 1.5);
  if not ((got -> 'replaced') ?& array['free-sq', 'free-po']) then raise exception '10. with no report the old files are not listed: %', got -> 'replaced'; end if;

  -- ---- 11. The log ----
  perform tests.claims(h4);
  select jsonb_agg(jsonb_build_object('outcome', l.outcome, 'character', l."character", 'parts', l.parts, 'labels', l.labels)) into got
    from my_profile_conduct_log() l;
  perform tests.unbecome();
  if jsonb_array_length(coalesce(got, '[]')) is distinct from 2
     or not got @> jsonb_build_array(jsonb_build_object('outcome', 'takeDown', 'character', c4, 'parts', array['signature'], 'labels', array['Signature']))
     or not got @> jsonb_build_array(jsonb_build_object('outcome', 'putBack', 'character', c4, 'parts', array['signature'], 'labels', array['Signature'])) then
    raise exception '11. the holder''s log is %', got;
  end if;
  foreach seen in array array[rep2::text, other::text] loop
    perform tests.claims(seen::uuid);
    n := (select count(*) from my_profile_conduct_log());
    if n is distinct from 0 then raise exception '11. another account reads % of the log', n; end if;
  end loop;
  perform tests.unbecome();

  -- ---- 12. Closed ----
  foreach seen in array array['anon', 'authenticated'] loop
    foreach ask in array array['public.profile_versions', 'public.conduct_report_parts'] loop
      if has_table_privilege(seen, ask, 'select') or has_any_column_privilege(seen, ask, 'select') then
        raise exception '12. % can read %', seen, ask;
      end if;
    end loop;
    foreach ask in array array['profile_part', 'set_profile_part'] loop
      if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = ask) then
        raise exception '12. there is no %', ask;
      end if;
      if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = ask and has_function_privilege(seen, p.oid, 'execute')) then
        raise exception '12. % can call %', seen, ask;
      end if;
    end loop;
  end loop;
end $$;
