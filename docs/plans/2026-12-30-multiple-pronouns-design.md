# More than one set of pronouns: design

Record, written 2026-12-30.

A design session with the owner, who was not in the session: the coordinating session carried the questions and the
answers. It started from the owner's words: "Some people like more than one - should it be checkboxes instead of radios?
… radios to checkboxes is likely a DB migration unless the current field is an array or something." It amends
`docs/plans/2026-11-05-pronouns-design.md` and `docs/plans/2026-11-07-pronouns-design.md`, which stand wherever this one
does not touch them. Its plan is `docs/plans/2026-12-30-multiple-pronouns-plan.md`. The picker is drawn in both looks in
`docs/plans/2026-12-30-multiple-pronouns-mock/` (`board.png`, `glass.png`).

Agreed before the session: checkboxes, as many as a player likes; Custom… stays; a profile shows "she/they"; the game's
own lines use the set checked first; the Mod Bots and The System are told all of them and may use any; one order on both
screens, it/its, they/them, she/her, he/him, Custom…; the January 1 opening does not wait for it; every stored set stays
valid.

The owner then approved every choice below as recommended (2026-12-30, "Yep, approve all three", relayed by the
coordinating session), the mock among them.

## 1. The stored shape

**Decided.** The first set stays where it is, and the others go inside the same object, under one new key:

```json
{ "subject": "she", "object": "her", "determiner": "her", "possessive": "hers", "reflexive": "herself", "plural": false,
  "also": [{ "subject": "they", "object": "them", "determiner": "their", "possessive": "theirs", "reflexive": "themself", "plural": true }] }
```

`also` is a list of whole sets, in order. It is absent for a character with one set, so every row stored today, every
export made before this and every persona file is already in the new shape. Nothing is backfilled.

- **Every reader keeps working.** A reader that knows nothing of `also` finds the first set where it always was. That is
  every screen of an old build in an open tab, `pronoun_tokens` (the stock lines), and `words()` (the game's copy). It is
  also the agreed rule, that the game's own lines use the first.
- **Every document already carries it.** The dozens of page, prompt and digest functions hand `pronouns` on whole, so not
  one of them is redefined.
- **Two functions change and the rest follow.** The check, the settings' rule, the seed, New character, the application
  and Edit profile all judge a set by `pronouns_hold(pronouns_lowered(…))`.

*Weighed:* a list in place of the object, which breaks each of those readers at once and every open tab; a second column
beside the first, which adds a field to every function that carries the set and lets one be forgotten; a table of sets,
which is a join on every page for at most five short values.

**An old tab does not erase the others.** Its Edit profile sends one set with no `also`, having never known of it. So
`set_profile` reads a set without the key as saying nothing about the others: when that set is the stored first one, the
stored value stands whole; when it is a different set, the player chose afresh, and it replaces them all. The new build
always sends the key, `[]` when there is only one.

**A waiting application** (`applications.pronouns`, 0930) holds whatever the form sent, unchecked by a constraint, and
`create_character` judges it when the account opens. One waiting when this lands holds one set and opens as before.

**Export and import** copy the column whole. An export that holds `also` is refused by an engine older than this change,
which is the same as for any schema change.

## 2. How many

**Decided: up to five, the four presets and one custom set**, so a player meets no limit. The rule holds five
(`PRONOUN_SETS_MAX`), which also bounds a prompt's cost at a busy instance: a tag is at most five short labels, and a
character has one tag wherever it is named. The same set twice is refused by the rule, and never reaches it from the
form, which leaves a repeat out (a custom set typed to equal a checked preset).

Custom… holds one set. The rule itself does not tell a preset from a custom set, so a stored value made by hand could
hold two; Edit profile would show the first of them.

## 3. What a player reads

**Decided.** One set reads as today: she/her, xe/xem, and it/its, whose object is its subject. Two or more read as each
set's subject, first set first: she/they, it/she, they/xe, she/they/he. Where two of a character's sets share a subject
(she/her and a custom she/shem) the short form would say "she/she", so each is written out: "she/her or she/shem".

## 4. What the model reads

**Decided.** The full label of every set: `Gloomba (she/her or they/them)`. The short form would hide a custom set's
other word: "they/xe" never says "xem". "or" says that any will do, and has no comma to be confused with the ones around
it (`(she/her or they/them, key mod-one)`). A persona with more than one set is told each with its five words. The four
prompt lines that say to use the pronouns beside a name also say that any set listed is right.

A prompt with one set for everyone reads exactly as it does today.

## 5. The picker

**Decided**, as drawn.

- **Five checkboxes** in place of the five radios, in both looks.
- **Which comes first.** The first box checked is first. Once two are checked a row of radios appears, "Which comes
  first?", listing the checked sets in the form's order with the first one chosen. So the order is seen, changed with one
  press and read by a screen reader as a named group. A player who checks one box never sees it. *Weighed:* marking the
  first box "(first)" and asking nothing, which is shorter, but changing it means unchecking and checking again, which
  nothing on the screen says.
- **A new form opens with nothing checked**, on the application and on New character. Today it/its is preselected and
  another radio replaces it; a checkbox would stay checked, and a player who checked she/her would become it/she without
  meaning to. *Weighed:* a default that the first press swaps out, which makes a box uncheck itself. The instance's
  `pronouns` setting stays what it is on the server: what a character has when nobody said.
- **None checked** is allowed while the player is choosing, so the old one can go before the new one comes. "Check at
  least one." stands under the boxes, and the form cannot be saved or sent. *Weighed:* a last box that refuses to
  uncheck, which looks broken.
- **Custom…** opens its five fields empty, with the they-set as placeholders, since it is now beside the other sets and
  no longer in place of one. "Fill in all five words." stands under them until they are. Unchecking it keeps what was
  typed for as long as the form is open.
- **Once two are checked**, a line says what the profile will say and which set the game writes with: "Gloomba's profile
  says **she/they**. The game writes about Gloomba with the first." The glass keeps its sentence in the first set.
- **A screen reader** hears a checkbox's own state from the browser. One polite status line adds what a press changed
  elsewhere: that sentence, or "Check at least one."

## 6. The game's rules

- **Layers.** All of it is engine. The instance's part is the wording of its premises.
- **The masks.** A character's pronouns are a public fact about the mask, chosen by its player. An unusual combination on
  two masks is a clue from public play, as an unusual custom set already is. No response, event or timing is added.
- **Ways out.** No state is added: Edit profile changes the sets at any time.
- **Append-only.** Pronouns are profile state and no Act, as the first design decided. A stock line already posted keeps
  the words it was filled with.
- **A setting's shape.** `Settings.pronouns` and a persona's set may now hold `also`, a wider rule for an existing field.
  No seed writes it in this change, so the two-release rule has nothing to hold back; an instance that wants it for its
  default writes it in a later release.
- **The accessible path.** The forum's own form: labels, keyboard and contrast as the rest of it.

## 7. Open

Nothing in this design. The earlier follow-ups (#370) stand as they are, #252 among them.
