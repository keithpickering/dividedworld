-- A quote of words from inside a spoiler keeps the spoiler around them (supabase/migrations/0780_quotes_keep_spoilers.sql, #2815): the words of every case are held to the engine's in 0452-outcome-quotes-parity.sql; this
-- holds what stands around them: the walk's columns, the verdict on the quote, an edited and a forged target, who runs the functions, and a long post of nothing but spoilers.
-- kayfabb-sql: alone

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

do $$
declare
  c uuid := tests.character(tests.account('qks'), 'Qks');
  t uuid := tests.thread('Quotes keep spoilers');
  w record;
  p uuid;
  other uuid;
  q text;
  long_ text;
  took timestamptz;
  f text;
begin
  -- The walk: `marked` holds the edges, and no other column does. Asked for no source, it gives none.
  select * into w from bbcode_walk('a [spoiler=T]b[/spoiler] [ispoiler]c[/ispoiler]', null, '{}', true);
  perform pg_temp.expect(w.source = 'a T b c' and w.plain not like '%' || chr(64976) || '%', 'the source changed: ' || w.source);
  perform pg_temp.expect(w.marked = replace(E'a \n#BT#T\nb#C\n #Ic#C', '#', chr(64976)), 'the marks are wrong: ' || to_json(w.marked));
  perform pg_temp.expect(spoiler_spans(w.marked) = '[[2,3,5,false],[6,6,7,true]]', 'the spans are wrong: ' || spoiler_spans(w.marked)::text);
  select * into w from bbcode_walk('a [spoiler=T]b[/spoiler]', null);
  perform pg_temp.expect(w.marked is null and w.source is null, 'a walk asked for no source gave one');
  select * into w from bbcode_walk('', null, '{}', true);
  perform pg_temp.expect(w.marked = '' and w.source = '', 'an empty body has no marks');

  -- A quote that holds spoilers is read by the forged-quote check as it was: its title and its words, with no mark in them.
  p := tests.post(c, t, 'Look: [spoiler=Plot]The butler did it.[/spoiler] ok');
  select * into w from bbcode_walk('[quote=' || p || '][spoiler=Plot]The butler[/spoiler][/quote]', null, '{}', true);
  perform pg_temp.expect(w.held -> p::text = '[["Plot The butler"]]', 'the quote''s words are wrong: ' || w.held::text);
  perform pg_temp.expect(quote_forged('[quote=' || p || '][spoiler=…]butler did[/spoiler][/quote]', clock_timestamp()) = '{}', 'a quote that starts partway in is forged');
  perform pg_temp.expect(quote_forged('[quote=' || p || '][spoiler=Plot]butler did[/spoiler][/quote]', clock_timestamp()) = array[p], 'a title set before words it does not stand before is not forged');
  perform pg_temp.expect(quote_forged('[quote=' || p || '][spoiler=…]made up[/spoiler][/quote]', clock_timestamp()) = array[p], 'made up words in a spoiler are not forged');
  -- A player who takes the spoiler off by hand quotes real words, as before.
  perform pg_temp.expect(quote_forged('[quote=' || p || ']butler did[/quote]', clock_timestamp()) = '{}', 'the bare words are forged');

  q := outcome_quote(p, 200);
  perform pg_temp.expect(q = '[quote=' || p || E']Look: [spoiler=Plot]The butler did it.[/spoiler] ok[/quote]\n', 'the outcome quote lost the spoiler: ' || q);
  perform pg_temp.expect(quote_forged(q, clock_timestamp()) = '{}', 'the outcome quote is forged');

  -- A target whose own quote is forged: its spoilers are read with that verdict, as its source is. At the parser's cap a quote of a post forged elsewhere in the words is text, and any other is cut, so the two read apart.
  other := tests.post(c, t, 'said so');
  p := tests.post(c, t, 'I say [quote=' || other || ']never said[/quote] ' || repeat('[b]', 16) || '[quote=' || other || ']never said[/quote]' || repeat('[/b]', 16) || ' [ispoiler]hid[/ispoiler]');
  q := outcome_quote(p, 200);
  perform pg_temp.expect(q = '[quote=' || p || '][noparse]I say never said [quote=' || other || E']never said[/quote] [/noparse][ispoiler]hid[/ispoiler][/quote]\n', 'beside a forged quote the spoiler is lost: ' || coalesce(q, 'none'));

  -- Nobody but the functions that need them runs the new ones, and the walk is granted as it was.
  foreach f in array array['spoiler_spans(text)', 'quote_as_typed(text)', 'spoiler_kept(text,jsonb,integer,text)'] loop
    perform pg_temp.expect(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('service_role', f, 'execute'), f || ' is granted');
  end loop;
  f := 'bbcode_walk(text,uuid,uuid[],boolean,boolean)';
  perform pg_temp.expect(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute') and has_function_privilege('service_role', f, 'execute'), 'the walk''s grants changed');
  perform pg_temp.expect((select count(*) from pg_proc where proname = 'bbcode_walk') = 1, 'two walks stand');

  -- A post of nothing but spoilers, and the least room: every step of the cut is tried.
  long_ := repeat('[ispoiler]ab[/ispoiler][ispoiler]cd[/ispoiler]', 450);
  p := tests.post(c, t, long_);
  took := clock_timestamp();
  q := outcome_quote(p, 24);
  perform pg_temp.expect(clock_timestamp() - took < interval '1 second', 'the cut took ' || (clock_timestamp() - took));
  perform pg_temp.expect(q = '[quote=' || p || E'][ispoiler]ab…[/ispoiler][/quote]\n' and quote_forged(q, clock_timestamp()) = '{}', 'the crowded post gave ' || coalesce(q, 'none'));
end $$;
