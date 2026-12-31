Record, written 2026-12-30.

# More than one set of pronouns: plan

Carries out `docs/plans/2026-12-30-multiple-pronouns-design.md` (§N below). Three tasks, one PR, no flag: nothing a player
can reach is half built at any commit that lands. The acceptance pack is
`docs/plans/2026-12-30-multiple-pronouns-acceptance/`; the build lays it as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-30-multiple-pronouns-acceptance`).

Each task goes test first: the builder's own failing test, its red run, then the code. No deployed database, bucket or
connector is touched. No setting is written. **The layers, the masks and the ways out:** §6. **The world:** the glass on
New character and Edit profile, the board's look on the application's sheet.

**When it builds:** after every PR of `docs/plans/2026-12-30-short-application-plan.md` is in main (#3005 and #3007 among
them). It changes the picker those PRs give a board look and an order, `create_character` as 0930 makes it, and three
acceptance tests they lay.

**Amendments this build writes.** Four lines in three laid tests of that plan press or read the radio "he/him", which is
now a checkbox. In each, `getByRole('radio', { name: 'he/him' })` becomes `getByRole('checkbox', { name: 'he/him' })`, and
nothing else changes:

- `web/src/App.application.acceptance.test.tsx`: the press in `fill`, and the check in the taken name's case.
- `web/src/App.name-taken.acceptance.test.tsx`: the check in case 2.
- `web/src/App.first-hour.acceptance.test.tsx`: the press in case 5.

Every one of those tests chooses he/him before it submits, or is filled in from an application that did, so a form that
opens with none checked needs no other amendment. They are not written into that plan's pack now, because a laid test must
match its newest amendment, and the PRs that lay these three still draw radios. The build writes them, numbered after that
pack's newest, with the reason "pronouns are checkboxes (docs/plans/2026-12-30-multiple-pronouns-plan.md)".

**The owner approved exactly those four lines** (2026-12-30, "Yep, approve all three", relayed by the coordinating
session), so the build's PR need not wait for them. An amendment that changes anything past them waits as any does.

**Migration number:** 0960 is free as this is written; a build that finds it taken renumbers it.

**The order of a release** (schema, functions, site): the database accepts `also` before anything sends it. The account
and act functions deploy before the site, so no new page meets an old function's refusal.

**Terms, for every `Spec:` below.** IT, THEY, SHE and HE are the presets of `PRONOUN_PRESETS`. XE is subject xe, object
xem, determiner xyr, possessive xyrs, reflexive xemself, `plural` false. "SHE with THEY" is SHE's six keys and
`also: [THEY]`.

## Task 1. The rule, the labels and what the model reads

Model: sonnet

**Files:**

- `engine/rules/pronouns.ts`:
  - `PronounForms` is today's six fields; `PronounSet` is `PronounForms` with `readonly also?: readonly PronounForms[]`.
    `PRONOUN_SETS_MAX = 5`.
  - `allPronouns(set): readonly PronounForms[]`: the first set, without `also`, then the others.
  - `pronounProblems` takes `also`: absent is good; an empty list is good; anything but a list, more than four, an entry
    with its own `also`, or two sets the same once trimmed and lowercased is a problem. An entry's own problems are the
    sentences a first set gets, each led by "another set: ". The problems of the first set keep their words.
  - `normalizePronouns` trims and lowercases every set, leaves out a repeat (the earlier one stays), and leaves out
    `also` when nothing is in it.
  - `pronounLabel` as §3. `pronounsInFull(set)`: each set's own label joined by " or ".
  - `taggedName` and `selfPronounLine` use the full form (§4). `words` and `presetOf` read the first set, as they do.
- `engine/rules/actions.ts` (`characterPronouns`): the trim and lowercase reach into `also` before the judgment. A
  repeat sent to it is refused, as the database refuses it.
- `engine/system/meeting.ts`: the three places that write `pronounLabel(...)` in a prompt (the successors, a Mod's
  heading, the posting list) write `pronounsInFull(...)`.
- `engine/system/memory.ts`: `CHARACTER_MOST` is 260: a 60-character name, five labels of 25 with four " or ", the
  parentheses and an id.
- `instances/divided-world/system/persona.ts` (three premises) and `instances/divided-world/system/agency.ts`: after the
  line on the pronouns beside a name, "Where more than one set is listed, any of them is right."
- Comments that call the set "exactly six keys" are brought to it.

**The builder's own tests:** `engine/rules/pronouns.test.ts` for each branch above; `engine/system/shown.test.ts`, that an
answer naming `Gloomba (she/her or they/them)` finds Gloomba, as a name and as a tag; `engine/system/meeting.test.ts`, a
successor and a Mod with two sets; `engine/system/recap.test.ts`, that the longest name with the longest label and an id
is within `CHARACTER_MOST`; the premises' tests. One prompt test asserts that a prompt whose characters all have one set
is byte for byte today's.

Boundary: engine/rules/pronouns.ts, engine/rules/actions.ts, engine/rules/test-instance.ts

Spec: the exports above; `decide(request, instance)` with `{ action: 'createCharacter', name, class, pronouns }`, whose
answer is `{ ok: true, rpc: 'create_character', args: { name, class, pronouns } }` or `{ ok: false, field, why }`.

1. **The label.** `pronounLabel`: SHE alone "she/her"; IT alone "it/its"; XE alone "xe/xem"; SHE with THEY "she/they";
   THEY with SHE "they/she"; IT with SHE "it/she"; SHE with IT "she/it"; THEY with XE "they/xe"; SHE with THEY and HE
   "she/they/he". One set is [holds]. The rest are red on main.
2. **Two with one subject.** SHE with a custom set of subject she and object shem: "she/her or she/shem". With THEY also
   listed after SHE: "she/her or they/them or she/shem". Red on main.
3. **In full.** `pronounsInFull`: SHE "she/her"; SHE with THEY "she/her or they/them"; IT with XE "it/its or xe/xem".
   `taggedName('Gloomba', …)` for SHE with THEY is "Gloomba (she/her or they/them)", and for SHE alone "Gloomba
   (she/her)", which is [holds]. Red on main otherwise.
4. **A persona's own.** `selfPronounLine`: SHE alone "Your pronouns are she/her (she, her, her, hers, herself).", which is
   [holds]; SHE with THEY "Your pronouns are she/her (she, her, her, hers, herself) or they/them (they, them, their,
   theirs, themself). Any of them is right." Red on main.
5. **The game's words** are the first set's: `words` of SHE with THEY equals `words` of SHE, and of THEY with SHE equals
   `words` of THEY. [holds].
6. **What is good.** `pronounProblems` is empty for SHE with THEY, for SHE with an empty `also`, and for IT with THEY, SHE,
   HE and XE. Red on main.
7. **What is not.** It is not empty for `also` as null, an object or a string; for five others; for SHE with SHE; for SHE
   with SHE in capitals; for an entry that is null, that lacks a form, that has a 13-letter form, or that has its own
   `also`. For the entry with a 13-letter subject a problem says "another set: the subject has 13 characters; at most 12".
   Only this last assertion is red on main, so the case is one test that makes it first.
8. **As stored.** `normalizePronouns`: SHE with THEY in capitals and spaces gives SHE with THEY; SHE with SHE and THEY
   gives SHE with THEY; SHE with SHE gives exactly SHE with no `also` key; SHE with `also: []` gives exactly SHE with no
   `also` key. Red on main for the first two; the case is one test.
9. **A character is made with them.** `decide` for SHE with THEY, the forms padded and in capitals, passes SHE with THEY
   to `create_character`. With six sets it is refused on the field `pronouns`. Red on main for the first.

Acceptance: `engine/rules/pronouns-many.acceptance.test.ts`

## Task 2. The database holds them

Model: sonnet

**Files:**

- `supabase/migrations/0960_multiple_pronouns.sql`:
  - `pronouns_hold` and `pronouns_lowered`, made again under the same signatures, so the column's check, the setting's
    rule, the seed, `create_character` and `new_pronouns` all take the new shape with nothing else redefined. This text
    was run on a scratch database while the plan was written:

```sql
create or replace function pronouns_hold(v jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case
    when jsonb_typeof(v) is distinct from 'object' then false
    when v ? 'also' then case when jsonb_typeof(v -> 'also') <> 'array' then false else
      jsonb_array_length(v -> 'also') <= 4 and pronouns_hold(v - 'also')
      and (select coalesce(bool_and(jsonb_typeof(e) = 'object' and not e ? 'also' and pronouns_hold(e)), true) from jsonb_array_elements(v -> 'also') e)
      and (select count(distinct e) = count(*) from (select v - 'also' as e union all select jsonb_array_elements(v -> 'also')) s) end
    else coalesce( /* the body of 0124's `else` branch, unchanged */ , false) end
$$;

create or replace function pronouns_lowered(v jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(v) is distinct from 'object' then v else
    (select jsonb_object_agg(e.key, case
        when jsonb_typeof(e.value) = 'string' then to_jsonb(lower(e.value #>> '{}'))
        when e.key = 'also' and jsonb_typeof(e.value) = 'array' then (select coalesce(jsonb_agg(pronouns_lowered(x) order by n), '[]') from jsonb_array_elements(e.value) with ordinality a(x, n))
        else e.value end)
     from jsonb_each(v) e where not (e.key = 'also' and e.value = '[]'::jsonb)) end
$$;
```

  - `set_profile` (0124), the same signature: where the set given has no `also` key and, lowered, equals the stored set
    without its own, the stored value stands (§1). Everything else is as 0124 wrote it. Its refusal's words stay.
- `supabase/tests/e2e/0003-export.ts`: the planted custom set (xe) gains `also` with they/them, and the round trip's
  assertion with it.
- `web/src/data/supabase.ts` (`setProfile`): the set goes out normalized and always with `also`, `[]` when there is one.
  `createCharacter` and the application send `normalizePronouns` as it is.
- `engine/ui/data/fake.ts`: `setProfile` stores the set it is given, normalized, and so replaces the others. The fake
  stands for this build's client and the database together, and this build's client always says how many there are. The
  rule for an old tab is the database's alone.

**The builder's own tests:** `supabase/tests/0960-multiple-pronouns.sql`: the hold's branches; the setting's rule takes
and refuses; `seed_instance` with a persona of two sets writes both, and a second seed changes nothing; `pronoun_tokens`
for two sets gives the first's words. `web/src/data/supabase.test.tsx`: what `set_profile` is sent for one set and for
two. An entry's own empty `also` is nothing any writer sends: the rule refuses it, and the database's
lowering leaves it out. `save_application` still stores what it is given, and the opening judges it (0930). **Poisons:** the distinct count dropped; `<= 4` made `<= 5`; the kept-value rule in `set_profile` dropped; the empty
`also` stored.

Boundary: supabase/migrations/0960_multiple_pronouns.sql, supabase/tests/setup/fixtures.sql

Spec: `set_profile`, `create_character`, `save_application` and `open_account`, called as a signed-in player, as `supabase/tests/0930-applications.acceptance.sql` calls. A character is made with
`create_character(name, class, pronouns)`. "Stored" is its row's `character_profiles.pronouns`. The file is one case,
red on main at its first assertion, which is 1.

1. **Edit profile stores them.** `set_profile` with SHE with THEY stores exactly that, and its answer's `pronouns` is the
   same. In capitals it is stored in lowercase.
2. **An old tab.** With SHE with THEY stored, `set_profile` given SHE and no `also` leaves SHE with THEY, and still
   changes the title. Given HE and no `also`, HE alone is stored. Given null, what is stored stands.
3. **Back to one.** With SHE with THEY stored, SHE with `also: []` stores exactly SHE, with no `also` key.
4. **A new character.** `create_character` with THEY with XE stores that.
5. **Refused, and nothing changes:** five others; SHE with SHE; `also` that is an object; an entry with its own `also`; an
   entry with a form missing. Each is refused as a bad set is today, with the hint `kayfabb.refusal`.
6. **What was stored is still good.** A row holding HE and a row holding XE are read and saved as before.
7. **An application waits with them.** `save_application` with SHE with THEY, then that address's first `open_account`:
   the character has SHE with THEY. One saved with SHE alone opens with SHE.

Acceptance: `supabase/tests/0960-multiple-pronouns.acceptance.sql`

## Task 3. The picker, on its three screens

Model: sonnet

**Files:**

- `engine/ui/characters/pronoun-draft.ts` (new), what the form holds while it is being filled in:
  - `PronounPick = PronounPreset | 'custom'`; `PronounDraft = { picks: readonly PronounPick[]; custom: PronounForms }`,
    `picks` in the order they count, first first. `EMPTY_DRAFT` has no picks and five empty words, `plural` false.
  - `draftOf(set)`: the stored sets as picks, the first that is no preset as `custom`.
  - `setOfDraft(draft): PronounSet | null`: the normalized set; null with no picks, or while a checked custom set has a
    problem.
  - `leadOfDraft(draft): PronounForms`: what a sentence is written with while the form is unfinished: the first pick,
    a blank or refused word of a custom set read as the they-set's, and they/them with no picks.
- `engine/ui/characters/PronounPicker.tsx`: `value: PronounDraft`, `onChange(draft)`; the boxes, the row and the lines of
  §5, in both looks, in one order: it/its, they/them, she/her, he/him, Custom…. (If #3007 left two orders, this makes them
  that one.) A preset's checkbox is named by its label. Checking adds to the
  end of `picks`; unchecking removes; the row moves its choice to the front. The row's label for a custom set that is not
  good yet is "Custom…". The profile's sentence shows only when `setOfDraft` holds two or more. With no name typed it
  reads "Your character's profile says … The game writes about your character with the first." The status line is in both
  looks. "Check at least one." describes the group (`aria-describedby`). `pronounFieldProblems` judges the custom set
  alone and says nothing of an empty word; "Fill in all five words." stands under the fields while any is empty.
  `pronounsHold` goes, and its callers ask `setOfDraft`.
- `engine/ui/characters/characters.css`, `engine/ui/characters/pronoun-board.css`: the checkbox as the radio is drawn in
  each, and the row's own spacing. On a phone the glass's boxes stand two across, as drawn.
- `engine/ui/characters/NewCharacter.tsx`: opens on `EMPTY_DRAFT`, or on `draftOf` the application's set where a taken
  name brought one. "Make the character" waits for a set as it waits for a name and a class. The sentences on the page
  are written with `leadOfDraft`.
- `engine/ui/account/Application.tsx`: opens on `EMPTY_DRAFT`. Submit with none checked is refused "Check at least one
  set of pronouns.", with a custom set unfinished "Fix the pronouns.", each at the pronouns' field.
- `engine/ui/profile-edit/ProfileEdit.tsx`: holds `PronounDraft | null`, null still meaning a set no read carried.
- `engine/ui/profile/Profile.tsx` and `engine/ui/profile/Staff.tsx` need no change: `pronounLabel` is theirs already.
- The picker's stories (one, two, custom beside a preset, none, in both looks), its own tests, and the tests, stories and
  end-to-end files that press one of its radios.
- The three amendments above.

**The builder's own tests** cover each rule of the draft and the picker, among them: unchecking the first of three makes
the next one first; Custom… unchecked and checked again has its words; a custom set typed to equal a checked preset saves
as that one set; the arrow keys move the row; the application's two refusals,
"Fix the pronouns." among them; the sentence with no name typed; the status line and what describes the group; the axe check in both looks with two checked and with none.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/rules/pronouns.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec: `<App api={fake} />` over the fake seeded with `seedDemo`. The boxes are checkboxes in a group named by the form's
label ("Pronouns" in the glass, "Main Character Pronouns" on the application), each named "it/its", "they/them",
"she/her", "he/him" and "Custom…". "The row" is the radios in a group named "Which comes first?".

1. **New character opens with none checked.** Signed in, at `/characters/new`: five checkboxes in that order, none
   checked, no row, "Check at least one." on the page. With a name and a class chosen, "Make the character" is disabled
   until a box is checked. Red on main.
2. **One.** she/her checked and the character made: it has SHE with no others, and there was never a row. Red on main.
3. **Two, in the order checked.** she/her, then they/them: the row appears with those two and she/her chosen, and the page
   says "profile says she/they". Made, the character has SHE with THEY. Red on main.
4. **Which comes first.** The same, then they/them chosen in the row: the page says "profile says they/she", the boxes
   stay as they were, and the character made has THEY with SHE. Red on main.
5. **None again.** she/her checked and unchecked: "Check at least one." is back and the button is disabled. Red on main.
6. **Custom… beside a preset.** they/them, then Custom…: five empty fields and "Fill in all five words.", and the button
   disabled. Filled in as XE with "Verbs like it is": the page says "profile says they/xe" and the character made has
   THEY with XE. Red on main.
7. **Edit profile.** At `/characters/edit` for a character holding SHE with THEY: both boxes are checked and the row has
   she/her chosen. he/him checked as well and saved: the character has SHE with THEY and HE. they/them and he/him
   unchecked and saved: SHE with no others. Red on main.
8. **The profile page** of a character holding SHE with THEY says "she/they". Red on main.
9. **The application.** Signed out, registration open, at `/register`: the same five boxes, none checked. Submitted with
   everything else filled in, an alert says "Check at least one set of pronouns." and nothing is asked for. With she/her
   and they/them checked, sent and the code entered, the account's character has SHE with THEY. Red on main.

Acceptance: `web/src/App.pronouns.acceptance.test.tsx`; by eye: the picker with one, two, a custom set and none checked, on the application and on New character, against the approved mock (docs/plans/2026-12-30-multiple-pronouns-mock/), on a desktop and a phone, in the light and dark board. The build puts its own pictures beside the mock's in the PR; the owner is asked only where the build departs from it.

## Review focus

- **A tab on the old build** against the new database: its Edit profile shows the first set, saves a title, and leaves the
  others. Its New character sends one set, which is whole.
- **A new page against old functions**, in a release's minutes: the refusal is plain and nothing is lost from the form.
- **An answer that copies a tag**: The System's and a Mod Bot's answers name a character as the prompt does. Every place
  that matches such a name (`engine/system/shown.ts`, `engine/system/recap.ts`) must take " or " inside the parentheses.
- **A prompt's length** at a busy instance: the parts cut by characters rather than by count now cut a little sooner
  where many characters have several sets.
- **The preselected default is gone** from New character: check that nothing else read "a new form holds it/its".
- **A half-typed custom set** never leaves the form: not in a save, an application or the profile's sentence.
- **The mask**: a set is never compared across one player's characters, and no page says which masks share one.
