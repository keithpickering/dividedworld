-- Who a doctored quote tells never says whose a veiled post is (#2747). No Act is touched, and nothing a player reads changes.
--
-- write_forged_framed (0393's, its newest definition: every migration replayed and pg_get_functiondef read) told the first five authors of the posts a doctored quote names, a post's place being its real author's. With a post
-- under a live author veil among them, whether the last was told said whose that post is: by one of the other authors, or by a character `framing` names, it took no place, and by anybody else it took one.
--
-- Now an Act acts_public serves without its real character takes a place of its own, whosever it is, as in quote_alerts (0691): also when its author is named in `framing`, and when its author is one no alert is written for (a character
-- that has not debuted). Its author is still told once, with a name or another post of theirs or without. Everything else stands as 0393 wrote it.
--
-- write_framed needs no change: it counts the ids of `framing` by the body's words and a character's debut, and reads no quoted post. Neither writer answers its caller anything, so the answer to a post says none of this.
-- Grants: a replaced function keeps the ones it had (no API role can run it). Ways out: no state is added. Cost: for each post in the verdict, one probe of post_veil_cover more.

begin;

create or replace function public.write_forged_framed(written uuid, acting uuid, framing uuid[]) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  p jsonb;
  forged uuid[];
  body text;
  told uuid[];
  ch uuid;
begin
  select a.payload into p from acts a where a.id = written;
  forged := act_forged(p);
  if cardinality(forged) = 0 then return; end if;
  body := p ->> 'body';
  -- write_framed's reading of `framing`: the first five, each id once, a debuted character the body names.
  told := coalesce(array(
    select t.id from unnest((coalesce(framing, '{}'::uuid[]))[1:5]) with ordinality t(id, n)
    where t.id is not null and exists (select 1 from characters c where c.id = t.id and c.debuted_at is not null) and position('user=' || lower(t.id::text) in lower(coalesce(body, ''))) > 0
    group by t.id order by min(t.n)), '{}'::uuid[]);
  for ch in
    -- Materialized, so that the veil is asked for once a post.
    with quoted as materialized (
      select a.id, a.character, u.o, c.debuted_at is not null and a.character <> all (told) as tellable,
             -- quote_alerts' test (0691), whole, so that the two stay one rule. Only posts and spins are read here, so its second half, a ballot's, answers for none of them.
             author_veil_covers(a.id) or (a.kind = 'ballot' and ballot_secret(a.target_act_id)) as hidden
      from unnest(forged) with ordinality u(id, o)
      join acts a on a.id = u.id and post_kind(a.kind)
      join characters c on c.id = a.character
    ),
    -- What takes a place: a hidden post always, on its own; any other by its author, where the author may be told and was not.
    placed as (select q.*, case when q.hidden then q.id else q.character end as place from quoted q where q.hidden or q.tellable),
    first_places as (select d.place from placed d group by d.place order by min(d.o) limit greatest(5 - cardinality(told), 0))
    select d.character from placed d where d.tellable and d.place in (select f.place from first_places f) group by d.character order by min(d.o)
  loop
    perform write_alert(ch, 'framed', null, written, acting);
  end loop;
end $$;

commit;
