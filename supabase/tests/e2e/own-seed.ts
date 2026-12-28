/** Rows for the reads the cold shapes leave empty (e2e/0047 and e2e/0055 plant them), and accounts they lack: ann with three masks (one retired), bea with one, cat with none, an admin who plays one, and dee who plays nothing. */
export const OWN_SEED = `
  do $x$
  declare
    xa uuid := tests.account('own-ann'); xb uuid := tests.account('own-bea'); xc uuid := tests.account('own-cat'); xd uuid := tests.account('own-dee'); adm uuid := tests.account('own-admin');
    a1 uuid := tests.character(xa, 'Own A1', 'alpha', now() - interval '60 days'); a2 uuid := tests.character(xa, 'Own A2', 'beta', now() - interval '60 days');
    a3 uuid := tests.character(xa, 'Own A Retired', 'alpha', now() - interval '60 days'); b1 uuid := tests.character(xb, 'Own B1', 'alpha', now() - interval '60 days');
    m1 uuid := tests.character(adm, 'Own Admin Mask', 'alpha', now() - interval '60 days');
    t uuid := tests.thread('Own thread'); t2 uuid := tests.thread('Own second'); bd uuid; mod uuid;
    pa uuid; pa2 uuid; pr uuid; pb uuid; o2 uuid; poll uuid; pollb uuid; play uuid; mine uuid; wall uuid; draw uuid; wash uuid; ended uuid; moved uuid; confer uuid; sorry uuid; warn uuid; ban uuid; rep uuid; appeal uuid;
    dplay uuid; dban uuid; sid bigint; applied timestamptz; line bigint; belt uuid; taken uuid; gone uuid; h interval := interval '1 hour';
  begin
    insert into admins (account) values (adm);
    insert into boards (slug, name) values ('own-to', 'Own To') returning id into bd;
    insert into characters (name, staff, staff_kind, debuted_at) values ('Own Mod', 'own-mod', 'persona', now() - interval '60 days') returning id into mod;
    insert into characters (name, staff, staff_kind, debuted_at) values ('Own Dev', 'own-dev', 'developer', now() - interval '60 days');
    -- a1 opens t, so ann follows it; b1 replies. bea follows it by hand.
    pa := tests.post(a1, t, 'A1 opens.', now() - 30 * h);
    pa2 := tests.post(a2, t, 'A2 writes.', now() - 29 * h);
    pr := tests.post(a3, t, 'Retired writes.', now() - 28 * h);
    pb := tests.post(b1, t, 'B1 replies.', now() - 27 * h);
    o2 := tests.post(b1, t2, 'B1 opens.', now() - 26 * h);
    perform tests.post(a1, t2, 'A1 replies.', now() - 25 * h);
    update characters set retired_at = now() - h where id = a3;
    insert into thread_follows (account, thread, follow) values (xb, t, true), (xc, t, true);
    -- Polls: each side votes in the other's, and an admin closes both.
    poll := tests.act(a1, 'poll', t, '{"question": "Own?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', pa, now() - 24 * h);
    pollb := tests.act(b1, 'poll', t, '{"question": "Too?", "options": ["a", "b"], "pick": 1, "secret": true, "closes_at": "2099-01-01T00:00:00Z"}', pb, now() - 24 * h);
    perform tests.act(b1, 'ballot', t, '{"picks": [0]}', poll, now() - 23 * h);
    perform tests.act(a2, 'ballot', t, '{"picks": [1]}', pollb, now() - 23 * h);
    perform tests.act(null::uuid, 'poll_close', t, '{"by": "admin"}', poll, now() - 22 * h);
    perform tests.act(null::uuid, 'poll_close', t, '{"by": "admin"}', pollb, now() - 22 * h);
    -- Plays both ways, a written text, an author veil on a1's and on the retired mask's post.
    play := tests.act(b1, 'card', t, '{"card": "sweetie"}', pa, now() - 21 * h);
    mine := tests.act(a1, 'card', t, '{"card": "sweetie"}', pb, now() - 21 * h);
    insert into card_texts (play, version, text, created_at) values (play, pa, 'Written on A1.', now() - 20 * h), (mine, pb, 'Written on B1.', now() - 20 * h);
    wall := tests.act(b1, 'card', t, jsonb_build_object('card', 'coldveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), pr, now() - 20 * h);
    insert into post_veils (play, post, veil, author, ends_at) values (wall, pr, 'author', a3, now() + 24 * h);
    wall := tests.act(b1, 'card', t, jsonb_build_object('card', 'coldveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), pa2, now() - 20 * h);
    insert into post_veils (play, post, veil, author, ends_at) values (wall, pa2, 'author', a2, now() + 24 * h);
    -- Cards an admin ended: one of b1's on a1's post, one of a1's own, and a lockout of a2 that b1 set.
    perform set_config('kayfabb.card_end_writer', 'on', true);
    ended := tests.act(null::uuid, 'card_end', t, '{"why": "reversed", "by": "admin"}', play, now() - 19 * h);
    perform tests.act(null::uuid, 'card_end', t, '{"why": "reversed", "by": "admin"}', mine, now() - 19 * h);
    perform set_config('kayfabb.card_end_writer', '', true);
    wall := tests.act(b1, 'set', t, '{}', pb, now() - 19 * h);
    wall := tests.act(b1, 'spring', t, jsonb_build_object('card', 'coldback', 'trigger', 'cast', 'did', 'lockedOut', 'set', wall::text, 'locks', a2::text, 'until', (now() + 24 * h)::text), pb, now() - 18 * h);
    perform set_config('kayfabb.card_end_writer', 'on', true);
    perform tests.act(null::uuid, 'card_end', t, '{"why": "reversed", "by": "admin"}', wall, now() - 17 * h);
    perform set_config('kayfabb.card_end_writer', '', true);
    -- A surface on each side's post, drawn on and washed by the other: the Acts and the rows the game's own machinery would leave, with the triggers off.
    wall := tests.act(b1, 'card', t, '{"card": "splat"}', pa, now() - 16 * h);
    perform set_config('session_replication_role', 'replica', true);
    draw := tests.act(b1, 'draw', t, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('0', 10000)), wall, now() - 15 * h);
    wash := tests.act(a1, 'wash', t, jsonb_build_object('strokes', '[]'::jsonb, 'cells', repeat('0', 10000)), wall, now() - 14 * h);
    perform set_config('session_replication_role', 'origin', true);
    insert into surface_marks (act, play, post, author, character, kind, cells, at) values (draw, wall, pa, a1, b1, 'draw', 40, now() - 15 * h), (wash, wall, pa, a1, a1, 'wash', 10, now() - 14 * h);
    insert into surface_cuts (wash, draw, took, play, post, washer, drawer, at) values (wash, draw, 10, wall, pa, a1, b1, now() - 14 * h);
    -- A thread of a1's moved to another board, a group conferred on a2, and ann's apology for it.
    perform set_config('kayfabb.staff_writer', 'on', true);
    insert into move_kinds (key, structural) values ('moveThread', false), ('conferGroup', false) on conflict do nothing;
    moved := tests.act(mod, 'move', t, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('board', bd, 'thread', t), 'demand', null, 'expires_at', null), null, now() - 13 * h);
    confer := tests.act(mod, 'move', t, jsonb_build_object('kind', 'conferGroup', 'params', jsonb_build_object('character', a2::text, 'group', 'trialMembers', 'board', bd::text), 'demand', null, 'expires_at', (now() + 48 * h)::text), null, now() - 13 * h);
    perform set_config('kayfabb.staff_writer', '', true);
    sorry := tests.post(a2, t, 'Sorry.', now() - 12 * h);
    insert into apologies (move_act, apology_act, character, state, created_at) values (confer, sorry, a2, 'pending', now() - 12 * h);
    -- Discipline: an infraction and a ban of a1's, the appeal of the infraction, a fall a2 takes for b1, and a report by each side.
    perform set_config('kayfabb.warn_writer', 'on', true);
    warn := tests.act(null::uuid, 'infraction', t, jsonb_build_object('character', a1, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', bd, 'about_act', pa, 'visit_act', null, 'staff', 'own-mod', 'expires_at', (now() + 720 * h)::text), null, now() - 11 * h);
    ban := tests.act(null::uuid, 'ban', t, jsonb_build_object('character', a1, 'days', 3, 'until', (now() + 72 * h)::text, 'infraction_act', warn, 'season', 1), null, now() - 10 * h);
    wall := tests.act(b1, 'card', t, '{"card": "coldfall"}', pa2, now() - 11 * h);
    perform tests.act(null::uuid, 'infraction', t, jsonb_build_object('character', b1, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', bd, 'about_act', pa2, 'visit_act', null, 'staff', 'own-mod', 'expires_at', (now() + 720 * h)::text, 'fall_play', wall, 'fall_for', a2), null, now() - 10 * h);
    perform set_config('kayfabb.warn_writer', '', true);
    perform set_config('kayfabb.appeal_writer', 'on', true);
    appeal := tests.act(a1, 'appeal', t, '{"plea": "No."}', warn, now() - 9 * h);
    perform set_config('kayfabb.appeal_writer', '', true);
    perform set_config('kayfabb.report_writer', 'on', true);
    perform tests.act(a1, 'report', t, '{"reason": "one"}', pb, now() - 9 * h);
    perform tests.act(a2, 'report', t2, '{"reason": "today"}', o2, date_trunc('day', now() at time zone 'utc') at time zone 'utc');
    perform tests.act(b1, 'report', t, '{"reason": "two"}', pa, now() - 9 * h);
    perform set_config('kayfabb.report_writer', '', true);
    -- A conduct decision on a post of each of a1's and b1's: hidden until edited, and hidden.
    insert into conduct_decisions (version_act, post, admin, outcome, at) values (pa, pa, adm, 'hideUntilEdited', now() - 8 * h), (pb, pb, adm, 'hide', now() - 8 * h);
    -- A settlement that scored a1's play and paid a1.
    insert into settlements (starts_at, ends_at, season, applied_at) values (now() - 480 * h, now() - 456 * h, (select min(id) from seasons), now() - 7 * h) returning id into sid;
    insert into scored_as (settlement, character, class_key, play) values (sid, a1, 'alpha', mine);
    insert into ledger (settlement, account, character, reason, amount) values (sid, xa, a1, 'post.reacted', 50) returning id into line;
    insert into ledger_shares (ledger, act, quadrant, amount) values (line, pa, 'excitedPositive', 50);
    -- A duel a1 cast on b1 and lost: its ban is dated a moment after its settlement's applied_at.
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('own-duel', 'Own Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}');
    dplay := tests.act(a1, 'card', t, jsonb_build_object('card', 'own-duel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b1, 'targetName', 'Own B1', 'starts', now() - 400 * h, 'ends', now() - 376 * h), pb, now() - 400 * h);
    insert into duel_sides (play, "character", opens, closes) values (dplay, a1, now() - 400 * h, now() - 376 * h), (dplay, b1, now() - 400 * h, now() - 376 * h);
    applied := clock_timestamp();
    insert into settlements (starts_at, ends_at, season, applied_at) values (now() - 360 * h, now() - 336 * h, (select min(id) from seasons), applied) returning id into sid;
    perform set_config('kayfabb.warn_writer', 'on', true);
    dban := tests.act(null::uuid, 'ban', t, jsonb_build_object('character', a1, 'days', 3, 'until', (applied + 72 * h)::text, 'season', 1, 'play_act', dplay,
      'duel', jsonb_build_object('card', 'own-duel', 'caster', a1, 'target', b1, 'caster_amount', 100, 'target_amount', 250)), null, clock_timestamp());
    perform set_config('kayfabb.warn_writer', '', true);
    insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban) values (sid, dplay, a1, b1, 100, 250, dban);
    -- Trophies: a belt a1 held and lost to b1; one b1 held, a2 took, and an admin took back; and an award of a1's reversed.
    insert into trophy_kinds (key, name, belt) values ('own-belt', 'Own Belt', true), ('own-belt-2', 'Own Belt Two', true), ('own-pet', 'Own Pet', false);
    insert into trophy_awards (trophy, character, by, at) values ('own-belt', a1, 'admin', now() - 6 * h);
    insert into trophy_awards (trophy, character, by, at) values ('own-belt', b1, 'admin', now() - 5 * h);
    insert into trophy_awards (trophy, character, by, at) values ('own-belt-2', a1, 'admin', now() - 6 * h);
    insert into trophy_awards (trophy, character, by, at) values ('own-belt-2', b1, 'admin', now() - 5 * h) returning id into taken;
    insert into trophy_awards (trophy, character, by, at) values ('own-pet', a1, 'admin', now() - 5 * h) returning id into gone;
    insert into trophy_reversals (award, by, at) values (taken, adm, now() - 4 * h), (gone, adm, now() - h);
    insert into alerts (account, kind, act, character, at) values (xa, 'quote', pb, b1, now() - 3 * h), (xa, 'cardOnYours', play, b1, now() - 3 * h), (xb, 'cardOnYours', mine, a1, now() - 3 * h);
  end $x$;`;
