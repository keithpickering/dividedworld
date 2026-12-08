Record, written 2026-11-29.

# Secret emoji: plan

Carries out `docs/plans/2026-11-29-secret-emoji-design.md`. One PR from `main`, seven tasks in order. The rule change it
rests on (CLAUDE.md, "The fiction may lie; the log never does", #1333) is in the design's PR, not this one.

**No codeword enters the repository.** Tests use fixture pools built in the test from `:example:` and `:other_1:`,
neither of which is in Divided World's pool. Nothing in this PR adds a real entry: Divided World's pool ships empty and
the owner adds the first after merge (design, section 7).

Run only the tests for the changed files during a task, then `npm run typecheck` and `npm run build` once at the end,
with the tail in the PR. No deployed database, bucket or connector is touched. **No migration is added**: the database
already takes a codeword (design, section 0), and Task 6 proves it with a test.

**The layers.** Engine: `engine/rules/emoji.ts`, `engine/ui/types.ts` (`InstanceUi.secretEmoji`), a new
`engine/ui/emoji/`, `engine/ui/bbcode/render.tsx`, `engine/ui/reactions/`. Instance: `instances/divided-world/` (the
pool, the pictures, the quadrant map, Overreaction, its form) and `tools/secret-emoji.mjs`. The engine names no codeword,
no picture and no emoji's quadrant; the boundary check (`tools/check-engine-boundary.mjs`) holds this as it does today.

**The masks.** Nothing reads who owns a character, a class or who reacted. A codeword not in the pool is refused as
"choose one emoji" after the same reads as any other text. No payload, Realtime event or timing is added.

**States.** None added (design, section 6).

**Scale.** One linear scan per text node, memoized with the parse; a map lookup by hash per match.

**Release.** No setting changes shape. The new validator reaches the server when the owner deploys the `act` Edge
Function; until then the server refuses a codeword as "choose one emoji", which is what it says today.

## Task 1. The codeword, its hash, its key and its quadrant

Model: sonnet

**Files:** `engine/rules/emoji.ts`, `engine/rules/emoji.test.ts`, `engine/rules/types.ts`.

Tests first, in `emoji.test.ts`, each run red before the code:

- `codeword(' :Example: ')` is `':example:'`; `codeword(':a:')`, `codeword(':fifteen_chars_x:')`, `codeword(':ex ample:')`,
  `codeword('example')`, `codeword(':exa-mple:')` and `codeword(42)` are `null`.
- `codewordHash(':example:')` is `'9ffda9e65b87f14b'` and `codewordHash(':other_1:')` is `'4f101da9b1e6714b'` (the
  vectors this plan computed; they pin the function the Edge Function, the browser and the tool must share).
- `localKey(':example:')` is `'x-3a-65-78-61-6d-70-6c-65-3a'`, and `emojiOfKey` of that key is `':example:'`. A key
  that decodes to `':Example:'` (upper case) or to `'example'` is `null`.
- `localReaction({ emoji: ':example:', quadrant: 'boredNegative' }, reactions, { secret })` with `secret` a pool holding
  `:example:` as `calmPositive` is ok with `{ emoji: ':example:', quadrant: 'calmPositive' }`, and with no quadrant sent
  it is the same. `:other_1:` against that pool is refused as `'choose one emoji'`. With no `secret` given, a codeword
  is refused the same way.
- With `quadrants: { '😂': 'excitedPositive' }`, `{ emoji: '😂', quadrant: 'boredNegative' }` is ok with
  `excitedPositive`, and so is `{ emoji: '😂' }`. The map is read by `emojiBase`, so `{ '👍': 'calmPositive' }` fixes
  `👍🏽`, and the emoji returned is the one typed (`👍🏽`). An emoji not in the map still needs its quadrant, refused as
  today.

Code:

- `types.ts`: `export interface SecretEmoji { readonly hash: string; readonly name: string; readonly quadrant: Quadrant }`.
- `emoji.ts`:
  ```ts
  /** A codeword: a colon, 2 to 14 of a-z, 0-9 and _, and a colon (16 in all, post_reaction_kinds.emoji's bound). */
  export const CODEWORD = /^:[a-z0-9_]{2,14}:$/;
  /** The trimmed, lower-cased text when it is one codeword, else null. */
  export function codeword(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const t = value.trim().toLowerCase();
    return CODEWORD.test(t) ? t : null;
  }
  /** FNV-1a, 64 bits, over `kayfabb-secret-emoji:` and the folded codeword, as 16 hex digits. */
  export function codewordHash(word: string): string {
    let h = 0xcbf29ce484222325n;
    for (const b of new TextEncoder().encode(`kayfabb-secret-emoji:${word}`)) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
    return h.toString(16).padStart(16, '0');
  }
  ```
  `emojiOfKey` returns the decoded text when `CODEWORD.test(decoded) && localKey(decoded) === key`, before its emoji
  test. `localReaction` takes a third argument `fixed: { secret?: readonly SecretEmoji[]; quadrants?: Readonly<Record<string, Quadrant>> } = {}`:
  a codeword is looked up by `codewordHash` (ok with the entry's quadrant, else `'choose one emoji'`); then the emoji
  check as today; then a mapped base returns its quadrant whatever was sent; then the quadrant check as today. The
  module's header comment gains a paragraph naming the design.

## Task 2. Drawing a secret emoji

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/emoji/SecretEmoji.tsx` (new), `engine/ui/emoji/secret-emoji.css` (new),
`engine/ui/emoji/SecretEmoji.test.tsx` (new), `engine/ui/bbcode/render.tsx`, `engine/ui/bbcode/render.test.tsx`,
`engine/ui/bbcode/layers.test.tsx`, `engine/ui/reactions/Reactions.tsx`, `engine/ui/reactions/Picker.tsx`,
`engine/ui/reactions/Reactions.test.tsx`, and wherever the engine's test context builds an `InstanceUi` (give it
`secretEmoji: []`).

- `InstanceUi.secretEmoji?: readonly { readonly hash: string; readonly name: string; readonly art: string }[]`, absent
  meaning none.
- `SecretEmoji.tsx`: `useSecrets()` gives a `Map` by hash from the context, memoized. `splitSecrets(text, secrets)`
  returns the text's pieces: strings, and `{ codeword, entry }` for each `:…:` run matching `CODEWORD` (case-folded)
  whose hash is in the map. Scan with one global regex, `/:[A-Za-z0-9_]{2,14}:/g`. `<SecretGlyph codeword entry />`
  draws a `span.kb-secret-emoji` holding an `img` (`src` the art, `alt` `${name}, ${codeword}`, `draggable={false}`,
  1.25em tall, `vertical-align` as the emoji chips use) and a tip that shows the codeword on hover, on a tap (the span
  takes `tabIndex={-1}` so a tap focuses it), and on `:focus-within`. The tip is `aria-hidden`, since the `alt` already
  says it. `<EmojiText text />` draws a chip's or a button's emoji: the picture when `text` is a codeword in the pool,
  else the text.
- `render.tsx`: the `text` case (not `noparse`) draws `splitSecrets` pieces when unlayered. In `layeredText`, only the
  plain branch (`!st.run`) splits its `words`, so a codeword is a picture only where it lies whole in one plain piece;
  a run's `render` is given strings exactly as today. `autolink` is untouched.
- `Reactions.tsx` line 456 and `Picker.tsx` line 190 draw `<EmojiText text={r.emoji} />`. `localName` takes the pool:
  a secret's name is `${name}, ${codeword}, ${label}, added by a card`.

Tests first: a post `hi :example: there` with a fixture pool draws one `img` named `a grinning face, :example:` between
the words; `:EXAMPLE:` draws it too; `:other_1:`, `[code]:example:[/code]`, `[noparse]:example:[/noparse]` and
`:exa[b]mple[/b]:` draw text only; a post with no pool draws text. In `layers.test.tsx`, a replace run over `example`
draws the run's own render and no `img`, and a wrap run over `:example:` hands `render` the string `:example:`. A chip and
a picker button for the key of `:example:` draw the `img`, and a chip for a codeword not in the pool draws its text. An
axe pass on a post holding one (`axeViolations`, as `Video.test.tsx` does) finds nothing.

## Task 3. Divided World's pool, its pictures and the command

Model: sonnet

**Files:** `instances/divided-world/secret-emoji.ts` (new), `instances/divided-world/ui/secret-emoji/index.ts` (new),
`instances/divided-world/ui/secret-emoji/art/licenses.json` (new), `instances/divided-world/ui/index.ts`,
`tools/secret-emoji.mjs` (new), `tools/check-secret-emoji.mjs` and `tools/test-secret-emoji.mjs` (new),
`tools/build.mjs` (`STEPS`), `package.json` (`"secret-emoji": "node tools/secret-emoji.mjs"`).

- `secret-emoji.ts` exports `secretEmoji: readonly SecretEmoji[]` (empty here), with a header comment naming the design
  and saying that the codewords are kept by the owner and never written in the repository.
- `ui/secret-emoji/index.ts` joins it to `import.meta.glob('./art/*.svg', { eager: true, query: '?url', import: 'default' })`
  by file name, as `ui/credits.ts` loads its files, and `ui/index.ts` gives the result as `secretEmoji`.
- `licenses.json` is `[{ "files": [], "work": "Secret emoji", "maker": "Keith Pickering", "terms": "layer" }]`; the
  command appends each new file to `files`. Confirm `tools/check-licenses.mjs` takes a row with no files; if it does
  not, the file is written by the command on the first add instead.
- `tools/secret-emoji.mjs add <codeword> <picture.svg> <quadrant> "<name>"` imports `codeword` and `codewordHash` from
  `engine/rules/emoji.ts` (tools already import `.ts`). It refuses a codeword that is not one, a quadrant that is not
  one, a blank name or one over 60 characters, a hash already in the pool, and a picture that fails
  `tools/art-files.mjs`'s SVG reading or is over 32 KB. It copies the picture to `art/<hash>.svg`, appends the entry to
  `secret-emoji.ts` and the file to `licenses.json`, and prints the hash, never the codeword.
- `check-secret-emoji.mjs` fails on: an entry whose hash is not 16 lower-case hex digits; two entries with one hash; a
  blank or long name; a quadrant not in `QUADRANTS`; an entry with no picture or a picture with no entry; a picture
  failing the SVG reading or over 32 KB; any file under `ui/secret-emoji/` that matches `CODEWORD`-shaped text in its
  name. `test-secret-emoji.mjs` drives each of those red on a poisoned copy in a temporary root (`--root`), as
  `tools/test-card-art.mjs` does, and runs `add` once in that root to see it write all three files.

## Task 4. The quadrant map

Model: sonnet

**Files:** `instances/divided-world/emoji-quadrants.ts` (new), `instances/divided-world/emoji-quadrants.test.ts` (new).

`export const emojiQuadrants: Readonly<Record<string, Quadrant>>`, keyed by `emojiBase`. Draft it from Unicode's
"Smileys & Emotion" group, the `hand-fingers-*`, `hands` and `hand-prop` subgroups of "People & Body", and the hearts,
taking only emoji whose feeling is plain (design, section 5), about 150 to 250. Leave out any emoji people use both
ways, among them 🤔 😐 😑 😶 🙃 😏 🫠 💀 👀 🤷, and every emoji in Divided World's own reaction set (`reactions.ts`), which
Overreaction refuses anyway. Group the file by quadrant with a comment line per group. Test: every key is
`singleEmoji` of itself and equal to its own `emojiBase`; no key is the base of one of the instance's reactions; every
value is in `QUADRANTS`; 😎 is not `excitedNegative` or `boredNegative`. The PR's description shows the table by quadrant
for the owner to read.

## Task 5. Overreaction takes them

Model: sonnet

**Files:** `instances/divided-world/cards/overreaction.ts`, `instances/divided-world/cards/cards.test.ts`,
`instances/divided-world/ui/overreaction/ConfigForm.tsx`, `instances/divided-world/ui/overreaction/ConfigForm.test.tsx`,
`instances/divided-world/ui/cards/overreaction/ui.ts`.

- `validateConfig: (config) => localReaction(config, reactions, { secret: secretEmoji, quadrants: emojiQuadrants })`.
  Its header comment says the codewords are a pool kept as hashes (design, section 2) and the map fixes clear emoji.
- The form asks the rules about the typed text with no quadrant. When the answer is ok and fixed (a codeword in the pool
  or a mapped emoji), it hides `QuadrantPick`, calls `onChange` with the fixed quadrant, and says
  "*<EmojiText>* scores as *label* here." When the emoji is not mapped, the form is as today. A codeword not in the pool
  shows the refusal "choose one emoji", as any text does. The help line stays "One emoji. Your keyboard's emoji picker
  works here."
- `describe`: "… It adds one emoji you choose to this post's reactions. A face, a gesture or a heart scores the way it
  looks; for anything else, you say whether it scores as ${quadrantNames()}. …", the rest as today.
- Tests first: the card's validator with a fixture pool (the test passes its own `secret` through `localReaction`, since
  the real pool is empty) and with a mapped emoji; the form hides the radios for 😂, shows them for 🦆, and sends the
  map's quadrant. The form's codeword path is not tested here: the card reads Divided World's pool, which ships empty,
  and a test may not add a real entry. Task 1 covers the codeword in `localReaction`, and Task 2 covers its drawing.

## Task 6. The database takes a codeword

Model: sonnet

**Files:** `supabase/tests/0307-post-reactions.sql`.

A case beside the file's emoji cases: an Overreaction play whose config is `{"emoji": ":example:", "quadrant":
"calmPositive"}` lands, writes `post_reaction_kinds` with key `x-3a-65-78-61-6d-70-6c-65-3a` and emoji `:example:`, a
character can `react` with that key, and `reaction_quadrant` gives `calmPositive`. Run against Postgres on localhost.
If it fails, stop and report: the design rests on no migration being needed.

## Task 7. Stories

Model: haiku

**Files:** `engine/ui/bbcode/Tags.board.stories.tsx`, `engine/ui/reactions/Reactions.stories.tsx`,
`engine/ui/cards/ReactionForm.board.stories.tsx`.

Add one story each: a post holding `:example:` among words, a post with a secret reaction chip, and Overreaction's form
with 😂 typed (a mapped emoji, its quadrant fixed). The first two pass a fixture pool built in the story file with `codewordHash(':example:')`, a name of
"a grinning face" and a small inline SVG data URL that draws a plain circle. No real picture is used.

## Review focus

- A codeword, or a picture's original file name, written into a commit, a test, a story, a comment or the PR.
- The hash differing between the browser, the Edge Function and the tool (one function, imported everywhere, and the
  test vectors in Task 1).
- `layeredText` splitting anything but plain pieces, which would move a run's offsets or redraw a replace run's words.
- An Overreaction already on a post changing quadrant on read: the map and the pool must be read only by
  `validateConfig`, never by a chip or the settlement.
- A refusal or a timing that differs between a codeword in the pool and one that is not, beyond the accepted ok.
- The quadrant map's judgments: an emoji people use both ways that the map fixes.
