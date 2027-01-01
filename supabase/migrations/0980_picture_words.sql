-- A picture may carry its player's own words, `[img=words]address[/img]` (#3089, docs/plans/2027-01-01-picture-descriptions-plan.md, Task 4): the walk takes a tag with a value as it takes a plain [img], so the words are in no visible
-- text. A bad address or no closer is text, as before. No Act is touched ("Append-only").
--
--   1. bbcode_walk (0780)  replaced whole, same signature and grants. One line differs: the img branch no longer asks that the tag have no value.
--   2. What is stored from a walk of a body holding `[img=` (any case) is made again:
--        post_search.words     of each post whose current version can read differently, as the edit trigger and search_rebuild_step write them. A post whose current version is hidden is left as conduct leaves it (title only).
--        quote_sources         of each version (post, spin, edit, move): the text a later quote is held to. Left stale, an honest new quote of an old post would be judged forged. The one write past its append-only trigger, which is
--                              `enable always` again before the commit.
--      Not made again. post_quotes and persona_tags: they can differ from a new walk only where a picture's address itself holds a whole tag, such as [code] or [quote=...] (an address may hold `[` and `]`), written by hand, which the
--      picture now swallows; the row stays as it was. quote_refs reads the body with its own expression, not the walk. A stored `forged` verdict is the Act's, and stays. Face-down springs and alerts judged their words when they
--      happened; a spring still waiting on words that stood only in such a tag can no longer meet them. Marks a card placed by a count of the shown words (graffiti) on an old post that showed `[img=x]` as text, past that tag, now
--      sit further on by the tag's length: their Acts are never rewritten.
--
-- On a live server, one transaction, so no reader or writer ever sees the new walk beside old stored text. Nothing is locked while the candidates are found and walked (others keep the old function until the commit). Then `acts`,
-- SHARE ROW EXCLUSIVE, to the commit: posting, editing and every other Act wait, reading does not. Under it: what was written during the fill (by created_at, an hour back from this transaction's start) is walked, the search rows of
-- the candidates are locked and then read (a later statement, so an edit or a conduct decision that landed first is what is read) and written, and quote_sources is written (SHARE ROW EXCLUSIVE on it too, for the trigger).
-- Measured (PostgreSQL 16, 4 CPUs, warm cache; 1,000,000 acts of 519 characters on average, 2.6 GB): 1,000 posts holding the tag, 4.1 s in all (3.8 s of it the scan, no lock), `acts` held about 0.12 s, `quote_sources` 0.03 s;
-- 50 posts, 4.6 s in all, `acts` held about 0.03 s. The scan grows with the Acts, the time under lock with the posts that hold the tag; the wait for the lock is the longest write then in flight, and writes queue behind it.
-- Safe to run again: it writes only rows that differ. A failure rolls all of it back.
-- Masks: nothing but posts' public words is read; who owns a character is never read. Ways out: no state is added. Cost: one scan of `acts` for the tag, and a walk of each version that holds it.

begin;
set local statement_timeout = 0;
set local jit = off;

-- ---- 1. bbcode_walk (0780) ----

create or replace function bbcode_walk(body text, quoted uuid, forged uuid[] default '{}', want_held boolean default false, every_quoted boolean default false)
returns table(plain text, excerpt text, quotes text[], unquoted text, held jsonb, source text, outer_quotes text[], excerpts jsonb, marked text)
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
  -- Every post's excerpt at once (0698, `every_quoted`): each kept quote is a '\n' and then its words, each piece beside the Act it quotes, ea[1..ec] and ew[1..ec]; a post's excerpt is its pieces joined, less the first '\n'.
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
  -- A spoiler's edges (0780) are pieces of sr too: cutc and a letter, which no text can hold and no cut is (a separator follows it). B opens a block spoiler's title, T ends the title, I opens an inline spoiler, C ends either, as
  -- engine/bbcode/quoted.ts markedWords writes them. `marked` keeps them; the source and held are read without them.
  hidden_ boolean := false;           -- a spoiler was opened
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
  if body is null or body = '' then plain := ''; excerpt := ''; quotes := '{}'; unquoted := ''; held := '{}'::jsonb; source := case when want_held then '' end; outer_quotes := '{}'; excerpts := case when every_quoted then '{}'::jsonb end; marked := source; return next; return; end if;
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
      if want_held and k <> 'literal' and fname in ('spoiler', 'ispoiler') then sc := sc + 1; sr[sc] := cutc || 'C'; end if;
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
                qnorm := array_to_string(qw[1 : xn], '');
                if hidden_ then qnorm := regexp_replace(qnorm, cutc || '[BTIC]', '', 'g'); end if;
                qnorm := quote_norm(qnorm);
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
      if j > 0 and cum[j - 1] - cum[t] <= max_raw then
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
        if want_held then sc := sc + 1; sr[sc] := E'\n'; sc := sc + 1; sr[sc] := cutc || 'B'; sc := sc + 1; sr[sc] := replace(stitle, cutc, ''); sc := sc + 1; sr[sc] := cutc || 'T'; sc := sc + 1; sr[sc] := E'\n'; hidden_ := true; end if;
      end if;
      if nm = 'url' then open_urls := open_urls + 1; end if;
      if nm = 'ispoiler' then
        open_isp := open_isp + 1;
        if want_held then sc := sc + 1; sr[sc] := cutc || 'I'; hidden_ := true; end if;
      end if;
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
  -- Under one `if`, so a walk asked for no source (a search's) plans nothing for it.
  if want_held then
    marked := array_to_string(sr[1 : sc], '');
    source := quote_norm(case when hidden_ then regexp_replace(marked, cutc || '[BTIC]', '', 'g') else marked end);
  end if;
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

-- ---- 2. what was stored from a walk: computed with no lock held ----

-- Each version holding the tag, with its walked text. An Act's payload never changes, so what is read here stays right.
create temp table picture_sources (act uuid primary key, post uuid, source text not null) on commit drop;
insert into picture_sources (act, post, source)
select a.id, case a.kind when 'edit' then a.target_act_id when 'move' then null else a.id end, w.source
from public.acts a, lateral bbcode_walk(a.payload ->> 'body', null, act_forged(a.payload), true) w
where a.kind in ('post', 'spin', 'edit', 'move') and jsonb_typeof(a.payload -> 'body') = 'string' and a.payload ->> 'body' ilike '%[img=%';
analyze picture_sources;

-- The words of each such post's current version, with the version and title they were read from.
create temp table picture_words (act uuid primary key, version uuid not null, title text, words tsvector not null) on commit drop;
insert into picture_words (act, version, title, words)
select a.id, coalesce(e.id, a.id), case when a.seq = 1 then t.title end,
  search_words(coalesce(e.payload, a.payload) ->> 'body', case when a.seq = 1 then t.title end, search_lang(), act_forged(coalesce(e.payload, a.payload)))
from (select distinct s.post from picture_sources s where s.post is not null) c
join public.acts a on a.id = c.post
join public.threads t on t.id = a.thread
left join lateral (select x.id, x.payload from public.acts x where x.kind = 'edit' and x.target_act_id = a.id and a.kind = 'post' order by x.created_at desc, x.id desc limit 1) e on true;
analyze picture_words;

-- ---- 3. the lock, the catch-up and the writes ----

lock table public.acts in share row exclusive mode;

insert into picture_sources (act, post, source)
select a.id, case a.kind when 'edit' then a.target_act_id when 'move' then null else a.id end, w.source
from public.acts a, lateral bbcode_walk(a.payload ->> 'body', null, act_forged(a.payload), true) w
where a.created_at >= transaction_timestamp() - interval '1 hour'
  and a.kind in ('post', 'spin', 'edit', 'move') and jsonb_typeof(a.payload -> 'body') = 'string' and a.payload ->> 'body' ilike '%[img=%'
  and not exists (select 1 from picture_sources s where s.act = a.id);
analyze picture_sources;

-- The rows are locked first and read in the next statement, whose snapshot then holds whatever a writer of one of them committed.
do $$ begin perform 1 from public.post_search p where p.act in (select s.post from picture_sources s) order by p.act for update; end $$;

update public.post_search p set words = n.words
from (
  select a.id as act,
    -- Walked again only where the version or the title moved since the fill.
    case when w.version = coalesce(e.id, a.id) and w.title is not distinct from (case when a.seq = 1 then t.title end) then w.words
         else search_words(coalesce(e.payload, a.payload) ->> 'body', case when a.seq = 1 then t.title end, search_lang(), act_forged(coalesce(e.payload, a.payload))) end as words
  from (select distinct s.post from picture_sources s where s.post is not null) c
  join public.acts a on a.id = c.post
  join public.threads t on t.id = a.thread
  left join lateral (select x.id, x.payload from public.acts x where x.kind = 'edit' and x.target_act_id = a.id and a.kind = 'post' order by x.created_at desc, x.id desc limit 1) e on true
  left join picture_words w on w.act = a.id
  where not (case when e.id is null then a.kind = 'post' and version_hidden(a.id, a.id) else version_hidden(e.id, a.id) end)
) n
where p.act = n.act and p.words is distinct from n.words;

alter table public.quote_sources disable trigger quote_sources_no_update;
update public.quote_sources q set source = s.source, digest = md5(s.source) from picture_sources s where q.act = s.act and q.source is distinct from s.source;
alter table public.quote_sources enable always trigger quote_sources_no_update;

drop table picture_sources, picture_words;

commit;
