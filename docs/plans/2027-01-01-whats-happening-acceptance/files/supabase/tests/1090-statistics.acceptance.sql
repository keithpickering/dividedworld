-- Acceptance for Task 7 of docs/plans/2027-01-01-whats-happening-plan.md: the index's statistics.
-- One file, one case: it raises an exception when a check fails. member_count() is another plan's; it is compared with, never made here.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.page(who uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := index_page();
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_typeof(got -> 'statistics') = 'object', 'the index''s page holds statistics');
  return got;
end $$;
create function pg_temp.stats(who uuid) returns jsonb language plpgsql as $$
begin return pg_temp.page(who) -> 'statistics'; end $$;
create function pg_temp.members() returns integer language plpgsql as $$
declare n integer;
begin
  perform pg_temp.expect(to_regprocedure('public.member_count()') is not null, 'member_count() is there to count against');
  execute 'select member_count()' into n;
  return n;
end $$;
create function pg_temp.online(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account('st-' || label); c uuid := tests.character(who, 'St ' || label);
begin
  perform tests.become(who);
  perform here('index', null, c);
  perform tests.unbecome();
  return c;
end $$;

do $$
begin
  perform pg_temp.page(tests.account('st-first'));
end $$;

savepoint counts;
do $$
declare
  viewer uuid := tests.account('st-viewer');
  ann uuid := tests.account('st-ann');
  a uuid; a2 uuid; card_only uuid; bot uuid; caster uuid; play uuid;
  t uuid; hidden uuid; updates uuid;
  p uuid;
  s jsonb; before jsonb; page jsonb;
  members integer;
begin
  before := pg_temp.stats(viewer);
  members := pg_temp.members();
  perform pg_temp.expect(before ->> 'posts' = '0', 'with nothing posted there are no posts: ' || before::text);
  perform pg_temp.expect(before -> 'newest' = 'null'::jsonb, 'with nothing posted nobody is newest: ' || before::text);

  a := tests.character(ann, 'St One');
  a2 := tests.character(ann, 'St Two');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect((s ->> 'characters')::integer = pg_temp.members(), 'characters equals member_count(): ' || s::text);
  perform pg_temp.expect((s ->> 'characters')::integer - (before ->> 'characters')::integer = 2, 'two characters of one account count as two: ' || s::text);
  perform pg_temp.expect(s -> 'newest' = 'null'::jsonb, 'a character that has never posted is not named: ' || s::text);

  card_only := tests.character(tests.account('st-card'), 'St Card');
  t := tests.thread('St counted');
  p := tests.post(a, t, 'opening', now() - interval '5 hours');
  perform tests.post(a, t, 'reply', now() - interval '4 hours');
  perform spin_written(p, a2, 'St spun', 'Discuss.', false, array[]::uuid[]);
  -- None of these is counted.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('stplain', 'St Plain', 'salty', 'rare', 'cast', '{post}', interval '3 days', 1) on conflict do nothing;
  perform tests.act(card_only, 'card', t, '{"card": "stplain", "message": "", "config": {}, "layer": 1}', p);
  perform tests.act(a, 'edit', t, '{"body": "edited"}', p);
  hidden := tests.thread('St unlisted');
  insert into unlisted_threads (thread) values (hidden);
  perform tests.post(a, hidden, 'unseen');
  updates := tests.thread('St updates');
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates)) on conflict (key) do update set value = excluded.value;
  perform tests.post(a, updates, 'news');

  insert into characters (name, staff, staff_kind, debuted_at) values ('St Bot', 'st-bot', 'persona', now()) returning id into bot;
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(bot, t, 'staff speaking', now() - interval '2 hours');
  perform set_config('kayfabb.staff_writer', '', true);
  -- A veil over a post leaves it counted.
  caster := tests.character(tests.account('st-caster'), 'St Caster');
  insert into characters (name, staff, staff_kind, debuted_at) select 'St Stand In', 'st-anonymous', 'anonymous', now() where not exists (select 1 from characters where staff_kind = 'anonymous');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('stveil', 'St Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict do nothing;
  play := tests.act(caster, 'card', t, '{"card": "stveil", "message": "", "config": {}, "layer": 1}', p);
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', a, now() + interval '1 day');

  page := pg_temp.page(viewer);
  s := page -> 'statistics';
  perform pg_temp.expect(s ->> 'posts' = '4', 'posts counts openings, replies and spun threads'' openings, staff posts and veiled ones with them, and no card, edit, unlisted or updates thread: ' || s::text);
  perform pg_temp.expect((s ->> 'threads')::integer = (select sum((b ->> 'thread_count')::integer) from jsonb_array_elements(page -> 'boards') b), 'threads is the sum of the open boards'' counts as boards gives them: ' || s::text);
  perform pg_temp.expect((s ->> 'characters')::integer = pg_temp.members(), 'characters equals member_count() after posting: ' || s::text);
end $$;
rollback to savepoint counts;

savepoint newest;
do $$
declare
  viewer uuid := tests.account('sn-viewer');
  older uuid := tests.character(tests.account('sn-old'), 'Sn Older', 'alpha', now() - interval '20 days');
  newer uuid := tests.character(tests.account('sn-new'), 'Sn Newer', 'alpha', now() - interval '30 days');
  caster uuid := tests.character(tests.account('sn-cast'), 'Sn Caster');
  silent uuid;
  t uuid := tests.thread('Sn newest');
  p uuid; play uuid;
  s jsonb;
begin
  -- The caster posts first of all, so that it is never the newest.
  perform tests.post(caster, t, 'first of all', now() - interval '6 hours');
  perform tests.post(older, t, 'older''s first', now() - interval '5 hours');
  p := tests.post(newer, t, 'newer''s first', now() - interval '4 hours');
  silent := tests.character(tests.account('sn-silent'), 'Sn Silent');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' = jsonb_build_object('id', newer, 'name', 'Sn Newer'), 'newest is the character whose first post is the latest, however new a silent one is: ' || s::text);
  perform tests.post(older, t, 'older again', now() - interval '1 hour');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' = jsonb_build_object('id', newer, 'name', 'Sn Newer'), 'a second post by an older one changes nothing: ' || s::text);

  insert into characters (name, staff, staff_kind, debuted_at) select 'Sn Stand In', 'sn-anonymous', 'anonymous', now() where not exists (select 1 from characters where staff_kind = 'anonymous');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('snveil', 'Sn Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict do nothing;
  play := tests.act(caster, 'card', t, '{"card": "snveil", "message": "", "config": {}, "layer": 1}', p);
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', newer, now() + interval '1 day');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' = jsonb_build_object('id', older, 'name', 'Sn Older'), 'while the newest one''s first post is under an author''s veil, the one before is named: ' || s::text);
end $$;
rollback to savepoint newest;

savepoint who_newest;
do $$
declare
  viewer uuid := tests.account('sw-viewer');
  player uuid := tests.character(tests.account('sw-player'), 'Sw Player');
  unlisted_only uuid := tests.character(tests.account('sw-unlisted'), 'Sw Unlisted Only');
  updates_only uuid := tests.character(tests.account('sw-updates'), 'Sw Updates Only');
  t uuid := tests.thread('Sw newest');
  unlisted uuid := tests.thread('Sw unlisted');
  updates uuid := tests.thread('Sw updates');
  bot uuid; standin uuid; agency uuid;
  s jsonb;
begin
  insert into unlisted_threads (thread) values (unlisted);
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates)) on conflict (key) do update set value = excluded.value;
  perform tests.post(player, t, 'the player''s first', now() - interval '5 hours');
  perform tests.post(unlisted_only, unlisted, 'hidden', now() - interval '4 hours');
  perform tests.post(updates_only, updates, 'news', now() - interval '3 hours');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' = jsonb_build_object('id', player, 'name', 'Sw Player'), 'a character whose only posts are in an unlisted thread or the updates thread is not named: ' || s::text);

  insert into characters (name, staff, staff_kind, debuted_at) values ('Sw Bot', 'sw-bot', 'persona', now()) returning id into bot;
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(bot, t, 'the bot''s first', now() - interval '2 hours');
  perform set_config('kayfabb.staff_writer', '', true);
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' = jsonb_build_object('id', bot, 'name', 'Sw Bot'), 'a staff character may be the newest: ' || s::text);

  insert into characters (name, staff, staff_kind, debuted_at) select 'Sw Stand In', 'sw-anonymous', 'anonymous', now() where not exists (select 1 from characters where staff_kind = 'anonymous');
  insert into characters (name, staff, staff_kind, debuted_at) select 'Sw Agency', 'sw-agency', 'agency', now() where not exists (select 1 from characters where staff_kind = 'agency');
  select id into standin from characters where staff_kind = 'anonymous';
  select id into agency from characters where staff_kind = 'agency';
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(standin, t, 'the stand-in''s first', now() - interval '30 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' ->> 'id' = bot::text, 'the stand-in is never the newest: ' || s::text);
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(agency, t, 'the agency''s first', now() - interval '20 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'newest' ->> 'id' = bot::text, 'the adoption agency is never the newest: ' || s::text);
end $$;
rollback to savepoint who_newest;

savepoint peak;
do $$
declare
  viewer uuid := tests.account('sp-viewer');
  ghost uuid := tests.account('sp-ghost');
  hidden uuid := tests.character(ghost, 'Sp Hidden');
  one uuid; three uuid;
  s jsonb; at_ text;
begin
  insert into presence_hidden (character) values (hidden);
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s ? 'peak' and s -> 'peak' = 'null'::jsonb, 'peak is null before anyone has come online: ' || s::text);
  perform tests.become(ghost);
  perform here('index', null, hidden);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.stats(viewer) -> 'peak' = 'null'::jsonb, 'a hidden mask does not make a peak');

  one := pg_temp.online('one');
  perform pg_temp.online('two');
  s := pg_temp.stats(viewer);
  at_ := s -> 'peak' ->> 'at';
  perform pg_temp.expect(s -> 'peak' ->> 'count' = '2', 'after two characters come online the peak is 2: ' || s::text);
  perform pg_temp.expect(at_::timestamptz between now() - interval '1 minute' and clock_timestamp(), 'the peak says when: ' || s::text);

  update presence set seen_at = now() - interval '10 minutes' where character = one;
  three := pg_temp.online('three');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'peak' ->> 'count' = '2' and s -> 'peak' ->> 'at' = at_, 'when one leaves and another comes it is still 2 and its time has not moved: ' || s::text);
  perform tests.become(ghost);
  perform here('index', null, hidden);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.stats(viewer) -> 'peak' ->> 'count' = '2', 'a hidden mask never counts');

  perform pg_temp.online('four');
  s := pg_temp.stats(viewer);
  perform pg_temp.expect(s -> 'peak' ->> 'count' = '3', 'a third at once makes it 3: ' || s::text);
end $$;
rollback to savepoint peak;
