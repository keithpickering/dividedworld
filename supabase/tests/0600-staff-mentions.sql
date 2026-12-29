-- Staff and mentions, release 1 (supabase/migrations/0600_staff_mentions.sql; docs/plans/2026-12-05-staff-mentions-plan.md, Tasks 1 and 2; design sections 1, 2, 4 and 5).
--
-- A persona writes `@Name` in its own words and resolve_tags writes the mention around it, keeping every word; the chatter run's writers resolve and alert, and no other staff words do; a pool reply that keeps its quote alerts the
-- quoted post's author; a post that mentions a persona by id is no longer its `named`, and a staff character's is the pool's `mentioned` signal (0800). No API role can run the new helpers.
-- kayfabb-sql: alone

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.id_of(k text) returns uuid language sql as $$ select id from characters where staff = k $$;
create function pg_temp.who(name text) returns uuid language sql as $$ select id from characters c where c.name = who.name $$;
-- The persona's words through the resolver.
create function pg_temp.tagged(body text) returns text language sql as $$ select resolve_tags(body, pg_temp.id_of('sm-bot')) $$;
-- The same words with the mention syntax taken off: what the persona typed.
create function pg_temp.stripped(body text) returns text language sql as $$
  select regexp_replace(body, '@\[([^]]*)\]\([0-9a-f-]{36}\)', '@\1', 'g')
$$;
create function pg_temp.alerts_of(act_id uuid, of_kind text) returns text language sql as $$
  select coalesce(string_agg((select u.email from auth.users u where u.id = a.account) || ':' || (select c.name from characters c where c.id = a.character), ' ' order by 1), '')
  from alerts a where a.act = act_id and a.kind = of_kind
$$;
-- A pool post as the chatter run writes one: the answer's id and body.
create function pg_temp.pool(in_thread uuid, body text, target uuid default null) returns jsonb language sql as $$
  select write_staff_act('sm-bot', 'post', in_thread, target, jsonb_build_object('body', body, 'pool', '2041-03-01'))
$$;
create function pg_temp.body_of(act jsonb) returns text language sql as $$ select payload ->> 'body' from acts where id = (act ->> 'id')::uuid $$;
create function pg_temp.say(staff_key text, in_thread uuid, body text, at timestamptz, target uuid default null) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload, target_act_id, created_at)
  values (pg_temp.id_of(staff_key), 'post', in_thread, jsonb_build_object('body', body), target, at) returning id into written;
  perform set_config('kayfabb.staff_writer', '', true);
  return written;
end $$;
create function pg_temp.signals(since timestamptz, until timestamptz) returns jsonb language plpgsql as $$
declare d jsonb;
begin
  perform tests.become_service();
  d := pool_signals(since, until);
  perform tests.unbecome();
  return d;
end $$;
create function pg_temp.pairs(d jsonb, kind text) returns text language sql as $$
  select coalesce(string_agg(e ->> 'staff' || '=' || (e ->> 'act'), ' ' order by e ->> 'staff', e ->> 'act'), '') from jsonb_array_elements(d -> kind) e
$$;
create function pg_temp.pairs_of(wanted text[]) returns text language sql as $$
  select coalesce(string_agg(wanted[i] || '=' || wanted[i + 1], ' ' order by wanted[i], wanted[i + 1]), '') from generate_series(1, coalesce(array_length(wanted, 1), 0), 2) i
$$;

-- ----------------------------------------------------------------------------------------------- the cast ----
do $$
declare
  a uuid := tests.account('sm-ann'); b uuid := tests.account('sm-bob'); c uuid := tests.account('sm-cat');
begin
  perform tests.account('sm-dee');
  perform tests.character(a, 'Pipewrench'); perform tests.character(b, 'Pipewrench II'); perform tests.character(c, 'Sm Cat');
  perform tests.character(c, 'Sm Longer'); perform tests.character(a, 'Sm Retired'); perform tests.character(b, 'Sm Pound');
  perform tests.character(c, 'Sm Old Name');
  perform tests.waiting(a, 'Sm Longer Waiting'); perform tests.waiting(b, 'Sm Nobody Yet');
  update characters set retired_at = now() where name = 'Sm Retired';
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Sm Bot', 'sm-bot', 'persona', now()), ('Sm Warden', 'sm-warden', 'persona', now()), ('Sm Dev', 'sm-dev', 'developer', now()),
    ('Sm Anon', 'sm-anon', 'anonymous', now()), ('Sm Agency', 'sm-agency', 'agency', now());
  insert into settings (key, value) values ('digestThreads', '3'), ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
  on conflict (key) do update set value = excluded.value;
end $$;

-- ------------------------------------------------------------------------------------------- the surface ----
do $$
declare
  f text; r text;
begin
  foreach f in array array['mention_ids(text)', 'resolve_tags(text,uuid)', 'staff_post_alerts(uuid,uuid[])', 'pool_mentioned(timestamptz,timestamptz)'] loop
    perform pg_temp.expect(to_regprocedure(f) is not null, 'there is no ' || f);
    foreach r in array array['public', 'anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' can run ' || f);
    end loop;
  end loop;
  perform pg_temp.expect(has_function_privilege('kayfabb_digest', 'mention_ids(text)', 'execute'), 'the digest role cannot read mentions');
  perform pg_temp.expect(not (select prosecdef from pg_proc where oid = 'resolve_tags(text,uuid)'::regprocedure) and not (select prosecdef from pg_proc where oid = 'staff_post_alerts(uuid,uuid[])'::regprocedure), 'a helper is security definer');
  perform pg_temp.expect((select prosecdef and proowner = 'kayfabb_digest'::regrole from pg_proc where oid = 'pool_mentioned(timestamptz,timestamptz)'::regprocedure), 'pool_mentioned is not the digest role''s definer function');
  foreach f in array array['write_staff_act(text,text,uuid,uuid,jsonb)', 'write_staff_turn(text,bigint,uuid,uuid,uuid[],text,integer,jsonb)', 'write_staff_spin(text,uuid,text,text,jsonb,text)', 'write_staff_thread(text,text,text,text,jsonb)'] loop
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role lost ' || f);
    perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), 'a client role can run ' || f);
  end loop;
  -- The ids: distinct, in order of first appearance, by the grammar write_mentions reads.
  perform pg_temp.expect(
    (select string_agg(m.id::text, ',' order by m.n) from mention_ids('@[b](22222222-2222-2222-2222-222222222222) @[a](11111111-1111-1111-1111-111111111111) @[b](22222222-2222-2222-2222-222222222222) e@[c](33333333-3333-3333-3333-333333333333)') m)
    = '22222222-2222-2222-2222-222222222222,11111111-1111-1111-1111-111111111111', 'mention_ids does not give the distinct ids in order of first appearance');
  perform pg_temp.expect((select count(*) = 0 from mention_ids(null)), 'mention_ids of null gives rows');
end $$;

-- --------------------------------------------------------------------------------------------- the resolver ----
do $$
declare
  pw uuid := pg_temp.who('Pipewrench'); two uuid := pg_temp.who('Pipewrench II'); cat uuid := pg_temp.who('Sm Cat');
  said text; t text; quoted uuid := gen_random_uuid();
begin
  perform pg_temp.expect(pg_temp.tagged('@Pipewrench II is up to something') = format('@[Pipewrench II](%s) is up to something', two), 'the longer name: ' || pg_temp.tagged('@Pipewrench II is up to something'));
  perform pg_temp.expect(pg_temp.tagged('Ask @Pipewrench.') = format('Ask @[Pipewrench](%s).', pw), 'the shorter name before a period: ' || pg_temp.tagged('Ask @Pipewrench.'));
  perform pg_temp.expect(pg_temp.tagged('@Pipewrench''s tools') = format('@[Pipewrench](%s)''s tools', pw), 'a possessive: ' || pg_temp.tagged('@Pipewrench''s tools'));
  perform pg_temp.expect(pg_temp.tagged('@pipewrench ii, hi') = format('@[pipewrench ii](%s), hi', two), 'case is folded: ' || pg_temp.tagged('@pipewrench ii, hi'));
  perform pg_temp.expect(pg_temp.tagged(U&'@P\0456pewrench ok') = format(U&'@[P\0456pewrench](%s) ok', pw), 'a lookalike is folded: ' || pg_temp.tagged(U&'@P\0456pewrench ok'));
  perform pg_temp.expect(pg_temp.tagged(E'hi @Pipewrench\nII') = format(E'hi @[Pipewrench](%s)\nII', pw), 'a name stops at a line break');
  perform pg_temp.expect(pg_temp.tagged('@Nobody knows') = '@Nobody knows', 'an unknown name changed');
  perform pg_temp.expect(pg_temp.tagged('@ Pipewrench') = '@ Pipewrench', 'a space after the @ is not a tag');
  perform pg_temp.expect(pg_temp.tagged('a lone @') = 'a lone @' and pg_temp.tagged('plain words') = 'plain words' and pg_temp.tagged(null) is null and pg_temp.tagged('') = '', 'nothing to resolve changes');
  perform pg_temp.expect(pg_temp.tagged('@Pipewrenches') = '@Pipewrenches', 'a name inside a longer word resolved');
  perform pg_temp.expect(pg_temp.tagged('e@Pipewrench and 9@Pipewrench') = 'e@Pipewrench and 9@Pipewrench', 'an address-like @ resolved');
  perform pg_temp.expect(pg_temp.tagged('@Sm Bot says @Sm Bot') = '@Sm Bot says @Sm Bot', 'the author tagged itself');
  -- The longest name at the @ is the author's own: nothing shorter is read for it.
  insert into characters (name, owner, debuted_at) values ('Sm', (select owner from characters where id = cat), now());
  perform pg_temp.expect(pg_temp.tagged('@Sm Bot') = '@Sm Bot', 'the author''s name gave way to a shorter one: ' || pg_temp.tagged('@Sm Bot'));
  update characters set name = 'Zq Spare' where name = 'Sm';
  -- An undebuted name is as if it did not exist: the shorter debuted one beside it resolves, and alone it stays text.
  perform pg_temp.expect(pg_temp.tagged('@Sm Longer Waiting') = format('@[Sm Longer](%s) Waiting', pg_temp.who('Sm Longer')), 'an undebuted longer name stopped the shorter one: ' || pg_temp.tagged('@Sm Longer Waiting'));
  perform pg_temp.expect(pg_temp.tagged('@Sm Nobody Yet') = '@Sm Nobody Yet', 'an undebuted name resolved');
  perform pg_temp.expect(pg_temp.tagged('@Sm Retired') = format('@[Sm Retired](%s)', pg_temp.who('Sm Retired')), 'a retired character was not resolved');
  -- A written mention is left alone, and a tag inside its typed name is not made into one.
  t := format('@[Pipewrench](%s) and @[hey @Sm Cat](%s)', pw, pw);
  perform pg_temp.expect(pg_temp.tagged(t) = t, 'a written mention changed: ' || pg_temp.tagged(t));
  -- A `]` in the typed words is dropped from the name.
  perform pg_temp.expect(pg_temp.tagged('@Pipewrench] x') like '@[Pipewrench](' || pw || ')] x', 'a ] after a name: ' || pg_temp.tagged('@Pipewrench] x'));
  -- A name that itself holds a `]` or an `@`: the `]` is dropped from what is written (the grammar's name holds none), and an `@` inside a resolved name is not a tag of its own.
  perform tests.character((select c.owner from characters c where c.name = 'Sm Cat'), 'Sm [Odd] One'); perform tests.character((select c.owner from characters c where c.name = 'Sm Cat'), 'Sm At @Pipewrench');
  perform pg_temp.expect(pg_temp.tagged('Ask @Sm [Odd] One.') = format('Ask @[Sm [Odd One](%s).', pg_temp.who('Sm [Odd] One')), 'a name holding a ]: ' || pg_temp.tagged('Ask @Sm [Odd] One.'));
  perform pg_temp.expect(pg_temp.tagged('@Sm At @Pipewrench hi') = format('@[Sm At @Pipewrench](%s) hi', pg_temp.who('Sm At @Pipewrench')), 'a name holding an @: ' || pg_temp.tagged('@Sm At @Pipewrench hi'));
  -- Where the parser would not read a mention, the words stay as written.
  foreach t in array array['[code]@Sm Cat[/code]', '[noparse]@Sm Cat[/noparse]', '[url=https://example.com/a]@Sm Cat[/url]', '[ispoiler]@Sm Cat[/ispoiler]',
      '[img]https://example.com/@Sm Cat.png[/img]', '[url=https://example.com/@Sm%20Cat]there[/url]', '[url=mailto:@Pipewrench]there[/url]', 'see https://example.com/~x/@Pipewrench', 'http://a.example/x:@Pipewrench',
      format('[quote=%s]ask @Sm Cat first[/quote]', quoted), format('[/quote][quote=%s]ask @Sm Cat first[/quote]', quoted), '[quote=Bob]@Sm Cat[/quote]', '[QUOTE=Bob]@Sm Cat[/QUOTE]', '[/quote][quote=Bob]@Sm Cat[/quote]', format('[quote=%s][quote=%s]x[/quote] @Sm Cat[/quote]', quoted, quoted)] loop
    perform pg_temp.expect(pg_temp.tagged(t) = t, 'resolved where it should not: ' || pg_temp.tagged(t));
  end loop;
  -- Beside each, the same words outside resolve.
  said := pg_temp.tagged(format('[quote=%s]x[/quote] @Sm Cat [b]@Sm Cat[/b] [spoiler]@Sm Cat[/spoiler]', quoted));
  perform pg_temp.expect(said = format('[quote=%s]x[/quote] @[Sm Cat](%2$s) [b]@[Sm Cat](%2$s)[/b] [spoiler]@[Sm Cat](%2$s)[/spoiler]', quoted, cat), 'after a quote and inside bold and a spoiler: ' || said);
  -- At most three, left to right; the words are the persona's.
  t := '@Pipewrench, @Sm Cat, @Nobody, @Pipewrench II and @Sm Longer.';
  said := pg_temp.tagged(t);
  perform pg_temp.expect(said = format('@[Pipewrench](%s), @[Sm Cat](%s), @Nobody, @[Pipewrench II](%s) and @Sm Longer.', pw, cat, two), 'three of four: ' || said);
  perform pg_temp.expect(pg_temp.stripped(said) = t, 'words changed: ' || said);
  perform pg_temp.expect(pg_temp.stripped(pg_temp.tagged('é@Pipewrench II@Sm Cat!')) = 'é@Pipewrench II@Sm Cat!', 'words changed where tags touch');
  -- Twenty @ that could be tags are looked at, and no more.
  t := repeat('@zz ', 19) || '@Sm Cat';
  perform pg_temp.expect(pg_temp.tagged(t) like '%@[Sm Cat](%', 'the twentieth @ was not looked at');
  t := repeat('@zz ', 20) || '@Sm Cat';
  perform pg_temp.expect(pg_temp.tagged(t) = t, 'a twenty-first @ was looked at');
  -- An `@` that cannot be a tag (an address, a mention already written) is not one of the twenty.
  t := repeat('a@b ', 20);
  perform pg_temp.expect(pg_temp.tagged(t || '@Sm Cat') = t || format('@[Sm Cat](%s)', cat), 'twenty addresses used up the look');
  t := repeat(format('@[Pipewrench](%s) ', pw), 20);
  perform pg_temp.expect(pg_temp.tagged(t || '@Sm Cat') = t || format('@[Sm Cat](%s)', cat), 'twenty written mentions used up the look');
  -- A renamed character resolves by its name now.
  update characters set name = 'Sm New Name' where name = 'Sm Old Name';
  perform pg_temp.expect(pg_temp.tagged('@Sm New Name') = format('@[Sm New Name](%s)', pg_temp.who('Sm New Name')), 'the new name did not resolve');
  perform pg_temp.expect(pg_temp.tagged('@Sm Old Name') = '@Sm Old Name', 'the old name resolved');
end $$;

-- The prefixes are folded together in one call: each key is the one the name folds to alone, whatever stands beside it (a loose accent first or last, a Hangul syllable, a full-width letter, a ligature).
do $$
declare
  odd text[] := array['a' || chr(769), chr(769) || 'b' || chr(803), chr(44033), chr(65313) || chr(65314), chr(64257) || 'x', chr(803) || chr(769), 'Zork II', '.', chr(776)];
begin
  perform pg_temp.expect(string_to_array(name_skeleton(array_to_string(odd, E'\n')), E'\n') = (select array_agg(name_skeleton(o) order by n) from unnest(odd) with ordinality x(o, n)),
    'names folded together differ from names folded alone: ' || name_skeleton(array_to_string(odd, E'\n')));
end $$;

-- A body of nothing but `@`, and one made to fold as much as it may, stay within the bound.
do $$
declare
  bodies text[] := array[
    repeat('@', 10000),
    repeat('@[', 5000),
    repeat('@ ', 5000),
    repeat('@q', 5000),
    -- twenty different windows of forty, every character an edge: 800 prefixes to fold, none ASCII
    (select string_agg('@' || (select string_agg(chr(8592 + g * 40 + k), '' order by k) from generate_series(0, 39) k), ' ' order by g) from generate_series(0, 19) g) || repeat('@', 9000),
    -- twenty tags that resolve but sit where the parser reads none: twenty walks of a long body
    '[code]' || repeat('@Sm Cat ', 25) || repeat('[b]words[/b] ', 1400) || '[/code]'];
  body text; t0 timestamptz; bound interval; i integer := 0;
begin
  foreach body in array bodies loop
    i := i + 1;
    bound := tests.test_budget(interval '5 seconds', interval '19.6 milliseconds');
    t0 := clock_timestamp();
    perform pg_temp.tagged(body);
    raise notice 'resolve_tags, body % of % characters: %', i, length(body), clock_timestamp() - t0;
    perform pg_temp.expect(clock_timestamp() - t0 < bound, format('body %s took %s', i, clock_timestamp() - t0));
  end loop;
end $$;

-- --------------------------------------------------------------------------------------------- the writers ----
do $$
declare
  th uuid := tests.thread('Sm pool');
  pw uuid := pg_temp.who('Pipewrench'); two uuid := pg_temp.who('Pipewrench II'); cat uuid := pg_temp.who('Sm Cat');
  w jsonb; theirs uuid; staff_post uuid; other uuid; q jsonb; made jsonb;
begin
  -- A pool post resolves, and the owner gets one mention alert.
  w := pg_temp.pool(th, '@Pipewrench II is up to something');
  perform pg_temp.expect(pg_temp.body_of(w) = format('@[Pipewrench II](%s) is up to something', two), 'the pool post was not resolved: ' || pg_temp.body_of(w));
  perform pg_temp.expect(w -> 'current_payload' ->> 'body' = pg_temp.body_of(w), 'the answer does not hold the written words');
  perform pg_temp.expect(pg_temp.alerts_of((w ->> 'id')::uuid, 'mention') = 'sm-bob@test.invalid:Pipewrench II', 'the mention alert: ' || pg_temp.alerts_of((w ->> 'id')::uuid, 'mention'));
  -- The same character three times is one alert.
  w := pg_temp.pool(th, '@Sm Cat @Sm Cat @Sm Cat');
  perform pg_temp.expect(pg_temp.alerts_of((w ->> 'id')::uuid, 'mention') = 'sm-cat@test.invalid:Sm Cat', 'three tags of one: ' || pg_temp.alerts_of((w ->> 'id')::uuid, 'mention'));
  -- Nobody, no alert; a mention already written still alerts; an undebuted and a staff character are told nothing.
  w := pg_temp.pool(th, '@Nobody, @Sm Nobody Yet and @Sm Warden');
  perform pg_temp.expect(pg_temp.body_of(w) = format('@Nobody, @Sm Nobody Yet and @[Sm Warden](%s)', pg_temp.id_of('sm-warden')), 'the words: ' || pg_temp.body_of(w));
  perform pg_temp.expect(not exists (select 1 from alerts where act = (w ->> 'id')::uuid), 'a staff or unknown name alerted');
  w := pg_temp.pool(th, format('@[X](%s)', pw));
  perform pg_temp.expect(pg_temp.alerts_of((w ->> 'id')::uuid, 'mention') = 'sm-ann@test.invalid:Pipewrench', 'a written mention did not alert');
  -- The agency is a debuted character: it resolves and, having no player, is told nothing.
  w := pg_temp.pool(th, '@Sm Agency, file this.');
  perform pg_temp.expect(pg_temp.body_of(w) like '@[Sm Agency](%' and not exists (select 1 from alerts where act = (w ->> 'id')::uuid), 'the agency: ' || pg_temp.body_of(w));

  -- A pool reply quoting a player's post writes a quote alert to its author; and a mention in it, its own.
  theirs := tests.post(pw, th, 'Their words.');
  w := pg_temp.pool(th, format('[quote=%s]Their words.[/quote] @Sm Cat, see?', theirs), theirs);
  perform pg_temp.expect((select target_act_id from acts where id = (w ->> 'id')::uuid) = theirs, 'the quote lost its target');
  perform pg_temp.expect(pg_temp.alerts_of((w ->> 'id')::uuid, 'quote') = 'sm-ann@test.invalid:Pipewrench', 'the quote alert: ' || pg_temp.alerts_of((w ->> 'id')::uuid, 'quote'));
  perform pg_temp.expect(pg_temp.alerts_of((w ->> 'id')::uuid, 'mention') = 'sm-cat@test.invalid:Sm Cat', 'the mention beside the quote');
  -- A tag inside the quoted words stays text: the quote is not doctored and keeps its target.
  theirs := tests.post(pw, th, 'Ask @Sm Cat first.');
  w := pg_temp.pool(th, format('[quote=%s]Ask @Sm Cat first.[/quote] No.', theirs), theirs);
  perform pg_temp.expect(pg_temp.body_of(w) = format('[quote=%s]Ask @Sm Cat first.[/quote] No.', theirs), 'the quoted words changed: ' || pg_temp.body_of(w));
  perform pg_temp.expect((select target_act_id = theirs and not (payload ? 'forged') from acts where id = (w ->> 'id')::uuid), 'the quote read as forged');
  -- One quoting a staff post writes none.
  staff_post := (pg_temp.pool(th, 'Order.') ->> 'id')::uuid;
  w := write_staff_act('sm-warden', 'post', th, staff_post, jsonb_build_object('body', 'Agreed.', 'pool', '2041-03-01'));
  perform pg_temp.expect(not exists (select 1 from alerts where act = (w ->> 'id')::uuid), 'a quote of a staff post alerted');
  -- A doctored quote is written with no target and tells no one of a quote.
  theirs := tests.post(pw, th, 'What was said.');
  w := pg_temp.pool(th, format('[quote=%s]What was never said.[/quote]', theirs), theirs);
  perform pg_temp.expect((select target_act_id is null from acts where id = (w ->> 'id')::uuid) and pg_temp.alerts_of((w ->> 'id')::uuid, 'quote') = '', 'a doctored quote alerted its author');
  -- A reply to a stopped post that quotes nothing keeps its target (0698), so its author is told of the reply.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick) values ('smnq', 'Sm No Quote', 'salty', 'uncommon', 'use', '{post}', interval '7 days', '{"kind": "noQuote"}');
  theirs := tests.post(pw, th, 'Stopped.');
  perform tests.act(cat, 'card', th, jsonb_build_object('card', 'smnq', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '2 days'), theirs);
  w := pg_temp.pool(th, 'A plain reply.', theirs);
  perform pg_temp.expect((select target_act_id = theirs from acts where id = (w ->> 'id')::uuid) and (select string_agg(x.sub, ',') from alerts x where x.act = (w ->> 'id')::uuid and x.kind = 'quote') = 'reply', 'a reply to a stopped post that quotes nothing: lost its target, or told otherwise');
  -- A post under an author veil: its own author is told, as for a player's quote, and only they see the alert.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('smveil', 'Sm Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  theirs := tests.post(pw, th, 'Veiled words.');
  other := tests.act(cat, 'card', th, '{"card": "smveil", "reach": "post"}', theirs);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind)
  values (other, theirs, 'author', pw, (select owner from characters where id = cat), now() + interval '1 day', 'post');
  w := pg_temp.pool(th, format('[quote=%s]Veiled words.[/quote]', theirs), theirs);
  perform pg_temp.expect(pg_temp.alerts_of((w ->> 'id')::uuid, 'quote') = 'sm-ann@test.invalid:Pipewrench', 'the veiled post''s author: ' || pg_temp.alerts_of((w ->> 'id')::uuid, 'quote'));
  perform pg_temp.expect(w::text not like '%' || (select owner from characters where id = pw)::text || '%' and w ->> 'character' = pg_temp.id_of('sm-bot')::text, 'the answer names an owner');

  -- A staff post with no pool marker resolves nothing and alerts nobody, whatever it quotes (minutes, rulings, outcome posts).
  theirs := tests.post(pw, th, 'Left alone.');
  w := write_staff_act('sm-bot', 'post', th, theirs, jsonb_build_object('body', format('@Sm Cat @[Sm Cat](%s)', cat)));
  perform pg_temp.expect(pg_temp.body_of(w) = format('@Sm Cat @[Sm Cat](%s)', cat), 'a staff post outside the run was resolved: ' || pg_temp.body_of(w));
  perform pg_temp.expect(not exists (select 1 from alerts where act = (w ->> 'id')::uuid), 'a staff post outside the run alerted');

  -- The service role can still write.
  perform tests.become_service();
  w := write_staff_act('sm-bot', 'post', th, null, jsonb_build_object('body', 'Hi @Sm Cat', 'pool', '2041-03-01'));
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.body_of(w) = format('Hi @[Sm Cat](%s)', cat) and pg_temp.alerts_of((w ->> 'id')::uuid, 'mention') = 'sm-cat@test.invalid:Sm Cat', 'the service role''s post');

  -- A spin and a thread start resolve and alert.
  theirs := tests.post(pw, th, 'An origin.');
  perform tests.become_service();
  made := write_staff_spin('sm-bot', theirs, 'Sm spin', 'About @Sm Cat.', '{"pool": "2041-03-01"}');
  q := write_staff_thread('sm-bot', 'general', 'Sm start', 'Where is @Pipewrench II?', '{"pool": "2041-03-01"}');
  perform tests.unbecome();
  perform pg_temp.expect(made -> 'act' -> 'payload' ->> 'body' = format('About @[Sm Cat](%s).', cat) and pg_temp.alerts_of((made -> 'act' ->> 'id')::uuid, 'mention') = 'sm-cat@test.invalid:Sm Cat', 'the spin: ' || made::text);
  perform pg_temp.expect(q -> 'act' -> 'payload' ->> 'body' = format('Where is @[Pipewrench II](%s)?', two) and pg_temp.alerts_of((q -> 'act' ->> 'id')::uuid, 'mention') = 'sm-bob@test.invalid:Pipewrench II', 'the thread start: ' || q::text);
  perform pg_temp.expect(not exists (select 1 from alerts where act in ((made -> 'act' ->> 'id')::uuid, (q -> 'act' ->> 'id')::uuid) and kind = 'quote'), 'a spin or a start wrote a quote alert');
end $$;

-- A turn answering several replies: resolved, a quote alert for the author of each reply it answers (0691), and the mention's.
do $$
declare
  th uuid := tests.thread('Sm turn');
  pw uuid := pg_temp.who('Pipewrench'); two uuid := pg_temp.who('Pipewrench II'); cat uuid := pg_temp.who('Sm Cat');
  opener uuid; a1 uuid; a2 uuid; sid bigint; made jsonb; written uuid;
begin
  opener := pg_temp.say('sm-bot', th, 'The bot speaks.', now() - interval '3 hours');
  a1 := tests.act(pw, 'post', th, '{"body": "One."}', opener, now() - interval '2 hours');
  a2 := tests.act(two, 'post', th, '{"body": "Two."}', opener, now() - interval '1 hour');
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'sm-bot', now() - interval '1 hour', now() + interval '1 hour') returning id into sid;
  perform tests.become_service();
  made := write_staff_turn('sm-bot', sid, th, a2, array[a1, a2], 'Both of you, and @Sm Cat.', 25);
  perform tests.unbecome();
  written := (made -> 'post' ->> 'id')::uuid;
  perform pg_temp.expect((select payload ->> 'body' from acts where id = written) = format('Both of you, and @[Sm Cat](%s).', cat), 'the turn was not resolved: ' || made::text);
  perform pg_temp.expect((select string_agg(k.name || ':' || coalesce(x.sub, '-'), ', ' order by k.name) from alerts x join characters k on k.id = x."character" where x.act = written and x.kind = 'quote')
    = 'Pipewrench:reply, Pipewrench II:reply', 'the turn''s quote alerts: ' || pg_temp.alerts_of(written, 'quote'));
  perform pg_temp.expect(pg_temp.alerts_of(written, 'mention') = 'sm-cat@test.invalid:Sm Cat', 'the turn''s mention alert: ' || pg_temp.alerts_of(written, 'mention'));
  perform pg_temp.expect((select chars from pool_turns where post_act = written) = 25, 'in_chars changed');
end $$;

-- A character waiting in the Pound: its account is told; once it has moved, the new one is. The answer's shape says nothing of whose it is.
do $$
declare
  th uuid := tests.thread('Sm pound');
  m uuid := pg_temp.who('Sm Pound');
  bob uuid := (select owner from characters where name = 'Sm Pound');
  dee uuid := (select id from auth.users where email = 'sm-dee@test.invalid');
  first jsonb; second jsonb;
begin
  perform tests.become(bob);
  perform give_up(m);
  perform tests.unbecome();
  first := pg_temp.pool(th, 'Has anyone seen @Sm Pound?');
  perform pg_temp.expect(pg_temp.alerts_of((first ->> 'id')::uuid, 'mention') = 'sm-bob@test.invalid:Sm Pound', 'the waiting character: ' || pg_temp.alerts_of((first ->> 'id')::uuid, 'mention'));
  perform move_mask(m, dee, (first ->> 'id')::uuid, clock_timestamp());
  second := pg_temp.pool(th, 'Has anyone seen @Sm Pound?');
  perform pg_temp.expect(pg_temp.alerts_of((second ->> 'id')::uuid, 'mention') = 'sm-dee@test.invalid:Sm Pound', 'after the move: ' || pg_temp.alerts_of((second ->> 'id')::uuid, 'mention'));
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(first) k) = (select array_agg(k order by k) from jsonb_object_keys(second) k)
    and first::text not like '%' || bob::text || '%' and second::text not like '%' || dee::text || '%', 'the answer says whose the character is');
end $$;

-- ----------------------------------------------------------------------------------------------- the signal ----
-- A staff character's tag is `mentioned`; a player's is a summons (0800) and no reason for the pick.
do $$
declare
  base timestamptz := '2042-03-01T12:00:00Z';
  pw uuid := pg_temp.who('Pipewrench');
  bot uuid := pg_temp.id_of('sm-bot'); warden uuid := pg_temp.id_of('sm-warden');
  t1 uuid := tests.thread('Sm signal');
  by_id uuid; again uuid; plain uuid; both_ uuid; staff_tags uuid; added uuid; removed uuid; veiled uuid; other uuid; d jsonb; want_m text; want_n text;
begin
  by_id := pg_temp.say('sm-warden', t1, format('Hello @[Sm Bot](%s), and again @[Sm Bot](%s)', bot, bot), base + interval '1 minute');
  -- A typed name of anything, with the id, is `mentioned`.
  again := pg_temp.say('sm-warden', t1, format('@[X](%s) again', bot), base + interval '90 seconds');
  plain := tests.post(pw, t1, 'Sm Bot, what now?', base + interval '2 minutes');
  -- A player's post may name one persona and tag another; the one tagged is not named by it.
  both_ := tests.post(pw, t1, format('@[X](%s) told Sm Warden', bot), base + interval '3 minutes');
  -- The developer, the anonymous stand-in and the agency are never listed; nor is a persona's mention of itself; another persona's counts.
  perform pg_temp.say('sm-warden', t1, format('@[a](%s) @[b](%s) @[c](%s)', pg_temp.id_of('sm-dev'), pg_temp.id_of('sm-anon'), pg_temp.id_of('sm-agency')), base + interval '4 minutes');
  perform pg_temp.say('sm-bot', t1, format('I am @[Sm Bot](%s).', bot), base + interval '5 minutes');
  staff_tags := pg_temp.say('sm-bot', t1, format('Ask @[Sm Warden](%s).', warden), base + interval '6 minutes');
  -- A spin is no signal, as it is none for `named`.
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act(warden, 'spin', t1, jsonb_build_object('title', 'Sm spun', 'body', format('@[Sm Bot](%s) and Sm Bot', bot)), by_id, base + interval '6 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  -- Edited words are the words.
  added := pg_temp.say('sm-bot', t1, 'Nothing.', base + interval '7 minutes');
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act(bot, 'edit', t1, jsonb_build_object('body', format('Nothing but @[Sm Warden](%s).', warden)), added, base + interval '8 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  removed := tests.post(pw, t1, format('@[Sm Warden](%s) was here', warden), base + interval '9 minutes');
  perform tests.act(pw, 'edit', t1, '{"body": "Sm Warden was here"}', removed, base + interval '10 minutes');
  -- Outside the window.
  perform tests.post(pw, t1, format('@[Sm Bot](%s)', bot), base - interval '1 minute');
  perform tests.post(pw, t1, format('@[Sm Bot](%s)', bot), base + interval '1 hour');
  -- A player's tags are in neither list, under an author veil or not.
  veiled := tests.post(pw, t1, format('@[Sm Warden](%s), who am I?', warden), base + interval '11 minutes');
  other := tests.act(pg_temp.who('Sm Cat'), 'card', t1, '{"card": "smveil", "reach": "post"}', veiled, base + interval '12 minutes');
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind)
  values (other, veiled, 'author', pw, (select owner from characters where name = 'Sm Cat'), now() + interval '1 day', 'post');

  d := pg_temp.signals(base, base + interval '1 hour');
  want_m := pg_temp.pairs_of(array['sm-bot', by_id::text, 'sm-bot', again::text, 'sm-warden', staff_tags::text, 'sm-warden', added::text]);
  want_n := pg_temp.pairs_of(array['sm-bot', plain::text, 'sm-warden', both_::text, 'sm-warden', removed::text]);
  perform pg_temp.expect(pg_temp.pairs(d, 'mentioned') = want_m, E'mentioned is\n' || pg_temp.pairs(d, 'mentioned') || E'\nwanted\n' || want_m);
  perform pg_temp.expect(pg_temp.pairs(d, 'named') = want_n, E'named is\n' || pg_temp.pairs(d, 'named') || E'\nwanted\n' || want_n);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(d -> 'mentioned') e
    where (e ->> 'thread')::uuid is distinct from t1 or e ->> 'n' is distinct from '2'
       or (select array_agg(k order by k) from jsonb_object_keys(e) k) is distinct from array['act', 'n', 'staff', 'thread']), 'a mentioned row: ' || (d -> 'mentioned')::text);
  -- Five newest a persona, and the count of all.
  for i in 1..7 loop
    perform pg_temp.say('sm-warden', t1, format('@[Sm Bot](%s) %s', bot, i), base + interval '2 days' + i * interval '1 minute');
  end loop;
  d := pg_temp.signals(base + interval '2 days', base + interval '3 days');
  perform pg_temp.expect(jsonb_array_length(d -> 'mentioned') = 5 and d -> 'mentioned' -> 0 ->> 'n' = '7'
    and (select payload ->> 'body' from acts where id = (d -> 'mentioned' -> 0 ->> 'act')::uuid) like '% 7', 'the five newest: ' || (d -> 'mentioned')::text);
  perform pg_temp.expect(d -> 'named' = '[]'::jsonb, 'a post that only mentions is also named: ' || (d -> 'named')::text);
  d := pg_temp.signals(base + interval '10 days', base + interval '11 days');
  perform pg_temp.expect(d -> 'mentioned' = '[]'::jsonb, 'an empty window mentions someone');
end $$;

-- A post is read for its mentions once however often it says a persona's name: any player may write such a post, so the scans follow the posts and never the words.
do $$
declare
  base timestamptz := '2043-03-01T12:00:00Z';
  t uuid := tests.thread('Sm names over and over');
  p jsonb; loops bigint;
begin
  for i in 1..3 loop
    perform tests.post(pg_temp.who('Pipewrench'), t, repeat('Sm Bot ', 200) || format('@[Sm Warden](%s)', pg_temp.id_of('sm-warden')), base + i * interval '1 minute');
  end loop;
  execute format('prepare sm_named(timestamptz, timestamptz) as %s', (select prosrc from pg_proc where oid = 'pool_named(timestamptz, timestamptz)'::regprocedure));
  execute format('explain (analyze, format json) execute sm_named(%L, %L)', base, base + interval '1 hour') into p;
  execute 'deallocate sm_named';
  with recursive nodes(n) as (select p -> 0 -> 'Plan' union all select c from nodes, jsonb_array_elements(coalesce(n -> 'Plans', '[]'::jsonb)) c)
  select sum((n ->> 'Actual Loops')::bigint) into loops from nodes where n ->> 'Function Name' = 'mention_ids';
  perform pg_temp.expect(loops between 1 and 3, format('3 posts were read for mentions %s times', loops));
end $$;

-- ------------------------------------------------------------------------------- the setting and the spend ----
do $$
declare
  held jsonb := (select value from settings where key = 'pool');
  k text; p uuid;
begin
  perform pg_temp.expect(setting_pool(held) is null, 'a pool setting without mentioned is refused: ' || setting_pool(held));
  perform pg_temp.expect(setting_pool(jsonb_set(held, '{strengths,mentioned}', '8')) is null, 'mentioned is refused: ' || coalesce(setting_pool(jsonb_set(held, '{strengths,mentioned}', '8')), ''));
  perform pg_temp.expect(setting_pool(jsonb_set(jsonb_set(held, '{strengths,mentioned}', '1'), '{strengths,chain}', '5')) is null, 'mentioned beside chain is refused');
  foreach k in array array['0', '-1', '1.5', '"8"', 'null'] loop
    perform pg_temp.expect(coalesce(setting_pool(jsonb_set(held, '{strengths,mentioned}', k::jsonb)) like '%"strengths.mentioned" is not', false), 'mentioned ' || k || ' is held');
  end loop;
  perform pg_temp.expect(setting_pool('[]') like '%and optionally chain and mentioned%', 'the shape does not say mentioned: ' || setting_pool('[]'));
  p := pg_temp.say('sm-bot', tests.thread('Sm spend'), 'Spent.', now());
  insert into pool_spends (day, staff, trigger, post_act) values ('2043-01-01', 'sm-bot', 'mentioned', p);
  begin
    insert into pool_spends (day, staff, trigger, post_act) values ('2043-01-02', 'sm-bot', 'tagged', pg_temp.say('sm-bot', tests.thread('Sm spend 2'), 'No.', now()));
    raise exception 'a spend of an unknown trigger was taken';
  exception when check_violation then null; end;
end $$;
