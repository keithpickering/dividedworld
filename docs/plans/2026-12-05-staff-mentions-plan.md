Record, written 2026-12-05.

# Staff and mentions: plan

Carries out `docs/plans/2026-12-05-staff-mentions-design.md` (cited as §N), after
`docs/plans/2026-12-05-mentions-plan.md` has merged; M§N cites `docs/plans/2026-12-05-mentions-design.md`. That plan's `write_mentions`, grammar and renderer are used here.
Tasks 1 to 4 are one PR. Task 5 is a second, later PR (§5). Line numbers are as of `bd136e1`; a build reads each
function by name.

**Migrations.** Each migration copies a function it replaces from the newest migration that defines it, found with
grep, and takes the next free number at build time.

**Testing.** Test first, with the red run recorded. Run `npm run typecheck` and `npm run build` once at the end. No
deployed database, bucket or connector is touched, and no paid model call is made: the chatter tests use their fake
model.

**The layers.** Every task is the engine's.

**The masks.** `pool_mentioned` and `resolve_tags` read public posts, `characters.name_key` and `debuted_at` only. The
alerts go through `write_alert`, whose skips depend on no one watching. Nothing reads who owns a character or who
reacted.

**Ways out.** No state is added.

## Task 1. `resolve_tags` and staff alerts

Model: sonnet

**Files:** a new migration `NNNN_staff_mentions.sql` and `supabase/tests/NNNN-staff-mentions.sql`.

**`resolve_tags(body text, author uuid) returns text`.** Stable, not security definer, executable by no API role. It
follows §2:

- Walk the `@` positions left to right with `regexp_matches(…, 'g')` and ordinality, skipping one that begins a
  well-formed mention and one that fails the preceding-character rule.
- For each, take up to 40 characters after it, stopping at a line break. List the prefixes that end at a word boundary
  (a space, punctuation, or the end), longest first, and look up `characters` where
  `name_key = name_skeleton(prefix)` and `debuted_at is not null` and `id <> author`.
- The first hit is rebuilt as `@[` + the prefix as written, with `]` removed, + `](` + id + `)`.
- Stop after 3 resolved. Return the body unchanged when there is nothing to resolve.
- The header says what is bounded: at most 40 prefixes per `@`, a bounded count of `@` examined (say 20), and each look-up
  an equality on the unique `characters_name_key` index.

**Redefine whole:**

- `write_staff_act`, for `kind = 'post'`:
  - Before the insert, `payload := jsonb_set(payload, '{body}', to_jsonb(resolve_tags(payload->>'body', who)))`.
  - After the insert, `perform write_mentions(…, written, null)`.
  - Where `quoting and kept is not null`, `perform write_alert((select a.character from acts a where a.id = kept),
    'quote', null, written, null)`.
- `write_staff_spin` and `write_staff_thread`: the body is resolved before the insert, and `write_mentions` is called
  after it.

**Tests first:**

- `@Pipewrench II is up to something` resolves to the mention, and the owner gets one `mention` alert.
- Where `Pipewrench` and `Pipewrench II` both exist, `@Pipewrench II` resolves to the longer name and `@Pipewrench.`
  to the shorter.
- Lookalikes and case fold: `@pipewrench ii` resolves.
- `@Nobody` stays text, with no alert.
- The author's own name stays text.
- `e@Pipewrench` stays text.
- An existing `@[X](<id>)` is left alone and still alerts.
- Four tags resolve three.
- An undebuted character's name stays text.
- A pool reply quoting a player's post writes a `quote` alert to its author. One quoting a staff post writes none. One
  turned into a plain reply by No quote writes none.
- A body of 10,000 `@` stays within the test's time bound.

## Task 2. The `mentioned` signal

Model: sonnet

**Files:** the same migration, `supabase/tests/NNNN-staff-mentions.sql`, `engine/system/pool.ts` and its test,
`engine/system/chatter.ts` (`REASONS`), `engine/rules/instance.ts` and its test, and
`supabase/functions/chatter/core.test.ts` where `pool_signals`' shape is faked.

**SQL:**

- `pool_mentioned(since, until)` has `pool_named`'s shape. Its hits are the posts in the window whose body matches M§1's
  grammar with an id that is a staff character (`characters_public.staff`, not the developer and not the anonymous
  stand-in), and that is not the post's own author's. It keeps the five newest per staff, with `n`.
- `pool_named` drops a hit whose post is among `pool_mentioned`'s for the same staff. Add a `not exists` on the same
  grammar, by id, so neither function's answer depends on the other's cap.
- `pool_signals` gains `'mentioned', pool_mentioned(since, until)`.

**Engine:**

- `TRIGGERS` gains `'mentioned'`, and `PoolSignals` gains `mentioned`.
- `candidates` treats it as `named`.
- `REASONS.mentioned = 'a post tagged you'`.
- `MENTIONED_STRENGTH = 8` is exported. `DEFAULT_STRENGTHS` is unchanged in this release.
- `instanceProblems` accepts `strengths` with or without `mentioned`. Missing, it is read as `MENTIONED_STRENGTH`
  through one helper, `strengthOf(settings, trigger)`, which every reader of strengths calls (grep `strengths[`).

**Tests first:**

- A post mentioning a Mod Bot by id with a typed name of `X` gives `mentioned` and no `named`.
- A post naming the Mod Bot in plain words gives `named` only.
- The developer persona is never `mentioned`.
- `pick` with a `mentioned` and a `quoted` candidate for one allowance slot picks `mentioned`.
- `instanceProblems` passes `strengths` without `mentioned` and with it, and refuses `mentioned: 0`.

## Task 3. The prompt line

Model: inline

In `engine/system/chatter.ts`, where `chatterPrompt` states the words' rules, add:
`To tag a character, write @ and their exact name; they are told.` Its test asserts the line is present for a pool post,
a thread start, a spin and a turn.

## Task 4. The run, end to end

Model: sonnet

**Files:** `supabase/functions/chatter/core.test.ts`.

With the fake model answering `Ask @Pipewrench II, he knows.`, a pool post and a turn each write a body holding the
mention and an alert to Pipewrench II's owner. A model answer `@Nobody` writes plain text and no alert.

## Task 5. `mentioned` becomes a required strength (a later release)

**Dropped 2026-12-27, by the owner's decision; never built.** `mentioned` stays optional in `pool.strengths`, and
`strengthOf` keeps giving the engine's 8 where the settings leave it out. Requiring it would have taken amendments to
six laid acceptance tests whose settings lack the key, and the functions would have refused a stored `pool` row
without it, such as one from an older export, until a seed ran. A player would have gained nothing. The task below is
left as it was written.

Model: haiku

Once release 1's functions are live on every Divided World database:

- `DEFAULT_STRENGTHS` gains `mentioned: MENTIONED_STRENGTH`.
- `instanceProblems` requires it again (the stray and whole-number checks as before).
- `strengthOf`'s fallback goes.
- Divided World's settings test gains the key.

## Review focus

- **The resolver's bounds.** Check that no body, however many `@`, makes `resolve_tags` read more than its bounded
  prefixes, each an indexed equality.
- **Words kept.** The resolved body must be the model's words with only `@[`, `](id)` and `)` added. A diff of
  `resolve_tags(b)` against `b` with the mention syntax stripped must be empty.
- **No double count.** `named` and `mentioned` must not both fire for one post and one persona.
- **The release split.** Divided World's seed in release 1 must not hold `mentioned`, and every reader of strengths
  must go through `strengthOf`.
- **Staff quote alerts.** A Mod Bot's replies now alert players they quote. Check that the turn path (many replies a
  session) writes one alert per quoted post, not one per reply answered.
