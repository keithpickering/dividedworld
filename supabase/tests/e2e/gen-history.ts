/**
 * A generated history, for the files that hold the log's reads across a migration (0055, 0056): kept apart from own-seed.ts so that both plant the same one.
 * It needs the fixtures, and the anonymous staff character that the cold-read shapes (cold-shapes.ts) or a file's own seed made.
 */
/**
 * The generated history. Accounts gen-ann to gen-dee hold three characters each; the characters change hands, and every Act is dated somewhere among the changes. A seed makes it the same every run.
 * A played row of a caught card is written for the account that held the caster at the play, which is what play_card does (the views' header names it).
 */
export const HISTORY = `
  create schema gen;
  create table gen.moved ("character" uuid, from_account uuid, to_account uuid, at timestamptz);
  create function gen.holder(c uuid, at timestamptz) returns uuid language sql as $$ select owner from character_owners where "character" = c and from_at <= at order by from_at desc limit 1 $$;
  create function gen.pick(a uuid[]) returns uuid language sql volatile as $$ select a[1 + floor(random() * cardinality(a))::int] $$;
  create function gen.ended(play uuid, th uuid, at timestamptz) returns void language plpgsql as $$
  begin
    perform set_config('kayfabb.card_end_writer', 'on', true);
    perform tests.act(null::uuid, 'card_end', th, '{"why": "reversed", "by": "admin"}', play, at);
    perform set_config('kayfabb.card_end_writer', '', true);
  end $$;
  do $g$
  declare
    accounts_ uuid[] := '{}'; chars uuid[] := '{}'; threads_ uuid[] := '{}'; posts uuid[] := '{}'; veiled uuid[] := '{}';
    t0 timestamptz := now() - interval '40 days'; span constant interval := interval '39 days';
    adm uuid; mod uuid; bd uuid; th uuid; p uuid; k uuid; c uuid; d uuid; e uuid; s uuid; poll uuid; ver uuid; who uuid; sid bigint; at_ timestamptz; applied timestamptz;
    i int; n int; r float; cast_amount int; target_amount int; cast_ban uuid; target_ban uuid;
  begin
    perform setseed(0.4190);
    -- Characters change hands among four accounts, so the roster cap is raised out of the way.
    update settings set value = '24' where key = 'charactersPerPlayer';
    foreach s in array array[tests.account('gen-ann'), tests.account('gen-bea'), tests.account('gen-cat'), tests.account('gen-dee')] loop
      accounts_ := accounts_ || s;
      for n in 1..3 loop
        c := tests.character(s, 'Gen ' || cardinality(chars), 'alpha', now() - interval '90 days');
        chars := chars || c;
      end loop;
    end loop;
    adm := tests.account('gen-admin');
    insert into admins (account) values (adm);
    insert into boards (slug, name) values ('gen-to', 'Gen To') returning id into bd;
    insert into characters (name, staff, staff_kind, debuted_at) values ('Gen Mod', 'gen-mod', 'persona', now() - interval '90 days') returning id into mod;
    insert into move_kinds (key, structural) values ('moveThread', false) on conflict do nothing;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('genveil', 'Gen Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('genduel', 'Gen Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}');
    foreach c in array chars loop
      th := tests.thread('Gen thread ' || cardinality(threads_));
      threads_ := threads_ || th;
      posts := posts || tests.post(c, th, 'Opens.', t0);
    end loop;
    -- The hand changes: thirty, in time order, so a character goes and comes back.
    for i in 1..30 loop
      c := gen.pick(chars);
      at_ := t0 + span * i / 31.0;
      select gen.holder(c, at_) into who;
      s := gen.pick(array_remove(accounts_, who));
      perform move_mask(c, s, posts[1], at_);
      insert into gen.moved values (c, who, s, at_);
    end loop;
    for i in 1..60 loop
      c := gen.pick(chars);
      posts := posts || tests.post(c, gen.pick(threads_), 'Post ' || i, t0 + span * random());
    end loop;
    -- Author veils: a card by another on a post, live for a day more.
    for i in 1..10 loop
      p := gen.pick(posts);
      continue when p = any (veiled);
      select "character", thread, created_at into c, th, at_ from acts where id = p;
      k := tests.act(gen.pick(array_remove(chars, c)), 'card', th, jsonb_build_object('card', 'genveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p, at_);
      insert into post_veils (play, post, veil, author, ends_at) values (k, p, 'author', c, now() + interval '1 day');
      veiled := veiled || p;
    end loop;
    -- A veiled caster: an author plays on their own veiled post before the mask moves, and an admin ends it after, so the new holder reads an end by a caster acts_public does not name.
    for c, at_ in select distinct on (m."character") m."character", m.at from gen.moved m order by m."character", m.at loop
      th := tests.thread('Gen veiled ' || at_);
      p := tests.post(c, th, 'Veiled.', at_ - interval '3 hours');
      k := tests.act(gen.pick(array_remove(chars, c)), 'card', th, jsonb_build_object('card', 'genveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p, at_ - interval '2 hours');
      insert into post_veils (play, post, veil, author, ends_at) values (k, p, 'author', c, now() + interval '1 day');
      k := tests.act(c, 'card', th, '{"card": "sweetie"}', p, at_ - interval '1 hour');
      perform gen.ended(k, th, at_ + interval '1 hour');
    end loop;

    for i in 1..700 loop
      r := random();
      c := gen.pick(chars);
      at_ := t0 + span * random();
      if r < 0.34 then
        p := case when random() < 0.25 and cardinality(veiled) > 0 then gen.pick(veiled) else gen.pick(posts) end;
        -- Sometimes the caster's own other character's post.
        if random() < 0.15 then
          select a.id into p from acts a where a.id = any (posts) and a."character" <> c and gen.holder(a."character", at_) = gen.holder(c, at_) order by random() limit 1;
          p := coalesce(p, posts[1]);
        end if;
        select thread into th from acts where id = p;
        k := tests.act(c, 'card', th, '{"card": "sweetie"}', p, at_);
        if random() < 0.5 then
          insert into card_texts (play, version, text, created_at) values (k, p, 'Words.', at_ + interval '1 minute');
        end if;
        if random() < 0.3 then
          ver := tests.act((select "character" from acts where id = p), 'edit', th, '{"body": "Edited."}', p, at_ + interval '2 minutes');
          insert into card_texts (play, version, failed, created_at) values (k, ver, 'no', at_ + interval '3 minutes');
          if random() < 0.6 then insert into card_write_refunds (play, amount) values (k, 1); end if;
          if random() < 0.3 then
            ver := tests.act((select "character" from acts where id = p), 'edit', th, '{"body": "Again."}', p, at_ + interval '4 minutes');
            insert into card_texts (play, version, text, created_at) values (k, ver, 'Later words.', at_ + interval '5 minutes');
          end if;
        end if;
        if random() < 0.45 then
          insert into effect_state (play, state, saved_by, saved_at) values (k, '{}', c, at_ + interval '10 minutes' + random() * interval '6 days');
          if random() < 0.3 then update effect_state set saved_at = saved_at + random() * interval '3 days' where play = k; end if;
        end if;
        if random() < 0.35 then perform gen.ended(k, th, at_ + random() * interval '6 days'); end if;
      elsif r < 0.54 then
        d := gen.pick(array_remove(chars, c));
        p := gen.pick(posts);
        select thread into th from acts where id = p;
        n := floor(random() * 3)::int;
        e := case n when 0 then d when 1 then gen.pick(threads_) else (select board from threads where id = th) end;
        k := tests.act(c, 'card', th, jsonb_build_object('card', 'sweetie', 'message', '', 'config', '{}'::jsonb, 'reach', (array['character', 'thread', 'board'])[n + 1],
          'targetName', case when random() < 0.7 then 'Named ' || i end, 'starts', at_, 'ends', at_ + interval '1 day'), case when n < 2 then p end, at_);
        insert into play_reach (play, reach, "character", thread, board, ends_at, started_at)
          values (k, (array['character', 'thread', 'board'])[n + 1], case n when 0 then e end, case n when 1 then e end, case n when 2 then e end, at_ + interval '1 day', at_);
        if random() < 0.6 then perform gen.ended(k, th, at_ + random() * interval '6 days'); end if;
      elsif r < 0.66 then
        -- A trap: a back set and sprung on a card another played; the played row is the caster's holder's, and a gift card makes two.
        -- A back is set on a post of its setter's own.
        select a.id, a.thread into p, th from acts a where a.id = any (posts) and a."character" = c order by random() limit 1;
        s := tests.act(c, 'set', th, '{}', p, at_);
        d := gen.pick(array_remove(chars, c));
        perform tests.act(c, 'spring', th, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', s), p, at_ + interval '1 minute');
        k := tests.act(d, 'card', th, jsonb_build_object('card', 'splat', 'caught', s), p, at_ + interval '1 minute');
        who := gen.holder(d, at_ + interval '1 minute');
        insert into card_ledger (account, card, kind, act, price, at) values (who, 'splat', 'played', k, 7, at_ + interval '1 minute');
        if random() < 0.3 then insert into card_ledger (account, card, kind, act, price, at) values (who, 'sweetie', 'played', k, 0, at_ + interval '1 minute'); end if;
      elsif r < 0.76 then
        select a.id, a.thread into p, th from acts a where a.id = any (posts) and a."character" = c order by random() limit 1;
        s := tests.act(c, 'set', th, '{}', p, at_);
        k := tests.act(c, 'spring', th, jsonb_build_object('card', 'coldback', 'trigger', 'cast', 'did', 'lockedOut', 'set', s, 'locks', gen.pick(chars)::text, 'until', (at_ + interval '1 day')::text), p, at_ + random() * interval '4 days');
        if random() < 0.8 then perform gen.ended(k, th, at_ + interval '4 days' + random() * interval '4 days'); end if;
      elsif r < 0.86 then
        p := gen.pick(posts);
        select thread, "character" into th, c from acts where id = p;
        poll := tests.act(c, 'poll', th, jsonb_build_object('question', 'Q' || i, 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', random() < 0.3, 'closes_at', '2099-01-01T00:00:00Z'), p, at_);
        if random() < 0.8 then perform tests.act(null::uuid, 'poll_close', th, '{"by": "admin"}', poll, at_ + random() * interval '4 days');
        else perform tests.act(c, 'poll_close', th, '{"by": "author"}', poll, at_ + interval '1 hour'); end if;
      elsif r < 0.93 then
        th := tests.thread('Gen moved ' || i);
        perform tests.post(c, th, 'Opens.', at_);
        perform set_config('kayfabb.staff_writer', 'on', true);
        perform tests.act(mod, 'move', th, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('board', bd, 'thread', th), 'demand', null, 'expires_at', null), null, at_ + random() * interval '4 days');
        perform set_config('kayfabb.staff_writer', '', true);
      else
        posts := posts || tests.post(c, gen.pick(threads_), 'More ' || i, at_);
      end if;
    end loop;

    -- Settlements, each scored after some hand changes: a named class for some players' plays, and duels.
    for i in 1..9 loop
      at_ := now() - interval '700 days' + i * interval '2 days';
      applied := t0 + span * i / 10.0 + interval '1 hour';
      insert into settlements (starts_at, ends_at, season, applied_at) values (at_, at_ + interval '1 day', (select min(id) from seasons), applied) returning id into sid;
      foreach c in array chars loop
        select a.id into k from acts a where a."character" = c and a.kind = 'card' and random() < 0.5 order by random() limit 1;
        if k is not null and random() < 0.6 then insert into scored_as (settlement, character, class_key, play) values (sid, c, 'alpha', k); end if;
      end loop;
      for n in 1..3 loop
        c := gen.pick(chars);
        d := gen.pick(array_remove(chars, c));
        p := gen.pick(posts);
        select thread into th from acts where id = p;
        k := tests.act(c, 'card', th, jsonb_build_object('card', 'genduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', d, 'targetName', 'x', 'starts', applied - interval '3 days', 'ends', applied - interval '2 days'), p, applied - interval '3 days');
        insert into duel_sides (play, "character", opens, closes) values (k, c, applied - interval '3 days', applied - interval '2 days'), (k, d, applied - interval '3 days', applied - interval '2 days');
        cast_amount := floor(random() * 3)::int * 100;
        target_amount := floor(random() * 3)::int * 100;
        cast_ban := null; target_ban := null;
        perform set_config('kayfabb.warn_writer', 'on', true);
        if cast_amount <= target_amount then cast_ban := tests.act(null::uuid, 'ban', th, jsonb_build_object('character', c, 'days', 3, 'until', (applied + interval '3 days')::text, 'season', 1, 'play_act', k,
          'duel', jsonb_build_object('card', 'genduel', 'caster', c, 'target', d, 'caster_amount', cast_amount, 'target_amount', target_amount)), null, applied); end if;
        if target_amount <= cast_amount then target_ban := tests.act(null::uuid, 'ban', th, jsonb_build_object('character', d, 'days', 3, 'until', (applied + interval '3 days')::text, 'season', 1, 'play_act', k,
          'duel', jsonb_build_object('card', 'genduel', 'caster', c, 'target', d, 'caster_amount', cast_amount, 'target_amount', target_amount)), null, applied); end if;
        perform set_config('kayfabb.warn_writer', '', true);
        insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban, target_ban) values (sid, k, c, d, cast_amount, target_amount, cast_ban, target_ban);
      end loop;
    end loop;
  end $g$;`;
