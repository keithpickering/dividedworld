Record, written 2026-12-05.

# @mentions: design

A design session with the owner on #303: typing `@` in the composer opens a list of characters, and choosing one puts a
mention in the post. The mention is drawn as the character's avatar and name, links to its profile and alerts its owner.
The BBCode design (`docs/plans/2026-11-07-bbcode-tags-design.md`, section 4) left `[user=]` out in favor of this. In the
owner's words, a link to a character "should be an @ with an autocomplete dropdown, more of a search task". The plan is
`docs/plans/2026-12-05-mentions-plan.md`.

## 1. What a post holds: the name and the id

Weighed:

- **A bare `@Name`.** It reads naturally in the box. But a name can hold spaces and symbols (`NAME_MAX_LENGTH`, 40, in
  `engine/rules/actions.ts`), so where a mention ends would be a guess, and a rename would break every mention already
  written.
- **A BBCode tag** such as `[@=<id>]Name[/@]`. It is unambiguous, but wordy in the box.

Chosen by the owner: **`@[Name](<id>)`**. Choosing a character writes that text, followed by a space, into the box. The
id makes a mention unambiguous and lets it survive a rename, as `[quote=Name user=<id>]` already does for a counterfeit
quote. The writer sees the text while writing, and readers see the drawn mention.

The grammar, held by the parser and its SQL twin alike:

- An `@`, then `[`, then the name: 1 to `NAME_MAX_LENGTH` characters with no line break and no `]`.
- Then `](`, then a well-formed UUID, case ignored, then `)`.
- The `@` is at the start of the text or after a character that is not a letter or digit, so `me@[x](…)` stays text.

Anything that fails the grammar stays text, exactly as written ("The System acts; it never destroys what a player
wrote"). A name holding a `]` cannot be written inside the brackets, so choosing such a character writes its name with
each `]` dropped. The name shown comes from the id (section 2), so nothing is lost.

A mention is a leaf, like an autolink. It is matched in the parser's main pass at the `[` after an `@`, before that `[`
is read as a tag opener or Markdown shorthand, so `@[b](<id>)` is a mention and never bold. It is not matched:

- inside `[code]`, `[noparse]` or `[img]`, which are taken raw;
- inside a `[url]` or a Markdown link, since an anchor never nests;
- inside an inline spoiler, which is a button.

In those places it stays text. It works whatever `postSyntax` an instance or post has, because it is the composer's own
syntax, as BBCode is, and not Markdown shorthand.

## 2. What a reader sees: the current name

Weighed: the typed name, with the real character's avatar and link. It would allow a nickname jab such as
`@[Big Loser](<id>)`, but a label could lie about who it points to, and a rename would leave old names in old posts.

Chosen by the owner: **the current name, looked up by id.** A mention is drawn as a text-height avatar and a bold
`@Name`, one link to the character's profile (`/c/<id>`). It flows in the sentence and wraps like words. This is
`CounterfeitHead`'s rule (`engine/ui/thread/lines.tsx`): `useCharacter` reads the character through the batched
`characterLoader`, and the typed name is only the fallback.

- **The id is not a debuted character** (unknown, never debuted, or gone): the mention is drawn as the plain text
  `@Name`, the typed name, with no link and no avatar. `api.characters` returns a face only for a debuted character, so
  an undebuted mask, the writer's own included, is drawn exactly as an unknown id. Nothing differs with who owns what.
- **A staff character** (a Mod Bot, the Boss) is drawn the same way as any debuted character, by its public face.
- **While the character loads,** the typed name is drawn in the same bold, with no avatar yet, so the line does not jump.

The look is the board's house style (`docs/plans/2026-10-29-two-worlds-design.md`): Verdana, black and white, the link in
the board's link color, and the avatar at 1em with the `Mini` treatment a byline uses.

## 3. Writing one: a list at the caret

Chosen by the owner: **a list at the caret** over a strip docked under the box. It is where the eye is, and it is how
`@` behaves everywhere else people type.

- **When it opens.** An `@` is typed where a mention may start (section 1's rule for the character before it). The query
  is the text from just after the `@` to the caret. The list is asked once the query is long enough for suggest (its own
  minimum, search design section 7), and asked again as the query changes, with the combobox's debounce and its
  dropping of late replies. The query may hold spaces, since names do.
- **When it closes.**
  - Escape, which keeps the typed text and keeps the list shut until the caret leaves that `@`'s run.
  - A line break, or a query longer than `NAME_MAX_LENGTH`.
  - The caret moving out of the run, by a click or arrow keys.
  - Blur.
  - A query that ends in a space and has matched nothing.
- **Choosing.** ArrowUp and ArrowDown move through the list, Enter or Tab chooses, and a press or tap on a row chooses.
  Choosing replaces `@query` with `@[Name](<id>) ` through the Editor's `set`, the browser's own insertion, so Undo takes
  it back in one step. The caret is left after the space.
- **While it is open,** Enter and Tab belong to the list. While it is shut, they are what they always were: a new line,
  and leaving the box.
- **The ARIA.**
  - The textarea is the combobox: `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded` and `aria-controls`,
    with the active row named by `aria-activedescendant`. Focus never leaves the box.
  - A polite live line says how many characters match, as the search combobox's does.
  - The forum's own pieces meet the usual standards (CLAUDE.md, "An accessible path costs what the obstacle costs"),
    and the list is one of them.
- **Placement.** The list is placed under the caret's line, measured with a mirror of the textarea's text. It flips
  above the line where there is no room below, and stays inside the viewport on a phone.
- **What it lists.** Debuted characters only (`charactersSource`, `engine/ui/search/suggest.ts`, which Quote someone
  uses), each row a small avatar and the name. Suggest answers the same to everyone: nothing in it is computed from who
  is asking, so the masks hold.

The preview draws a mention as the thread does, since it is the same renderer.

## 4. The alert: a new written kind, `mention`

Chosen by the owner: **a new kind, `mention`,** written on a new post, a thread's first post and a spin, and never on
an edit, as `quote` and `framed` are. Weighed: alerting on an edit that adds a mention (a path quotes do not have, and
repeated edits could alert again), and no alert (a tag nobody hears about mostly defeats tagging).

- **Where.** `write_mentions(body, about, acting)` reads the ids from the body itself, in SQL, by section 1's grammar.
  Unlike `framed`, it takes no list from the client. It is called at the end of `write_framed`, which every path that
  writes a player's post already calls (post, thread start, spin, apology and face-down move). That changes one function
  rather than every caller's signature. Every caller pairs it with `write_forged_framed`, and neither depends on the
  other's rows, so the order between them does not matter.
  - **Weighed:** a `mentioning uuid[]` argument on each caller, as `framing` is. It means many functions redefined
    whole, for a list the database can read from the body as cheaply as it checks one.
  - **What is matched where the renderer would draw text.** The SQL scan does not know `[code]` or `[url]`, so a
    mention written inside code alerts, though it is drawn as text. `write_framed`'s own check is as loose (a
    `user=<id>` anywhere in the body). It is accepted and named in Review focus.
- **What it skips.**
  - Anything after the first 5 distinct ids, so a post's cost is bounded.
  - An id that is not a debuted character.
  - Through `write_alert`: a staff character, and the acting account's own masks.
  Every skip is silent, and nothing in the post's reply differs, so a mention never tells its writer who owns what. The
  five are `mention`'s own, apart from `framed`'s five.
- **Not deduplicated.** A post that quotes a character and also mentions it writes both alerts: "was quoted" and "was
  mentioned" are each true. Weighed: skipping a mention for a character the same Act already alerted. It would be
  read from whether `write_alert` wrote a row, which turns on who owns the character, and `write_forged_framed`'s
  header holds that which places are taken is never worked out that way. Two true lines are cheaper than a rule bent
  for one fewer.
- **Its words** (`engine/ui/alerts/words.ts`), plain and true: "Pipewrench II was mentioned", then "In *thread title*,
  post #N.", with the way to the post. It names no writer, as `quote` names none.
- **The toast.** The engine's default is on (`TOAST_DEFAULTS`). Divided World's `toastDefaults` gains `mention` in a
  later release (section 6).

## 5. What the rest of the game reads

Chosen by the owner: **card effects skip a mention; search reads its name.**

- **The card walk** (`visibleWalk`, `engine/bbcode/visible.ts`) takes a mention as a link: one separator and no words.
  So Autocorrect, a cover and every text layer never write over a mention. The name drawn there may not be the name
  typed, and a layer drawn against the typed name could cover the wrong letters.
- **The plain words** read a mention as `@` and its typed name: the search index (`bbcode_plain` and `bbcode_walk` in
  SQL) and the plain fixtures (`engine/bbcode/plain.fixtures.ts`), held in both languages. So a search for a name finds
  the posts that mention it. Until now the plain words have been the card walk collapsed. From here they are that walk
  with one difference, at the mention, and the fixtures hold both.
- **The System's models** read a post's body as BBCode (`engine/system/cover.ts`), so a model already sees
  `@[Pipewrench II](<id>)` and knows who is meant. Nothing changes there.

## 6. The layers and the releases

Everything is the engine's: the grammar, the renderer, the combobox, the alert kind and its words. Divided World's one
part is adding `mention` to its `toastDefaults`.

A new value in a closed list (`ALERT_KINDS`) lands over two releases (`docs/plans/2026-11-27-release-order-design.md`).
The first release carries the migration, which lets the checks, `set_preferences` and `settings_held` accept `mention`
and writes the alert, plus the engine. The second writes `mention` into Divided World's `toastDefaults`, once every
function reading the seed knows it.

## 7. The masks

- **Suggest** answers from debuted characters' public names to anyone alike.
- **A mention's drawing** depends only on whether the id is a debuted character, which is public.
- **The alert** is written to the owner alone. Which ids it reads is worked out from the body and public facts (a
  debut), never from whether a row was written. Its skips (own mask, staff, undebuted) change nothing
  the writer or any other player can see: the post's reply, its timing to within one indexed insert, and the drawn post
  are the same. This is the cost `write_alert`'s header already accepts for `quote`.

A mention of your own other mask is allowed, is drawn as any other mention, and alerts nobody.

## 8. Ways out

Nothing here adds a state a player, a character or a post can be put in. A mention alert is read and cleared as every
alert is. A list left open is shut by Escape, blur or moving the caret away.

## 9. Open

- **A toolbar button** ("Mention…", a dialog like Quote someone's). Not built: typing `@` is reachable by every
  keyboard, screen reader and phone. A design later if players ask.
- **Mod Bots mentioning characters.** A staff post (`write_staff_spin` and the like) does not call `write_framed`, so a
  Mod Bot's mention is drawn but alerts nobody. Whether The System should tag characters, and through which bounded
  choice, is a design of its own.
- **Mentions in profiles and signatures.** They draw wherever BBCode draws, but alert only from a post.
