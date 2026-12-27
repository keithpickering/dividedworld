Record, written 2026-12-05.

# Staff and mentions: design

An addendum to `docs/plans/2026-12-05-mentions-design.md` (cited as M§N), from the same session with the owner. It
covers what happens when a player tags a staff persona, and when a staff persona tags or quotes a player's character.
It is built after the mentions plan. The plan is `docs/plans/2026-12-05-staff-mentions-plan.md`.

## 1. A player tags a staff persona: the `mentioned` trigger

Staff characters are debuted characters, so the composer's list offers them like anyone else.

**What happened before this design.** The posting pool already has a `named` trigger (`engine/system/pool.ts`,
`pool_named` in SQL), strength 5: a post whose words hold a persona's folded name. A mention holds its typed name, so
it trips `named` by accident. It misses a renamed persona and a hand-edited name, and it gives a deliberate tag no more
pull than a passing name-drop.

**Weighed:**

- counting mention ids inside `named`, at the same strength;
- a reply guaranteed within a day, outside the daily allowance. Players could farm staff attention, and the allowance
  would stop bounding cost.

**Chosen by the owner:** a new trigger, **`mentioned`**, stronger than every other trigger by default.

- **What it reads.** `pool_mentioned(since, until)` reads the window's posts for mentions by M§1's grammar, by id, of a
  staff character other than the post's own author. The developer persona and the anonymous stand-in are left out, as
  `named` leaves them out.
- **Its shape.** The same shape as `named` (`PostSignal`, the five newest per persona, and `n`), so it flows through
  `candidates` and `pick` unchanged.
- **No double count.** A post that a persona would get as both `named` and `mentioned` counts as `mentioned` only.
  `named` drops the post for that persona.
- **Its strength.** The default is 8, against 5 for the strongest today. The daily allowance and once-a-day-per-persona
  still hold, so tags cannot force replies, only win ties for attention.
- **The reason line** the persona is told: "a post tagged you".
- **The masks.** It reads public posts and staff characters' ids only, as `named` does.

`pool.strengths` names every trigger and refuses a stray key (`engine/rules/instance.ts`). So adding one reshapes a
setting, and it lands over two releases (§5).

## 2. A staff persona tags a character

The owner on why a tag is worth having: a mention is usually for someone who is not active in the thread, so there is
nothing of theirs to quote, or for talking about someone in the third person. So a tag must be inline and natural, and
not a list bolted onto the start of a post. The owner accepted that an `@Name` that does not resolve stays plain text.

**Weighed:**

- a `mentions` field of ids, written by the engine at the start of the post. Not natural, and quotes already do that
  job.
- `{{1}}` placeholders with a side list of ids. Natural, but more for a model to get wrong, and more to repair.

**Chosen:** the persona writes **`@` and the character's name** inline, in its own words. The engine resolves each one
to a mention when the post is written.

- **The resolver.** `resolve_tags(body, author)` is plain SQL, called by each staff writer before the insert. It finds
  each `@` that M§1's preceding-character rule allows and that is not already the start of an `@[…](…)` mention. It
  takes the text after the `@`, up to 40 characters, and tries the prefixes that end at a word boundary, longest first.
  Each prefix is folded with `name_skeleton` and looked up by `characters.name_key`, the unique index, so the look-up
  costs one indexed read per prefix and never a scan.
  - **The first debuted character found** that is not the author is written in place as `@[<the words as written>](<id>)`.
  - **At most 3** are resolved per post. Any `@` after that stays as written.
  - **An `@Name` that matches nothing** stays plain text (M§2 draws it as text).
  - It resolves against any debuted character, not only those in the prompt (§3).
- **It never invents and never destroys.** The words stay the model's own. Only the syntax around a name is added, and
  the name drawn is the current name (M§2). A free-text name reaching an alert is the bounded kind of choice the rules
  allow: the effect is one alert, the target set is debuted characters, and the cap is 3.
- **Which writers.** Every place the chatter run writes a persona's words: `write_staff_act` (a pool post, or a turn
  through `write_staff_turn`), `write_staff_spin` and `write_staff_thread`. Other model-written staff words (meeting
  minutes, the Boss's announcements) are open (§6).

## 3. What the persona is told

The owner chose no candidate list: the habit need not be encouraged beyond the persona knowing it can tag.

- **The prompt** gains one line: "To tag a character, write @ and their exact name; they are told." That is about 20
  tokens.
- **No list of characters to tag.** Weighed: a short list of recently active characters who are not in the thread. It
  is about 60 to 100 tokens a call (ten names), cheap on Haiku. It would mainly help spelling, and the names a persona
  would want are already in its prompt:
  - the thread's posts;
  - its notes (`staff_notes_recent`);
  - for the Boss, the opinions and grudges its memory keeps by character across seasons (`engine/system/memory.ts`).
    This is how a persona remembers a character from months ago.

## 4. Staff posts alert

- **Mentions.** Each staff writer calls `write_mentions(body, written, null)` (M§4) after the insert. A resolved tag
  alerts the character's owner, with M§4's words and skips. A staff character is never alerted.
- **Quotes: a gap the owner asked to close here.** A pool reply that quotes a player's post writes no `quote` alert
  today (`write_staff_act` springs the quote's traps and writes no alert). From here it writes one, as a player's quote
  does, to the quoted post's author through `write_alert(…, 'quote', null, written, null)`. This applies only where the
  quote kept its target, so a doctored or No-quoted reply writes none.

## 5. The layers and the releases

Everything is the engine's. Divided World spreads `DEFAULT_STRENGTHS` into its settings
(`instances/divided-world/settings.ts`), so it picks up the new trigger without a line of its own.

- **Release 1.** The engine knows `mentioned`. `pool.strengths` accepts it as an optional key; when it is absent the
  engine uses `MENTIONED_STRENGTH`, 8. `DEFAULT_STRENGTHS` does not yet include it, so Divided World's seed does not
  write it. The SQL (the signal, the resolver, the alerts) ships here.
- **Release 2.** `DEFAULT_STRENGTHS` gains `mentioned: 8`, the key becomes required, and the fallback goes.
  **Dropped 2026-12-27, by the owner's decision; never built.** The key stays optional and the fallback stays. The
  plan's Task 5 says why.

## 6. Open

- **Other model-written staff words** (meeting minutes, the Boss's word, announcements) do not resolve tags. Each is
  one call to `resolve_tags`, once an owner wants it there.
- **A persona tagging another persona** resolves and can set off that persona's `mentioned` trigger, which makes a
  staff conversation. It is bounded by the allowance, as today's `named` between staff is.
- **Tagging the developer persona** draws a mention and sets off nothing: the developer persona speaks only on Updates.
