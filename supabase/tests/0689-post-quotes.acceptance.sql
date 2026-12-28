-- Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 1): post_quotes, the list of the posts a post quotes. Every post is written by the public writers
-- (post, start_thread, spin, write_staff_act, edit_post). The quoted posts are made by tests.post, and a quote's words are the quoted post's own, so none is forged unless the case says so.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- The rows of an Act, in order, as `n:quoted`.
create function pg_temp.rows(of_act uuid) returns text language sql as $$
  select coalesce(string_agg(p.n || ':' || p.quoted, ' ' order by p.n), '') from post_quotes p where p.act = of_act
$$;
create function pg_temp.want(variadic acts uuid[]) returns text language sql as $$
  select coalesce(string_agg(i || ':' || acts[i], ' ' order by i), '') from generate_series(1, coalesce(array_length(acts, 1), 0)) i
$$;
-- A real quote of a post, with the post's own words.
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
-- A player's reply through post().
create function pg_temp.reply(who uuid, in_thread uuid, through uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(who);
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;

do $$
declare
  words text;
  ann uuid := tests.account('pq-ann'); bob uuid := tests.account('pq-bob');
  a uuid := tests.character(ann, 'Pq Ann'); b uuid := tests.character(bob, 'Pq Bob');
  t uuid := tests.thread('Pq thread');
  p uuid := tests.post(a, t, 'Alpha words.');
  q uuid := tests.post(a, t, 'Bravo words.');
  r uuid := tests.post(a, t, 'Charlie words.');
  nested uuid;
  w uuid; st jsonb; bot_post uuid; was text; st_thread jsonb;
begin
  nested := tests.post(a, t, format('[quote=%s]Alpha words.[/quote] Delta words.', p));
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pq Bot', 'pq-bot', 'persona', now());

  -- A player's post: one row for each outer quote, in order; an Act once, at its first place.
  w := pg_temp.reply(bob, t, b, pg_temp.q(q) || ' no. ' || pg_temp.q(p) || ' yes. ' || pg_temp.q(q) || ' again.');
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(q, p), 'two posts quoted, one of them twice, are not two rows in the order first quoted: ' || pg_temp.rows(w));

  -- Inside bold, a list and a spoiler is listed; inside code and noparse is none.
  w := pg_temp.reply(bob, t, b, '[b]' || pg_temp.q(p) || '[/b] [list][*]' || pg_temp.q(q) || '[/list] [spoiler]' || pg_temp.q(r) || '[/spoiler]');
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(p, q, r), 'quotes inside bold, a list and a spoiler are not all listed: ' || pg_temp.rows(w));
  w := pg_temp.reply(bob, t, b, format('[code][quote=%s]x[/quote][/code] [noparse][quote=%s]y[/quote][/noparse] ', p, q) || pg_temp.q(r));
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(r), 'a tag in code or noparse was listed: ' || pg_temp.rows(w));

  -- A quote inside a quote is not listed.
  w := pg_temp.reply(bob, t, b, pg_temp.q(nested) || ' ha.');
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(nested), 'a quote inside a quote was listed, or the outer one was not: ' || pg_temp.rows(w));

  -- A target that is not among the quotes is row 1; one that is keeps its place.
  w := pg_temp.reply(bob, t, b, 'A plain reply.', p);
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(p), 'a reply with a target and no quote does not have the target as row 1: ' || pg_temp.rows(w));
  w := pg_temp.reply(bob, t, b, pg_temp.q(q) || ' and you.', p);
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(p, q), 'a target that is not quoted is not before the quotes: ' || pg_temp.rows(w));
  w := pg_temp.reply(bob, t, b, pg_temp.q(q) || ' and ' || pg_temp.q(p), p);
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(q, p), 'a target that is quoted moved from its place, or has two rows: ' || pg_temp.rows(w));
  w := pg_temp.reply(bob, t, b, pg_temp.q(nested) || ' both.', p);
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(p, nested), 'a target quoted only inside another quote is not row 1: ' || pg_temp.rows(w));

  -- A forged quote makes no row, and nor does a quote of an Act that does not exist.
  w := pg_temp.reply(bob, t, b, format('[quote=%s]words nobody wrote[/quote] ', p) || pg_temp.q(q));
  perform pg_temp.expect((select x.payload -> 'forged' from acts x where x.id = w) = to_jsonb(array[p]), 'the case is wrong: the doctored quote has no verdict');
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(q), 'a post with a forged quote and a real one does not list the real one alone, as n 1: ' || pg_temp.rows(w));
  w := pg_temp.reply(bob, t, b, format('[quote=%s]ghost[/quote] ', gen_random_uuid()) || pg_temp.q(p) || pg_temp.q(q));
  perform pg_temp.expect(pg_temp.rows(w) = pg_temp.want(p, q), 'a quote of an Act that does not exist was listed, a real one was not, or n has a gap: ' || pg_temp.rows(w));

  -- A staff post has rows for its words alone.
  st := write_staff_act('pq-bot', 'post', t, p, jsonb_build_object('body', pg_temp.q(q) || ' Noted.'));
  perform pg_temp.expect(pg_temp.rows((st ->> 'id')::uuid) = pg_temp.want(q), 'a staff post does not list its quotes alone (its target makes no row): ' || pg_temp.rows((st ->> 'id')::uuid));
  st := write_staff_act('pq-bot', 'post', t, p, jsonb_build_object('body', 'No quote here.'));
  perform pg_temp.expect(pg_temp.rows((st ->> 'id')::uuid) = '', 'a staff post with a target and no quote has a row: ' || pg_temp.rows((st ->> 'id')::uuid));

  -- The opening post of a thread, and a spin, list their words' quotes; a spin's origin makes none.
  words := pg_temp.q(p) || ' Begin.';
  perform tests.become(bob);
  st_thread := start_thread('general', b, 'Pq started', words);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.rows((st_thread -> 'act' ->> 'id')::uuid) = pg_temp.want(p), 'a new thread''s opening post does not list its quote: ' || pg_temp.rows((st_thread -> 'act' ->> 'id')::uuid));
  words := pg_temp.q(q) || ' Spun.';
  perform tests.become(bob);
  st := spin(r, b, 'Pq spun', words);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.rows((st -> 'act' ->> 'id')::uuid) = pg_temp.want(q), 'a spin does not list its words'' quotes alone: ' || pg_temp.rows((st -> 'act' ->> 'id')::uuid));
  perform tests.become(bob);
  st := spin(r, b, 'Pq spun bare', 'Just words.');
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.rows((st -> 'act' ->> 'id')::uuid) = '', 'a spin''s origin made a row: ' || pg_temp.rows((st -> 'act' ->> 'id')::uuid));

  -- An edit writes no row and changes none.
  w := pg_temp.reply(bob, t, b, pg_temp.q(p) || ' first.');
  was := pg_temp.rows(w);
  words := pg_temp.q(q) || ' second.';
  perform tests.become(bob);
  perform edit_post(w, b, words);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.rows(w) = was and was = pg_temp.want(p), 'an edit changed a post''s rows: ' || pg_temp.rows(w));
  perform pg_temp.expect(not exists (select 1 from post_quotes x join acts e on e.id = x.act where e.kind = 'edit' and e.target_act_id = w), 'an edit wrote a row');
end $$;

-- No row is updated, deleted or truncated.
create function pg_temp.raises(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when others then
  return true;
end $$;
do $$
begin
  perform pg_temp.expect((select count(*) from post_quotes) > 0, 'there are no rows to guard');
  perform pg_temp.expect(pg_temp.raises('update post_quotes set n = n'), 'a row of post_quotes can be updated');
  perform pg_temp.expect(pg_temp.raises('delete from post_quotes'), 'a row of post_quotes can be deleted');
  perform pg_temp.expect(pg_temp.raises('truncate post_quotes'), 'post_quotes can be truncated');
end $$;

-- No API role reads or writes it.
do $$
declare who text; n bigint; wrote boolean;
begin
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    perform set_config('role', who, true);
    begin
      select count(*) into n from post_quotes;
    exception when insufficient_privilege then n := 0;
    end;
    begin
      insert into post_quotes (act, n, quoted) values (gen_random_uuid(), 1, gen_random_uuid());
      wrote := true;
    exception when others then wrote := false;
    end;
    perform tests.unbecome();
    perform pg_temp.expect(n = 0, who || ' can read post_quotes');
    perform pg_temp.expect(not wrote, who || ' can write post_quotes');
  end loop;
end $$;
