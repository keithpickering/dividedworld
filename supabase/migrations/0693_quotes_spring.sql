-- Every quoted post's card can spring (docs/plans/2026-12-28-staff-quotes-plan.md, Task 3; design docs/plans/2026-12-28-staff-quotes-design.md). A quote springs the back of every post a post quotes (0689's post_quotes), not its
-- target's alone, and the write answers each spring. No Act is touched ("Append-only").
--
--   1. lock_for_quotes, lock_for_quote   0512's lock order for a list of quoted posts, each step one statement over all of them; lock_for_quote calls it with one.
--   2. bbcode_walk (0689)               asked for `every_quoted`, one more column, `excerpts`: each quoted Act's excerpt, from one walk.
--   3. staged_quotes, spring_quotes      new: the list a player's post will quote, known before the insert; and the springs after it, in the order quoted: `sprung`, and `sprungMore` where more than one did. One walk for every back.
--   4. post, start_thread, spin_written  lock the list, insert, spring. A new thread's and a spin's opening post spring too.
--   5. spring_facts, spring_traps        take that walk (`walked`; none, and they walk as before); a card lands on a `spin` as on a `post` (post_kind, 0540's spring_traps).
--   5b. land_refusal (0359)             no veil on a post its author's own back sprang on; and spring_traps ties no author to a post that an earlier spring of the write veiled.
--   6. write_staff_act                   springs come from the body's quotes, never the target; a target with a live No quote is kept.
--   7. acts_quote_guard                  a staff post's target is asked about only where the words quote it.
--   8. staff_quote_alert                 dropped (0691 kept it for one deploy).
--
-- Locks: the quoted posts that hold a live back, their author veils' plays, the characters, the board, the backs, the thread, the count rows, each in id order (backs by play). A start takes them before lock_board_start: that key is tried and
-- never waited for, but lock_board_closing waits for every shared holder, so a start that held it while it waited for a row the tick holds (a staff setter's count row) would deadlock with the tick. With the locks first, a start holds the key
-- only once its waits are over, and a start then refused writes and springs nothing.
-- Masks: a veiled post's setter's row is left alone, as before. spring_traps is asked only of posts whose back was locked, which every caller of a quote already learns from the springs it answers. Grants: none new; no API role runs the new functions.
-- Ways out: no state is added; a sprung card ends as a card does, and a back that stays set stays until its time or a take-back.
-- Cost at a busy instance's scale: a probe of face_down for each quoted post (at most a few hundred, a post's length), and locks and springs only for those that hold a back. A post with no quote and no target runs no walk. A write that springs walks its words once, however many backs it springs. Each back that lands costs about 35 ms on a developer's machine, so the cards' own stacks and the post's room bound it.

begin;

-- ---- 1. The locks ----

create function public.lock_for_quotes(poster uuid, in_thread uuid, in_board uuid, quoted uuid[]) returns uuid[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  locked uuid[];
  setters uuid[];
  seen uuid[];
  backed uuid[] := '{}';
begin
  -- The live backs seen now, which decide step 2b. A back that appears after this is found at step 3 without its 2b rows held, and does not spring on this write.
  seen := array(select f.play from face_down f where f.post = any (quoted) and f.ends_at > now()
                and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
                and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = f.play::text));
  if cardinality(seen) > 0 then
    -- The quoted posts that hold one of them first, `for share` (the lock order: post, then face_down, as place_set takes them; then the characters): a veil cast on such a post takes its row `for no key update`
    -- and then asks land_refusal whether a back of it has sprung, and lay_sprung asks whether the post is veiled when it lays the back's card. Held here, the two are laid one at a time, and whichever is second sees the
    -- first: the cast is refused for the spring, or the card is shown under the stand-in (post_veil_cards). 0304-post-veils.sql, race 13 (f).
    perform 1 from acts a where a.id in (select f.post from face_down f where f.play = any (seen)) order by a.id for share;
    -- The plays of the live author veils on those posts, held so an admin's end of one lands before this quote or after it, never between here and the spring.
    perform 1 from acts a where a.id in (select v.play from face_down f join post_veils_live v on v.post = f.post and v.veil = 'author' where f.play = any (seen)) order by a.id for share;
    -- The poster's row and that of every seen back's setter, in id order in one statement, whatever card a back holds: a sprung duel needs both characters' rows, and a cast takes both in id order, so taken after
    -- the poster's alone they could deadlock. The setter is the post's author. On a post under a live author veil the setter's row is left alone, since a quote that waited on it would time out who the author is; no
    -- duel springs there, and any other back springs as it did without the row. Asked for each post, in a statement after its veil's play is held.
    backed := array(select a.character from face_down f join acts a on a.id = f.play where f.play = any (seen) and not author_veiled(f.post));
    perform 1 from characters c where c.id = any (backed || poster) order by c.id for no key update;
    perform 1 from boards b where b.id = in_board for no key update;
  end if;
  -- Step 3: the quoted posts' live, unsprung backs, in `play` order, in one statement.
  select coalesce(array_agg(b.play), '{}'), coalesce(array_agg(b.setter), '{}') into locked, setters
  from (select f.play, a.character as setter from face_down f join acts a on a.id = f.play
        where f.post = any (quoted) and f.ends_at > now()
          and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
          and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = f.play::text)
        order by f.play for update of f) b;
  -- Step 4: the thread whose seq the insert takes; none for a thread not made yet.
  perform 1 from threads where id = in_thread for no key update;
  -- Step 5: the poster's count row and every setter's, by character, each made first where it is missing.
  insert into character_post_counts_base (character)
  select distinct c from unnest(setters || poster) c order by c on conflict do nothing;
  perform 1 from character_post_counts_base where character = any (setters || poster) order by character for update;
  -- Only a back seen before step 2b springs: one that appeared since stays set for the next quote.
  return array(select u from unnest(locked) u where u = any (seen));
end $$;
revoke all on function public.lock_for_quotes(uuid, uuid, uuid, uuid[]) from public, anon, authenticated, service_role;

-- One quoted post: the gift and play writers (0463) call it.
create or replace function public.lock_for_quote(poster uuid, in_thread uuid, quoting uuid) returns uuid[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  on_board uuid;
begin
  select t.board into on_board from threads t where t.id = in_thread;
  return lock_for_quotes(poster, in_thread, on_board, case when quoting is null then '{}'::uuid[] else array[quoting] end);
end $$;

-- ---- 2. bbcode_walk: every quoted post's excerpt in one walk ----

-- The type of its answer changes, so it is dropped and made again, with the same grants. Every caller reads its columns by name, and a call with four arguments resolves to it as before. It is 0689's definition with `every_quoted` and `excerpts`:
-- asked for, `excerpts` maps each Act the body quotes to the `excerpt` a call with that Act as `quoted` answers (an Act with no quote that such a call would keep has no key, which reads as ''). Not asked, it is null and the walk is as before.
drop function bbcode_walk(text, uuid, uuid[], boolean);

create function bbcode_walk(body text, quoted uuid, forged uuid[] default '{}', want_held boolean default false, every_quoted boolean default false)
returns table(plain text, excerpt text, quotes text[], unquoted text, held jsonb, source text, outer_quotes text[], excerpts jsonb)
language plpgsql immutable parallel safe set search_path = public, pg_temp as $$
declare
  -- The tag names of engine/bbcode/parse.ts: BBCODE_TAGS (openers), its closers, the ones that keep a count of how many are open (every tag that makes a frame),
  -- the block tags (BLOCK) that are text inside an inline spoiler, and the fonts (FONTS).
  openers constant text[] := array['b','i','u','s','color','size','url','img','code','quote','list','spoiler','ispoiler','video','youtube','center','left','right','hr','sub','sup','font','marquee','glow','shadow','rainbow','highlight','noparse'];
  closers constant text[] := array['b','i','u','s','color','size','url','quote','list','spoiler','ispoiler','video','youtube','center','left','right','sub','sup','font','marquee','glow','shadow','rainbow','highlight'];
  counted constant text[] := array['b','i','u','s','color','size','url','quote','list','spoiler','ispoiler','center','left','right','sub','sup','font','marquee','glow','shadow','rainbow','highlight'];
  blocks constant text[] := array['quote','code','list','spoiler','center','left','right','hr','video','youtube','marquee'];
  fonts constant text[] := array['verdana','arial','tahoma','trebuchet ms','georgia','times new roman','courier new','comic sans ms','impact'];
  named constant text[] := array['black','silver','gray','grey','white','maroon','red','purple','fuchsia','green','lime','olive','yellow','navy','blue','teal','aqua','orange','pink','brown','gold','cyan','magenta','violet','indigo','crimson','coral','salmon','turquoise','tan','khaki','beige'];
  max_depth constant int := 16;       -- MAX_DEPTH
  max_tag constant int := 2064;       -- MAX_TAG: MAX_URL_LENGTH (2048) + 16
  max_raw constant int := 2112;       -- the longest image or video contents the parser checks: MAX_URL_LENGTH + 64
  toks text[];
  n int;
  nxt_code int[];                     -- per token, the next token after it that is [/code], or 0
  nxt_img int[];                      -- the same for [/img]
  nxt_video int[];                    -- [/video]
  nxt_youtube int[];                  -- [/youtube]
  nxt_noparse int[];                  -- [/noparse]
  cum int[];                          -- characters up to and including each token
  seen_code int := 0;
  seen_img int := 0;
  seen_video int := 0;
  seen_youtube int := 0;
  seen_noparse int := 0;
  -- The output: out[1..oc] are the pieces written so far (a piece past oc is stale and is overwritten). The stack: frame 1 is the root. A frame that is not literal
  -- began at piece f_start, so its words are out[f_start + 1..oc]. A literal frame is an opener that became text, kept so its closer is text too; it owns nothing.
  out text[] := array[]::text[];
  oc int := 0;
  f_kind text[] := array['root'];     -- root, pass (words go up), sep (words dropped, one separator goes up), keep (a sep whose words also go to the excerpt), list, bareurl, literal
  f_name text[] := array[''];
  f_start int[] := array[0];
  f_depth int[] := array[0];
  f_home int[] := array[1];
  f_nodey boolean[] := array[false];  -- a node other than text and noparse was placed in this frame (a bare link is a link only around text alone, or one noparse alone)
  f_np int[] := array[0];             -- how many noparse nodes were placed in this frame
  f_npp int[] := array[0];            -- and how many pieces of out they took (a noparse's contents go in a token at a time)
  sp int := 1;
  cnt int[] := array_fill(0, array[22]);
  open_urls int := 0;
  open_isp int := 0;                  -- inline spoilers that are open and real
  t int := 1;
  unw int := 0;                       -- unwinding: 1 to a closer's name, 2 until no link is open, 3 to the end
  unw_name text;
  unw_raw text;
  links_closed boolean := false;
  tok text;
  b text;
  nm text;
  val text;
  qrest text;
  eq int;
  idx int;
  j int;
  k text;
  fname text;
  fstart int;
  matched boolean;
  cl text;
  want text;                          -- how a tag that opens is opened: pass, sep, list, bareurl; null when it is text
  contents text;
  vid text;
  piece text;
  core int;                          -- the length of contents up to its last character that is not a blank
  tail_len int;
  -- The excerpt (this migration): ex[1..xc] are the pieces of the quotes of `quoted`, kept = how many such quotes have closed, open_sep = real quotes and real links open (a quote
  -- is kept only with none open, so a quote inside another quote, or inside a link, is not found, as engine/bbcode/visible.ts excerptText does not find it).
  ex text[] := array[]::text[];
  xc int := 0;
  kept int := 0;
  open_sep int := 0;
  quoted_text text := lower(quoted::text);
  -- Every post's excerpt at once (0693, `every_quoted`): each kept quote is a '\n' and then its words, each piece beside the Act it quotes, ea[1..ec] and ew[1..ec]; a post's excerpt is its pieces joined, less the first '\n'.
  ea text[] := array[]::text[];
  ew text[] := array[]::text[];
  ec int := 0;
  -- Every real quote the walk makes a frame for, the Act it names (lowercase), in the order they open: qs[1..qc], written by index as out[] is, never appended to in the loop; the list is made distinct once, at the end.
  qs text[] := array[]::text[];
  qc int := 0;
  qact text;
  -- Who a post quotes (0689): the real quotes open, counted apart from open_sep, which also counts links; os[1..osc] are the Acts of those that open with none open, outer_quotes once made distinct.
  quote_open int := 0;
  os text[] := array[]::text[];
  osc int := 0;
  -- The body as written with every real quote cut out, from its opener to its closer (and to the end of the body when it never closes): dd is a difference array over the tokens,
  -- +1 at a dropped quote's opener and -1 after its last token, so the running sum says which tokens are inside a quote. Nested quotes sum, and the nesting costs nothing more.
  f_tok int[] := array[0];            -- per frame, the token its opener was
  dd int[];
  dn int := 0;
  ftok int;
  dend int;
  cut boolean;                        -- the quote being opened is a real one at the cap
  -- The version source and the quote texts (this migration): sr[1..sc] are the pieces of every word a reader sees, in the order the renderer draws them, as engine/bbcode/quoted.ts quoteWords reads them: no frame drops its
  -- words here (a quote's, a link's and code's all stay), a block edge is one '\n', and a cut (a real quote past the cap, not shown) is '\n' || cutc || '\n' with its words dropped. A piece past sc is stale and is overwritten.
  -- A real quote's words are the pieces of sr from where its frame began, nested quotes' words included, so each is joined once at its close and the walk stays one pass; hq[i] are the pieces of the i-th real quote
  -- (qs[i]), as a jsonb array, null for a cut. cutc is U+FDD0: a Postgres text cannot hold U+0000, and every word has it stripped, so only a cut puts one in the text.
  cutc constant text := chr(64976);
  sr text[] := array[]::text[];
  sc int := 0;
  hq jsonb[] := array[]::jsonb[];
  f_sstart int[] := array[0];         -- per frame, sc at its first word (a link's opener, or a quote's leading separator, is the piece at it or before it)
  f_q int[] := array[0];              -- per frame, its index in qs when it is a real quote with an Act, else 0
  f_cut boolean[] := array[false];    -- per frame, a cut
  fsstart int;
  fq int;
  fcut boolean;
  stitle text;
  qnorm text;
  qw text[] := array[]::text[];
  xn int;
  -- A mention (this migration): mentc marks a mention's piece of out (U+FDD1, a noncharacter, stripped from the body first as cutc is from every word) so the excerpt can give it as one separator as
  -- engine/bbcode/visible.ts excerptText does while the plain words give `@` and the typed name; mp is where its `[` stands, mm the match, me its last character, mu the token that character is in.
  mentc constant text := chr(64977);
  mp int;
  mm text[];
  me int;
  mu int;
  mrest text;
begin
  if body is null or body = '' then plain := ''; excerpt := ''; quotes := '{}'; unquoted := ''; held := '{}'::jsonb; source := case when want_held then '' end; outer_quotes := '{}'; excerpts := case when every_quoted then '{}'::jsonb end; return next; return; end if;
  if strpos(body, mentc) > 0 then body := replace(body, mentc, ''); end if;
  -- Tokens: a tag (`[`, no bracket, `]`), a lone `[`, or a run of text with no `[`.
  select array_agg(coalesce(m[1], m[2]) order by o) into toks
    from regexp_matches(body, '(\[[^\[\]]*\])|([^\[]+|\[)', 'g') with ordinality as r (m, o);
  n := coalesce(array_length(toks, 1), 0);
  nxt_code := array_fill(0, array[n]);
  nxt_img := array_fill(0, array[n]);
  nxt_video := array_fill(0, array[n]);
  nxt_youtube := array_fill(0, array[n]);
  nxt_noparse := array_fill(0, array[n]);
  cum := array_fill(0, array[n]);
  dd := array_fill(0, array[n + 2]);
  for j in reverse n..1 loop
    nxt_code[j] := seen_code;
    nxt_img[j] := seen_img;
    nxt_video[j] := seen_video;
    nxt_youtube[j] := seen_youtube;
    nxt_noparse[j] := seen_noparse;
    if length(toks[j]) between 6 and 10 and left(toks[j], 2) = '[/' then
      case lower(toks[j])
        when '[/code]' then seen_code := j;
        when '[/img]' then seen_img := j;
        when '[/video]' then seen_video := j;
        when '[/youtube]' then seen_youtube := j;
        when '[/noparse]' then seen_noparse := j;
        else null;
      end case;
    end if;
  end loop;
  for j in 1..n loop
    cum[j] := coalesce(cum[j - 1], 0) + length(toks[j]);
  end loop;

  loop
    -- Closing frames, one a pass.
    if unw <> 0 then
      if unw = 3 and sp = 1 then exit; end if;
      if unw = 2 and open_urls = 0 then unw := 0; links_closed := true; continue; end if;
      k := f_kind[sp]; fname := f_name[sp]; fstart := f_start[sp]; ftok := f_tok[sp]; fsstart := f_sstart[sp]; fq := f_q[sp]; fcut := f_cut[sp];
      matched := unw = 1 and fname = unw_name;
      idx := array_position(counted, fname);
      if idx is not null then cnt[idx] := cnt[idx] - 1; end if;
      if k <> 'literal' and fname = 'url' then open_urls := open_urls - 1; end if;
      if k <> 'literal' and fname = 'ispoiler' then open_isp := open_isp - 1; end if;
      if k = 'sep' or k = 'keep' then open_sep := open_sep - 1; end if;
      if (k = 'sep' or k = 'keep') and fname = 'quote' then quote_open := quote_open - 1; end if;
      sp := sp - 1;
      cl := case when matched then unw_raw end;
      if k = 'literal' then
        if matched then oc := oc + 1; out[oc] := unw_raw; if want_held then sc := sc + 1; sr[sc] := replace(unw_raw, cutc, ''); end if; end if;
      else
        if k = 'pass' then
          -- its words are already in place; a block edge closes with a separator
          if fname in ('center', 'left', 'right', 'marquee', 'spoiler', 'quote') then if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; end if;
        elsif k = 'list' then
          oc := oc + 1; out[oc] := E'\n';
          if want_held then sc := sc + 1; sr[sc] := E'\n'; end if;
        elsif k = 'sep' or k = 'keep' then
          -- A kept quote's words go to the excerpt first (nested real quotes and links in them are already one separator each, as in the plain output), one separator before each after the first.
          -- Kept quotes never nest, so each piece of out is copied at most once and the cost stays linear.
          if k = 'keep' and every_quoted and fq > 0 then
            ec := ec + 1; ea[ec] := qs[fq]; ew[ec] := E'\n';
            for j in fstart + 1..oc loop ec := ec + 1; ea[ec] := qs[fq]; ew[ec] := case when left(out[j], 1) = mentc then E'\n' else out[j] end; end loop;
          end if;
          if k = 'keep' and (not every_quoted or qs[fq] = quoted_text) then
            if kept > 0 then xc := xc + 1; ex[xc] := E'\n'; end if;
            kept := kept + 1;
            for j in fstart + 1..oc loop xc := xc + 1; ex[xc] := case when left(out[j], 1) = mentc then E'\n' else out[j] end; end loop;
          end if;
          oc := fstart + 1; out[oc] := E'\n';         -- drop its words, back to where it began
          if fname = 'quote' then
            -- its tokens, opener to the last one read (a closer that closed an outer frame to close this one is the outer frame's, so it stays)
            dend := case when unw = 1 and not matched then t - 2 else t - 1 end;
            dd[ftok] := dd[ftok] + 1; dd[dend + 1] := dd[dend + 1] - 1;
            if fcut then
              -- a cut is not shown: its words (and the cuts inside it) go, one cut mark stays between two separators
              if want_held then sc := fsstart; sc := sc + 1; sr[sc] := cutc; sc := sc + 1; sr[sc] := E'\n'; end if;
            else
              -- a real quote's words, normalized and split at each cut mark: its pieces
              if fq > 0 and want_held then
                -- Its pieces are copied out one at a time: a slice of sr would flatten the whole array at every close (quadratic in the quotes of a post), and this costs the quote's own size.
                xn := 0;
                for j in fsstart + 1..sc loop xn := xn + 1; qw[xn] := sr[j]; end loop;
                qnorm := quote_norm(array_to_string(qw[1 : xn], ''));
                hq[fq] := case when qnorm = '' then '[]'::jsonb
                  else to_jsonb(string_to_array(replace(replace(qnorm, ' ' || cutc, cutc), cutc || ' ', cutc), cutc)) end;   -- each piece trimmed: the blanks beside a cut mark go
              end if;
              if want_held then sc := sc + 1; sr[sc] := E'\n'; end if;
            end if;
          end if;
        else -- bareurl: a link only when closed, around nothing but text that is one good address (or one noparse alone); its opener is the piece before its start
          -- Its words are joined piece by piece and given up past the longest address: a slice of out would copy the whole array each time, and the words past that length cannot be an address.
          -- The parser trims the words before it checks their length, so the blanks that lead are not joined and a piece's trailing blanks do not count: it stops only once the words up to the last character that is not a blank pass the longest address, and then the trimmed words are too long whatever follows. Each piece is trimmed once, so the join stays bounded and linear.
          -- One noparse is a node, so it is the whole target only when nothing else was written in the frame: its pieces are the only ones after the opener.
          contents := ''; core := 0;
          if cl is not null and not f_nodey[sp + 1] and (f_np[sp + 1] = 0 or (f_np[sp + 1] = 1 and oc - fstart = f_npp[sp + 1])) then
            for j in fstart + 1..oc loop
              piece := out[j];
              if contents = '' then piece := regexp_replace(piece, '^[\u0009-\u000d    -     　﻿]+', ''); end if;
              if piece = '' then continue; end if;
              tail_len := length(regexp_replace(piece, '[\u0009-\u000d    -     　﻿]+$', ''));
              if tail_len > 0 then core := length(contents) + tail_len; end if;
              contents := contents || piece;
              if core > 2048 then exit; end if;
            end loop;
          end if;
          if cl is not null and not f_nodey[sp + 1] and (f_np[sp + 1] = 0 or (f_np[sp + 1] = 1 and oc - fstart = f_npp[sp + 1])) and bbcode_plain_url_ok(contents, array['http','https','mailto'], true) then
            oc := fstart; out[oc] := E'\n';
            if want_held then sr[fsstart] := ''; end if;   -- a link's words stay, its opener does not
          elsif cl is not null then
            oc := oc + 1; out[oc] := cl;
            if want_held then sc := sc + 1; sr[sc] := replace(cl, cutc, ''); end if;
          end if;
        end if;
        f_nodey[f_home[sp]] := true;
      end if;
      if matched then unw := 0; end if;
      continue;
    end if;
    if t > n then unw := 3; continue; end if;

    tok := toks[t];
    -- A mention (design section 1; engine/bbcode/parse.ts, where it is read in the main pass first, before this `[` is a tag opener or Markdown shorthand): a `[` whose `@` is the last character of the text just before it (the
    -- previous token, text), no ASCII letter or digit before that `@`, no link or inline spoiler open, and `[NAME](UUID)` from here by the grammar: NAME 1 to 40 characters with no `]`, line break or carriage return, UUID well formed in any
    -- case. The raw tags never reach this point, as they never reach the parser's. The match reads at most 85 characters (2 + 40 + 2 + 36 + 1) and only at a `[` that follows an `@`, so no body makes it quadratic. The `@` was
    -- written as text, so it is taken back from the piece before and the mention is one piece of its own: `@` and the typed name, marked so the excerpt gives a separator in its place; the source (every word a reader
    -- sees, engine/bbcode/quoted.ts) gives it one separator and none of its words, as quoteWords does: the drawn name is the character's current name, which the source cannot know. The tokens the mention spans are skipped, and what follows its `)` in the last of them is text.
    if t > 1 and left(tok, 1) = '[' and open_urls = 0 and open_isp = 0 and right(toks[t - 1], 1) = '@' then
      mp := cum[t - 1] + 1;
      if mp < 3 or substr(body, mp - 2, 1) !~ '[A-Za-z0-9]' then
        mm := regexp_match(substr(body, mp, 85), '^\[([^]\n\r]{1,40})\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)');
        if mm is not null then
          out[oc] := left(out[oc], -1);
          if want_held then sr[sc] := left(sr[sc], -1); sc := sc + 1; sr[sc] := E'\n'; end if;
          oc := oc + 1; out[oc] := mentc || '@' || mm[1];
          f_nodey[f_home[sp]] := true;
          me := mp + length(mm[1]) + 39;                 -- the `)`: [ name ] ( uuid ) is length(name) + 40 characters from the `[`
          mu := t;
          while cum[mu] < me loop mu := mu + 1; end loop;
          mrest := substr(toks[mu], me - cum[mu - 1] + 1);
          if mrest <> '' then oc := oc + 1; out[oc] := mrest; if want_held then sc := sc + 1; sr[sc] := replace(mrest, cutc, ''); end if; end if;
          t := mu + 1;
          continue;
        end if;
      end if;
    end if;
    -- Text, a lone `[`, and a tag the parser does not read: the words as written.
    if length(tok) < 2 or left(tok, 1) <> '[' then oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue; end if;
    b := substr(tok, 2, length(tok) - 2);
    if b = '' or length(b) > max_tag or (length(b) > max_tag / 2 and bbcode_plain_u16len(b) > max_tag) then
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue;
    end if;
    val := null;
    qrest := null;
    if b = '*' then
      nm := '*';
    elsif left(b, 1) = '/' then
      nm := lower(substr(b, 2));
      if not (nm = any (closers)) then oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue; end if;
      -- A closer with nothing open to close is text; otherwise it closes the nearest opener of its name and what was opened inside it. Inside an inline spoiler the closer of a block tag
      -- or a link is text, and a [/video] or [/youtube] is always text (no frame of either is ever open).
      t := t + 1;
      if (open_isp > 0 and (nm = any (blocks) or nm = 'url')) or nm in ('video', 'youtube') or cnt[array_position(counted, nm)] = 0 then
        oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if;
      else
        unw := 1; unw_name := nm; unw_raw := tok;
      end if;
      continue;
    elsif left(b, 5) ~ '^[qQ][uU][oO][tT][eE]$' and (length(b) = 5 or substr(b, 6, 1) = '=' or substr(b, 6, 1) ~ '^[\u0009-\u000d    -     　﻿]$') then
      nm := 'quote';
      qrest := substr(b, 6);
    else
      eq := strpos(b, '=');
      nm := lower(case when eq = 0 then b else left(b, eq - 1) end);
      if not (nm = any (openers)) then oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue; end if;
      if eq > 0 then
        val := substr(b, eq + 1);
        if length(val) >= 2 and left(val, 1) = '"' and right(val, 1) = '"' then val := substr(val, 2, length(val) - 2); end if;
      end if;
    end if;

    if open_isp > 0 and nm <> '*' and (nm = any (blocks) or nm = 'url' or nm = 'ispoiler') then
      -- A block tag, a link or another inline spoiler inside an inline spoiler is the words as written (the spoiler is a button, and a button holds nothing interactive).
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue;
    end if;

    if nm = '*' then
      -- An item marker is one only directly inside a list; elsewhere it is text.
      oc := oc + 1;
      if f_kind[f_home[sp]] = 'list' then out[oc] := E'\n'; if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; else out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; end if;
      t := t + 1; continue;
    elsif nm = 'hr' then
      -- A rule is a leaf with no closer; with an attribute it is text.
      oc := oc + 1;
      if val is null then out[oc] := E'\n'; if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; f_nodey[f_home[sp]] := true; else out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; end if;
      t := t + 1; continue;
    elsif nm = 'code' then
      -- Raw up to the closing tag; with none, or an attribute, only the opener is text.
      if val is null and nxt_code[t] > 0 then
        oc := oc + 1; out[oc] := E'\n'; f_nodey[f_home[sp]] := true;
        if want_held then sc := sc + 1; sr[sc] := E'\n'; end if;
        for idx in t + 1..nxt_code[t] - 1 loop if want_held then sc := sc + 1; sr[sc] := replace(toks[idx], cutc, ''); end if; end loop;
        if want_held then sc := sc + 1; sr[sc] := E'\n'; end if;
        t := nxt_code[t] + 1; continue;
      end if;
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue;
    elsif nm = 'noparse' then
      -- Raw up to the closing tag, its contents one node of the post's own words as written (none at all when empty); with no closer, or an attribute, only the opener is text.
      j := nxt_noparse[t];
      if val is null and j > 0 then
        if j > t + 1 then
          -- Its tokens go in piece by piece (a substr of the body would walk to its offset each time, and a slice of toks would copy it), and are joined once at the end.
          for idx in t + 1..j - 1 loop oc := oc + 1; out[oc] := toks[idx]; if want_held then sc := sc + 1; sr[sc] := replace(toks[idx], cutc, ''); end if; end loop;
          f_np[f_home[sp]] := f_np[f_home[sp]] + 1;
          f_npp[f_home[sp]] := f_npp[f_home[sp]] + (j - t - 1);
        end if;
        t := j + 1; continue;
      end if;
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue;
    elsif nm = 'img' then
      j := nxt_img[t];
      if val is null and j > 0 and cum[j - 1] - cum[t] <= max_raw then
        contents := '';                               -- joined token by token, since a slice of toks would copy the whole array each time; the check above bounds it
        for idx in t + 1..j - 1 loop contents := contents || toks[idx]; end loop;
        if bbcode_plain_u16len(contents) <= max_raw and bbcode_plain_url_ok(contents, array['http','https'], false) then
          oc := oc + 1; out[oc] := E'\n'; if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; f_nodey[f_home[sp]] := true; t := j + 1; continue;
        end if;
      end if;
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue;
    elsif nm = 'video' or nm = 'youtube' then
      -- Taken as an image is; the contents (trimmed) must be an address videoOf has a player for, or for [youtube] a bare id. Otherwise only the opener is text.
      j := case when nm = 'video' then nxt_video[t] else nxt_youtube[t] end;
      if val is null and j > 0 and cum[j - 1] - cum[t] <= max_raw then
        contents := '';
        for idx in t + 1..j - 1 loop contents := contents || toks[idx]; end loop;
        if bbcode_plain_u16len(contents) <= max_raw then
          vid := bbcode_plain_trim(contents);
          if vid <> '' and ((nm = 'youtube' and vid ~ '^[A-Za-z0-9_-]{11}$') or bbcode_plain_video_ok(vid) is true) then
            oc := oc + 1; out[oc] := E'\n'; if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; f_nodey[f_home[sp]] := true; t := j + 1; continue;
          end if;
        end if;
      end if;
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; t := t + 1; continue;
    end if;

    want := null;
    if nm in ('b','i','u','s','ispoiler','center','left','right','sub','sup','marquee','rainbow') then
      if val is null then want := 'pass'; end if;
    elsif nm = 'color' then
      if val is not null and (lower(val) = any (named) or lower(val) ~ '^#([0-9a-f]{3}|[0-9a-f]{6})$') then want := 'pass'; end if;
    elsif nm = 'size' then
      if val is not null and val ~ '^[1-7]$' then want := 'pass'; end if;
    elsif nm = 'quote' then
      want := case bbcode_plain_quote_head(qrest) when 'real' then 'sep' when 'counterfeit' then 'pass' end;
      -- A real quote of a forged post (the Act's verdict, `forged`) is a counterfeit, parse.ts's `forged`: its words are the post's own, in plain and in unquoted and in the source, and it is no real quote, so it is
      -- never in quotes, the excerpt or held, and past the cap it is text as any counterfeit is. A forged post's every quote in the body is one, each by its Act id in any letters.
      if want = 'sep' and coalesce(bbcode_plain_quote_act(qrest)::uuid = any (forged), false) then want := 'pass'; end if;
      -- A real quote of the Act asked for (of any Act, where every excerpt is asked for), with no real quote or real link open, is kept: cut from the plain output as any real quote is, and its words go to the excerpt.
      if want = 'sep' and open_sep = 0 and (every_quoted or (quoted is not null and bbcode_plain_quote_act(qrest) = quoted_text)) then want := 'keep'; end if;
    elsif nm = 'spoiler' then
      if val is null or bbcode_plain_u16len(bbcode_plain_trim(val)) <= 80 then want := 'pass'; end if;
    elsif nm = 'font' then
      if val is not null and lower(bbcode_plain_trim(val)) = any (fonts) then want := 'pass'; end if;
    elsif nm in ('glow','shadow','highlight') then
      if val is null or lower(val) = any (named) or lower(val) ~ '^#([0-9a-f]{3}|[0-9a-f]{6})$' then want := 'pass'; end if;
    elsif nm = 'list' then
      if val is null or val = '1' then want := 'list'; end if;
    elsif nm = 'url' then
      if val is null then
        want := 'bareurl';
      elsif bbcode_plain_url_ok(val, array['http','https','mailto'], true) then
        want := 'sep';
      end if;
      -- A link opened while another is open closes the open one first, with whatever was opened inside it.
      if want is not null and open_urls > 0 and not links_closed then unw := 2; continue; end if;
    end if;
    links_closed := false;

    -- A real quote whose home is at the cap is cut, not text (parse.ts openCut): a frame like any real quote's, a sep and never the excerpt's keep (what is not shown is not excerpted), so its Act is in
    -- quotes, its words are dropped from plain and from unquoted, and a real quote inside it is a frame the same way. Every other opener past the cap, a counterfeit quote included, is text.
    cut := nm = 'quote' and want in ('sep', 'keep') and f_depth[f_home[sp]] >= max_depth;
    if cut then want := 'sep'; end if;

    if want is null or (f_depth[f_home[sp]] >= max_depth and not cut) then
      -- An opener that is text, kept on the stack so its closer is text too.
      oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if;
      sp := sp + 1;
      f_kind[sp] := 'literal'; f_name[sp] := nm; f_start[sp] := 0;
      f_depth[sp] := f_depth[sp - 1]; f_home[sp] := f_home[sp - 1]; f_nodey[sp] := false; f_np[sp] := 0; f_npp[sp] := 0; f_tok[sp] := t; f_q[sp] := 0;
    else
      -- A list puts a separator before its words, and a bare link its opener (given back as text if it is not a link), so each is the piece before the frame's start.
      if want = 'list' then oc := oc + 1; out[oc] := E'\n'; if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; elsif want = 'bareurl' then oc := oc + 1; out[oc] := tok; if want_held then sc := sc + 1; sr[sc] := replace(tok, cutc, ''); end if; end if;
      sp := sp + 1;
      f_kind[sp] := want; f_name[sp] := nm; f_start[sp] := oc;
      f_depth[sp] := f_depth[f_home[sp - 1]] + 1; f_home[sp] := sp; f_nodey[sp] := false; f_np[sp] := 0; f_npp[sp] := 0; f_tok[sp] := t; f_q[sp] := 0;
      -- a block edge opens with a separator in the source, a spoiler with its title between two (the default title when it has none, as the parser shows it)
      if nm in ('center', 'left', 'right', 'marquee', 'quote') then
        if want_held then sc := sc + 1; sr[sc] := E'\n'; end if;
      elsif nm = 'spoiler' then
        stitle := coalesce(nullif(bbcode_plain_trim(val), ''), 'Spoiler');
        if want_held then sc := sc + 1; sr[sc] := E'\n'; end if; if want_held then sc := sc + 1; sr[sc] := replace(stitle, cutc, ''); end if; if want_held then sc := sc + 1; sr[sc] := E'\n'; end if;
      end if;
      if nm = 'url' then open_urls := open_urls + 1; end if;
      if nm = 'ispoiler' then open_isp := open_isp + 1; end if;
      if want = 'sep' or want = 'keep' then open_sep := open_sep + 1; end if;
      -- A real quote that made a frame (one past max_depth is a cut, and is here): its Act.
      if nm = 'quote' and (want = 'sep' or want = 'keep') then
        qact := bbcode_plain_quote_act(qrest);
        if qact is not null then qc := qc + 1; qs[qc] := qact; f_q[sp] := qc; end if;
        if qact is not null and quote_open = 0 then osc := osc + 1; os[osc] := qact; end if;
        quote_open := quote_open + 1;
      end if;
    end if;
    f_sstart[sp] := sc; f_cut[sp] := coalesce(cut, false);
    cnt[array_position(counted, nm)] := cnt[array_position(counted, nm)] + 1;
    t := t + 1;
  end loop;
  plain := replace(array_to_string(out[1 : oc], ''), mentc, '');
  excerpt := array_to_string(ex[1 : xc], '');
  oc := 0;
  for j in 1..n loop
    dn := dn + dd[j];
    if dn <= 0 then oc := oc + 1; out[oc] := toks[j]; end if;
  end loop;
  unquoted := array_to_string(out[1 : oc], '');
  -- Each Act once, at the place it first opens.
  quotes := coalesce((select array_agg(d.x order by d.o) from (select distinct on (u.x) u.x, u.o from unnest(qs[1 : qc]) with ordinality u(x, o) order by u.x, u.o) d), '{}');
  outer_quotes := coalesce((select array_agg(d.x order by d.o) from (select distinct on (u.x) u.x, u.o from unnest(os[1 : osc]) with ordinality u(x, o) order by u.x, u.o) d), '{}');
  source := case when want_held then quote_norm(array_to_string(sr[1 : sc], '')) end;
  -- Each Act's quotes, in the order their openers stand. A cut's Acts are not shown and have no pieces: its slot in hq stays null (a gap, when a real quote opens after it), and the filter drops it.
  held := case when want_held then coalesce((select jsonb_object_agg(g.a, g.q) from (
    select u.a, jsonb_agg(h.p order by u.o) q from unnest(qs[1 : qc]) with ordinality u(a, o) join unnest(hq) with ordinality h(p, o) on h.o = u.o where h.p is not null group by u.a
  ) g), '{}'::jsonb) else '{}'::jsonb end;
  if every_quoted then
    excerpts := coalesce((select jsonb_object_agg(g.a, substr(g.e, 2)) from (select u.a, string_agg(u.w, '' order by u.o) e from unnest(ea[1 : ec], ew[1 : ec]) with ordinality u(a, w, o) group by u.a) g), '{}'::jsonb);
  end if;
  return next;
  return;
end
$$;
revoke execute on function bbcode_walk(text, uuid, uuid[], boolean, boolean) from public, anon;
grant execute on function bbcode_walk(text, uuid, uuid[], boolean, boolean) to authenticated, service_role;

-- ---- 3. The list, and the springs ----

-- What a player's post will quote (post_quotes_of), asked before the insert. The verdict on its quotes is staged here for acts_forged_quotes, so the search, up to a tenth of a second, runs once and before any lock. The setting is read only where
-- the body has a quote, as forged_verdict_stage returns early otherwise and an older value could be there.
create function public.staged_quotes(body text, target uuid) returns uuid[]
language plpgsql set search_path = public, pg_temp as $$
declare
  verdict uuid[] := '{}';
begin
  perform forged_verdict_stage(body);
  if coalesce(body ~* '\[quote=', false) then
    verdict := coalesce(string_to_array(nullif(split_part(current_setting('kayfabb.forged_verdict', true), '|', 4), ''), ',')::uuid[], '{}');
  end if;
  return post_quotes_of(body, target, verdict, false);
end $$;
revoke all on function public.staged_quotes(text, uuid) from public, anon, authenticated, service_role;

-- The springs of the posts `written` quotes, in the order it quotes them, as keys to merge into the writer's answer: `sprung` the first, `sprungMore` the rest. Only a back this write locked springs, so nothing held asks nothing:
-- spring_traps reads a null `held` as any back. Only a quoted post with a held back is asked, since a post can quote several hundred. Volatile, so each spring reads what the one before it did: the room on the post and a card's stack hold as for any two plays.
create function public.spring_quotes(written uuid, held uuid[]) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  q record;
  got jsonb;
  first_one jsonb;
  more jsonb := '[]';
  walked jsonb;
begin
  if coalesce(cardinality(held), 0) = 0 then return '{}'; end if;
  -- The written words are walked once, for every back's Says and Quotes (spring_facts, 7): a walk for each back would cost the body's length times the backs.
  select jsonb_build_object('plain', w.plain, 'unquoted', w.unquoted, 'excerpts', w.excerpts) into walked
  from acts a, bbcode_walk(a.payload ->> 'body', null, act_forged(a.payload), every_quoted => true) w where a.id = written;
  for q in select p.quoted from post_quotes p where p.act = spring_quotes.written and p.quoted in (select f.post from face_down f where f.play = any (spring_quotes.held)) order by p.n loop
    got := spring_traps('quote', q.quoted, spring_quotes.written, held => spring_quotes.held, walked => walked);
    if got is null then continue; end if;
    if first_one is null then first_one := got; else more := more || jsonb_build_array(got); end if;
  end loop;
  if first_one is null then return '{}'; end if;
  return jsonb_build_object('sprung', first_one) || case when jsonb_array_length(more) > 0 then jsonb_build_object('sprungMore', more) else '{}'::jsonb end;
end $$;
revoke all on function public.spring_quotes(uuid, uuid[]) from public, anon, authenticated, service_role;

-- ---- 4. The player's writers ----

CREATE OR REPLACE FUNCTION public.post(in_thread uuid, through uuid, body text, quoting uuid DEFAULT NULL::uuid, framing uuid[] DEFAULT '{}'::uuid[], poll jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_board uuid;
  written uuid;
  sprung jsonb;
  locked uuid[];
  quotes uuid[];
begin
  perform acting(through);
  perform not_banned(through);
  perform within('body', body, 'postMaxLength');
  select board into on_board from threads where id = in_thread;
  if on_board is null then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform not_the_systems(on_board);
  perform not_barred(through, on_board);
  perform not_locked_out(through, in_thread);
  if quoting is not null and not exists (select 1 from acts where id = quoting) then raise exception 'there is no such Act to quote' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- What it quotes, and the quotes' verdict, before any lock (the search may take a tenth of a second, and a thread's row held for it would stop every other post of the thread).
  quotes := staged_quotes(body, quoting);
  -- Steps 3 to 5 of the lock order, for the quoted posts' backs.
  locked := lock_for_quotes(through, in_thread, on_board, quotes);
  -- Asked again now the quoted posts' row locks are held: a Move that sprang a lockout on this post while this reply waited on that lock has committed by now, and the reply it would have quoted is refused.
  perform not_locked_out(through, in_thread);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'post', in_thread, quoting, jsonb_build_object('body', body)) returning id into written;
  if poll is not null then perform poll_written(written, through, poll); end if;
  -- Every quoted post's back that this post locked springs.
  sprung := spring_quotes(written, locked);
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return act_projection(written) || sprung;
end $function$;

CREATE OR REPLACE FUNCTION public.start_thread(board_slug text, through uuid, title text, body text, framing uuid[] DEFAULT '{}'::uuid[], poll jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_board uuid;
  made uuid;
  written uuid;
  quotes uuid[];
  locked uuid[];
  sprung jsonb;
begin
  perform acting(through);
  perform not_banned(through);
  perform within('title', title, 'titleMaxLength');
  perform within('body', body, 'postMaxLength');
  -- What the opening post quotes, and the quotes' verdict, before any lock.
  quotes := staged_quotes(body, null);
  select id into on_board from boards where slug = board_slug;
  if on_board is null then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform not_the_systems(on_board);
  -- The locks of the lock order, before lock_board_start (see this migration's head), and always: the poster's count row is then taken before the thread's row in every start.
  locked := lock_for_quotes(through, null, on_board, quotes);
  -- Shared, and in a statement before the check, so the check's snapshot is made once a closing move on this board has committed (or none is open): the thread is never stored on a board that is closing.
  perform lock_board_start(on_board);
  perform not_closed(on_board);
  perform not_barred(through, on_board);
  insert into threads (board, title) values (on_board, title) returning id into made;
  insert into acts (character, kind, thread, payload) values (through, 'post', made, jsonb_build_object('body', body)) returning id into written;
  if poll is not null then perform poll_written(written, through, poll); end if;
  sprung := spring_quotes(written, locked);
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written)) || sprung;
end $function$;

CREATE OR REPLACE FUNCTION public.spin_written(origin uuid, through uuid, title text, body text, check_bar boolean, framing uuid[], at_post uuid DEFAULT NULL::uuid, board_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_board uuid;
  made uuid;
  written uuid;
  o record;
  quotes uuid[];
  locked uuid[];
  sprung jsonb;
begin
  perform within('title', title, 'titleMaxLength');
  perform within('body', coalesce(body, ''), 'postMaxLength', true);
  -- What the opening post quotes, and the quotes' verdict, before any lock. The origin is not a quote: a spin springs what its words quote alone.
  quotes := staged_quotes(coalesce(body, ''), null);
  on_board := spin_board(origin);
  if on_board is null then raise exception 'there is no such Act to spin from' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  select a.id, a.kind, a.payload, a.target_act_id into o from acts a where a.id = origin;
  if o.kind = 'poll_close' then raise exception 'spin the poll' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if o.kind = 'poll' and (o.payload ? 'removed' or latest_poll(o.target_act_id) is distinct from o.id) then
    raise exception 'that poll was replaced' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if o.kind = 'ballot' and ballot_secret(o.target_act_id) then raise exception 'a secret ballot cannot be spun' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- A named board, as start_thread checks one (the origin was told of first). No board is today's board, spin_board's answer above.
  if board_slug is not null then
    select b.id into on_board from boards b where b.slug = board_slug;
    if on_board is null then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
    -- Named by the board's own name (a rename in force shows), never The System's: engine/ui/voice.ts holds that a player's string names no one.
    if exists (select 1 from boards b where b.id = on_board and b.is_system) then
      raise exception '% is the staff''s own board; pick another board', coalesce((select n.name from boards_now n where n.id = on_board), 'this board') using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
  end if;
  -- The post a spin is pressed at: a post by the character a landed, live play was cast on. Public facts only; one sentence for every predicate that fails.
  if at_post is not null then
    if not exists (
      select 1 from acts k join play_reach r on r.play = k.id join acts p on p.id = at_post
      where k.id = origin and k.kind = 'card' and not (k.payload ? 'caught')
        and r.reach = 'character' and post_kind(p.kind) and shown_author(p.id, p.character) = r.character
        and r.ends_at > now()
        and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = k.id)
    ) then raise exception 'that card is not on that post' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  end if;
  locked := lock_for_quotes(through, null, on_board, quotes);
  -- In start_thread's order: the quotes' locks first; then shared, in a statement before the check, so the check's snapshot is made once a closing move on this board has committed (or none is open).
  perform lock_board_start(on_board);
  perform not_closed(on_board);
  if check_bar then perform not_barred(through, on_board); end if;
  insert into threads (board, title, origin_act_id) values (on_board, title, origin) returning id into made;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'spin', made, origin,
          jsonb_build_object('title', title, 'body', coalesce(body, '')) || case when at_post is not null then jsonb_build_object('at', at_post) else '{}'::jsonb end)
  returning id into written;
  sprung := spring_quotes(written, locked);
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written)) || sprung;
end $function$;

-- ---- 5. A card lands on a spin, and the walk handed down ----

-- spring_facts takes the walk spring_quotes made, and spring_traps hands it through. Each gains a last argument, so the old one is dropped (two would be ambiguous); neither has a grant, and every call of the old shape resolves to the new.
drop function public.spring_facts(face_down, text, uuid, text);

CREATE FUNCTION public.spring_facts(fd face_down, trigger text, by_act uuid, incoming_card text, walked jsonb DEFAULT NULL::jsonb)
 RETURNS spring_facts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  f spring_facts;
  k card_kinds%rowtype;
  named text;
  in_character integer;
  in_thread integer;
  in_board integer;
  walked_plain text;
  raw_body text;
  raw_forged uuid[];
  walked_excerpt text;
  ic card_kinds%rowtype;
  m jsonb;
  ic_rank integer;
  up_rank integer;
  own_rank integer;
  flavor_ok boolean;
  matched boolean;
  quoter_staff boolean;
  setter_banned timestamptz;
  quoter_banned timestamptz;
  setter_busy boolean;
  quoter_busy boolean;
  veiled boolean;
  wards integer;
  quoter_waiting boolean;
begin
  -- 1. The setter's character, and what decides whether it can act (retired, not debuted) and whether it is staff.
  select a.character into f.setter_character from acts a where a.id = fd.play;
  select c.retired_at, c.debuted_at, c.staff is not null into f.setter_retired, f.setter_debuted, f.setter_staff from characters c where c.id = f.setter_character;
  -- 2. The back's card kind.
  select * into k from card_kinds x where x.key = fd.card;
  f.kind_play := case when k.gone_at is null then k.play end; f.kind_trap := case when k.gone_at is null then k.trap end; f.kind_stack := k.stack; f.kind_seeded := k.seeded;
  f.kind_skim := k.skim is not null; f.kind_scores := k.scores_as; f.kind_veil := k.veil; f.kind_duel := k.duel is not null;
  f.reach := coalesce(k.reaches[1], 'post');
  -- 3. The Act that met the back: its kind, character, thread, board and words, and the thread's first post (a board card is written in a thread on the board, which a Act on it always has). For a cast
  -- or a visit by_act is not a post, or not yet written, and these find what they find.
  select a.kind, a.character, a.thread, case when coalesce(version_hidden(a.id), false) then null else a.payload ->> 'body' end, act_forged(a.payload), t.board into f.by_kind, f.by_character, f.by_thread, raw_body, raw_forged, f.by_board
  from acts a left join threads t on t.id = a.thread where a.id = by_act;
  select a.id into f.first_post from acts a where a.thread = f.by_thread and a.seq = 1 and post_kind(a.kind);
  -- 4. The stack at the would-be target and reach, for every reach: the plays of the card still up on the Act (a post's), the layer to go on from, and the plays of it still up on
  -- the Act's character, thread and board (a play beyond a post's), counted as place_cast counts them. Which reach the card takes is then a choice among values already read.
  f.target := case f.reach when 'post' then by_act when 'character' then f.by_character when 'thread' then f.by_thread else f.by_board end;
  -- Each play found is asked whether an admin ended it, whatever card it is (card_ended is a read of its own, and the subquery cannot be flattened away, so it is made for every play found and not only
  -- for the ones of this back's card): which card is counted is chosen after the reads.
  select count(*) filter (where l.card is not distinct from fd.card and (l.ends is null or l.ends > now()) and not l.ended and not l.cleared_for_good),
         greatest(coalesce(max(l.layer) filter (where l.card is not distinct from fd.card), 0), count(*) filter (where l.card is not distinct from fd.card)) + 1,
         count(*) filter (where l.card is not distinct from fd.card and (l.ends is null or l.ends > now()) and not l.ended and not l.cleared_for_good and l.quadrant is not distinct from (fd.config ->> 'quadrant'))
    into f.up, f.layer, f.quadrant_up
  from (select k2.payload ->> 'card' as card, (k2.payload ->> 'ends')::timestamptz as ends, (k2.payload ->> 'layer')::integer as layer, card_ended(k2.id) as ended,
               k2.payload #>> '{config,quadrant}' as quadrant,
               -- A play of a card that clears for good, cleared for every version of the post, holds no place in the stack (place_cast counts it the same way); the layer still counts it. Asked only of plays of the card counted (fd.card), so the probe is not run for the post's other plays.
               coalesce(ck.clears_for_good, false) and k2.payload ->> 'card' = fd.card and effect_cleared(k2.id, null) as cleared_for_good
        from acts k2 left join card_kinds ck on ck.key = k2.payload ->> 'card' where k2.kind = 'card' and k2.target_act_id = by_act and not (k2.payload ? 'caught') and coalesce(k2.payload ->> 'reach', 'post') = 'post' offset 0) l;
  f.quadrant_ok := (fd.config ->> 'quadrant') = any (array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative']);
  -- The window a scored-as play would name, and whether the quoting character already has a class named for it: a play of any scored-as card made at or after the last settled window's end, not ended.
  select w.opens, w.closes, w.why into f.window_opens, f.window_closes, f.window_why from scored_as_window(now()) w;
  f.class_ok := exists (select 1 from class_kinds ck where ck.key = fd.config ->> 'class');
  select count(*) filter (where l.card = fd.card and not l.ended and l.character = f.by_character), count(*) filter (where l.card = fd.card and not l.ended and l.thread = f.by_thread),
         count(*) filter (where l.card = fd.card and not l.ended and l.board = f.by_board),
         count(*) filter (where l.scores and not l.ended and l.character = f.by_character and l.at >= (select max(x.ends_at) from settlements x)) > 0,
         -- The live Wards on the quoting character that would turn this card away, counted here (for 6c) and not asked of ward_refusal: it asks card_ended only of a Ward that covers the card, so how long it
         -- took would say what the card is. Here every play found is asked already. What covers is wards_against's test (0400), and 0512's test holds the two to one answer.
         count(*) filter (where l.ward and not l.ended and l.character = f.by_character)
    into in_character, in_thread, in_board, f.class_taken, wards
  from (select k2.payload ->> 'card' as card, r.character, r.thread, r.board, card_ended(r.play) as ended, k2.created_at as at, coalesce(ck.scores_as, false) as scores,
               coalesce(ck.gimmick ->> 'kind' = 'ward' and (rarity_rank(k.rarity) <= rarity_rank(ck.gimmick ->> 'upTo') or coalesce(ck.gimmick -> 'flavors' ? k.alignment, false) or coalesce(ck.gimmick -> 'cards' ? k.key, false)), false) as ward
        from play_reach r join acts k2 on k2.id = r.play left join card_kinds ck on ck.key = k2.payload ->> 'card'
        where r.ends_at > now() and (r.character = f.by_character or r.thread = f.by_thread or r.board = f.by_board) offset 0) l;
  f.reach_up := case f.reach when 'character' then in_character when 'thread' then in_thread else in_board end;
  -- 4b. Whether a live ward Gimmick on the Act turns the card away: place_cast turns a cast away by the same test (ward_refusal), and a Move does not land through it either.
  f.warded := ward_refusal('post', by_act, k) is not null;
  -- 4c. What the card's landing refuses on the Act (land_refusal): the same reads, from public facts, for every back whatever it holds. A Move that is refused here does not land and its back stays set.
  f.land_why := land_refusal(k, by_act, fd.config);
  -- 4d. Whether the Act has room for the card's effect: a card that draws takes a slot there, as place_cast asks of any play (post_room_words). A card that draws nothing always has room. The Act's room is read
  -- for every back whatever it holds, first and on its own, so that whether the probe runs (and how long the read takes) never turns on whether the hidden card draws; only the answer does, as the design accepts.
  f.room := post_room_words(by_act) is null;
  f.room := f.room or not coalesce(k.draws_effect, false);
  -- 5. A board's live card, whatever the card's reach.
  select max(r.ends_at) into f.live_board from play_reach r where r.board = f.by_board and r.ends_at > now() and not card_ended(r.play);
  -- 6. The named catch (a back with none reads its own card's row, so the read finds one row either way: a null key would be a read of nothing), compared with the incoming card.
  select x.key into named from card_kinds x where x.key = coalesce(fd.catches, fd.card);
  -- 6b. The back's match, and the incoming card's printed row, for every back whatever it holds (a back with no match reads the same row and asks the same questions of an empty one): the card's
  -- flavor in the match's `flavors`, its rarity at or below the match's `upTo` and at or below the back's own card's. A cast back springs on the card it names or on one its match holds.
  select * into ic from card_kinds x where x.key = incoming_card;
  m := case when jsonb_typeof(k.trap -> 'match') = 'object' then k.trap -> 'match' else '{}'::jsonb end;
  ic_rank := rarity_rank(ic.rarity); up_rank := rarity_rank(coalesce(m ->> 'upTo', 'legendary')); own_rank := rarity_rank(k.rarity);
  flavor_ok := case when jsonb_typeof(m -> 'flavors') = 'array' then (m -> 'flavors') ? ic.alignment else true end;
  matched := jsonb_typeof(k.trap -> 'match') = 'object' and ic.key is not null and flavor_ok and ic_rank <= up_rank and ic_rank <= own_rank;
  f.caught := (fd.catches is not null and fd.catches = incoming_card and named is not null) or coalesce(matched, false);
  -- 6c. Whether a duel card may land on the quoting character, as a cast by the setter's character on it would (place_cast, 0511). Every read is made for every back, whatever it holds and whatever met it, each into
  -- its own local before anything is decided, so how long a quote takes says nothing of what is under the back. The window is read already (step 4) and so are the Wards (step 4). No owner is read.
  select c.staff is not null into quoter_staff from characters c where c.id = f.by_character;
  setter_banned := banned_until(f.setter_character);
  quoter_banned := banned_until(f.by_character);
  select d.closes > now() or d.rests_until > now() into setter_busy from duel_last(f.setter_character) d;
  select d.closes > now() or d.rests_until > now() into quoter_busy from duel_last(f.by_character) d;
  veiled := author_veiled(fd.post);
  -- Whether either side waits in the Pound (0540): read for every back, beside the other reads, so how long a quote takes says nothing of what is under it.
  f.setter_waiting := waiting(f.setter_character);
  quoter_waiting := waiting(f.by_character);
  f.duel_ok := coalesce(f.window_why is null and f.window_closes is not null
    and not coalesce(setter_busy, false) and not coalesce(quoter_busy, false)
    and setter_banned is null and quoter_banned is null
    and not f.setter_staff and not quoter_staff
    and f.setter_character <> f.by_character
    and not veiled and wards = 0
    and not f.setter_waiting and not quoter_waiting, false);
  -- 7. ONE walk of the Act's words for every back: its own visible words, and the excerpt of the quotes of the back's post (null for a cast or a visit, whose by_act holds no words). A write that springs the back of each post it
  -- quotes walks once for them all and hands that walk down as `walked` (spring_quotes); with none handed, and for a hidden body, the walk is made here. A function in a FROM clause runs once however many columns are taken
  -- from it, and both are taken here, so the walk costs the same whatever the back holds; a handed walk is read the same way for every back, by the back's post, which is public.
  if walked is null or raw_body is null then
    select w.plain, w.excerpt, w.unquoted into walked_plain, walked_excerpt, f.by_body from bbcode_walk(raw_body, fd.post, raw_forged) w;
  else
    walked_plain := walked ->> 'plain';
    walked_excerpt := coalesce(walked -> 'excerpts' ->> fd.post::text, '');
    f.by_body := walked ->> 'unquoted';
  end if;
  -- A quote of a post an admin hid carries its words, so the Quotes condition does not read them (the Act's own words, with every quote cut out, are all `by_body` and Says read).
  if coalesce(quote_hidden(fd.post), false) then walked_excerpt := ''; end if;
  if raw_body is null then f.by_body := null; end if;
  -- 8. Both probes, for every back, whatever it holds: phrase_probe folds the text and compiles and runs a pattern of one shape (a back with no such condition has a pattern built around its own id, which
  -- cannot match), the Says over the Act's own words and the Quotes, on a token of its own, over the excerpt. And the Who check, against an empty list for Anyone.
  f.phrase_hit := coalesce(phrase_probe(walked_plain, fd.phrase, fd.play::text), false);
  f.passage_hit := coalesce(phrase_probe(walked_excerpt, fd.passage, fd.play::text || 'p'), false);
  f.who_hit := coalesce(f.by_character = any (coalesce(fd.who, '{}')), false);
  return f;
end $function$;
revoke all on function public.spring_facts(face_down, text, uuid, text, jsonb) from public, anon, authenticated, service_role;

drop function public.spring_traps(text, uuid, uuid, text, uuid[], uuid, text, uuid);


CREATE FUNCTION public.spring_traps(trigger text, post uuid, by_act uuid, incoming_card text DEFAULT NULL::text, held uuid[] DEFAULT NULL::uuid[], actor uuid DEFAULT NULL::uuid, passing text DEFAULT NULL::text, locking uuid DEFAULT NULL::uuid, walked jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  fd face_down%rowtype;
  f spring_facts;
  back_trigger text;
  springs boolean;
  lands boolean;
  veiled_quote boolean;
  did text;
  sprung uuid;
  laid uuid;
  flag text;
  held_when jsonb;
  back_rarity text;
begin
  -- A post under a live rewind springs no back, on any trigger (a cast, a quote, a staff persona's quote, a visit, a reply, a reaction): the post is shown as it was, and nothing may happen to it that its readers could not see on it. The back stays
  -- set, untouched, and springs when the rewind ends and a trigger meets it, as a back does that no trigger met. Asked before the back is locked, so a rewound post never waits on one.
  if exists (select 1 from live_rewind(spring_traps.post)) then return null; end if;
  select x.* into fd from face_down x
  where x.post = spring_traps.post and x.ends_at > now() and (held is null or x.play = any (held))
    and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = x.play::text)
  order by x.round desc limit 1 for update;
  if fd.play is null then return null; end if;
  -- After the lock, so a spring that landed while this waited is seen.
  if exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = fd.play::text) then return null; end if;
  if exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = fd.play::text) then return null; end if;
  -- The same reads for every back, before anything is decided.
  f := spring_facts(fd, trigger, by_act, incoming_card, walked);
  -- Whether the quoting post's author is hidden now: an earlier back of this write may have just veiled it, and then nothing of this spring names them. Read for every back, so its time says nothing of the card;
  -- false where by_act holds no post (a cast's Act, or a visit's, not yet written).
  veiled_quote := coalesce(author_veiled(by_act), false);
  -- The decision, from the locals. A Move springs on a quote that meets every condition its back holds; a Gimmick on its own trigger, or never (a Bluff).
  back_trigger := case f.kind_play when 'cast' then 'quote' else f.kind_trap #>> '{trigger,on}' end;
  springs := back_trigger is not distinct from trigger
    and case trigger when 'quote' then (fd.phrase is null or f.phrase_hit) and (fd.passage is null or f.passage_hit) and (fd.who is null or f.who_hit <> fd.who_except)
                     when 'cast' then f.caught when 'visit' then true else false end;
  -- A Move lands on what quoted it, at its first reach, if it can: its stack there has room, a board has no live card, the thread has its first post and a board card the board it lands on, which holds the thread that met it.
  -- A skim card's stack is one live play per quadrant (its quadrant is a quadrant and free); a scored-as card lands only when its class is one, its window can be named and has no other; a duel card only where a cast
  -- of it on the quoting character would land (spring_facts, 6c). A character card lands on no one from a veiled post (its Act would name the author there, as place_cast says of a cast): its back stays set.
  lands := coalesce(post_kind(f.by_kind) and case f.reach
      when 'post' then case when f.kind_skim then f.quadrant_ok and f.quadrant_up = 0 else f.up < f.kind_stack end and not f.warded and f.land_why is null and f.room
      when 'character' then f.by_character is not null and not veiled_quote and f.reach_up < f.kind_stack and (not f.kind_scores or (f.class_ok and f.window_why is null and not f.class_taken)) and (not f.kind_duel or f.duel_ok)
      when 'thread' then f.first_post is not null and f.reach_up < f.kind_stack
      else f.by_board is not null and f.live_board is null and f.reach_up < f.kind_stack end
    -- The quoter's own back, on their veiled post: its spring is under their name, and its card would lie on the post under the stand-in's.
    and not (veiled_quote and f.setter_character = f.by_character), false);
  if not springs then return null; end if;
  -- A staff cast has no hand to hand a card back to, so a refund back passes over it and stays set; the caster's staff flag is public.
  if back_trigger = 'cast' and f.kind_trap #>> '{outcome,kind}' = 'refund' and actor is null then return null; end if;
  -- A setter's character that can no longer act (retired, until an admin restores it; waiting in the Pound, until it is taken back) springs nothing: its back stays set until its time, and the write that met it lands as if no
  -- back were there (acts_well_formed would refuse the spring, and with it the write). A Move that cannot land leaves its back set for the next quote.
  if f.setter_retired is not null or f.setter_debuted is null or f.setter_waiting then return null; end if;
  if back_trigger = 'quote' and not lands then return null; end if;
  did := case back_trigger when 'quote' then 'landed' when 'cast' then case f.kind_trap #>> '{outcome,kind}' when 'ride' then 'rode' when 'refund' then 'returned' when 'lockout' then 'lockedOut' else 'caught' end else 'ended' end;
  -- A pierce gets the cast past a catch no rarer than it: the back stays set and unsprung, and nothing is written or told (Cheap Shot's design, section 3.3). A ride or a refund springs as before.
  if trigger = 'cast' and did = 'caught' and passing is not null then
    select k.rarity into back_rarity from card_kinds k where k.key = fd.card;
    if rarity_rank(back_rarity) <= rarity_rank(passing) then return '{"passed": true}'::jsonb; end if;
  end if;
  -- What the quote met, to be shown: the Says phrase and the passage the back held (the setter chose them to be matched, and the spring says so), and the quoter only where the Who was Only these.
  -- An Anyone but list, and with it who it spared, is never written.
  held_when := case when trigger = 'quote' then jsonb_strip_nulls(jsonb_build_object('says', fd.phrase, 'passage', fd.passage)) end;
  if held_when = '{}'::jsonb then held_when := null; end if;
  flag := coalesce(current_setting('kayfabb.staff_writer', true), '');
  if f.setter_staff then perform set_config('kayfabb.staff_writer', 'on', true); end if;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (f.setter_character, 'spring', fd.thread, fd.post, jsonb_strip_nulls(jsonb_build_object(
    'card', fd.card, 'trigger', trigger, 'did', did, 'set', fd.play::text, 'by', by_act::text,
    'caught', case when trigger = 'cast' and did = 'caught' then by_act::text end,
    'drawn', case when back_trigger = 'quote' then surface_draft_fits(fd.play) end,
    'quadrant', case when did = 'rode' then fd.config ->> 'quadrant' end,
    -- A lockout locks the character that played the Move out of the back's thread until `until`, fixed now as a ban's is. `locking` is that character: the Move's Act is not written yet when it springs.
    'locks', case when did = 'lockedOut' then coalesce(locking, f.by_character)::text end,
    'until', case when did = 'lockedOut' then now() + make_interval(hours => (f.kind_trap #>> '{outcome,hours}')::int) end,
    'when', held_when,
    -- `for` is the quoter where the Who was Only these: a clue the setter chose, public as the quote's author. A landed author veil hides that author, so its spring never names the quoter (the screens read the quote's
    -- own character, which is the stand-in while the veil is up, and `for` only where the quote could not be read).
    'for', case when trigger = 'quote' and fd.who is not null and not fd.who_except and f.kind_veil is distinct from 'author' and not veiled_quote then f.by_character::text end))) returning id into sprung;
  if f.setter_staff then perform set_config('kayfabb.staff_writer', flag, true); end if;
  perform write_alert_to(fd.account, f.setter_character, 'trapSprang', null, sprung, coalesce(actor, auth.uid()));
  if back_trigger = 'quote' then
    -- The window goes with it, as it was decided on: a settlement can commit between the two, and a second read could then name none and fail the quote.
    laid := lay_sprung(f.setter_character, fd.card, fd.config, f.target, f.reach, sprung, by_act, f.window_opens, f.window_closes);
    perform write_alert(f.by_character, 'trapStruck', null, laid, fd.account);
    -- The landed card goes out with the spring, so it reaches readers live as the spring does.
    return act_projection(sprung) || jsonb_build_object('struck', act_projection(laid));
  elsif back_trigger = 'cast' and fd.account is not null and did = 'caught' then
    -- The caught card is the setter's: one more row in their own ledger, beside the caster's `played` row. A staff setter has no hand and takes nothing.
    insert into card_ledger (account, card, kind, act, price) values (fd.account, incoming_card, 'caught', sprung, 0);
  end if;
  return act_projection(sprung);
end $function$;
revoke all on function public.spring_traps(text, uuid, uuid, text, uuid[], uuid, text, uuid, jsonb) from public, anon, authenticated, service_role;

-- ---- 5b. No veil on a post its author's own back sprang on ----

-- 0359's; only `named` is changed.
create or replace function land_refusal(kind_of card_kinds, post uuid, config jsonb) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  by_staff boolean;
  visited boolean;
  played boolean;
  named boolean;
  sprung boolean;
  cut boolean;
  cut_own boolean;
  pressed boolean;
  stood uuid;
  e text := local_emoji(land_refusal.config);
  lkey text;
  instance_has boolean;
  post_has boolean;
begin
  select c.staff is not null into by_staff from acts a join characters c on c.id = a.character where a.id = land_refusal.post;
  visited := exists (select 1 from acts v where v.kind = 'visit' and v.target_act_id = land_refusal.post);
  -- A card at character reach is stored with target_act_id = the post it was played from, and its payload and its play_reach row name that post's author: a public Act that points at the post and names its
  -- author, made by any character (the author's own too, whose `character` the projection changes and whose payload it does not). One probe of acts_target, which holds a post's few targeting Acts.
  played := exists (select 1 from acts k where k.kind = 'card' and k.target_act_id = land_refusal.post and k.payload ->> 'reach' = 'character');
  -- A spring Act that carries the quoter (`for`) and names this post as the quote it sprang on (`by`): one probe of acts_spring_by.
  -- Or a spring of a back this post's own author set on another post: it is under the author's name, and its card lies on this post, where the derived veil would show that card under the stand-in's.
  named := exists (select 1 from acts s where s.kind = 'spring' and s.payload ->> 'by' = land_refusal.post::text
                   and (s.payload ? 'for' or s.character = (select a.character from acts a where a.id = land_refusal.post)));
  -- A back of the post's own author that sprang on a quote laid a card of the author's on that quote, and that card's payload names the spring, which targets this post: a public Act that ties the author to the post, and
  -- one the derived veil cannot reach (the card is on the quote). The post's backs by the key (post, round) of face_down, and for each its spring by acts_one_spring (the unique index on the spring's `set`): a few probes of
  -- two keys, never the post's targeting Acts or the instance's springs. `landed` is a back that laid a card: a caught or an ended one lays none.
  sprung := exists (select 1 from face_down f join acts s on s.kind = 'spring' and s.payload ->> 'set' = f.play::text where f.post = land_refusal.post and s.payload ->> 'did' = 'landed');
  -- A reply a Line Cutter play cut in under a post (post_under, 0348): its card Act is the caster's (`character`), on the parent (its target, so no derived veil reaches it), and its payload names the reply, so the record says
  -- whose reply it is: a public Act that names the author of the post it names. One probe of the unique index on `reply`; a row stays when the play ends, as the Act does.
  cut := exists (select 1 from post_under u where u.reply = land_refusal.post);
  -- The same record for the parent: where its own author cut a reply in under it, the derived veil would show that card Act under the stand-in and the reply (a post, which the derived veil never covers) under its true
  -- author, and say they are one. One probe of post_under_parent, the post's few replies, and the authors of the two posts (public, as the posts are).
  cut_own := exists (select 1 from post_under u join acts r on r.id = u.reply join acts q on q.id = u.parent where u.parent = land_refusal.post and r.character = q.character);
  -- A spin pressed at the post (0351): the spin's thread shows the play's character and the post, and the spin went through only because the post is that character's, so the record names its author. One probe of
  -- acts_spin_at, a post's few spins.
  pressed := exists (select 1 from acts s where s.kind = 'spin' and s.payload ? 'at' and s.payload ->> 'at' = land_refusal.post::text);
  stood := stand_in();
  -- A reaction card's reads, whatever the card is: whether an instance kind has this emoji (by its base), and whether the post holds this key.
  lkey := local_reaction_key(e);
  instance_has := exists (select 1 from reaction_kinds k where emoji_base(k.emoji) = emoji_base(e));
  post_has := exists (select 1 from post_reaction_kinds p where p.post = land_refusal.post and p.key = lkey);
  if kind_of.replies and author_veiled(land_refusal.post) then
    -- For every caster alike: a post whose author is hidden takes no reply cut in under it (the author's own would be the leak above, and a refusal that told the author from anyone else would be one too).
    return 'this post''s author is hidden until ' || refusal_time(author_veil_ends(land_refusal.post)) || '; no reply is cut in under it before then';
  end if;
  if kind_of.veil = 'author' then
    if by_staff then return 'a post by the staff keeps its name'; end if;
    if visited then return 'a Mod Bot has been to this post, so its author is on the record'; end if;
    if played then return 'a card played from this post names its author, so the author is on the record'; end if;
    if named then return 'a card that sprang on this post names its author, so the author is on the record'; end if;
    if sprung then return 'a card set on this post has sprung, so its author is on the record'; end if;
    if cut then return 'a card cut this post in under another, so its author is on the record'; end if;
    if cut_own then return 'its author cut a reply in under this post, so the author is on the record'; end if;
    if pressed then return 'a spin was pressed at this post, so its author is on the record'; end if;
    if stood is null then return 'this forum has no one to stand in for an author'; end if;
  end if;
  if kind_of.adds_reaction then
    if e is null or char_length(e) > 16 or e ~ '\s' then return 'choose one emoji'; end if;
    if instance_has then return 'this forum already has that reaction'; end if;
    if land_refusal.config ->> 'quadrant' is null or not (land_refusal.config ->> 'quadrant' = any (array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'])) then return 'choose the quadrant it scores in'; end if;
    if post_has then return 'this post already has that reaction'; end if;
  end if;
  return null;
end $$;

-- ---- 6. A staff post ----

CREATE OR REPLACE FUNCTION public.write_staff_act(staff_key text, kind text, thread uuid, target uuid, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid;
  whose text;
  written uuid;
  held text;
  stamped jsonb := payload;
  quotes uuid[] := '{}';
  locked uuid[];
  sprung jsonb := '{}';
begin
  select c.id, c.staff_kind into who, whose from characters c where c.staff = staff_key;
  if whose = 'developer' then
    raise exception 'the developer speaks only through post_update, by an admin' using errcode = '42501';
  end if;
  -- The agency rules on a file and does nothing else: it posts nothing, so no turn, card or move is ever its.
  if whose = 'agency' and kind is distinct from 'placement' then
    raise exception 'the agency writes only a placement' using errcode = '42501';
  end if;
  if kind is null or kind not in ('post', 'spin', 'card', 'edit', 'move', 'move_keep', 'visit', 'visit_join', 'report_verdict', 'appeal_ruling', 'placement') then
    raise exception 'a staff character posts, spins, plays a card, edits, moves, keeps a move, visits or gives a verdict, a ruling or a placement, not %', coalesce(kind, 'nothing') using errcode = '22023';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'an Act''s payload is an object' using errcode = '22023'; end if;
  if who is null then raise exception 'there is no staff member "%"', staff_key using errcode = 'P0002'; end if;
  -- A persona that has not debuted writes nothing, and a benched one is silent (0082).
  select o.office into held from staff_office_now o where o.staff = staff_key;
  if held in ('waiting', 'benched') then
    raise exception 'a % persona writes nothing', held using errcode = '55000';
  end if;
  -- A move says which office made it, and an appeal's ruling which office heard it, as the office stood when it landed.
  if kind in ('move', 'appeal_ruling') and held in ('boss', 'mod') and not (payload ? 'office') then
    stamped := payload || jsonb_build_object('office', held);
  end if;
  -- A reprice's and a flash sale's Act says what its slot cost as it landed (`slotPrice`, in hundredths): `was`, the admins' own price, and `price`, the one the move set, worked out as machine_now works it out (0404). The admins
  -- may change the price later, and the Act keeps what it did. Nothing new is locked: system_tick takes the machine's one lock (hashtext('kayfabb.machine')) before it lands a machine move, and set_slot and save_machine take it to
  -- change a price, so the price read here is the one the move landed over. A slot that is not there, or a percent that is no number, stamps nothing; a caller's own `slotPrice` is never kept.
  if kind = 'move' and payload ->> 'kind' in ('repriceSlot', 'flashSale') then
    stamped := (stamped - 'slotPrice') || coalesce((
      select jsonb_build_object('slotPrice', jsonb_build_object('was', s.price, 'price',
        case when payload ->> 'kind' = 'flashSale' then s.price else least(2147483647, greatest(1, round(s.price * case when jsonb_typeof(payload #> '{params,percent}') = 'number' then (payload #>> '{params,percent}')::numeric end / 100.0)))::integer end))
      from machine_slots s
      where s.id = safe_uuid(payload #>> '{params,slot}') and (payload ->> 'kind' = 'flashSale' or jsonb_typeof(payload #> '{params,percent}') = 'number')), '{}'::jsonb);
  end if;
  -- A staff post in a thread its character is locked out of is refused, as a player's is (a spin, a card, an edit and the rest are not asked: a card goes through place_cast and place_set).
  if kind = 'post' and write_staff_act.thread is not null then perform not_locked_out(who, write_staff_act.thread); end if;
  -- The chatter run's words (the pool's marker) may tag characters: resolved before the post is written (0600).
  if kind = 'post' and payload ? 'pool' and jsonb_typeof(payload -> 'body') = 'string' then
    stamped := jsonb_set(stamped, '{body}', to_jsonb(resolve_tags(payload ->> 'body', who)));
  end if;
  -- Springs come from the words' quotes, never the target. The verdict is not staged as a player's is: a staff Act is dated by the clock, so acts_forged_quotes would never match it. Judged at the clock's time too, as that trigger judges it.
  if post_kind(kind) and jsonb_typeof(stamped -> 'body') = 'string' and stamped ->> 'body' ~* '\[quote=' then
    quotes := post_quotes_of(stamped ->> 'body', null, quote_forged(stamped ->> 'body', clock_timestamp()), true);
  end if;
  -- The quoted posts' backs, the thread and the count rows, in the lock order, before the insert.
  if cardinality(quotes) > 0 then
    locked := lock_for_quotes(who, write_staff_act.thread, (select t.board from threads t where t.id = write_staff_act.thread), quotes);
    if write_staff_act.thread is not null and kind = 'post' then perform not_locked_out(who, write_staff_act.thread); end if;
  end if;
  perform set_config('kayfabb.staff_writer', 'on', true);
  -- Every staff Act is stamped with the clock and not the transaction. A move must be: each landed move opens a thread of its own, so the seq that once ordered two moves of one tick (they shared a thread) no longer does,
  -- and two moveThreads of one thread landed in one tick must still read in the order they landed (thread_place takes the latest). The rest follow, so that the Acts of one transaction (a move, its end, the Boss's line
  -- that says it) are dated in the order they were written, and a line is never dated before the end it follows.
  -- A caller that computed a time from the clock (a visit's end, a window from its start) names that instant in kayfabb.staff_act_at, and the Act is dated by it, so that what it computed from and the Act agree to the microsecond.
  insert into acts (character, kind, thread, target_act_id, payload, created_at) values (who, kind, write_staff_act.thread, target, stamped, coalesce(nullif(current_setting('kayfabb.staff_act_at', true), '')::timestamptz, clock_timestamp())) returning id into written;
  perform set_config('kayfabb.staff_writer', '', true);
  perform set_config('kayfabb.staff_act_at', '', true);
  if cardinality(quotes) > 0 then sprung := spring_quotes(written, locked); end if;
  if kind = 'post' and payload ? 'pool' then perform staff_post_alerts(written); end if;
  return act_projection(written) || sprung;
end $function$;

-- ---- 7. The No quote guard ----

CREATE OR REPLACE FUNCTION public.acts_quote_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  body text := new.payload ->> 'body';
  mine uuid[] := act_forged(new.payload);
  listed text[] := '{}';
  have text[];
  had text[];
  current_body text;
  current_forged uuid[];
  q text;
  stop record;
  quoted_seq integer;
begin
  if new.kind = 'post' and new.target_act_id is not null and new.target_act_id <> all (mine) then listed := array[new.target_act_id::text]; end if;
  if coalesce(body ~* '\[quote=', false) then
    select w.quotes into have from bbcode_walk(body, null, mine) w;
    listed := listed || coalesce(have, '{}');
  end if;
  if cardinality(listed) = 0 then return new; end if;
  -- Each Act once, at the place it first appears.
  listed := array(select d.x from (select distinct on (u.x) u.x, u.o from unnest(listed) with ordinality u(x, o) order by u.x, u.o) d order by d.o);
  if new.kind = 'edit' then
    select p.current_payload ->> 'body', act_forged(p.current_payload) into current_body, current_forged from acts_public p where p.id = new.target_act_id;
    if coalesce(current_body ~* '\[quote=', false) then
      select w.quotes into had from bbcode_walk(current_body, null, current_forged) w;
      listed := array(select u.x from unnest(listed) with ordinality u(x, o) where u.x <> all (coalesce(had, '{}')) order by u.o);
    end if;
  end if;
  foreach q in array listed loop
    continue when q !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    select n.name, n.ends into stop from no_quote_on(q::uuid) n order by n.ends desc limit 1;
    if found then
      -- A staff post's target is not a quote unless its words quote it: a reply that quotes nothing breaks no rule. Read only here, where it would matter.
      continue when new.kind = 'post' and q = new.target_act_id::text and q <> all (coalesce(have, '{}'))
        and exists (select 1 from characters c where c.id = new.character and c.staff is not null);
      select a.seq into quoted_seq from acts a where a.id = q::uuid and a.thread = new.thread;
      raise exception '%', format('%s carries %s, so it cannot be quoted until %s; take that quote out and send again',
        case when quoted_seq is null then 'a post in another thread' else 'post ' || quoted_seq end, stop.name, refusal_time(stop.ends))
        using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
  end loop;
  return new;
end $function$;

-- ---- 8. The one-argument alert ----

drop function public.staff_quote_alert(uuid);

commit;
