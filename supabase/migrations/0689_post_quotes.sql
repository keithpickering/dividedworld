-- post_quotes: the posts a post quotes, in order (docs/plans/2026-12-28-staff-quotes-plan.md, Task 1; design docs/plans/2026-12-28-staff-quotes-design.md, section 4). The alerts, the springs and the waiting replies are to read this one list; until
-- they do, nothing a player reaches reads it. A quote counts when it is real, is not forged and stands in no other quote. A player's post counts its target too, first, where its words do not quote it; a staff post and a spin count their words alone.
-- No Act is touched ("Append-only"), and an edit adds nothing.
--
--   1. post_quotes          the table, append-only by the triggers quote_refs has (0340).
--   2. bbcode_walk          0480's definition with one more column, outer_quotes: the Acts of the real quotes that stand in no other real quote.
--   3. post_quotes_of       the one definition of the list; write_post_quotes writes one Act's rows from it.
--   4. the first fill, the lock, the trigger and the catch-up.
--
-- The failure policy (0685's): the trigger never stops a player's post. It catches every error, writes the Act and the SQLSTATE to the server's log (`raise log` never goes to a client) and lets the post land with no rows.
-- To mend it: `select write_post_quotes(a) from acts a where a.id = '<that Act>'`. A statement_timeout is not caught by `others` and cancels the post, as it does the post's own work today.
--
-- On a live, slow server, in one transaction: the table and functions; the first fill (it only reads acts, so players write on); `share row exclusive` on acts, so reads go on and writes wait; the trigger; and the catch-up of what was
-- written during the fill; the key to acts is validated after the commit (READ COMMITTED: each statement sees every commit up to the lock). No post is missed: one committed before the fill listed the Acts is in that list; one committed after it and before the lock is found by the
-- catch-up; one in flight at the lock is waited for, and so found too; one that starts later waits for the commit and meets the trigger.
--
-- Cost at a busy instance's scale: a post with no `[quote=` and no target runs nothing; any other is one walk of its own words and an index probe for each post it quotes, whatever the instance holds. The catch-up reads the ids of every post
-- once, from an index, while writes wait.
-- Masks: the list holds Act ids alone, public in the words and the target of the post, and no API role may read it or call anything here. Ways out: no state is added.

begin;
set local statement_timeout = 0;

-- ---- 1. post_quotes ----

-- The unique key holds "an Act quotes a post once", and is the index a read by quoted post uses. No foreign key on `quoted`: the writer checks that the Act exists, acts are never deleted, and a key check would lock each quoted Act's row, a player's post among them, on every quote.
create table public.post_quotes (
  act uuid not null,                      -- its key to acts is added under the lock below: adding one here would hold acts' writers for the whole fill
  n integer not null check (n >= 1),
  quoted uuid not null,
  primary key (act, n),
  unique (quoted, act)
);
alter table public.post_quotes enable row level security;
revoke all on table public.post_quotes from public, anon, authenticated, service_role;

create function public.post_quotes_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'what a post quotes is never edited or removed (%); an Act''s words do not change', tg_op using errcode = 'P0001';
end $$;
revoke all on function public.post_quotes_append_only() from public, anon, authenticated, service_role;
create trigger post_quotes_no_update before update or delete on public.post_quotes for each row execute function public.post_quotes_append_only();
create trigger post_quotes_no_truncate before truncate on public.post_quotes for each statement execute function public.post_quotes_append_only();
-- Always: a session in replica mode, as a restore with triggers disabled runs, fires them too.
alter table public.post_quotes enable always trigger post_quotes_no_update;
alter table public.post_quotes enable always trigger post_quotes_no_truncate;

-- ---- 2. bbcode_walk ----

-- The type of its answer changes, so it is dropped and made again, with the same grants. Every caller reads its columns by name. It is 0480's definition with `outer_quotes` added: a count of the real quotes open, and a second list.
drop function bbcode_walk(text, uuid, uuid[], boolean);

create function bbcode_walk(body text, quoted uuid, forged uuid[] default '{}', want_held boolean default false) returns table(plain text, excerpt text, quotes text[], unquoted text, held jsonb, source text, outer_quotes text[])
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
  if body is null or body = '' then plain := ''; excerpt := ''; quotes := '{}'; unquoted := ''; held := '{}'::jsonb; source := case when want_held then '' end; outer_quotes := '{}'; return next; return; end if;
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
  return next;
  return;
end
$$;

revoke execute on function bbcode_walk(text, uuid, uuid[], boolean) from public, anon;
grant execute on function bbcode_walk(text, uuid, uuid[], boolean) to authenticated, service_role;

-- ---- 3. the list ----

-- The posts a post of these words, this target and this verdict quotes, in order, each once. `forged` may be null. It reads nothing of the post itself, so it can be asked before the post is written.
create function public.post_quotes_of(body text, target uuid, forged uuid[], staff boolean) returns uuid[]
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  doctored constant uuid[] := coalesce(forged, '{}');
  listed uuid[] := '{}';
begin
  -- Only `[quote=` can name an Act, so other words are not walked.
  if body ilike '%[quote=%' then
    listed := array(select u.x from bbcode_walk(body, null, doctored) w, unnest(w.outer_quotes::uuid[]) with ordinality u(x, o)
                    where u.x <> all (doctored) and exists (select 1 from acts a where a.id = u.x) order by u.o);
  end if;
  if not staff and target <> all (doctored) and target <> all (listed) and exists (select 1 from acts a where a.id = target) then
    listed := target || listed;
  end if;
  return listed;
end $$;
revoke all on function public.post_quotes_of(text, uuid, uuid[], boolean) from public, anon, authenticated, service_role;

-- The rows of one post or spin; any other Act writes none. Run again it adds nothing, so it also mends a post the trigger could not list.
create function public.write_post_quotes(a public.acts) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if a.kind not in ('post', 'spin') then return; end if;
  insert into post_quotes (act, n, quoted)
  select a.id, q.n, q.quoted
  from unnest(post_quotes_of(
      case when jsonb_typeof(a.payload -> 'body') = 'string' then a.payload ->> 'body' end,
      case when a.kind = 'post' then a.target_act_id end,         -- a spin's target is its origin, which is not a quote
      act_forged(a.payload),
      exists (select 1 from characters c where c.id = a."character" and c.staff is not null))) with ordinality q (quoted, n)
  on conflict do nothing;
end $$;
revoke all on function public.write_post_quotes(public.acts) from public, anon, authenticated, service_role;

-- ---- 4. the first fill, the trigger and the catch-up ----

-- The posts there are now. The catch-up takes every one that is not among them.
create temp table post_quotes_listed on commit drop as select id from public.acts where kind in ('post', 'spin');
analyze post_quotes_listed;

select public.write_post_quotes(a)
from post_quotes_listed l join public.acts a on a.id = l.id
where a.payload ->> 'body' ilike '%[quote=%' or (a.kind = 'post' and a.target_act_id is not null);
analyze public.post_quotes;

lock table public.acts in share row exclusive mode;

-- The key to acts, not validated yet: every row written from here on is checked, and the ones the fill wrote are validated after the commit, while writes go on.
alter table public.post_quotes add constraint post_quotes_act_fkey foreign key (act) references public.acts (id) not valid;

-- It runs after the insert, so the verdict acts_forged_quotes (0393) wrote is in the row's payload.
create function public.acts_post_quotes() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    perform write_post_quotes(new);
  exception when others then
    -- A player's words are never lost to this list. Mend: select write_post_quotes(a) from acts a where a.id = <the id logged>.
    raise log 'post_quotes: % was not listed (%)', new.id, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.acts_post_quotes() from public, anon, authenticated, service_role;
create trigger acts_post_quotes after insert on public.acts for each row
  when (new.kind in ('post', 'spin') and (new.payload ->> 'body' ilike '%[quote=%' or (new.kind = 'post' and new.target_act_id is not null)))
  execute function public.acts_post_quotes();

-- The catch-up, while writes wait. The posts' ids come from an index without reading the table (the partial index acts_patrol_posts, 0110, once it is the smaller), and each late one is then fetched by its key, so the wait does not grow with the words the instance holds.
set local enable_seqscan = off;
set local jit = off;                -- the plan above is priced past jit_above_cost, and compiling it would take longer than running it, while writes wait
with late as materialized (
  select p.id from public.acts p where p.kind in ('post', 'spin') and not exists (select 1 from post_quotes_listed l where l.id = p.id)
)
select public.write_post_quotes((select a from public.acts a where a.id = late.id)) from late;
set local enable_seqscan to default;
set local jit to default;

commit;

alter table public.post_quotes validate constraint post_quotes_act_fkey;
