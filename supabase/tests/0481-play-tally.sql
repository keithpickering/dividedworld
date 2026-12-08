-- A play records the post's counts (supabase/migrations/0481_play_tally.sql; docs/plans/2026-12-06-kick-me-renders-plan.md, Task 1; design docs/plans/2026-12-06-kick-me-renders-design.md, section 1).
-- Every card play that lands on a post carries `tally`, the post's public reaction counts ({kind: count}) at that moment, unless a live `totals` veil withholds them. It is a snapshot: reactions after it leave it as it was.
--  1. A post with reactions of two kinds, then a play: `tally` is what reaction_tallies held for the post.
--  2. More reactions afterwards: the play's `tally` is unchanged; a second play carries the new counts.
--  3. A post with no reactions: `tally` is {}.
--  4. A play on a thread, a board or a character carries no `tally`.
--  5. A play on a post under a live totals veil carries no `tally` key.
-- The cards are this file's own (ty...).

create function pg_temp.cards() returns void language plpgsql as $$
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values
    ('typost', 'Ty Post', 'salty', 'common', 'cast', '{post}', null, null, 9),
    ('tyblind', 'Ty Blind', 'salty', 'uncommon', 'cast', '{post}', interval '3 days', 'totals', 1),
    ('tythread', 'Ty Thread', 'salty', 'common', 'cast', '{thread}', interval '1 day', null, 3),
    ('tyboard', 'Ty Board', 'salty', 'legendary', 'cast', '{board}', interval '1 day', null, 1),
    ('tychar', 'Ty Char', 'salty', 'common', 'cast', '{character}', interval '1 day', null, 3)
  on conflict (key) do nothing;
end $$;

create function pg_temp.hand(who uuid, variadic keys text[]) returns void language sql as $$
  insert into card_ledger (account, card, kind, price) select who, k, 'bought', 0 from unnest(keys) k
$$;

create function pg_temp.payload_of(play jsonb) returns jsonb language sql as $$
  select x.payload from acts x where x.id = (play ->> 'id')::uuid
$$;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('ty-ann'); bob uuid := tests.account('ty-bob');
  a uuid := tests.character(ann, 'Ty Ann'); b uuid := tests.character(bob, 'Ty Bob');
  t uuid := tests.thread('Ty thread');
  board uuid := (select th.board from threads th where th.id = t);
  p1 uuid := tests.post(a, t, 'Reacted to.'); p2 uuid := tests.post(a, t, 'Alone.'); p3 uuid := tests.post(a, t, 'Blind.');
  pl jsonb; pl2 jsonb; cp jsonb;
begin
  perform pg_temp.cards();
  perform pg_temp.hand(bob, 'typost', 'typost', 'typost', 'typost', 'typost', 'typost', 'tyblind', 'tythread', 'tyboard', 'tychar');
  perform tests.become_service();

  -- 1. Two kinds of reaction, then a play.
  insert into reaction_tallies (act, kind, count) values (p1, 'up', 3), (p1, 'wow', 1);
  pl := play_card(bob, 'typost', b, p1, '{}', 0, '');
  cp := pg_temp.payload_of(pl);
  if cp -> 'tally' is distinct from '{"up": 3, "wow": 1}'::jsonb then raise exception 'the play does not carry the post''s counts: %', cp; end if;

  -- 2. More reactions afterwards leave it as it was; a second play carries the new counts.
  update reaction_tallies set count = 5 where act = p1 and kind = 'up';
  insert into reaction_tallies (act, kind, count) values (p1, 'boo', 2);
  if pg_temp.payload_of(pl) -> 'tally' is distinct from '{"up": 3, "wow": 1}'::jsonb then raise exception 'a later reaction changed a play''s tally: %', pg_temp.payload_of(pl); end if;
  pl2 := play_card(bob, 'typost', b, p1, '{}', 0, '');
  if pg_temp.payload_of(pl2) -> 'tally' is distinct from '{"up": 5, "wow": 1, "boo": 2}'::jsonb then raise exception 'the second play does not carry the new counts: %', pg_temp.payload_of(pl2); end if;

  -- 3. A post with no reactions.
  cp := pg_temp.payload_of(play_card(bob, 'typost', b, p2, '{}', 0, ''));
  if cp -> 'tally' is distinct from '{}'::jsonb then raise exception 'a post with no reactions gives a tally of %', cp -> 'tally'; end if;

  -- 4. A thread, a board and a character play carry none.
  cp := pg_temp.payload_of(play_card(bob, 'tythread', b, t, '{}', 0, '', 'thread'));
  if cp ? 'tally' then raise exception 'a thread play carries a tally: %', cp; end if;
  cp := pg_temp.payload_of(play_card(bob, 'tyboard', b, board, '{}', 0, '', 'board', null, null, null, null, '{}', t));
  if cp ? 'tally' then raise exception 'a board play carries a tally: %', cp; end if;
  cp := pg_temp.payload_of(play_card(bob, 'tychar', b, a, '{}', 0, '', 'character', p2));
  if cp ? 'tally' then raise exception 'a character play carries a tally: %', cp; end if;

  -- 5. Under a live totals veil there is no tally key (the poison above: the same post had one before the veil).
  insert into reaction_tallies (act, kind, count) values (p3, 'up', 2);
  if not pg_temp.payload_of(play_card(bob, 'typost', b, p3, '{}', 0, '')) ? 'tally' then raise exception 'the unveiled post''s play carries no tally to withhold'; end if;
  perform play_card(bob, 'tyblind', b, p3, '{}', 0, '');
  perform tests.unbecome();
  if not exists (select 1 from post_veils_live v where v.post = p3 and v.veil = 'totals') then raise exception 'the blind card raised no totals veil'; end if;
  perform tests.become_service();
  cp := pg_temp.payload_of(play_card(bob, 'typost', b, p3, '{}', 0, ''));
  if cp ? 'tally' then raise exception 'a play on a post under a live totals veil carries a tally: %', cp; end if;
end $$;
