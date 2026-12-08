# The Fighter Application: plan

Record, written 2026-12-05. The plan for `docs/plans/2026-12-05-fighter-application-design.md`. One build session builds
it in one PR from `main`. Admin approval (design, section 9) and Turnstile (section 6) are not built here.

Every task is test first: name the test, record its red run, then write the code. No `check-*.mjs` is added; the
form's checks join `instanceUiProblems` and are driven red by their tests. The SQL runs against Postgres on localhost
(`npm run test:sql`). No task touches a deployed database: applying the migrations to an instance is the owner's
go-ahead.

**Three migrations and their SQL tests**, each taking the next free number when it is written (0480 to 0482 at the time
of writing): `NNNN_profile_fields.sql`, `NNNN_applications.sql`, `NNNN_profile_fields_for_the_model.sql`, with
`supabase/tests/NNNN-profile-fields.sql`, `NNNN-applications.sql` and `NNNN-profile-fields-for-the-model.sql`.

**Release order** (`docs/plans/2026-11-27-release-order-design.md`): the two new settings, `profileFields` and
`applicationLifetime`, are new keys, not a changed shape, so one release carries them. Its seed writes them before its
functions deploy, and the old functions drop keys they do not know.

**The confirmed screen brief** is `docs/research/2026-12-05-fighter-application/mock.html`: the board's sheet framed by
the glass, the analysis on the sheet's row, the placement in a glass dialog in the Turn's frame. The words in it are
placeholders until Task 12.

## Task 1. The form and its scorer (engine)

Model: sonnet

**Files:** new `engine/rules/application.ts` and `engine/rules/application.test.ts`; `engine/ui/types.ts`
(`InstanceUi.application?: ApplicationForm`); `engine/ui/tips/problems.ts` (`instanceUiProblems` gains `application`
and calls `applicationProblems`).

`application.ts` exports:

```ts
export type Question =
  | { readonly kind: 'email'; readonly key: string; readonly text: string; readonly hint?: string }
  | { readonly kind: 'name'; readonly key: string; readonly text: string; readonly hint?: string }
  | { readonly kind: 'pronouns'; readonly key: string; readonly text: string }
  | { readonly kind: 'profileField'; readonly key: string; readonly field: string; readonly text: string; readonly hint?: string }
  | { readonly kind: 'checks'; readonly key: string; readonly text: string; readonly options: readonly string[]; readonly other?: string }
  | { readonly kind: 'scale'; readonly key: string; readonly text: string; readonly low: string; readonly high: string } // 0 to 5
  | { readonly kind: 'choice'; readonly key: string; readonly text: string; readonly options: readonly { readonly text: string; readonly weights: Readonly<Record<string, number>> }[] }
  | { readonly kind: 'waiver'; readonly key: string; readonly text: string };
export interface ApplicationForm {
  readonly title: string;            // the sheet's banner
  readonly subtitle: string;
  readonly sections: readonly { readonly title: string; readonly questions: readonly Question[] }[];
  readonly placement: {
    readonly section: string;        // the title of the section whose choices place (it holds the summary row)
    readonly lines: readonly string[];          // the analysis's made-up steps, the last its "complete" line
    readonly tiePoints: (scales: Readonly<Record<string, number>>) => Readonly<Record<string, number>>;
    readonly splitRoom?: { readonly between: readonly [string, string]; readonly goesTo: string };
    readonly dialog: { readonly title: string; readonly sentence: (className: string) => string; readonly keep: (className: string) => string; readonly choose: (className: string) => string; readonly turnLater: string };
  };
  readonly lede: string;             // the glass's line above the sheet
}
export function place(form: ApplicationForm, classOrder: readonly string[], answers: Readonly<Record<string, number>>, scales: Readonly<Record<string, number>>): string | null;
export function applicationProblems(form: ApplicationForm, classes: readonly string[], profileFields: readonly string[]): string[];
```

- `place` returns null until every choice question in the placement section is answered. It sums the chosen options'
  weights; on a tie, `splitRoom` decides where both its classes are among the tied; otherwise `tiePoints` decides among
  the tied; a tie left falls to `classOrder`. Pure: no clock, no randomness.
- `applicationProblems` names each failing predicate: a weight or tie point naming a class the instance lacks; a
  `profileField` question naming a field the instance does not declare; no `email`, no `name` or more than one of
  either; a placement section with no choice question; a class no answer set reaches (it walks every answer set; four
  questions of four options is 256); a scale's key reused.

**Tests first:** `place` on a fixture form: a clear winner; a Face–Heel tie goes to the split; another tie decided by
tie points; a tie left decided by class order; null while one question is unanswered. `applicationProblems` red on each
poison: a weight naming `wrestler`; a profile field `location` the instance lacks; two `email` questions; a form where
no answer set reaches `lurker`.

## Task 2. Divided World's form (instance)

Model: haiku

**Files:** new `instances/divided-world/ui/application.ts` and `instances/divided-world/ui/application.test.ts`;
`instances/divided-world/ui/index.ts` (`application` added to its `InstanceUi`).

The sheet's text is the owner's draft, as given in the design session, word for word, with three changes: the
description question reads "Briefly describe your main character (appearance, hobbies, species, temperament,
ambitions, allergies, etc.)" and its hint "Shown on your main character's profile."; the email's hint is "Your code is
sent here."; and the class placement section ends with the summary row Task 10 draws. Sections, in order: General
Information (email, Main Character Name, pronouns "Main Character Pronouns", the profile field `bio`, the forums as
`checks` with Other), Poster Aptitude Portion (the three scales), Class Placement Analysis (the four choices), Personal
Autonomy Waiver.

The weights, exactly (design, section 3.1), options in the draft's order A to D:

| Choice key | A | B | C | D |
|---|---|---|---|---|
| `disagree` | technician 2, face 1 | heel 2, tweener 1 | lurker 1, technician 1 | jabroni 2, lurker 1 |
| `debate` | face 2, technician 1 | heel 2, jabroni 1 | lurker 2, tweener 1 | tweener 2, heel 1 |
| `spriteSheet` | face 2, technician 1 | heel 2, technician 1 | jabroni 2, face 1 | lurker 2, heel 1 |
| `mods` | lurker 2, jabroni 1 | technician 2 | face 2, tweener 1 | jabroni 2, tweener 1 |

Scales keyed `postingValue`, `popularityNow`, `popularityWanted`. `splitRoom`: face and heel go to tweener.
`tiePoints`:

```ts
(s) => ({ face: s.popularityWanted, heel: 5 - s.popularityWanted, technician: s.postingValue, lurker: 5 - s.postingValue,
  jabroni: 5 - s.popularityNow, tweener: Math.min(5, 2 * Math.abs(s.popularityNow - s.popularityWanted)) })
```

The analysis lines, the dialog's words and the lede are placeholders here ("Analyzing…", "Placement complete.") and are
written in Task 12.

**Tests first:** the balance, over all 256 answer sets and all 216 scale settings: every class reachable, each
between 5% and 30% (measured 2026-12-05: lurker 20.7, jabroni 18.7, face 17.9, heel 17.2, technician 16.8, tweener
8.7); `instanceUiProblems` finds nothing. Red first by setting `mods` C to heel 2 and showing the balance moves, then
restored.

## Task 3. Profile fields, stored and edited (migration and engine)

Model: sonnet

**Files:** `engine/rules/types.ts` (`Settings.profileFields: readonly ProfileField[]`, `ProfileField { key; label;
max; modelReads }`, `Settings.applicationLifetime`); `engine/rules/instance.ts` (`SETTINGS` gains both: a key
`^[a-z][a-z0-9]*$`, unique, a label of 1 to 40 characters, `max` a whole number 1 to 2000, `modelReads` a boolean;
`applicationLifetime` a span as `inviteLifetime`); `instances/divided-world/settings.ts` (`profileFields: [{ key: 'bio',
label: 'Bio', max: 500, modelReads: true }]`, `applicationLifetime` 7 days); `NNNN_profile_fields.sql`.

The migration: `character_profile_fields (character uuid references characters, field text, value text not null,
primary key (character, field))`, row level security on, no grant to anon; `set_profile_fields(character uuid, fields
jsonb)`, security definer, the caller's own character only, refusing a key the setting does not declare and a value
over its `max` in plain words ("the bio has 512 characters; at most 500"), an empty value deleting the row; the public
character read (the view or function `Profile.tsx` reads through `useCharacter.ts`) gains `fields` for a debuted
character and none before. No `updated_at` is written or shown. No Act.

**Tests first** (`supabase/tests/NNNN-profile-fields.sql`): a player sets their character's bio and reads it back;
another player's character is refused; an undeclared key is refused; 501 characters is refused with the count named;
an undebuted character's fields are not in the public read; an empty value removes the row. `instance.test.ts`: each
bad `profileFields` value named.

## Task 4. The digest reads the fields (migration and system)

Model: sonnet

**Files:** `NNNN_profile_fields_for_the_model.sql` (`system_digest` adds each `modelReads` field for each character
in the window); `engine/system/digest.ts` (`DigestCharacter.fields: Readonly<Record<string, string>>`, rendered under
the character's line as `Bio: …`, its label from the setting).

**Tests first:** `supabase/tests/NNNN-profile-fields-for-the-model.sql`: a character in the window carries its bio; a
character outside the window is absent; a field with `modelReads: false` is absent. `digest.test.ts`: the rendered
line, and the digest's length grows with characters in the window only.

## Task 5. Applications, and opening from one (migration)

Model: sonnet

**Files:** `NNNN_applications.sql`.

- `applications (address text primary key, name text, class text references class_kinds, pronouns jsonb, fields jsonb,
  invite text, conduct integer, status text check (status in ('received', 'opened')), expires_at timestamptz)`, row
  level security on, no grant to anon or authenticated. `address` is the lowercased, trimmed address.
- `save_application(payload jsonb)`, service role only: upserts by address, setting `expires_at` from
  `applicationLifetime`, status `received`.
- `name_open(name text) returns boolean`, service role only: the same uniqueness and look-alike predicate
  `create_character` uses, over existing characters only, never over applications.
- `open_account(code text)`: after opening, reads the caller's application by `auth.users.email`, unexpired and
  `received`. Where the name is open it calls the body `create_character` runs (timing `now`, loudness `announced`,
  the pronouns) and `set_profile_fields`, then sets status `opened`. Where the account already existed it deletes the
  row and makes nothing. Where the name is taken it opens the account and leaves the row.
- `my_application()`, authenticated: the caller's own unexpired, unopened row's name, class, pronouns and fields, or
  null; `dismiss_application()` deletes it once New character has made the character.
- Expired rows are deleted by `save_application` on its way in (a sweep of every expired row, so the table never holds
  more than a lifetime's submissions).

**Tests first** (`supabase/tests/NNNN-applications.sql`): a saved application opens the account with its character,
class, pronouns and bio, debuted now; a second save replaces the first; an expired one opens the account and makes
nothing; a taken name opens the account, makes nothing and leaves the row for `my_application()`; an address with an
account already open drops the row; `name_open` is false for a look-alike of an existing name and true for a name only
an application holds; anon and authenticated cannot read `applications`.

## Task 6. The account function takes the application (Edge Function)

Model: sonnet

**Files:** `supabase/functions/account/core.ts`, `core.test.ts`, `index.ts`; a new table in
`NNNN_applications.sql`: `register_attempts (key text, at timestamptz)` with an index on `(key, at)`, service role
only.

- `requestCode` with an `application` object (name, class, pronouns, fields, `trap`, `shownAt`) is a submission. It
  checks, in this order, each with one plain refusal: registration closed; the honeypot `trap` not empty or `shownAt`
  less than 5 seconds before the request (the same refusal as a rate limit, "too many applications from here; try
  again in an hour", so a bot learns nothing); the rate limits, 10 submissions an hour per IP address and 3 per address
  submitted, counted in `register_attempts` by a hash of each and pruned past an hour; the name (`name_open`, "that
  name is taken"); the class a key of the instance; the pronouns by `pronounProblems`; each field by its setting. Then
  `save_application` for every address, then the answer, then `later` asks Auth for the code as today.
- The answer, its status and its floor are the same for every address: the row is written whether the address has a
  login or not, and Auth is asked only after the answer.
- A `requestCode` without `application` is a sign-in, unchanged.

**Tests first** (`core.test.ts`): an address with a login and one without get the same body, status and floor; the
trap and a fast submit get the rate limit's words; the fourth submission for one address in an hour is refused, alike
for an address with a login; a taken name is refused before anything is saved; a bad class or pronoun set is refused
with its predicate named; closed registration refuses.

## Task 7. The acceptance letter (mail)

Model: sonnet

**Files:** `engine/mail/auth.ts` (`signUp` takes an optional override, as `engine/mail/conduct.ts` takes
`ConductMailOverride`); `engine/ui/types.ts` (`InstanceUi.signUpMail?`); `instances/divided-world/ui/index.ts`;
`supabase/templates/sign-up.html` regenerated through `tools/test-mail.mjs`.

The override supplies the subject, the letter's paragraphs and its sign-off; the engine keeps the code, the button,
how long the code lasts and "If you didn't apply, you can ignore this email" in a block of their own, plain. The words
are placeholders until Task 12.

**Tests first** (`engine/mail/auth.test.ts`): an override's letter renders with the engine's plain block unchanged; no
override renders today's words; the sign-in email ignores the override.

## Task 8. The data layer

Model: sonnet

**Files:** `engine/ui/data/api.ts` (`requestCode` gains an optional `application`; `myApplication()`,
`dismissApplication()`; `setProfile` gains `fields`); `engine/ui/data/fake.ts`; `web/src/data/supabase.ts`.

**Tests first:** the fake's application opens with its character at the fake's first sign-in, and its taken-name path
leaves `myApplication()` filled.

## Task 9. The pronoun picker on the board (screens)

Model: sonnet

**Files:** `engine/ui/characters/PronounPicker.tsx` and its test; a board stylesheet beside it.

`PronounPicker` gains `look: 'glass' | 'board'` (default glass). The board look draws the presets and Custom… as plain
radios in a row, the five custom fields as the board's inputs, the verb pair as radios, and the preview as a board
line, all in the board's tokens. The logic, the announcements and the problems are unchanged.

**Tests first:** the board look offers the same choices and names, and the same problems under the same fields.

## Task 10. The application page (screens)

Model: sonnet

**Files:** new `engine/ui/account/Application.tsx`, `Application.test.tsx`, `application.css`,
`Application.board.stories.tsx`; `engine/ui/glass-routes.tsx` (`/register` draws `Application` where the instance
declares a form, else `SignInScreen` in register mode as today); the code step reused from `SignIn.tsx` (factored out
where it must be, unchanged in behavior).

Per the brief: the glass page with its title, step and lede; the invite field in `invite` mode; the sheet, in the
board's tokens, a table form with each question a fieldset and legend; the placement section's summary row with the
analysis (about 2.5 seconds at first, 1 second after, its lines in a polite live region, the bar still under reduced
motion) and Review placement; the glass dialog in the Turn's frame with `ClassCards` (a `placed` mark drawn as the Turn
draws Now), opening by itself once; the honeypot field, hidden from people and screen readers alike; under the sheet,
the 18+ and code of conduct boxes, the plain line on what is kept, and Submit. Submit stays refused, with the field
named, until the email, name, class, waiver and both boxes are set. In `closed` mode the page says registration is
closed and offers Sign in. Nothing on the forums, the scales or the choices is sent.

**Tests first:** a full form submits the application with exactly the kept fields; the dialog opens once after the
last placement answer and not on a later change; an appealed class survives a re-run; Escape keeps the selection and
returns focus to Review placement; the analysis lines are announced; a missing waiver is refused by name; the
honeypot is not in the accessibility tree; `closed` shows no form.

## Task 11. The bio on the profile, and after opening (screens)

Model: sonnet

**Files:** `engine/ui/profile/Profile.tsx` (a row per declared field with a value, its label the setting's);
`engine/ui/characters/Characters.tsx` (Edit profile: a textarea per field with `FieldCount`, saved with the title and
signature, its hint "Shown on this character's profile."); `engine/ui/characters/NewCharacter.tsx` (filled from
`myApplication()` where it returns a row, the name field focused with "That name was taken while your application
waited. Choose another." and `dismissApplication()` after the character is made); `engine/ui/welcome/Welcome.tsx` (an
account with a character is offered "Go to the board", with the instance's words for it).

**Tests first:** the profile shows a bio and no row without one; Edit profile saves a bio and shows its count; New
character fills from an application and dismisses it; the welcome page's button for an account with a character.

## Task 12. The words (instance copy)

Model: sonnet

**Files:** `instances/divided-world/ui/application.ts`, `instances/divided-world/ui/index.ts` (the letter, the welcome
words).

Load `.claude/skills/gabes-voice/SKILL.md` first. Write the analysis lines (four or five, the last its "complete"
line), the dialog's sentence, keep, choose and Turn-later words, the lede, the acceptance letter and the welcome page's
words for an account opened with its main character. The sheet's own questions stay the owner's draft. Every line
passes `specs/player-copy.md`; what the glass says about the game is true. The owner approves the words in review.

## Last. The full build and the final review

`npm run typecheck`, `npm run build:ci`, `npm run test:sql`, with their output in the PR. The final reviewer works from
Review focus.

## Ways out of the states this adds

- A pending application: it expires after `applicationLifetime`; a new submission replaces it; its code opens it.
- A name taken while waiting: New character, filled from the application.
- An expired application at sign-in: the account opens as today, then New character.
- A refused submission: the refusal says why and when to try again.

## The masks

- `requestCode` with an application: the same answer, status and floor for every address; the row written for every
  address; Auth asked after the answer.
- The two emails differ, seen only by the inbox.
- `name_open` reads existing characters only, never applications.
- The rate limits count by IP address and by address submitted, never by account.
- The placement, the forums and the scales never leave the browser; the class is held in the service-only row and
  becomes the character's private class.
- The bio is public once debuted, with no time shown.

## Review focus

- An address with an account and one without, submitted through the form: compare the answers, timings and the rows
  written, byte for byte.
- `open_account` on a login that existed before this release with an `applications` row left over: nothing is made.
- A rate limit keyed so that it could count a player's characters or accounts rather than submissions.
- The digest's cost with every character holding a 500-character bio on a busy instance.
- The export and import round trip with `applications`, `register_attempts` and `character_profile_fields` rows.
- The bio prompt and Edit profile hint: nothing invites describing other characters.
- The analysis lines and the letter: nothing bluffs about how the game works.

## Amendment, 2026-12-08: the Fan Site theme (design, the amendment of 2026-12-08)

Built inside the tasks it touches, each with its own test first:

- **Task 1:** a `checks` option may be `{ text, theme? }` as well as a string; `formTheme(form, checked)` returns the
  first checked option's theme in the options' order, or null. `applicationProblems` refuses a theme key that is not
  `^[a-z][a-z0-9-]{0,39}$` (set_preferences' own pattern). Tests: none checked is null; two themed options checked give
  the first in order; a bad key is named.
- **Task 2:** Divided World's Mario Fan Games Galaxy option names `fan-site`; its test asserts the key is one of
  `ui.themes`.
- **Task 5:** `applications.theme text` (null for none). `open_account`, when it makes the account from an application
  with a theme, writes `account_preferences` for the new account with that theme (the new account has no row; an
  existing account's row is never touched). Test: an application with `fan-site` opens an account whose preferences
  read `fan-site`; one with none leaves the default; an address with an account already open keeps its theme.
- **Task 6:** `application.theme` checked against the same pattern, refused plainly; saved with the row for every
  address.
- **Task 8:** the application type carries `theme?`; the fake writes it into the new account's preferences.
- **Task 10:** the page sends `formTheme` as `theme` and never the checked forums; the fine print gains a plain line,
  shown only while a themed option is checked: "Your board will start on the Fan Site theme. You can change it on the
  welcome page." (the theme's name from `ui.themes`). Test: MFGG checked sends `theme: 'fan-site'` and no forum; the
  line shows and hides with the box.
