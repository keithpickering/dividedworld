Record, written 2026-11-29.

# Secret emoji: design

A design session with the owner, who proposed "hidden Overreaction codewords that will add nonstandard emojis from a
preset pool", and attached the first one, a face the owner drew. Its plan is
`docs/plans/2026-11-29-secret-emoji-plan.md`. The rule question it raised is #1333.

No codeword is written in this design, its plan or anywhere in the repository (section 2). Where an example is needed it
is `:example:`, which is not one.

## 0. What exists today

- **Overreaction** (`instances/divided-world/cards/overreaction.ts`) adds one emoji to one post's picker and the caster
  says which quadrant it scores in. Its `validateConfig` is `localReaction` (`engine/rules/emoji.ts`): exactly one RGI
  emoji, not one the instance already has, and a quadrant.
- **The checked configuration is what is stored.** `decided` in `engine/rules/cards.ts` returns `config: checked.value`,
  and the Edge Function (`supabase/functions/act/core.ts`) writes that, so a validator may set the quadrant whatever the
  form sent.
- **The database already takes a codeword.** `post_reaction_kinds.emoji` is 1 to 16 characters with no whitespace, and
  `local_reaction_key` (`0359_post_reactions.sql`) builds the key from the characters' code points in hex, so
  `:example:` keys as `x-3a-65-78-61-6d-70-6c-65-3a` and passes the key's check. SQL cannot tell an emoji from other text
  and leaves that to `validateConfig`, as its header says. No migration is needed.
- **A post's words** are parsed to a tree (`engine/bbcode/parse.ts`) and drawn by `BbCode` (`engine/ui/bbcode/render.tsx`)
  for posts, signatures, profiles, quotes, previews, spun threads' ORIGIN boxes and the front door. Cards that act on
  words read the visible text (`engine/bbcode/visible.ts`), and the server's `bbcode_plain` is held to the same words.

## 1. The rule: an Easter egg may go unmentioned

"The fiction may lie; the log never does" said whatever the glass and the persona say about how the game works is always
true and never bluffs. Read strictly, it leaves no room for a surprise. The owner: "I think the rules just don't account
for the idea of an Easter egg currently. Withholding superficial information isn't dishonest; revealing that which is
meant to be a surprise works against enjoyment." The rule gains a last sentence, in the wording the owner accepted:

> An Easter egg may go unmentioned: the glass and the persona may leave a hidden thing out so a player can find it, as
> long as nothing they say is made false by it, and once a player finds it, it works as the log and the glass describe
> what it does.

So Overreaction's description keeps "It can be any single emoji the forum does not already use", which stays true, and
says nothing of codewords. The log names a secret reaction by its codeword (`added a :example: reaction`), which is what
was done.

## 2. The pool, and where the codewords live

A **secret emoji** is a codeword, a picture the owner drew, a short spoken name and the quadrant it scores in.

- **A codeword** is a colon, 2 to 14 of `a-z`, `0-9` and `_`, and a colon. Letters are folded to lower case, so
  `:Example:` is `:example:`. Fourteen is the most the reaction's 16-character column holds with its colons.
- **Hashes only (chosen).** The repository holds each codeword's hash, never the codeword. The owner keeps the
  codewords. KayfaBB will be published as open source, so a plain list anywhere in the repository is a list anyone reads.
  The alternative, a plain list in server-only code with browsers given hashes, was easier to review and was turned down.
- **The hash** is FNV-1a, 64 bits, over the UTF-8 of `kayfabb-secret-emoji:` and the folded codeword, as 16 lower-case
  hex digits. It is pure and synchronous, so the parser's renderer, the Edge Function and a Node tool all run the same
  function. It hides the list from anyone reading the page's source. It does not stop someone guessing short words one
  at a time, and the owner accepted that ("a high level of secrecy is not crucial, but it would be nice to hide the
  complete list if it's not much trouble").
- **The picture** is filed under its hash (`<hash>.svg`), so its file name gives nothing away. It is an SVG held to the
  same safety reading as card art (`tools/art-files.mjs`), with a size cap.
- **Adding one** is a command the owner runs: `npm run secret-emoji -- add <codeword> <picture.svg> <quadrant> "<name>"`.
  It folds and checks the codeword, hashes it, refuses one already in the pool, copies the picture under its hash and
  writes the entry. The owner commits the result. A session handed a codeword runs the same command and never writes
  the codeword into a commit, a PR or an issue.
- **Licensing.** The owner draws every picture ("I will only provide ones that I drew myself"). They are declared in one
  `licenses.json` row in their folder, maker Keith Pickering, under the layer's own terms, so a PR that adds one ticks
  the license box. The License & credits page lists that row's files by their hash names: it shows how many pictures
  there are and lets anyone open them, but not their codewords.

## 3. Where a codeword draws its picture

**BBCode text and Overreaction (chosen).** Wherever `BbCode` draws a post's words, a codeword in the pool is drawn as its
picture, and so is a secret reaction's chip and picker button. Thread titles, character names and the short text a card
asks for (Autocorrect's, Laugh Track's, Stick Around's) stay plain, as `[b]` does there today. The alternatives were
adding thread titles, which every screen that shows a title would need to change, and everywhere, which would put
pictures into names that logs, alerts and mentions show.

- **To every card, a codeword is its text (chosen).** The parse tree, the visible text, `bbcode_plain`, search and the
  export are unchanged: only the drawing differs, so nothing on the server needs the pool. Autocorrect can tape over
  `example`, and a redaction covers it. The picture is drawn only where its whole codeword lies in plain words that no
  text layer's run touches. Under a replace run the run draws what it draws, as it would over any words. Under a wrap run
  (an effect that draws the words in place) the codeword is drawn as the text it is, since a run's `render` is given a
  string. The alternative, counting a codeword as nothing, like an image, would have put the pool in the database for
  the server to skip, and was turned down.
- **A codeword split by formatting** (`:exa[b]mple[/b]:`) is not one: it lies across two text nodes. A codeword in
  `[code]`, `[noparse]` or a link's words is shown as written.
- **It teaches its codeword (chosen).** Hovering the picture shows its codeword in a small tip. A tap shows the same tip,
  and so does keyboard focus where the picture is inside something focusable. Its accessible name is the spoken name and
  the codeword ("a grinning face, :example:"), so a screen reader hears what a sighted reader can learn by hovering.
  Each egg spreads by being seen, and a quote copies the codeword anyway. The alternative, learning it only by quoting,
  would have left a codeword seen only as a reaction unlearnable.
- **Its size** is the line's emoji size, 1.25em tall, and its alignment is the same as an emoji's, so a line keeps its
  height. It is the player's own content, like an `[img]`, and is drawn in its own colors in either world.
- **A codeword not in the pool**, or one removed later, is drawn as the text it is. A reaction chip whose codeword has
  left the pool draws its codeword as text and keeps its count and quadrant.

## 4. Overreaction with a codeword

- The caster types a codeword where they type an emoji. One in the pool is accepted, and its quadrant is the pool's:
  the validator returns the pool's quadrant whatever was sent, and the form shows no quadrant choice, only "*picture*
  scores as *label* here."
- A codeword not in the pool is refused as "choose one emoji", exactly as any other text is. Nothing tells a caster they
  typed a codeword's shape.
- The key is the one the database builds today from the folded codeword, and the chip finds its codeword from the key
  (`emojiOfKey` learns a second shape: the decoded text is a codeword). The settlement reads the quadrant the play
  stored, as it does for any post-local reaction.
- The `seen` sentence a staff read gives The System says `added a :example: reaction`. The System's model may then use
  the codeword in its own words, which spreads it as a player would.

## 5. A quadrant for each plain emoji

Overreaction let the caster label any emoji, so a 😎 could score as excited negative and lead other players into leaving
a reaction its author did not want. The owner was unsure whether that was fun or "just confusing + undermining the
authenticity of reactions".

**A map of the clear ones (chosen).** Divided World ships a map from an emoji (by its base, `emojiBase`: no variation
selector, no skin tone) to its quadrant, for emoji whose feeling is plain: faces, hand gestures and hearts, about 150 to
250. For a mapped emoji the quadrant is fixed, as a secret emoji's is, and the form shows "😂 scores as *label* here."
Everything else (🦆, 🍕, 🗿) stays the caster's call, so a creative label survives where the meaning is open. The
alternatives were keeping the caster's choice for every emoji (a mislabel is a bluff a careful reader can catch on the
chip's label) and mapping every emoji (about 1,900 judgment calls, and the card loses "say how it scores").

- An emoji is left out of the map where people use it both ways (🤔, 😐, 😶, 🙃, 😏, 🫠, 💀) or where it pictures a thing
  rather than a feeling.
- The card's description changes from "you say whether it scores as …" to "A face, a gesture or a heart scores the way
  it looks; for anything else, you say whether it scores as …".
- A play already on a post keeps the quadrant it was given: an Act is never edited, and a post-local reaction's key
  never changes quadrant (0359).

## 6. What it touches

- **The layers.** The engine gains the codeword shape, the hash, a second key shape in `emojiOfKey`, `localReaction`'s
  fixed quadrants, `InstanceUi.secretEmoji` (each entry's hash, spoken name and picture URL; empty when an instance has
  none), and the drawing in `BbCode`, the chips and the picker. Divided World holds the pool's entries, the pictures, the
  quadrant map, the command and Overreaction's use of them. The engine never names a codeword, a picture or an emoji's
  quadrant.
- **The masks.** Nothing added reads who owns a character, a class or who reacted. A refusal for a codeword not in the
  pool is the same words, after the same reads, for every caster. Which codewords exist is the game's secret, not a
  player's private fact.
- **States.** None added. A secret reaction ends as any Overreaction does (an admin's end), and a codeword that leaves
  the pool falls back to its text.
- **Scale.** The renderer scans each text node once for the codeword shape, which is linear in the post's words and
  memoized with the parse; only a match is hashed, and the pool is a map by hash. Nothing grows with players or Acts.

## 7. Open

- Which emoji the map holds is a judgment the build drafts from Unicode's "Smileys & Emotion" group, the hand subgroups
  of "People & Body" and the hearts. The owner reads the table in the build PR.
- The first secret emoji is the owner's, added with the command after the build lands, from the picture the owner
  attached to this session.
