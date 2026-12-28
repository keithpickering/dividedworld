-- Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): write_staff_act takes out a quote of a post with a live No quote and keeps the rest.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- The body a staff post is written with, or the refusal.
create function pg_temp.written(in_thread uuid, body text) returns text language plpgsql as $$
declare made jsonb;
begin
  made := write_staff_act('qk-bot', 'post', in_thread, null, jsonb_build_object('body', body));
  return (select a.payload ->> 'body' from acts a where a.id = (made ->> 'id')::uuid);
exception when others then
  return 'refused: ' || sqlerrm;
end $$;

-- The target a staff post with one is written with, or the refusal.
create function pg_temp.kept_target(in_thread uuid, target uuid, body text) returns text language plpgsql as $$
declare made jsonb;
begin
  made := write_staff_act('qk-bot', 'post', in_thread, target, jsonb_build_object('body', body));
  return (select coalesce(a.target_act_id::text, 'none') from acts a where a.id = (made ->> 'id')::uuid);
exception when others then
  return 'refused: ' || sqlerrm;
end $$;

insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values
  ('qknq', 'Qk Last Word', 'salty', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "noQuote"}');

do $$
declare
  ann uuid := tests.account('qk-ann');
  a uuid := tests.character(ann, 'Qk Ann');
  t uuid := tests.thread('Qk kept');
  stopped uuid := tests.post(a, t, 'Stopped words.'); stopped2 uuid := tests.post(a, t, 'Also stopped.'); open_ uuid := tests.post(a, t, 'Open words.');
  got text; body text;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qk Bot', 'qk-bot', 'persona', now());
  insert into card_ledger (account, card, kind, price) select ann, 'qknq', 'bought', 0 from generate_series(1, 2);
  perform play_card(ann, 'qknq', a, stopped, '{}', 0, '');
  perform play_card(ann, 'qknq', a, stopped2, '{}', 0, '');

  body := format(E'[quote=%s]Stopped words.[/quote]\nNo.\n\n[quote=%s]Open words.[/quote]\nYes.', stopped, open_);
  got := pg_temp.written(t, body);
  perform pg_temp.expect(got = format(E'No.\n\n[quote=%s]Open words.[/quote]\nYes.', open_), 'the stopped quote was not taken out and the other kept: ' || got);
  body := format(E'[quote=%s]Open words.[/quote]\nYes.\n\n[quote=%s]Stopped words.[/quote]\nNo.', open_, stopped);
  got := pg_temp.written(t, body);
  perform pg_temp.expect(got = format(E'[quote=%s]Open words.[/quote]\nYes.\n\nNo.', open_), 'a stopped quote after another: ' || got);

  body := format(E'[quote=%s]Stopped words.[/quote]\nJust my words.', stopped);
  got := pg_temp.written(t, body);
  perform pg_temp.expect(got = 'Just my words.', 'the only quote was not taken out: ' || got);
  body := format(E'[quote=%s]Stopped words.[/quote]\nFirst.\n\n[quote=%s]Also stopped.[/quote]\nSecond.', stopped, stopped2);
  got := pg_temp.written(t, body);
  perform pg_temp.expect(got = E'First.\n\nSecond.', 'every quote of a stopped post: ' || got);

  body := format(E'[quote=%s]Open words.[/quote]\nAs given.', open_);
  got := pg_temp.written(t, body);
  perform pg_temp.expect(got = body, 'a body with no stopped quote changed: ' || got);

  -- The post keeps its target when a quote is taken out, the stopped post's own quote among them.
  body := format(E'[quote=%s]Stopped words.[/quote]\nNo.\n\n[quote=%s]Open words.[/quote]\nYes.', stopped, open_);
  got := pg_temp.kept_target(t, stopped, body);
  perform pg_temp.expect(got = stopped::text, 'a post whose quote of its stopped target was taken out lost its target: ' || got);
  got := pg_temp.kept_target(t, open_, body);
  perform pg_temp.expect(got = open_::text, 'a post with a stopped quote taken out lost its target: ' || got);
end $$;
