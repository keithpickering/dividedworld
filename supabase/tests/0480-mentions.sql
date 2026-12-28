-- @mentions in the database (supabase/migrations/0480_mentions.sql; docs/plans/2026-12-05-mentions-plan.md, Task 2; design sections 1, 4, 5 and 7).
--
-- A post, a thread start or a spin whose body holds `@[NAME](UUID)` writes one `mention` alert for the owner of each debuted character the UUIDs name (at most five distinct, in
-- order of first appearance), about the new Act, by write_mentions, called by write_framed. A mention after a letter or digit (`me@[x](...)`) is text. An id that is no debuted
-- character, a staff character, the poster's own other mask and a malformed id each write nothing and change nothing `post` answers. An edit writes none. A post that quotes a
-- character and mentions it writes the `quote` alert alone (0691). The kind is one a toast choice and the toastDefaults setting may name, and no API role can run write_mentions.

create function pg_temp.shape(projection jsonb) returns jsonb language sql as $$
  select (projection - array['id', 'created_at', 'thread', 'seq', 'target_act_id'])
         || jsonb_build_object('payload', (projection -> 'payload') - array['character', 'thread', 'board'],
                               'current_payload', (projection -> 'current_payload') - array['character', 'thread', 'board'])
$$;

create function pg_temp.mentioned(act_id uuid) returns bigint language sql as $$
  select count(*) from alerts where kind = 'mention' and act = act_id
$$;

-- ---- The kind is there, and the function is no API role's ----
do $$
declare
  ann uuid := tests.account('mn-ann');
  said jsonb;
begin
  if to_regprocedure('write_mentions(text,uuid,uuid)') is null then raise exception 'mentions: there is no write_mentions'; end if;
  if exists (select 1 from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
             where p.oid = 'write_mentions(text,uuid,uuid)'::regprocedure and has_function_privilege(r, p.oid, 'execute')) then
    raise exception 'mentions: an API role can run write_mentions';
  end if;
  if (select p.prosecdef from pg_proc p where p.oid = 'write_mentions(text,uuid,uuid)'::regprocedure) then raise exception 'mentions: write_mentions is security definer'; end if;
  perform tests.become(ann);
  said := set_preferences(toasts => array['mention', 'quote']);
  if said -> 'toasts' is distinct from '["mention", "quote"]'::jsonb then raise exception 'mentions: mention is a kind of alert a toast may name: %', said; end if;
  perform tests.unbecome();
  insert into settings (key, value) values ('toastDefaults', '["mention", "framed"]') on conflict (key) do update set value = excluded.value;
  if not exists (select 1 from settings where key = 'toastDefaults' and value = '["mention", "framed"]'::jsonb) then raise exception 'mentions: toastDefaults refused mention'; end if;
end $$;

-- ---- post: who is written to, and what the answer says ----
do $$
declare
  ann uuid := tests.account('mn-ann2'); bob uuid := tests.account('mn-bob'); cat uuid := tests.account('mn-cat');
  a1 uuid := tests.character(ann, 'Mn Ann One'); a2 uuid := tests.character(ann, 'Mn Ann Two');
  b1 uuid := tests.character(bob, 'Mn Bob One'); c1 uuid := tests.character(cat, 'Mn Cat One');
  waiting uuid; staff uuid;
  t uuid := tests.thread('Mn thread');
  plain jsonb; mentioning jsonb; n bigint; who uuid; made uuid;
  stranger uuid := gen_random_uuid();
  big uuid[]; rows_before bigint; theirs uuid; quoting jsonb; control jsonb; skipped jsonb;
begin
  insert into characters (owner, name) values (bob, 'Mn Bob Waiting') returning id into waiting;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Mn Bot', 'mn-bot', 'persona', now()) returning id into staff;
  perform tests.become(ann);

  -- One debuted character of another player: one alert, kind mention, for its owner, about the new Act and the character.
  mentioning := post(t, a1, 'Hello @[Mn Bob One](' || b1 || ') there');
  perform tests.unbecome();
  select count(*), min(account::text)::uuid into n, who from alerts where kind = 'mention' and act = (mentioning ->> 'id')::uuid;
  if n is distinct from 1 or who is distinct from bob then raise exception 'mentions: a mention of a debuted character wrote % alerts for %', n, who; end if;
  if (select character from alerts where kind = 'mention' and act = (mentioning ->> 'id')::uuid) is distinct from b1 then raise exception 'mentions: the alert is not about the named character'; end if;
  if (select sub from alerts where kind = 'mention' and act = (mentioning ->> 'id')::uuid) is not null then raise exception 'mentions: the alert has a sub'; end if;

  -- The id in capitals counts, and so does a mention at the very start of the body.
  perform tests.become(ann);
  mentioning := post(t, a1, '@[B](' || upper(b1::text) || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 1 then raise exception 'mentions: an id in capitals at the start of the body was not matched'; end if;

  -- The same id twice is one alert.
  perform tests.become(ann);
  mentioning := post(t, a1, '@[Mn Bob One](' || b1 || ') and again @[Bob](' || b1 || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 1 then raise exception 'mentions: the same id twice wrote % alerts', pg_temp.mentioned((mentioning ->> 'id')::uuid); end if;

  -- Back-to-back mentions are two, as the parser reads them: the look-behind does not consume the character before the second @.
  perform tests.become(ann);
  mentioning := post(t, a1, '@[a](' || b1 || ')@[b](' || c1 || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 2 then raise exception 'mentions: back-to-back mentions wrote % alerts', pg_temp.mentioned((mentioning ->> 'id')::uuid); end if;

  -- Six distinct characters write five, the first five in order.
  big := array(select tests.character(tests.account('mn-many' || g), 'Mn Many ' || g) from generate_series(1, 6) g);
  perform tests.become(ann);
  mentioning := post(t, a1, (select string_agg('@[M](' || u || ')', ' ') from unnest(big) u));
  perform tests.unbecome();
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 5 then raise exception 'mentions: six ids wrote % alerts', pg_temp.mentioned((mentioning ->> 'id')::uuid); end if;
  if exists (select 1 from alerts where kind = 'mention' and act = (mentioning ->> 'id')::uuid and character = big[6]) then raise exception 'mentions: the sixth id was written'; end if;

  -- The `@`'s rule is ASCII letters and digits, written without a locale: a non-ASCII letter or digit before it does not make the mention text (as in the parser).
  perform tests.become(ann);
  mentioning := post(t, a1, 'é@[X](' || b1 || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 1 then raise exception 'mentions: é@[X](id) did not alert'; end if;
  perform tests.become(ann);
  mentioning := post(t, a1, '²@[X](' || b1 || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 1 then raise exception 'mentions: ²@[X](id) did not alert'; end if;

  -- The cases that write none, each answering as the same post that alerts does (the same words but for the id).
  -- The cases that write none answer with the same JSON as the same words naming a character that alerts: the id is put to a placeholder in each reply, and `shape` takes out what differs by construction.
  perform tests.become(ann);
  mentioning := post(t, a1, 'Hi @[X](' || b1 || ')');
  control := pg_temp.shape(replace(mentioning::text, b1::text, 'ID')::jsonb);
  plain := post(t, a1, 'Hi @[X](' || a2 || ')');
  skipped := pg_temp.shape(replace(plain::text, a2::text, 'ID')::jsonb);
  perform tests.unbecome();
  if skipped is distinct from control then raise exception 'mentions: the poster''s own other mask changed the answer: % vs %', skipped, control; end if;
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 then raise exception 'mentions: the poster''s own other mask was told'; end if;
  if pg_temp.mentioned((mentioning ->> 'id')::uuid) is distinct from 1 then raise exception 'mentions: control mention did not alert'; end if;

  perform tests.become(ann);
  plain := post(t, a1, 'Hi @[X](' || waiting || ')');
  skipped := pg_temp.shape(replace(plain::text, waiting::text, 'ID')::jsonb);
  perform tests.unbecome();
  if skipped is distinct from control then raise exception 'mentions: an undebuted character changed the answer: % vs %', skipped, control; end if;
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 then raise exception 'mentions: an undebuted character was told'; end if;
  perform tests.become(ann);
  plain := post(t, a1, 'Hi @[X](' || staff || ')');
  skipped := pg_temp.shape(replace(plain::text, staff::text, 'ID')::jsonb);
  perform tests.unbecome();
  if skipped is distinct from control then raise exception 'mentions: a staff character changed the answer: % vs %', skipped, control; end if;
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 or exists (select 1 from alerts where character = staff) then raise exception 'mentions: a staff character was told'; end if;
  perform tests.become(ann);
  plain := post(t, a1, 'Hi @[X](' || stranger || ')');
  skipped := pg_temp.shape(replace(plain::text, stranger::text, 'ID')::jsonb);
  perform tests.unbecome();
  if skipped is distinct from control then raise exception 'mentions: an unknown id changed the answer: % vs %', skipped, control; end if;
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 then raise exception 'mentions: an unknown id wrote an alert'; end if;
  -- A malformed match neither raises nor alerts.
  perform tests.become(ann);
  plain := post(t, a1, 'Hi @[X](not-a-uuid) and @[Y](zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz)');
  perform tests.unbecome();
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 then raise exception 'mentions: a malformed id alerted'; end if;

  -- An at-sign after a letter or digit is text.
  perform tests.become(ann);
  plain := post(t, a1, 'me@[x](' || b1 || ') and 9@[x](' || b1 || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 then raise exception 'mentions: me@[x](id) alerted'; end if;

  -- A name of 41 characters, an empty one and one with a line break are text.
  perform tests.become(ann);
  plain := post(t, a1, '@[' || repeat('n', 41) || '](' || b1 || ') @[](' || b1 || E') @[a\nb](' || b1 || ')');
  perform tests.unbecome();
  if pg_temp.mentioned((plain ->> 'id')::uuid) is distinct from 0 then raise exception 'mentions: a name out of bounds alerted'; end if;

  -- A post that quotes a character's post and mentions the same character writes the quote alert and no mention alert (0691).
  theirs := tests.post(b1, t, 'Their words.');
  perform tests.become(ann);
  quoting := post(t, a1, '[quote=' || theirs || ']Their words.[/quote] @[Bob](' || b1 || ')', theirs);
  perform tests.unbecome();
  if not exists (select 1 from alerts where kind = 'quote' and act = (quoting ->> 'id')::uuid and account = bob)
     or exists (select 1 from alerts where kind = 'mention' and act = (quoting ->> 'id')::uuid and account = bob) then
    raise exception 'mentions: a quote and a mention of the same character did not write the quote alone: %', (select array_agg(kind) from alerts where act = (quoting ->> 'id')::uuid);
  end if;

  -- An edit adding a mention writes none.
  perform tests.become(ann);
  mentioning := post(t, a1, 'Before an edit');
  perform tests.unbecome();
  select count(*) into rows_before from alerts where kind = 'mention';
  perform tests.become(ann);
  perform edit_post((mentioning ->> 'id')::uuid, a1, 'After an edit @[Bob](' || b1 || ')');
  perform tests.unbecome();
  if (select count(*) from alerts where kind = 'mention') is distinct from rows_before then raise exception 'mentions: an edit wrote a mention alert'; end if;
end $$;

-- ---- start_thread and spin write it too ----
do $$
declare
  ann uuid := tests.account('mn-ann3'); bob uuid := tests.account('mn-bob3');
  a1 uuid := tests.character(ann, 'Mn Ann Three'); b1 uuid := tests.character(bob, 'Mn Bob Three');
  t uuid := tests.thread('Mn origin'); origin uuid := tests.post(a1, t, 'An origin.');
  made jsonb;
begin
  perform tests.become(ann);
  made := start_thread('general', a1, 'Mention start', 'Said @[Bob](' || b1 || ') hi');
  perform tests.unbecome();
  if pg_temp.mentioned((made -> 'act' ->> 'id')::uuid) is distinct from 1
     or not exists (select 1 from alerts where kind = 'mention' and act = (made -> 'act' ->> 'id')::uuid and account = bob) then
    raise exception 'mentions: start_thread did not write the alert';
  end if;
  perform tests.become(ann);
  made := spin(origin, a1, 'Mention spin', 'Said @[Bob](' || b1 || ') hi');
  perform tests.unbecome();
  if pg_temp.mentioned((made -> 'act' ->> 'id')::uuid) is distinct from 1
     or not exists (select 1 from alerts where kind = 'mention' and act = (made -> 'act' ->> 'id')::uuid and account = bob) then
    raise exception 'mentions: spin did not write the alert';
  end if;
end $$;
