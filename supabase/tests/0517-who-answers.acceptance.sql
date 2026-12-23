-- The Pound, Task 4 (docs/plans/2026-12-21-the-pound-plan.md): an old Act answers to the player who made it. A mask is A's until T and B's from T: conduct, a totals veil
-- and a trap's alert follow the player of the time, write_alert_to writes one alert to a named account, and the day's report count is the caller's own stretch.
--
-- Not decided by the Spec, so not asserted: what write_alert_to returns or broadcasts; who is told that a trap struck.

create function pg_temp.alerts_of(who uuid) returns bigint language sql as $$ select count(*) from alerts where account = who $$;

do $$
declare
  a uuid := tests.account('wa-a'); b uuid := tests.account('wa-b'); c uuid := tests.account('wa-c'); d uuid := tests.account('wa-d'); adm uuid := tests.account('wa-adm');
  t uuid := tests.thread('Wa');
  cut timestamptz := now() - interval '1 day';
  base timestamptz := now() - interval '10 days';
  m uuid; m2 uuid; host uuid; giver uuid; cause uuid; p uuid; q uuid; e uuid; veil uuid; trapped uuid; spring uuid; drive uuid; n bigint; said jsonb; r uuid; i integer; why text;
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  step interval;
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('wa-veil', 'Wa Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'totals', 1);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('wa-quoter', 'Wa Quoter', 'salty', 'uncommon', 'cast', '{post}', null);
  insert into card_kinds (key, name, alignment, rarity, play, stack, drive) values
    ('wa-drive', 'Wa Drive', 'sweet', 'uncommon', 'cast', 2, '{"lasts": {"unit": "hour", "count": 1}, "gifts": ["wa.g1"], "overhead": "wa.over"}');
  update settings set value = value || '{"wa.g1": 10, "wa.over": 25}'::jsonb where key = 'economy';
  m := tests.character(a, 'Wa Moved', 'alpha', base);
  m2 := tests.character(a, 'Wa Trapper', 'alpha', base);
  host := tests.character(c, 'Wa Host', 'alpha', base);
  giver := tests.character(d, 'Wa Giver', 'alpha', base);
  p := tests.post(m, t, 'P, before the move.', cut - interval '2 days');
  veil := tests.act(host, 'card', t, jsonb_build_object('card', 'wa-veil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, cut - interval '1 day');
  insert into post_veils (play, post, veil, author, caster_account, ends_at) values (veil, p, 'totals', m, c, now() + interval '1 day');
  if totals_withheld(p, a) is distinct from false or totals_withheld(p, b) is distinct from true then raise exception 'before any move the veil does not keep its own author'; end if;

  cause := tests.post(host, t, 'cause');
  perform move_mask(m, b, cause, cut);
  q := tests.post(m, t, 'Q, after the move.', cut + interval '1 hour');
  e := tests.act(m, 'edit', t, '{"body": "P, edited."}', p, cut + interval '2 hours');

  -- ---- Conduct ----
  if conduct_author(p) is distinct from a then raise exception 'conduct_author of a post made before the move is not A'; end if;
  if conduct_author(q) is distinct from b then raise exception 'conduct_author of a post made after the move is not B'; end if;
  if conduct_author(e) is distinct from b then raise exception 'conduct_author of an edit B made of an old post is not B'; end if;
  insert into conduct_decisions (version_act, admin, outcome) values (p, adm, 'none');
  if (select author_account from conduct_decisions where version_act = p) is distinct from a then raise exception 'a decision about P does not have A as its author_account'; end if;

  -- ---- The totals veil ----
  if totals_withheld(p, a) is distinct from false then raise exception 'P''s totals are withheld from A, who wrote it'; end if;
  if totals_withheld(p, b) is distinct from true then raise exception 'P''s totals are not withheld from B'; end if;

  -- ---- write_alert_to ----
  n := (select count(*) from alerts);
  perform write_alert_to(a, m, 'quote', null, p, b);
  if (select count(*) from alerts) is distinct from n + 1 or (select count(*) from alerts where account = a and character = m and kind = 'quote' and act = p and sub is null) is distinct from 1 then
    raise exception 'write_alert_to did not write one alert to the account named';
  end if;
  perform write_alert_to(a, m, 'ruling', 'letterChosen', p, null);
  if (select count(*) from alerts where account = a and kind = 'ruling' and sub = 'letterChosen') is distinct from 1 then raise exception 'write_alert_to with no actor wrote no alert with its sub'; end if;
  n := (select count(*) from alerts);
  perform write_alert_to(null, m, 'quote', null, p, b);
  perform write_alert_to(a, m, 'quote', null, p, a);
  if (select count(*) from alerts) is distinct from n then raise exception 'write_alert_to wrote for no account, or for the actor'; end if;
  n := pg_temp.alerts_of(b);
  perform write_alert(m, 'quote', null, q);
  if pg_temp.alerts_of(b) <> n + 1 then raise exception 'write_alert no longer tells the owner now'; end if;

  -- ---- A trap A set through a mask, sprung after the mask is B's ----
  insert into card_ledger (account, card, kind, price) values (a, 'wa-quoter', 'bought', 0);
  trapped := tests.post(m2, t, 'A trapped post.');
  perform set_card(a, 'wa-quoter', m2, trapped, '{}', 0);
  perform move_mask(m2, b, cause, clock_timestamp());
  delete from alerts where true;
  perform tests.become(c);
  said := post(t, host, 'Quoting the trap.', trapped);
  perform tests.unbecome();
  spring := (said -> 'sprung' ->> 'id')::uuid;
  if spring is null then raise exception 'the quote did not spring the trap: %', said; end if;
  if (select count(*) from alerts where kind = 'trapSprang' and account = a and act = spring) is distinct from 1 then raise exception 'A, who set the trap, was not told it sprang'; end if;
  if exists (select 1 from alerts where kind = 'trapSprang' and account = b) then raise exception 'B was told of a trap A set'; end if;

  -- ---- A gift on a drive on an old post pays the mask's player now ----
  insert into card_ledger (account, card, kind, price) values (c, 'wa-drive', 'bought', 0);
  insert into wallets (account, balance) values (d, 100) on conflict (account) do update set balance = 100;
  drive := (play_card(c, 'wa-drive', host, p, '{}', 0, '') ->> 'id')::uuid;
  perform donate(d, giver, drive, 10);
  if not exists (select 1 from wallet_events where account = b and kind = 'gift_in') then raise exception 'a gift on P after the move did not pay B'; end if;
  if exists (select 1 from wallet_events where account = a and kind = 'gift_in') then raise exception 'a gift on P after the move paid A'; end if;

  -- ---- The day's reports are counted in the caller's own stretch ----
  insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Wa Mod', 'wa-mod', 'persona', now());
  insert into staff_offices (staff, office, cause) values ('wa-mod', 'mod', 'seed');
  insert into wallets (account, balance) values (b, 500) on conflict (account) do update set balance = 500;
  r := tests.character(a, 'Wa Reporter', 'alpha', base);
  step := (now() - day_start) / 4;
  perform set_config('kayfabb.report_writer', 'on', true);
  for i in 1 .. 3 loop
    perform tests.act(r, 'report', t, '{"reason": "A''s"}', tests.post(host, t, 'Reported by A ' || i, base), day_start + step);
  end loop;
  perform set_config('kayfabb.report_writer', '', true);
  perform move_mask(r, b, cause, day_start + 2 * step);
  for i in 1 .. 4 loop
    p := tests.post(host, t, 'Reported by B ' || i, base);
    perform tests.become(b);
    begin
      perform open_report(r, p, 'Look at this.');
      why := null;
    exception when others then why := sqlerrm;
    end;
    perform tests.unbecome();
    if i <= 3 and why is not null then raise exception 'B''s report % through a mask A reported with today was refused: %', i, why; end if;
    if i = 4 and (why is null or why not like '%this character has made its 3 reports for today%') then raise exception 'B''s fourth report: %', coalesce(why, 'taken'); end if;
  end loop;
end $$;
