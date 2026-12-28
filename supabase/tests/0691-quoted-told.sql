-- Everyone quoted is told (supabase/migrations/0691_quoted_told.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 2), beside its acceptance file: what the writer learns, what goes out live, whom a quote or a reply never
-- reaches, the places of five, who runs the new helpers, and the failure policy, under which a post is never lost to an alert.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.mk(name text) returns uuid language sql as $$ select tests.character(tests.account(replace(lower(name), ' ', '-')), name) $$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
-- The alerts of one kind about an Act: `<character>:<sub or ->`, by name.
create function pg_temp.told(act_id uuid, of_kind text default 'quote') returns text language sql as $$
  select coalesce(string_agg(c.name || ':' || coalesce(a.sub, '-'), ', ' order by c.name), '') from alerts a join characters c on c.id = a.character where a.act = act_id and a.kind = of_kind
$$;
create function pg_temp.reply(through uuid, in_thread uuid, body text, quoting uuid default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(pg_temp.owner_of(through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.persona(key text, name text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (name, key, 'persona', now()) returning id
$$;
-- The answer without what differs by construction: the Act's id, seq and times, and its words.
create function pg_temp.shape(projection jsonb) returns jsonb language sql as $$
  select (projection - array['id', 'created_at', 'seq', 'target_act_id'])
         || jsonb_build_object('payload', (projection -> 'payload') - 'body', 'current_payload', (projection -> 'current_payload') - 'body')
$$;

-- ---- The writer learns nothing, and what goes out live names only its own account's character ----
do $$
declare
  t uuid := tests.thread('Qx shape');
  w uuid := pg_temp.mk('Qx Writer');
  c uuid[] := array[pg_temp.mk('Qx One'), pg_temp.mk('Qx Two'), pg_temp.mk('Qx Three'), pg_temp.mk('Qx Four'), pg_temp.mk('Qx Five'), pg_temp.mk('Qx Six')];
  p uuid[] := '{}'; own uuid; staffed uuid; bot uuid; control jsonb; got jsonb; i int; body text; said uuid; five text;
begin
  for i in 1..6 loop p := p || tests.post(c[i], t, 'Qx words ' || i || '.'); end loop;
  own := tests.post(w, t, 'Qx mine.');
  bot := pg_temp.persona('qx-bot', 'Qx Bot');
  perform set_config('kayfabb.staff_writer', 'on', true);
  staffed := tests.post(bot, t, 'Qx staff words.');
  perform set_config('kayfabb.staff_writer', '', true);

  control := pg_temp.shape(pg_temp.reply(w, t, pg_temp.q(p[1])));
  got := pg_temp.shape(pg_temp.reply(w, t, pg_temp.q(own)));
  perform pg_temp.expect(got = control, 'quoting the writer''s own post changed the answer: ' || got::text || ' vs ' || control::text);
  got := pg_temp.shape(pg_temp.reply(w, t, pg_temp.q(staffed)));
  perform pg_temp.expect(got = control, 'quoting a staff post changed the answer: ' || got::text);
  five := '';
  for i in 1..5 loop five := five || pg_temp.q(p[i]) || ' '; end loop;
  got := pg_temp.shape(pg_temp.reply(w, t, five || pg_temp.q(p[6])));
  perform pg_temp.expect(got = control, 'a sixth quoted changed the answer: ' || got::text);

  said := (pg_temp.reply(w, t, pg_temp.q(p[1]) || pg_temp.q(own) || pg_temp.q(p[2])) ->> 'id')::uuid;
  perform pg_temp.expect(
    (select string_agg(b.topic || ' ' || (b.payload ->> 'character'), ',' order by b.topic) from broadcasts_due b where b.event = 'alert' and b.payload ->> 'act' = said::text)
    = (select string_agg(x.line, ',' order by x.line) from (select 'account:' || pg_temp.owner_of(k) || ' ' || k as line from unnest(c[1:2]) k) x),
    'the live alerts: ' || (select string_agg(b.topic || ' ' || b.payload::text, ',') from broadcasts_due b where b.payload ->> 'act' = said::text));
  perform pg_temp.expect(not exists (select 1 from broadcasts_due b where b.event = 'alert' and b.payload ->> 'act' = said::text and b.payload::text like '%' || w::text || '%'), 'a live alert names the writer');
end $$;

-- ---- Staff posts: what tells nobody ----
do $$
declare
  t uuid := tests.thread('Qx staff');
  ann uuid := pg_temp.mk('Qx Ann'); bea uuid := pg_temp.mk('Qx Bea');
  pa uuid := tests.post(ann, t, 'Qx Ann says.'); pa2 uuid := tests.post(ann, t, 'Qx Ann says more.'); pb uuid := tests.post(bea, t, 'Qx Bea says.');
  made jsonb; said uuid;
begin
  perform pg_temp.persona('qx-judge', 'Qx Judge');
  -- A spin's target is its origin, which it does not answer.
  made := write_staff_spin('qx-judge', pa, 'Qx spun', 'Moved here.', '{"pool": "2041-03-01"}');
  said := (made -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(said is not null and pg_temp.told(said) = '', 'a staff spin told its origin''s author: ' || pg_temp.told(said));
  -- A doctored target is dropped, and nobody is told of it.
  made := write_staff_act('qx-judge', 'post', t, pa, jsonb_build_object('body', format('[quote=%s]never said[/quote] So.', pa), 'pool', '2041-03-01'));
  said := (made ->> 'id')::uuid;
  perform pg_temp.expect((select a.target_act_id is null from acts a where a.id = said) and pg_temp.told(said) = '', 'a doctored staff target: ' || pg_temp.told(said));
  -- Two posts of one character, the target only answered and the other quoted: one alert, the quote's.
  made := write_staff_act('qx-judge', 'post', t, pa, jsonb_build_object('body', pg_temp.q(pa2) || ' Yes.', 'pool', '2041-03-01'));
  said := (made ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Ann:-' and (select count(*) from alerts where act = said and kind = 'quote') = 1, 'answered on one post and quoted on another: ' || pg_temp.told(said));
  -- Quoted and tagged by a staff post: the quote alert alone.
  made := write_staff_act('qx-judge', 'post', t, pa, jsonb_build_object('body', pg_temp.q(pb) || format(' @[Qx Bea](%s)', bea), 'pool', '2041-03-01'));
  said := (made ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Ann:reply, Qx Bea:-' and pg_temp.told(said, 'mention') = '', 'a staff post quoting and tagging one character: ' || pg_temp.told(said) || ' / ' || pg_temp.told(said, 'mention'));
end $$;

-- ---- A player's doctored quote tells nobody by this kind, even of the post being answered ----
do $$
declare
  t uuid := tests.thread('Qx doctored');
  w uuid := pg_temp.mk('Qx Dw'); o uuid := pg_temp.mk('Qx Do');
  po uuid := tests.post(o, t, 'Qx real words.'); said uuid;
begin
  said := (pg_temp.reply(w, t, format('[quote=%s]never said[/quote] So.', po), po) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = '', 'a doctored quote of the target told: ' || pg_temp.told(said));
  perform pg_temp.expect(pg_temp.told(said, 'framed') <> '' or exists (select 1 from acts a where a.id = said and a.target_act_id is null), 'fixture: the quote was not held doctored');
end $$;

-- ---- A tag left out for a quote alert still takes its place of five ----
do $$
declare
  t uuid := tests.thread('Qx mentions');
  w uuid := pg_temp.mk('Qx Mw');
  c uuid[] := array[pg_temp.mk('Qx Ma'), pg_temp.mk('Qx Mb'), pg_temp.mk('Qx Mc'), pg_temp.mk('Qx Md'), pg_temp.mk('Qx Me'), pg_temp.mk('Qx Mf')];
  p uuid := tests.post(c[1], t, 'Qx quotable.'); said uuid; tags text;
begin
  select string_agg(format('@[x](%s)', k), ' ' order by n) into tags from unnest(c) with ordinality x(k, n);
  said := (pg_temp.reply(w, t, pg_temp.q(p) || ' ' || tags) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Ma:-', 'the quoted: ' || pg_temp.told(said));
  perform pg_temp.expect(pg_temp.told(said, 'mention') = 'Qx Mb:-, Qx Mc:-, Qx Md:-, Qx Me:-', 'the tags: ' || pg_temp.told(said, 'mention'));
end $$;

-- ---- Quoted and tagged in a new thread's opening post, and in a spun one's; and a character framed and tagged ----
do $$
declare
  t uuid := tests.thread('Qx openings');
  w uuid := pg_temp.mk('Qx Hw'); o uuid := pg_temp.mk('Qx Ho');
  po uuid := tests.post(o, t, 'Qx opening words.'); words text; made jsonb; said uuid;
begin
  words := pg_temp.q(po) || format(' @[x](%s)', o);
  perform tests.become(pg_temp.owner_of(w));
  made := start_thread('general', w, 'Qx started', words);
  perform tests.unbecome();
  said := (made -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Ho:-' and pg_temp.told(said, 'mention') = '', 'a new thread quoting and tagging one character: ' || pg_temp.told(said) || ' / ' || pg_temp.told(said, 'mention'));
  perform tests.become(pg_temp.owner_of(w));
  made := spin(po, w, 'Qx spun off', words);
  perform tests.unbecome();
  said := (made -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Ho:-' and pg_temp.told(said, 'mention') = '', 'a spin quoting and tagging one character: ' || pg_temp.told(said) || ' / ' || pg_temp.told(said, 'mention'));
  -- Only a quote's alert stands in for the tag's.
  said := (pg_temp.reply(w, t, format('[quote=%s]never said[/quote] @[x](%s)', po, o)) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said, 'framed') = 'Qx Ho:-' and pg_temp.told(said, 'mention') = 'Qx Ho:-', 'framed by a doctored quote and tagged: ' || pg_temp.told(said, 'framed') || ' / ' || pg_temp.told(said, 'mention'));
  perform tests.become(pg_temp.owner_of(w));
  made := post(t, w, format('[quote=x user=%s]never said[/quote] @[x](%s)', o, o), null, array[o]);
  perform tests.unbecome();
  said := (made ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.told(said, 'framed') = 'Qx Ho:-' and pg_temp.told(said, 'mention') = 'Qx Ho:-', 'framed by name and tagged: ' || pg_temp.told(said, 'framed') || ' / ' || pg_temp.told(said, 'mention'));
end $$;

-- ---- A turn: duplicate answers and two replies of one character are one alert; a Boss's own line; a veiled author ----
do $$
declare
  t uuid := tests.thread('Qx turns');
  cy uuid := pg_temp.mk('Qx Cy'); di uuid := pg_temp.mk('Qx Di');
  today date := (now() at time zone 'utc')::date;
  opener uuid; a1 uuid; a2 uuid; sid bigint; made jsonb; said uuid; req uuid; other uuid; play uuid;
begin
  perform pg_temp.persona('qx-turner', 'Qx Turner');
  opener := (write_staff_act('qx-turner', 'post', t, null, jsonb_build_object('body', 'Qx opens.')) ->> 'id')::uuid;
  a1 := (pg_temp.reply(cy, t, 'Qx Cy one.', opener) ->> 'id')::uuid;
  a2 := (pg_temp.reply(cy, t, 'Qx Cy two.', opener) ->> 'id')::uuid;
  perform tests.become_service();
  perform write_sessions(today, '[{"staff": "qx-turner", "start": 0, "end": 1440}]');
  perform tests.unbecome();
  sid := (select id from staff_sessions where staff = 'qx-turner' and day = today);
  perform tests.become_service();
  made := write_staff_turn('qx-turner', sid, t, a2, array[a1, a2, a1, a2], 'Heard.', 0);
  perform tests.unbecome();
  said := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect((select count(*) from alerts where act = said and kind = 'quote') = 1 and pg_temp.told(said) = 'Qx Cy:reply', 'duplicate answers: ' || pg_temp.told(said));

  -- A quote in a Boss's own line tells the quoted, and the asker hears a reply.
  perform pg_temp.persona('qx-boss', 'Qx Boss');
  req := tests.post(cy, t, 'Qx please?');
  other := tests.post(di, t, 'Qx Di said.');
  said := boss_request_reply('qx-boss', t, req, 'requestRefused', pg_temp.q(other) || ' No.');
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Cy:reply, Qx Di:-', 'a quote in a Boss''s own line: ' || pg_temp.told(said));

  -- The author of a veiled post is told, as before.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('qxveil', 'Qx Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  req := tests.post(cy, t, 'Qx who asks?');
  play := tests.act(di, 'card', t, '{"card": "qxveil", "reach": "post"}', req);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (play, req, 'author', cy, pg_temp.owner_of(di), now() + interval '1 day', 'post');
  said := (pg_temp.reply(di, t, pg_temp.q(req), req) ->> 'id')::uuid;
  perform pg_temp.expect((select string_agg(a.account::text, ',') from alerts a where a.act = said and a.kind = 'quote') = pg_temp.owner_of(cy)::text, 'the veiled author: ' || pg_temp.told(said));
end $$;

-- ---- The five places are counted from what anyone can see: whose post an author veil hides never shows in who else is told ----
do $$
declare
  t uuid := tests.thread('Qx veiled places');
  w uuid := pg_temp.mk('Qx Vw');
  c uuid[] := array[pg_temp.mk('Qx Va'), pg_temp.mk('Qx Vb'), pg_temp.mk('Qx Vc'), pg_temp.mk('Qx Vd'), pg_temp.mk('Qx Ve'), pg_temp.mk('Qx Vz')];
  p uuid[] := '{}'; hidden uuid; play uuid; who int; i int; body text; said uuid;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('qxhood', 'Qx Hood', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  for i in 1..6 loop p := p || tests.post(c[i], t, 'Qx place ' || i || '.'); end loop;
  -- The veiled post, then five others: once the veiled one is by the first of them, once by somebody else (the fifth place is then taken by the veil either way).
  foreach who in array array[1, 5] loop
    hidden := tests.post(c[who], t, 'Qx whose is this, ' || who || '?');
    play := tests.act(w, 'card', t, '{"card": "qxhood", "reach": "post"}', hidden);
    insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (play, hidden, 'author', c[who], pg_temp.owner_of(w), now() + interval '1 day', 'post');
    body := pg_temp.q(hidden);
    foreach i in array array[1, 2, 3, 4, 6] loop body := body || pg_temp.q(p[i]); end loop;
    said := (pg_temp.reply(w, t, body || ' Well?') ->> 'id')::uuid;
    -- The hidden author is told in the veil's own place, once, and the last quoted never is.
    perform pg_temp.expect(pg_temp.told(said) = case who when 1 then 'Qx Va:-, Qx Vb:-, Qx Vc:-, Qx Vd:-' else 'Qx Va:-, Qx Vb:-, Qx Vc:-, Qx Vd:-, Qx Ve:-' end,
      'who is told says who wrote the veiled post (' || who || '): ' || pg_temp.told(said));
  end loop;
end $$;

-- Every Act acts_public serves without its real character, as the target of a player's post: the veiled post, its author's poll on it and card on it (author_veil_covers), and a ballot in a secret poll, on that post or on any other. Whose it
-- is never shows in who else is told: once it is the first character's, once the fifth's, and everybody but those two hears the same.
do $$
declare
  t uuid := tests.thread('Qx hidden hands');
  w uuid := pg_temp.mk('Qx Handw');
  c uuid[] := array[pg_temp.mk('Qx Handa'), pg_temp.mk('Qx Handb'), pg_temp.mk('Qx Handc'), pg_temp.mk('Qx Handd'), pg_temp.mk('Qx Hande'), pg_temp.mk('Qx Handz')];
  p uuid[] := '{}'; mine uuid; polled uuid; hidden uuid; play uuid; who int; i int; said uuid; body text := ''; others text; seen jsonb := '{}'; what text; hands jsonb;
  asked jsonb := jsonb_build_object('question', 'Qx which?', 'options', '["Qx one", "Qx two"]'::jsonb, 'pick', 1, 'secret', true, 'closes_at', now() + interval '2 days');
begin
  for i in 1..6 loop p := p || tests.post(c[i], t, 'Qx hand ' || i || '.'); end loop;
  foreach i in array array[1, 2, 3, 4, 6] loop body := body || pg_temp.q(p[i]); end loop;
  mine := tests.act(w, 'poll', t, asked, tests.post(w, t, 'Qx my own poll.'));
  foreach who in array array[1, 5] loop
    hidden := tests.post(c[who], t, 'Qx whose hand, ' || who || '?');
    play := tests.act(w, 'card', t, '{"card": "qxhood", "reach": "post"}', hidden);
    insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (play, hidden, 'author', c[who], pg_temp.owner_of(w), now() + interval '1 day', 'post');
    polled := tests.act(c[who], 'poll', t, asked, hidden);
    hands := jsonb_build_object('the veiled post', hidden, 'its poll', polled, 'its author''s card on it', tests.act(c[who], 'card', t, '{"card": "qxhood", "reach": "post"}', hidden),
                                'its author''s secret ballot there', tests.act(c[who], 'ballot', t, '{"picks": [0]}', polled), 'a secret ballot', tests.act(c[who], 'ballot', t, '{"picks": [0]}', mine));
    for what in select k from jsonb_object_keys(hands) k loop
      perform pg_temp.expect((select x."character" is distinct from c[who] from acts_public x where x.id = (hands ->> what)::uuid), what || ': the case is wrong, its character is shown');
      said := (pg_temp.reply(w, t, body || ' Well?', (hands ->> what)::uuid) ->> 'id')::uuid;
      perform pg_temp.expect((select count(*) from alerts a where a.act = said and a.kind = 'quote' and a."character" = c[who]) = 1, what || ': its own character was not told once (' || who || ')');
      others := (select string_agg(k.name, ', ' order by k.name) from alerts a join characters k on k.id = a."character" where a.act = said and a."character" not in (c[1], c[5]));
      if who = 1 then seen := seen || jsonb_build_object(what, others);
      else perform pg_temp.expect(seen ->> what = others, what || ': who else is told says whose it is: ' || (seen ->> what) || ' / ' || others); end if;
      perform pg_temp.expect(others = 'Qx Handb, Qx Handc, Qx Handd', what || ': not the first five places: ' || others);
    end loop;
  end loop;
end $$;

-- The same pair for a staff post whose target, or another reply it answers, is veiled, and for a tag beside a quote of the veiled post.
do $$
declare
  t uuid := tests.thread('Qx veiled answers');
  w uuid := pg_temp.mk('Qx Uw');
  c uuid[] := array[pg_temp.mk('Qx Ua'), pg_temp.mk('Qx Ub'), pg_temp.mk('Qx Uc'), pg_temp.mk('Qx Ud'), pg_temp.mk('Qx Ue'), pg_temp.mk('Qx Uz')];
  p uuid[] := '{}'; hidden uuid; play uuid; who int; i int; said uuid; others text; tags text; seen jsonb := '{}'; what text;
begin
  perform pg_temp.persona('qx-veil', 'Qx Veiler');
  for i in 1..6 loop p := p || tests.post(c[i], t, 'Qx answer ' || i || '.'); end loop;
  select string_agg(format('@[x](%s)', k), ' ' order by n) into tags from unnest(c[1:5]) with ordinality x(k, n);
  foreach who in array array[1, 5] loop
    hidden := tests.post(c[who], t, 'Qx whose answer, ' || who || '?');
    play := tests.act(w, 'card', t, '{"card": "qxhood", "reach": "post"}', hidden);
    insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (play, hidden, 'author', c[who], pg_temp.owner_of(w), now() + interval '1 day', 'post');
    foreach what in array array['target', 'answered', 'tagged'] loop
      if what = 'tagged' then
        said := (pg_temp.reply(w, t, pg_temp.q(hidden) || ' ' || tags) ->> 'id')::uuid;
      else
        said := (write_staff_act('qx-veil', 'post', t, case what when 'target' then hidden else p[1] end, jsonb_build_object('body', 'Qx heard.')) ->> 'id')::uuid;
        perform quote_alerts(said, null, case what when 'target' then array[p[1], p[2], p[3], p[4], p[6]] else array[p[2], hidden, p[3], p[4], p[6]] end);
      end if;
      -- The author of the veiled post hears of it by a quote alert of their own, and by nothing else.
      perform pg_temp.expect((select string_agg(a.kind || ':' || coalesce(a.sub, '-'), ',') from alerts a where a.act = said and a."character" = c[who]) = case what when 'tagged' then 'quote:-' else 'quote:reply' end,
        what || ': the author of the veiled post was not told once (' || who || ')');
      -- Everybody but the two who may have written it is told the same in both worlds.
      others := (select string_agg(k.name || ':' || a.kind || ':' || coalesce(a.sub, '-'), ', ' order by k.name) from alerts a join characters k on k.id = a."character" where a.act = said and a."character" not in (c[1], c[5]));
      if who = 1 then seen := seen || jsonb_build_object(what, others);
      else perform pg_temp.expect(seen ->> what = others, what || ': who else is told says who wrote the veiled post: ' || (seen ->> what) || ' / ' || others); end if;
      perform pg_temp.expect(others is not null and others not like '%Qx Uz%', what || ': the sixth was told: ' || others);
    end loop;
  end loop;
end $$;

-- ---- No API role runs the helpers, and staff_quote_alert, kept for a line being paid as 0691 lands, is quote_alerts ----
do $$
declare r text; f text;
begin
  foreach f in array array['quote_alerts(uuid,uuid,uuid[])', 'staff_post_alerts(uuid,uuid[])', 'staff_quote_alert(uuid)'] loop
    perform pg_temp.expect(to_regprocedure(f) is not null, 'there is no ' || f);
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' can run ' || f);
    end loop;
    perform pg_temp.expect(not (select prosecdef from pg_proc where oid = f::regprocedure), f || ' is security definer');
  end loop;
  perform pg_temp.expect(to_regprocedure('staff_post_alerts(uuid)') is null, 'the one-argument staff_post_alerts is still there');
end $$;
do $$
declare
  t uuid := tests.thread('Qx old body');
  a uuid := pg_temp.mk('Qx Oa'); b uuid := pg_temp.mk('Qx Ob');
  pa uuid := tests.post(a, t, 'Qx old a.'); pb uuid := tests.post(b, t, 'Qx old b.'); said uuid;
begin
  perform pg_temp.persona('qx-old', 'Qx Old');
  said := (write_staff_act('qx-old', 'post', t, pa, jsonb_build_object('body', pg_temp.q(pb) || ' Late.')) ->> 'id')::uuid;
  perform staff_quote_alert(said);
  perform pg_temp.expect(pg_temp.told(said) = 'Qx Oa:reply, Qx Ob:-', 'a line paid by the old body told: ' || pg_temp.told(said));
end $$;

-- ---- The failure policy: an alert that cannot be written loses no post and no paid turn, and the tag is still told ----
create or replace function write_alert(of_character uuid, kind text, sub text, about uuid, acting uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  owner_of uuid;
begin
  if kind = 'quote' then raise exception 'no quote alert can be written' using errcode = 'XX000'; end if;
  if of_character is null then return; end if;
  select c.owner into owner_of from characters c where c.id = of_character;
  perform write_alert_to(owner_of, of_character, kind, sub, about, acting);
end $$;

do $$
declare
  t uuid := tests.thread('Qx failing');
  w uuid := pg_temp.mk('Qx Fw'); o uuid := pg_temp.mk('Qx Fo');
  today date := (now() at time zone 'utc')::date;
  po uuid := tests.post(o, t, 'Qx failing words.'); words text; said uuid; made jsonb; opener uuid; a1 uuid; sid bigint;
begin
  words := pg_temp.q(po) || format(' @[x](%s)', o);
  said := (pg_temp.reply(w, t, words, po) ->> 'id')::uuid;
  perform pg_temp.expect(exists (select 1 from acts where id = said) and pg_temp.told(said) = '' and pg_temp.told(said, 'mention') = 'Qx Fo:-', 'post under a failing alert: ' || pg_temp.told(said, 'mention'));
  perform tests.become(pg_temp.owner_of(w));
  made := start_thread('general', w, 'Qx failing start', words);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.told((made -> 'act' ->> 'id')::uuid, 'mention') = 'Qx Fo:-', 'start_thread under a failing alert');
  perform tests.become(pg_temp.owner_of(w));
  made := spin(po, w, 'Qx failing spin', words);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.told((made -> 'act' ->> 'id')::uuid, 'mention') = 'Qx Fo:-', 'spin under a failing alert');

  perform pg_temp.persona('qx-fail', 'Qx Fail');
  opener := (write_staff_act('qx-fail', 'post', t, null, jsonb_build_object('body', 'Qx opens.')) ->> 'id')::uuid;
  a1 := (pg_temp.reply(o, t, 'Qx answer me.', opener) ->> 'id')::uuid;
  perform tests.become_service();
  perform write_sessions(today, '[{"staff": "qx-fail", "start": 0, "end": 1440}]');
  perform tests.unbecome();
  sid := (select id from staff_sessions where staff = 'qx-fail' and day = today);
  perform tests.become_service();
  made := write_staff_turn('qx-fail', sid, t, a1, array[a1], 'Heard.', 0);
  perform tests.unbecome();
  said := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect(exists (select 1 from acts where id = said) and exists (select 1 from pool_turns where post_act = said)
    and exists (select 1 from pool_answered p join pool_turns x on x.id = p.turn where p.reply = a1 and x.post_act = said), 'a paid turn was lost to a failing alert');
end $$;
