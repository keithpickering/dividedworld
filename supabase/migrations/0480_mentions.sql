-- @mentions, Task 2 (docs/plans/2026-12-05-mentions-plan.md; design docs/plans/2026-12-05-mentions-design.md, sections 1, 4, 5 and 7): the plain words, the kind and the alert.
--
-- 1. bbcode_walk (0393) reads a mention as the parser does (engine/bbcode/parse.ts): `@[NAME](UUID)`, the `@` at the start of the text or after a character that is not an ASCII letter or digit (`[A-Za-z0-9]`, written out: `[[:alnum:]]` follows the database's locale, and the parser's set may not), NAME 1 to 40 characters with no
--    `]`, line break or carriage return, UUID well formed in any case, read in the main pass before the `[` is a tag, and not while a link or an inline spoiler is open (the raw tags never reach it). The plain words give
--    `@` and the typed name, as engine/bbcode/visible.ts plainWalk does; the excerpt gives one separator, as excerptText (the card walk) does; the source (and so a quote's held words) gives one separator and none of its words, as quoteWords does: the drawn name is the character's current name, which the source cannot know. Same signature and grants as 0393
--    (create or replace). bbcode_plain (0466) is the wrapper of it and is unchanged. A body's own U+FDD1 (the marker of a mention's piece, a noncharacter like 0393's U+FDD0) is dropped from its plain words.
--    supabase/tests/0117-bbcode-plain.sql holds this walk to the TypeScript one for every fixture, the mention's among them.
-- 2. `mention` joins the alert kinds, last: alerts_kind_check and account_preferences_toasts_check (0423), set_preferences (0423) and settings_held (0476), each redefined whole from its latest definition, as 0423's header
--    does for its two kinds (the kinds are one list in four places; engine/rules/alerts.ts holds them to it).
-- 3. write_mentions(body, about, acting), called at the end of write_framed. It reads the ids from the body itself, in SQL, by the grammar above: unlike `framed` it takes no list from the client. The scan does not know
--    `[code]`, `[url]` or an inline spoiler, so a mention written inside code alerts though it is drawn as text; that is accepted, as write_framed's own check (a `user=<id>` anywhere in the body) is as loose. For each of
--    the first five distinct ids (in order of first appearance) that is a debuted character it calls write_alert (0061), which skips a staff character (no owner) and the acting account's own masks. Every other skip is
--    silent, and nothing a caller answers differs for an id that is unknown, undebuted, staff or the poster's own: which ids are read comes from the body and characters.debuted_at (public) only, never from whether a row was
--    written ("A response never proves a private fact"; write_alert's header accepts the one indexed insert for `quote`). It is not deduplicated against `quote` or `framed`: a post that quotes and mentions a character
--    writes both, each true. Not security definer (its callers are, and write_alert is no API role's); no API role may execute it.
--    The `@`'s rule is a look-behind, `(?<![A-Za-z0-9])@\[...`, not `(^|[^A-Za-z0-9])@\[...`: the second consumes the character before the `@`, so with the 'g' flag it misses the second of back-to-back mentions
--    (`@[a](id)@[b](id)`), which the parser reads as two. Postgres regular expressions support look-behind. The id is checked to be a UUID before it is cast, so a bad one is skipped and never raises.
-- 4. write_framed (0118) ends with `perform write_mentions(body, about, acting)`, and its early return on a null framing now returns only after the mention scan, so a post that frames no one still alerts those it mentions. Its
--    callers (post, start_thread, spin, the apology, the face-down move, 0348's post-under) all pass the body, the new Act and the acting account, and write_forged_framed follows it in each.
--
-- Masks: see 3. Ways out: no state is added; a mention alert clears as every alert does. A busy instance: a post's scan is one regex over its body and at most five indexed reads, whatever the instance holds.
-- Each function below is the latest definition, copied (bbcode_walk from 0393, write_framed from 0118, set_preferences from 0423, settings_held from 0476), with the changes named above.

-- ============================================================================ 1. the plain words ====
create or replace function bbcode_walk(body text, quoted uuid, forged uuid[] default '{}', want_held boolean default false) returns table(plain text, excerpt text, quotes text[], unquoted text, held jsonb, source text)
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
  -- Every real quote the walk makes a frame for, the Act it names (lowercase), in the order they open: qs[1..qc], written by index as out[] is, never appended to in the loop; the list is made distinct once, at the end.
  qs text[] := array[]::text[];
  qc int := 0;
  qact text;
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
  if body is null or body = '' then plain := ''; excerpt := ''; quotes := '{}'; unquoted := ''; held := '{}'::jsonb; source := case when want_held then '' end; return next; return; end if;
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
          if k = 'keep' then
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
      -- A real quote of the Act asked for, with no real quote or real link open, is kept: cut from the plain output as any real quote is, and its words go to the excerpt.
      if want = 'sep' and quoted is not null and open_sep = 0 and bbcode_plain_quote_act(qrest) = quoted_text then want := 'keep'; end if;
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
  source := case when want_held then quote_norm(array_to_string(sr[1 : sc], '')) end;
  -- Each Act's quotes, in the order their openers stand. A cut's Acts are not shown and have no pieces: its slot in hq stays null (a gap, when a real quote opens after it), and the filter drops it.
  held := case when want_held then coalesce((select jsonb_object_agg(g.a, g.q) from (
    select u.a, jsonb_agg(h.p order by u.o) q from unnest(qs[1 : qc]) with ordinality u(a, o) join unnest(hq) with ordinality h(p, o) on h.o = u.o where h.p is not null group by u.a
  ) g), '{}'::jsonb) else '{}'::jsonb end;
  return next;
  return;
end
$$;

revoke execute on function bbcode_walk(text, uuid, uuid[], boolean) from public, anon;
grant execute on function bbcode_walk(text, uuid, uuid[], boolean) to authenticated, service_role;

-- ============================================================================ 2. the kind ====
alter table alerts drop constraint alerts_kind_check;
alter table alerts add constraint alerts_kind_check check (kind in ('quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention'));

alter table account_preferences drop constraint account_preferences_toasts_check;
alter table account_preferences add constraint account_preferences_toasts_check
  check (toasts is null or toasts <@ array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention']);

-- set_preferences (0423) with `mention` among the kinds a toast may name; its signature is 0423's, so this replaces that one and its grants stay, restated.
create or replace function set_preferences(theme text default null, postbit text default null, motion text default null,
  smoke text default null, contrast text default null, text_size integer default null, tilt text default null, effects text default null,
  game_sound text default null, game_volume integer default null, interface_sound text default null, interface_volume integer default null, mode text default null,
  toasts text[] default null, toasts_default boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  kept account_preferences%rowtype;
  known text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention'];
  bad text;
  once text[];
begin
  if theme is not null and theme !~ '^[a-z][a-z0-9-]{0,39}$' then raise exception 'a theme is named in lowercase words joined by hyphens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if postbit is not null and postbit not in ('side', 'stacked') then raise exception 'the postbit is side or stacked' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if motion is not null and motion not in ('system', 'reduce', 'full', 'snappy') then raise exception 'motion follows the system, or is off, smooth or snappy' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if smoke is not null and smoke not in ('full', 'low', 'off') then raise exception 'the smoke is full, low or off' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if contrast is not null and contrast not in ('standard', 'high') then raise exception 'contrast is standard or high' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if text_size is not null and text_size not in (100, 125, 150, 200) then raise exception 'text size is 100, 125, 150 or 200 percent' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if tilt is not null and tilt not in ('off', 'on') then raise exception 'tilt is off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if effects is not null and effects not in ('standard', 'bright') then raise exception 'effects are standard or bright' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if game_sound is not null and game_sound not in ('off', 'on') then raise exception 'game sounds are off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if interface_sound is not null and interface_sound not in ('off', 'on') then raise exception 'interface sounds are off or on' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if game_volume is not null and (game_volume not between 0 and 100 or game_volume % 5 <> 0) then raise exception 'a volume is 0 to 100, in steps of 5' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if interface_volume is not null and (interface_volume not between 0 and 100 or interface_volume % 5 <> 0) then raise exception 'a volume is 0 to 100, in steps of 5' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if mode is not null and mode not in ('system', 'light', 'dark') then raise exception 'the mode follows the device, or is light or dark' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if toasts is not null and coalesce(toasts_default, false) then raise exception 'the toasts are chosen or put back to the defaults, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if toasts is not null then
    select string_agg(coalesce(k, '(blank)'), ', ' order by first) into bad from (select k, min(n) as first from unnest(toasts) with ordinality t(k, n) where k is null or not k = any (known) group by k) u;
    if bad is not null then raise exception 'not a kind of alert: %', bad using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- Repaired, not refused: the same kind named twice is the kind once, in the order it was first named.
    select coalesce(array_agg(k order by first), '{}') into once from (select k, min(n) as first from unnest(toasts) with ordinality t(k, n) group by k) d;
  end if;
  insert into account_preferences as p (account, theme, postbit, motion, smoke, contrast, text_size, tilt, effects, game_sound, game_volume, interface_sound, interface_volume, mode, toasts)
  values (caller, coalesce(theme, 'default'), coalesce(postbit, 'side'), coalesce(motion, 'system'),
    coalesce(smoke, 'full'), coalesce(contrast, 'standard'), coalesce(text_size, 100), coalesce(tilt, 'off'), coalesce(effects, 'standard'),
    coalesce(game_sound, 'off'), coalesce(game_volume, 80), coalesce(interface_sound, 'off'), coalesce(interface_volume, 80), coalesce(mode, 'system'), once)
  on conflict (account) do update set theme = coalesce(set_preferences.theme, p.theme), postbit = coalesce(set_preferences.postbit, p.postbit),
    motion = coalesce(set_preferences.motion, p.motion), smoke = coalesce(set_preferences.smoke, p.smoke),
    contrast = coalesce(set_preferences.contrast, p.contrast), text_size = coalesce(set_preferences.text_size, p.text_size),
    tilt = coalesce(set_preferences.tilt, p.tilt), effects = coalesce(set_preferences.effects, p.effects),
    game_sound = coalesce(set_preferences.game_sound, p.game_sound), game_volume = coalesce(set_preferences.game_volume, p.game_volume),
    interface_sound = coalesce(set_preferences.interface_sound, p.interface_sound), interface_volume = coalesce(set_preferences.interface_volume, p.interface_volume), mode = coalesce(set_preferences.mode, p.mode),
    toasts = case when coalesce(set_preferences.toasts_default, false) then null when set_preferences.toasts is not null then once else p.toasts end
  returning * into kept;
  return preferences_answer(kept);
end $$;

revoke execute on function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean) from public, anon;
grant execute on function set_preferences(text, text, text, text, text, integer, text, text, text, integer, text, integer, text, text[], boolean) to authenticated;

-- settings_held (0476), with `mention` among the kinds the toastDefaults setting may name. Everything else as 0476 wrote it; security definer, search_path and the grants stay.
create or replace function public.settings_held()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v jsonb := new.value;
  why text;
  shape text;
  phase text;
  pkey text;
  kinds text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention'];
begin
  why := case new.key
    when 'walletCap' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'vote' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'halving' then case when not coalesce(jsonb_typeof(v) = 'number' and setting_positive(v) and (v #>> '{}')::numeric <= 1, false)
      then 'a fraction above 0 and at most 1' end
    when 'revealPerk' then case when not coalesce(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 1, false) then 'a number from 0 to 1' end
    -- How many days a post's debate is followed (0391): a whole number of days, at least 1 and at most 365 (as digestBoardDays and movedStubDays are), so the `::integer` and the interval the inputs build from it cannot overflow.
    when 'debateDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'reactionCap' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'postEffects' then case when not setting_whole(v, 1, 16) then 'a whole number of effects, at least 1 and at most 16' end
    when 'crowdPayEach' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdFloor' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdPayMost' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'charactersPerPlayer' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'settlementCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'viewCountCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'meetingCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    -- The spans the earlier triggers hold, but let through with a field missing.
    when 'settlementLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'seasonLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'turnCooldown' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'inviteLifetime' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'setLasts' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'editGrace' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'presenceWindow' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'registrationMode' then case when v not in ('"open"', '"invite"', '"closed"') then '"open", "invite" or "closed"' end
    when 'postMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionsMax' then case when not setting_whole(v, 2, 100) then 'a whole number of options, at least 2 and at most 100' end
    when 'pollQuestionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollLastsMin' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'pollLastsMax' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'titleMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'postsPerPage' then case when not setting_whole(v, 1) then 'a whole number of posts, at least 1' end
    when 'hotReplies' then case when not setting_whole(v, 1) then 'a whole number of replies, at least 1' end
    when 'presenceNames' then case when not setting_whole(v, 1) then 'a whole number of names, at least 1' end
    when 'presencePollSeconds' then case when not setting_whole(v, 10, 300) then 'a whole number of seconds from 10 to 300' end
    when 'cardSettings' then case when not setting_named_numbers(v) then 'an object of named numbers' end
    when 'systemEnabled' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'oldVoice' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'cardWriteSettleSeconds' then case when not setting_whole(v, 0, 600) then 'a whole number of seconds, at least 0 and at most 600' end
    -- The old voice's window (§4 of docs/plans/2026-11-12-old-voice-window-design.md), in the words engine/rules/instance.ts gives each.
    when 'oldVoiceWindow' then case when not setting_whole(v, 64, 1000000) then 'a whole number of tokens from 64 to 1,000,000' end
    when 'oldVoiceTokenizer' then case when v not in ('"gpt2"', '"bytes"') then '"gpt2" or "bytes"' end
    when 'oldVoicePromptFloor' then case when not setting_whole(v, 1) then 'a whole number of tokens, at least 1' end
    when 'cardWriteFullShare' then case when not coalesce(case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between 0 and 1 end, false) then 'a number from 0 to 1' end
    when 'cardWriteTopUps' then case when not setting_whole(v, 0, 5) then 'a whole number from 0 to 5' end
    when 'hints' then case when not coalesce(jsonb_typeof(v) = 'object'
        and setting_whole(v -> 'least', 1)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0.5 and (v ->> 'share')::numeric <= 1
        and jsonb_typeof(v -> 'split') = 'number' and setting_positive(v -> 'split') and (v ->> 'split')::numeric <= 0.5
        and setting_span(v -> 'window', array['minute', 'day', 'week', 'month']), false)
      then 'an object giving least (a whole number of reactions, at least 1), share (above 0.5, at most 1), split (above 0, at most 0.5) and window (a span: a unit of minute, day, week or month and a whole count from 1 to 1000)' end
    when 'toastDefaults' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or (e #>> '{}') <> all (kinds))
        and (select count(*) = count(distinct e) from jsonb_array_elements(v) e), false)
      then 'a list of the kinds of alert that toast (' || array_to_string(kinds, ', ') || '), each named once' end
    when 'phases' then null  -- below: it needs a loop
    when 'inheritanceGraceDays' then case when not setting_whole(v, 0) then 'a whole number of days, at least 0' end
    when 'rosterRecentExcluded' then case when not setting_whole(v, 0) then 'a whole number of Bosses, at least 0' end
    when 'structuralHoldHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'microEventDailyCalls' then case when not setting_whole(v, 0) then 'a whole number of calls, at least 0' end
    when 'digestThreads' then case when not setting_whole(v, 1, 25) then 'a whole number of threads, at least 1 and at most 25' end
    when 'digestExcerpts' then case when not setting_whole(v, 1, 20) then 'a whole number of posts, at least 1 and at most 20' end
    -- How many conversations with waiting replies the digest shows a pool persona (0415): a whole number from 0 to 12, as DIGEST_MOST.conversations holds.
    when 'digestConversations' then case when not setting_whole(v, 0, 12) then 'a whole number of conversations, at least 0 and at most 12' end
    -- The digest's per-day lists and the standouts' span (0433, docs/plans/2026-11-25-digest-sees-the-board-design.md, section 4): a whole number of each per day of the window, from 1 to DIGEST_MOST's ceiling,
    -- and the span in days of the standouts, from 1 to 30 (DIGEST_MOST.standoutDays); the instance's values are held by engine/rules/instance.ts too.
    when 'digestPolls' then case when not setting_whole(v, 1, 20) then 'a whole number of polls, at least 1 and at most 20' end
    when 'digestSpins' then case when not setting_whole(v, 1, 20) then 'a whole number of spun threads, at least 1 and at most 20' end
    when 'digestPlays' then case when not setting_whole(v, 1, 20) then 'a whole number of plays, at least 1 and at most 20' end
    when 'digestStandoutDays' then case when not setting_whole(v, 1, 30) then 'a whole number of days, at least 1 and at most 30' end
    when 'digestBoards' then case when not setting_whole(v, 1, 30) then 'a whole number of boards, at least 1 and at most 30' end
    when 'digestBoardDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'movedStubDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'bundleMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'bundleAuthoredMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'farewellWindowHours' then case when not setting_whole(v, 1, 720) then 'a whole number of hours, at least 1 and at most 720' end
    -- How long a meeting's talking point is read by a persona's posts (0465): whole hours from 1 to 168.
    when 'talkingPointsHours' then case when not setting_whole(v, 1, 168) then 'a whole number of hours, at least 1 and at most 168' end
    -- The most days between two meetings (the staff recap design, section 8): a whole number from 1 to 7, CATCH_UP_DAYS.
    when 'meetingFloorDays' then case when not setting_whole(v, 1, 7) then 'a whole number of days, at least 1 and at most 7' end
    when 'digestExcerptChars' then case when not setting_whole(v, 1, 1000) then 'a whole number of characters, at least 1 and at most 1000' end
    when 'memoryOpinions' then case when not setting_whole(v, 1) then 'a whole number of opinions, at least 1' end
    when 'memoryGrudges' then case when not setting_whole(v, 1) then 'a whole number of grudges, at least 1' end
    when 'memoryWheelhouse' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'memoryRealWorld' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'boardNameMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'moveExpiryMostDays' then case when not setting_whole(v, 1) then 'a whole number of days, at least 1' end
    when 'moveExpiryLeastHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'demandCheckMinutes' then case when not setting_whole(v, 1, 1440) then 'a whole number of minutes, at least 1 and at most 1440' end
    when 'demandChecksPerTick' then case when not setting_whole(v, 1, 1000) then 'a whole number of moves, at least 1 and at most 1000' end
    when 'searchLanguage' then case when not coalesce(jsonb_typeof(v) = 'string' and exists (select 1 from pg_ts_config c where c.cfgname = v #>> '{}'), false)
      then 'the name of a text search configuration this database holds (english or simple, for example)' end
    when 'searchRankPool' then case when not setting_whole(v, 100, 100000) then 'a whole number of matches from 100 to 100,000' end
    -- The staff's own stock lines and what is owed (0445, docs/plans/2026-11-25-persona-lines-design.md, sections 1.2 and 1.5): personaLines is held by setting_personalines, and owedLines gives the grace, the day's cap and a run's cap.
    when 'personaLines' then case when not setting_personalines(v) then 'an object of objects, each key of a persona''s set holding a non-empty list of non-blank lines' end
    when 'owedLines' then case when not coalesce(jsonb_typeof(v) = 'object' and setting_whole(v -> 'graceMinutes', 1, 1440) and setting_whole(v -> 'perDay', 0, 10000) and setting_whole(v -> 'perRun', 1, 200), false)
      then 'an object giving graceMinutes (a whole number of minutes from 1 to 1440), perDay (a whole number from 0 to 10000) and perRun (a whole number from 1 to 200)' end
    -- Job health (0450): some of the scheduled jobs, each a grace of whole minutes from 1 to 1440; a job left out keeps its default.
    when 'jobGraceMinutes' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-view-counts']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-view-counts), each a grace of a whole number of minutes from 1 to 1440' end
    when 'pool' then setting_pool(v)
    when 'modBots' then setting_modbots(v)
    -- How long a conferred request waits for a meeting, and how many a meeting reads (0424): setting_staffrequests.
    when 'staffRequests' then setting_staffrequests(v)
    when 'warnBar' then setting_warnbar(v)
    when 'pronouns' then case when not pronouns_hold(pronouns_lowered(v)) then 'an object of five words of 1 to 12 letters each (an apostrophe or a hyphen between two letters is allowed) and a plural, true or false' end
    when 'apology' then setting_apology(v)
    when 'conduct' then setting_conduct(v)
    when 'conductVersion' then case when not setting_whole(v, 1) then 'a whole number, at least 1 (the version of the code of conduct)' end
    when 'conductSections' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) is distinct from 'string' or btrim(e #>> '{}', E' \t\n\r\f\v') = ''), false)
      then 'an array of section keys, each a non-blank string' end
    when 'cosmetics' then setting_cosmetics(v)
    -- The pack an account's first character is given (0377): the key of a pack, or null for none. That it names a fixed pack of the instance is the instance check's (engine/rules/instance.ts) and
    -- welcome_pack_kind's: a name that is no fixed pack grants nothing.
    when 'startingPack' then case when not (jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}', E' \t\n\r\f\v') <> '')) then 'the key of a fixed pack, or null for none' end
    when 'modelTiers' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'strong') = 'string' and btrim(v ->> 'strong', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'steady') = 'string' and btrim(v ->> 'steady', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'light') = 'string' and btrim(v ->> 'light', E' \t\n\r\f\v') <> '', false)
      then 'an object naming a model id for "strong", for "steady" and for "light"' end
    -- A persona's daily recap (the staff recap design, sections 1, 4 and 7; engine/rules/instance.ts recapRule, in the same words): each factor a number above 1, every other field a whole number, at least 1, with the ceilings.
    when 'recap' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'pivotalSiteFactor') = 'number' and (v ->> 'pivotalSiteFactor')::numeric > 1
        and jsonb_typeof(v -> 'pivotalCrowdFactor') = 'number' and (v ->> 'pivotalCrowdFactor')::numeric > 1
        and setting_whole(v -> 'pivotalCrowdLeast', 1) and setting_whole(v -> 'diaryDays', 1, 30) and setting_whole(v -> 'itemsMost', 1, 12)
        and setting_whole(v -> 'looseEndsMost', 1, 8) and setting_whole(v -> 'changesMost', 1, 10) and setting_whole(v -> 'looseEndDays', 1, 30)
        and setting_whole(v -> 'threadsMost', 1) and setting_whole(v -> 'postsMost', 1) and setting_whole(v -> 'repliesMost', 1), false)
      then 'an object of pivotalSiteFactor and pivotalCrowdFactor, each a number above 1, and of pivotalCrowdLeast, diaryDays, itemsMost, looseEndsMost, changesMost, looseEndDays, threadsMost, postsMost and repliesMost, each a whole number, at least 1 (diaryDays and looseEndDays at most 30, itemsMost at most 12, looseEndsMost at most 8, changesMost at most 10)' end
    else null
  end;
  if new.key = 'phases' then
    shape := 'an object of honeymoon, reign and meltdown, each holding its numbers (honeymoon and meltdown also their days) as whole numbers, at least 1';
    if jsonb_typeof(v) <> 'object' then raise exception 'phases is %', shape using errcode = '23514'; end if;
    foreach phase in array array['honeymoon', 'reign', 'meltdown'] loop
      if jsonb_typeof(v -> phase) is distinct from 'object' then raise exception 'phases is %; "%" is missing', shape, phase using errcode = '23514'; end if;
      foreach pkey in array case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                                 else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end loop
        if not setting_whole(v -> phase -> pkey, 1) then raise exception 'phases is %; "%.%" is not', shape, phase, pkey using errcode = '23514'; end if;
      end loop;
      select k into pkey from jsonb_object_keys(v -> phase) k
        where k <> all (case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                             else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end) limit 1;
      if pkey is not null then raise exception 'phases is %; "%.%" is not a number a phase holds', shape, phase, pkey using errcode = '23514'; end if;
    end loop;
  end if;
  -- The least a poll may last is held against the most, whichever is written (the other's row is read as it stands; a row that is not a span is that row's own refusal, never this one).
  if why is null and new.key = 'pollLastsMin' and setting_span((select g.value from settings g where g.key = 'pollLastsMax'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) > span_interval((select g.value from settings g where g.key = 'pollLastsMax')) then
    why := 'a span no longer than pollLastsMax';
  end if;
  if why is null and new.key = 'pollLastsMax' and setting_span((select g.value from settings g where g.key = 'pollLastsMin'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) < span_interval((select g.value from settings g where g.key = 'pollLastsMin')) then
    why := 'a span no shorter than pollLastsMin';
  end if;
  if why is not null then raise exception '% is %', new.key, why using errcode = '23514'; end if;
  return new;
end $function$;

-- ============================================================================ 3. the alert ====
create function write_mentions(body text, about uuid, acting uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  named uuid;
begin
  if body is null then return; end if;
  for named in
    select u.id from (
      select m.m[1]::uuid as id, m.n
      from regexp_matches(body, '(?<![A-Za-z0-9])@\[[^]\n\r]{1,40}\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)', 'g') with ordinality as m (m, n)
    ) u group by u.id order by min(u.n) limit 5
  loop
    if exists (select 1 from characters c where c.id = named and c.debuted_at is not null) then
      perform write_alert(named, 'mention', null, about, acting);
    end if;
  end loop;
end $$;
revoke execute on function write_mentions(text, uuid, uuid) from public, anon, authenticated, service_role;

-- write_framed (0118), which now ends by writing the mentions the body holds, and returns early for a null body only: a null framing still reaches the scan. Everything else as 0118 wrote it.
create or replace function write_framed(body text, framing uuid[], about uuid, acting uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  named uuid;
begin
  if body is null then return; end if;
  if framing is not null then
    for named in select t.id from unnest(framing[1:5]) with ordinality t(id, n) where t.id is not null group by t.id order by min(t.n) loop
      if exists (select 1 from characters c where c.id = named and c.debuted_at is not null)
         and position('user=' || lower(named::text) in lower(body)) > 0 then
        perform write_alert(named, 'framed', null, about, acting);
      end if;
    end loop;
  end if;
  perform write_mentions(body, about, acting);
end $$;
revoke execute on function write_framed(text, uuid[], uuid, uuid) from public, anon, authenticated, service_role;
