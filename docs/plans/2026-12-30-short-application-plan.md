Record, written 2026-12-30.

# The Fighter Application, shorter: plan

Carries out `docs/plans/2026-12-30-short-application-design.md` (§N below). Seven tasks, seven PRs. The acceptance pack
is `docs/plans/2026-12-30-short-application-acceptance/`; each build lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-30-short-application-acceptance --pr <n>`).

Each task goes test first: the builder's own failing test, its red run, then the code. No deployed database, bucket or
connector is touched. No setting is added or changes shape. **The layers:** §6. **The masks:** §4. **The ways out:** §5.
**The world:** the glass, plain and never in character, around a sheet in the board's look.

Flags: application-form

**What to carry from #1494:** `git show origin/ccr-2fb1e175-qkv4zj:<path>`. It is a source to read and cut down, never a
branch to merge. Its bot checks (`trap`, `register_attempts`, the rate limits) are in main already as the door, and are
not carried. Nothing of profile fields, themes in the form, the scales or the forum checklist is carried.

**Beside it:** #2988 (the sign-in page comes back at the code; the 18 or older box on the conduct page) changes
`engine/ui/account/SignIn.tsx`, `engine/ui/account/asked.ts` and `engine/ui/conduct/Accept.tsx`; #2970 changes
`engine/ui/account/OpenAccount.tsx`, `web/src/App.tsx` and the fake. A build that finds them merged keeps both.

**Migration numbers** 0930, 0940 and 0950 are free as this is written; a build that finds one taken renumbers it.

## Task 1. The picture's crop, and one line goes

Model: inline
PR: 1, after none

**Files:**

- `instances/divided-world/ui/avatars/gabe.png`: cropped to x 36, y 0, 312 by 312 of the 420 by 420 file (52 by 52 of
  its own pixels), losslessly, with nothing resampled or redrawn. The front door, Updates and, until Task 5, the welcome
  draw it.
- `engine/ui/account/SignIn.tsx`: "An acknowledgement, nothing legally binding." goes, with its `kb-ack-note` and the
  box's reference to it. The same line goes from `engine/ui/conduct/Accept.tsx` if #2988 has put it there.
- `engine/ui/account/SignIn.test.tsx` and `e2e/boards/2026-11-05-backfill/15-register.ts` are brought to it.

Acceptance: by eye: Gabe's picture on the front door and on Updates, desktop and phone, is his whole head, sharp; the 18 or older box on Register has no line under it.

## Task 2. The form's shape and its scoring

Model: sonnet
PR: 2, after none

**Files:**

- `engine/rules/application.ts`, from #1494's, cut down:
  - `Question` keeps the kinds `email`, `name`, `pronouns`, `choice` and `waiver`, each `{ kind, key, label, hint? }`, a
    choice with `options: { label, weights }[]` besides (`label` is #1494's `text`). A section is `{ title, questions }`.
    The pack's stub holds these types, and the build keeps them.
  - `ApplicationForm` is `{ title, subtitle, sections, placement: { section, lines, splitRoom? } }`. The dialog's words
    and the lede are the engine's (Task 4), so they are not in it.
  - `place(form, classOrder, answers): string | null`, `answers` the chosen option's index by question key.
  - `applicationProblems(form, classes): string[]`.
- `instances/divided-world/ui/application.ts`, from #1494's: the title, subtitle, section titles, the four questions
  and the waiver word for word, with their weights; the four lines of the mock.
- `engine/ui/types.ts`: `InstanceUi.application: ApplicationForm`; `instances/divided-world/ui/index.ts` gives it;
  `engine/ui/tips/problems.ts` (`instanceUiProblems`) adds `applicationProblems`. `engine/ui/test-world.tsx` gets a small
  form of two questions that places its two classes.

Nothing a player reaches reads it yet, so it needs no flag.

Boundary: engine/rules/application.ts, instances/divided-world/ui/application.ts

Spec:

1. **An unfinished form places nobody.** `place` is null with no answers, and with any one placement question
   unanswered or answered by an index the question does not have. Red on main.
2. **Most points win.** Weights add up over the chosen options. Red on main.
3. **A split room.** Where the tied classes hold both of `splitRoom.between`, the answer is `splitRoom.goesTo`, whether
   or not it is among them. With no `splitRoom` the next rule decides. Red on main.
4. **The earliest question breaks a tie.** Among the tied, the class or classes given the most by question 1 stay, then
   by question 2, and so on (a class a chosen option does not name was given 0). A tie that outlasts the questions goes
   to the first of them in `classOrder`. Red on main.
5. **Divided World's form.** Over its 256 answer sets, with the class order face, heel, jabroni, technician, tweener,
   lurker: every set places a class, and each class is placed by at least 5% and at most 30% of them. Red on main.
6. **Divided World's words.** The title is `DIVIDED WORLD`, the subtitle `SEASON 1 · FIGHTER APPLICATION FORM`, the
   sections `GENERAL INFORMATION`, `CLASS PLACEMENT ANALYSIS`, `PERSONAL AUTONOMY WAIVER` in that order; the questions'
   kinds in order are email, name, pronouns, four choices of four options each, waiver; the lines are "Reviewing your
   answers…", "Comparing them with each class…", "Determining your placement…", "Placement complete.". Red on main.
7. **A sound form has no problems.** `applicationProblems(application, <the six classes>)` is `[]`. Red on main.
8. **A bad form is named.** Each of these gives at least one problem, whose text holds the quoted part: no email question
   or two of them ("email"); no name question ("name"); a question key used twice (the key); a
   placement section the form does not have (its title); a placement section with no choice (its title); a weight for a
   class not in `classes` (that class); a `splitRoom` class not in `classes` (that class); a class no answers reach (that
   class); a `lines` that is empty ("lines"). A form with no waiver is sound. A class always outvoted counts as one no
   answers reach; one reached only through `splitRoom` counts as reached. Red on main.

Acceptance: `engine/rules/application.acceptance.test.ts`, `instances/divided-world/ui/application-form.acceptance.test.ts`

## Task 3. The server holds an application and opens an account from it

Model: sonnet
PR: 3, after 2

**Files:**

- `engine/flags.ts`: `application-form`, with this plan.
- `supabase/migrations/0930_applications.sql`, from #1494's `0484_applications.sql`:
  - `applications`: `address` (primary key, lowercase and trimmed as `door_check` trims), `name`, `class`, `pronouns`,
    `invite_hash`, `conduct`, `account uuid references accounts on delete cascade` (null while it waits), `expires_at`
    (indexed). Row-level security on, every grant revoked from every API role.
  - `save_application(payload jsonb)`, for `service_role` alone: deletes every lapsed row, then writes the row with
    `expires_at` seven days on. It replaces a waiting row for the address, and leaves one marked with an account alone.
    The invite is kept as `invite_hash` keeps one, never as written.
  - `name_open(name text) returns boolean`, for `service_role`: over characters alone.
  - `my_application() returns jsonb`: `name`, `class` and `pronouns` of the unlapsed row whose `account` is the caller;
    null otherwise. **Granted to nobody here**: the lift grants it.
  - `open_account(text, integer)`, copied whole from the latest (0531) with: for an account that exists, the waiting row
    of its login's address is deleted; for a new one, the unlapsed waiting row's invite is tried first and the `code`
    argument second, its conduct version comes before the argument, and after everything 0531 does, the character is
    made by `create_character` and the row deleted. If `create_character` refuses (the name taken, or a class or pronouns
    the instance no longer has), the row is marked with the account. Any other error is raised. The answer is unchanged.
  - `create_character(text, text, jsonb)`, copied whole from the latest (0436), and it deletes the caller's marked row.
  - With no row in the table everything a player reaches today is as it was, so this needs no flag of its own.
- `supabase/functions/account/core.ts`: `DoorDeps` gains `applies?: boolean`, `classes?: readonly string[]` and
  `sendNoAccount?: (address: string) => Promise<void>`. With `applies` absent or false, everything is as today and a
  request with an `application` is refused.
- `supabase/functions/account/index.ts`: `applies` from the flag and `WHERE` of `supabase/functions/_shared/where.ts`; `classes`
  from the chosen instance; `sendNoAccount` by the Resend mailer, as `sendVariant` is composed (nothing is sent while the
  settings could not be read).
- `engine/mail/door.ts`: `noAccountMail(theme: MailTheme, closed: boolean): Mail`.
- `engine/rules/actions.ts`: the name's rule (1 to 40 characters, `NAME_HIDDEN`) becomes one exported function that
  `createCharacter`'s parse and `core.ts` both use.
- `supabase/tests/e2e/0003-export.ts`: an application, waiting and marked, round-trips. A waiting one belongs to a
  newcomer who has not signed in, so it is carried.
- The builder's own `supabase/tests/0930-applications.sql` includes #1503: after a refused opening, no `accounts` row is
  left.

Boundary: supabase/functions/account/core.ts, engine/mail/door.ts, engine/mail/types.ts

Spec: **the account function.** `runAccount` over fakes handed in, as `core.one-account.acceptance.test.ts` does it, with
`applies: true` and `classes: ['alpha', 'beta']` unless a case says otherwise. "The form" is `{ action: 'requestCode',
email, conduct: 3, shownFor: 60000, application: { name: 'Gloomba', class: 'alpha', pronouns: <he/him, the five words and
plural false> } }`. "Later" is the answer's `later`. Every answer is held to `ANSWER_FLOOR_MS`.

1. **Taken.** In `open` mode the form is answered 202 with the message "Your application has been received. A code is on
   its way to the address you gave. Enter it here to open your account." Before the answer `save_application` was called
   once, with `payload` `{ address, name, class, pronouns, invite, conduct }` (`invite` null, `conduct` 3), and Auth was
   not asked. Later asks `door_check`, then Auth for a code with `create: true`, `conduct: 3` and the redirect
   `<site>/register`; the form's `next` is kept on it as today. Red on main.
2. **Alike for every address.** Status, body, time and the calls before the answer are the same for an address
   `door_check` answers `none`, `same` or `variant` for. For `variant`, later sends the variant email and does not ask
   Auth. Red on main.
3. **An invite.** In `invite` mode with an invite that opens, the invite is in the payload and in what Auth is asked with.
   With one that opens nothing, or none: 400 `{ field: 'invite', error: 'that invite opens nothing' }`, nothing saved, no
   later. Red on main.
4. **Closed.** 400 `{ field: 'registration', error: 'registration is closed, so no applications are taken' }`, nothing
   saved. Red on main.
5. **What is refused.** Each is 400 with that `field`, nothing saved and no later: an `application` that is not an object
   (`application`); a name of only spaces, of 41 characters, holding two spaces together, or holding U+200B (`name`); a
   class not in `classes` (`class`); pronouns with a word missing (`pronouns`); a name `name_open` answers false for
   (`name`, `that name is taken`). A name is sent on trimmed. Red on main.
6. **The door still stands.** A filled `website` is answered exactly as a good form is (case 1's message, not Sign in's), and nothing is counted or saved. A
   `shownFor` under `door.minSeconds`, or none, is answered the same, and nothing is saved and nothing sent. A refused
   count is 429 and nothing is saved. A throwaway address is refused on `email`. Red on main.
7. **Sign in never makes a login.** With no `application`, in every mode, with or without an invite: 202 with the message
   "If this address has an account, a code is on its way. If not, the email says how to apply." and no `invite` note;
   `shownFor` is not looked at. Later, where `door_check` answers `same`, Auth is asked with `create: false`, `invite`
   null and the redirect `<site>/sign-in`. Red on main.
8. **No account there.** Where it answers `none`, `sendNoAccount` is called with the address and Auth is not asked; one
   that throws does not throw past later. Where it answers `variant`, the variant email goes and `sendNoAccount` is not
   called. Red on main.
9. **The email.** `noAccountMail(theme, false)`, for a theme named Test Board at `https://test.example`: subject "Signing
    in to Test Board"; the blocks are the heading "No account uses this address", the paragraphs "Someone asked to sign in
    to Test Board with this address, and it has no account here. To join, complete an application." and "If you already
    play, sign in with the address you registered.", the button "Apply to Test Board" to `https://test.example/register`
    (between the two paragraphs), and the note "If you did not ask to sign in, you can ignore this email.". With `closed`
    true the first paragraph is "Someone asked to sign in to Test Board with this address, and it has no account here.
    Registration is closed right now." and there is no button. Neither holds the address. Red on main.

**The database** (`supabase/tests/0930-applications.acceptance.sql`). Logins are rows of `auth.users`; "opens" is
`open_account(null)` as that login; `my_application` is called with the caller's claims set and the role left alone, since
it is not granted yet.

10. **It opens with the character.** After `save_application` for an address, written in another case and with spaces, its
    login opens: the account has one character with the form's name, class and pronouns, the conduct version is accepted
    where it is the current one, the account has its welcome pack where the instance has one, and no row is left. The row
    waited with an `expires_at` seven days on.
11. **The latest wins.** Two applications for one address: the second's character is made, and no other.
12. **A taken name.** The name is taken by another's character before the opening: `opened` is true, the account has no
    character, and `my_application` answers the name, class and pronouns. Then `create_character` with another name makes
    it, and `my_application` is null.
13. **Lapsed.** A row whose `expires_at` has passed opens an account with no character, and `my_application` is null. The
    next `save_application`, for any address, deletes it.
14. **A stranger's form.** An application for the address of an account that exists: `my_application` is null for that
    player, before and after they open again; opening answers `opened` false, makes no character and deletes the row.
    Where the account already holds a marked row, the stranger's form changes nothing of it.
15. **Invites.** In `invite` mode the application's invite opens the account and is spent, before any code given. Where it was spent already, a
    fresh code given to `open_account` opens it and the character is made. Where neither opens, it is refused `that invite
    opens nothing`, no account exists, and the row still waits.
16. **Closed to everyone.** `anon` and `authenticated` can neither read `applications` nor call `save_application` or
    `name_open`.

Cases 10 to 15 are red on main. 16 is in the same file and red with it. The builder's own tests cover what the lift will
undo, so that no laid test has to be amended for it: with `applies` false or absent the form is refused 400 on
`application`, nothing is saved, and a request without one asks Auth as today; and `my_application` is granted to nobody.

Acceptance: `supabase/functions/account/core.application.acceptance.test.ts`, `engine/mail/no-account.acceptance.test.ts`, `supabase/tests/0930-applications.acceptance.sql`

## Task 4. The form on the screen

Model: sonnet
PR: 4, after 2

**Files:**

- `engine/flags.ts`: `application-form`, if Task 3 has not put it there.
- `engine/ui/account/Application.tsx` and `application.css`, from #1494's, cut down to the mock
  (`docs/research/2026-12-30-fighter-application/mock.html`): the title "Register" with its step, the lede, the invite
  field in `invite` mode, the sheet, then the two boxes, the line and Submit on the glass. The placement dialog keeps the
  Turn's frame (`Overlay`, `surface="turn"`). An instance whose class begins with a vowel gets "an". The door's `website`
  field and `shownFor` go as `SignInScreen` sends them, with its wait for the least time.
- `engine/ui/account/CodeStep.tsx`: the code's step, taken out of `SignInScreen` and used by both, with the asked note,
  the landing, the bar and (after #2988) coming back after a reload. From a reload the form's answers are gone, so "Send a
  new code" goes back to an empty form.
- `engine/ui/characters/PronounPicker.tsx`: `look="board"` and its stylesheet, from #1494's. `engine/ui/characters/ClassCards.tsx`: `placed`, which tags that card "Placed".
- `engine/ui/glass-routes.tsx` or where `/register` is routed: `Application` while the flag is lit, else today's screen.
  A session already signed in, and an emailed link, go to `SignInScreen` as today.
- `engine/ui/data/api.ts`: `requestCode(email, invite, next, conduct?, door?, application?)`, `application` being
  `{ name, class, pronouns }`. `web/src/data/supabase.ts` posts it. `engine/ui/data/fake.ts` answers as Task 3's cases 1,
  3, 4 and 5 say and holds the row; a sign-in or `openAccount` opens through it (the application's invite first, then the
  typed one: #1502), making the character through the fake's own `createCharacter`. A request without an application is
  as today until the lift.
- Stories for the form, the analysis, the dialog and the code's step; the e2e tests and board list that open `/register`.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec: `<App api={fake} />` at `/register`, over the fake seeded with `seedDemo` and signed out, `registrationMode` `open`
unless a case says otherwise. "Fills it in" is an email, the name Gloomba, he/him, the second option of each class question
(which places Heel), the waiver and both boxes, waiting for the dialog and pressing its button. The fields' names are the
form's words: "Desired Login Email", "Main Character Name".

1. **What it asks.** The heading "Register", "Step 1 of 2: your application", the lede "Complete every section. Your main
   character is created from this form when you first sign in.", the three sections' headings, the two fields, four groups
   of radio buttons named by the four questions, the waiver's box, "I am 18 or older.", the code of conduct's box, and the
   button "Submit application". There is no textarea, and no "nothing legally binding" anywhere. Red on main.
2. **Awaiting.** With three of the four answered the status in the placement row says "Awaiting your answers." and there is
   no "Review placement". Red on main.
3. **The placement.** At the fourth answer the status says each of the form's four lines in turn, and within 3,000 ms the
   dialog "Your placement" opens by itself: "Your answers place your main character as a Heel. Keep this class, or appeal
   by choosing another.", "No other player can see your class unless you reveal it. Your character can Turn to another
   class later." and the button "Keep Heel". Pressed, the dialog goes, the row says Placed: Heel and Your class: Heel, and
   focus is on "Review placement". Red on main.
4. **An appeal.** From "Review placement", the Jabroni card chosen: the button says "Choose Jabroni", and the row then says
   Placed: Heel, Your class: Jabroni. Changing an answer runs the analysis again, the dialog does not open by itself, and
   the class is still Jabroni. Red on main.
5. **A changed answer.** With no appeal, changing answers so that they place another class changes both, within 2,000 ms.
   Red on main.
6. **What stops it.** Submit with one thing missing says, as an alert, and calls nothing: "Enter a name for your main
   character."; "Answer the four placement questions."; "Check the waiver."; "Check the box to say you are 18 or older.";
   "Check the box to agree to the code of conduct.". Red on main.
7. **What is sent.** Filled in and submitted: `requestCode` is called once with the address, the conduct version and
   `{ name: 'Gloomba', class: 'heel', pronouns }`, and nothing sent holds a question's words or an answer. The page then
   says "Step 2 of 2: your code" and "Your application has been received. A code is on its way to the address you gave.
   Enter it here to open your account.". Red on main.
8. **The character is there.** The code entered: signed in, `myCharacters()` holds one character, Gloomba, a Heel. Red on
   main.
9. **A taken name.** The name of a character on the board: an alert says that name is taken, and the form and its answers
   stand. Red on main.
10. **An invite.** In `invite` mode at `/register?invite=<a good code>` the Invite field is filled in and sent; with a bad
    one, an alert says that invite opens nothing and the form stands. Red on main.
11. **Closed.** In `closed` mode the page says "Registration is closed right now." and has no "Submit application". Red on
    main.
12. **The keyboard and the hidden field.** One input named `kb_xq7`, out of the tab order and inside `aria-hidden`, and
    its value is sent as `door.website`. Red on main (with the form's button to find it by).

Acceptance: `web/src/App.application.acceptance.test.tsx`; by eye: the form, the dialog and the code's step against the mock, on a desktop and a phone, in the light and dark board.

## Task 5. Everyone who registers sees the welcome

Model: sonnet
PR: 5, after none

**Files:**

- `engine/ui/data/arrive.ts` (`destination`) and `engine/ui/welcome/Welcome.tsx` (`SendToWelcome`): an account whose
  `welcomedAt` is null is sent, whether or not it has a character. With boot in hand nothing more is read.
- `supabase/migrations/0940_welcomed_before.sql`: every account that has a character (a retired one counts) and no
  `welcomed_at` gets one, and the three tour tips among its `tips_seen`, so nobody from before is sent to the welcome or
  toured. Its test crosses it (`supabase/tests/e2e/0069-welcomed-across-0940.ts`, or the next free number).
- `engine/ui/data/fake.ts`: `seed.character` marks its owner's welcome seen, and the tour's tips, as the migration does. A
  character made through `createCharacter` does not. `engine/ui/tips/tour.test.tsx`'s case of an account from before is
  brought to it.
- `Welcome.tsx`: the byline row goes. The letter draws its asides (`fill.aside` from `ui.guide.asides`, with the guide's
  aside styles). Where the player has a character the button is "Go to the board" and the side column's words are the
  Spec's; where they have none, today's stand.
- `engine/ui/guide/markdown.ts`, `engine/ui/guide/markers.tsx`: the comments that say a letter draws no aside; the guide's
  own letter marker still leaves them out. `engine/ui/tips/problems.ts`: a letter may name an aside the instance holds.
- `instances/divided-world/ui/onboarding.ts`: `<!-- kayfabb:aside gabe-beach -->` after the letter's heading. The letter's
  words do not change here.
- `web/src/App.tsx`: the welcome's route awaits `ui.guide.preload` beside its chunk, as the guide's does.

It stands on its own: today a new player has no character and sees the page they see now, with the picture.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts, engine/ui/tips/problems.ts

Spec: `<App api={fake} />` over the fake seeded with `seedDemo`. "A newcomer" is a seeded account with no character. "With
a character" is a newcomer for whom `fake.createCharacter` was called, signed in, before the render.

1. **Sent with a character.** Signed in, at `/`: the address ends at `/welcome`. Red on main.
2. **In one move.** Signed out, then signed in at `/sign-in` with the code: the address ends at `/welcome`, and the board's
   "Index" heading is never there. Red on main.
3. **Once.** After the welcome is seen, a new render at `/` stays at `/`. `[holds]`
4. **Players from before.** The demo player, seeded with characters, at `/`: stays at `/`. `[holds]`
5. **With a character, the page** has a link "Go to the board" to `/`, no "Make your first character", and in the column
   "What happens next": "You're in. One letter, a few settings, then the board." and "Your main character" with "Made from
   your application, and ready to post.". Red on main.
6. **With none**, "Make your first character" goes to `/characters/new`. `[holds]`
7. **The picture.** The welcome has one image named by the alt text of `instanceUi.guide.asides['gabe-beach']`. Red on
   main.
8. **The byline is gone.** "Made this. Sorry." is not on the page. Red on main.
9. **A letter's aside is checked.** `instanceUiProblems` for a letter naming an aside `guide.asides` holds gives no problem
   about an aside; for one it lacks, "the welcome letter names the aside "x", which the instance's guide.asides do not
   have". Red on main.

Acceptance: `web/src/App.welcome.acceptance.test.tsx`; by eye: the welcome page against its two pictures in the design's research folder, and the picture's animation, once with reduced motion.

## Task 6. When the name was taken

Model: sonnet
PR: 6, after 4, 5

**Files:**

- `engine/ui/data/api.ts`: `myApplication(): Promise<{ name, class, pronouns } | null>`; `web/src/data/supabase.ts` calls
  `my_application`; the fake answers from its marked row, and its `createCharacter` deletes it.
  The pack's stub puts a `myApplication` that throws at the end of the fake and on its `Fake` type: both go.
- `Welcome.tsx`, while the flag is lit and the player has no character: it reads `myApplication` once. With an answer, the
  button is "Choose another name" and the column's first item says so. A read that fails is no answer.
- `engine/ui/characters/NewCharacter.tsx`, while lit and the player has no character: the same read fills in the class and
  the pronouns, and a line says which name was taken. What the player has already changed is never overwritten.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec: as Task 4's. "Name taken" is: `fake.requestCode` with an application for Gloomba, a Heel, he/him; another account's
character then seeded as Gloomba; then `fake.verifyCode` with `TEST_CODE`, before the render.

1. **The welcome says so.** At `/` the address ends at `/welcome`: "Your main character" with "Its name was taken. Choose
   another, and it can post.", and a link "Choose another name" to `/characters/new`. No "Go to the board" link in the
   page's main part, and no "Make your first character". Red on main.
2. **New character is filled in.** At `/characters/new`: Heel is chosen, he/him is chosen, the name is empty, and the page
   says "Gloomba was taken. Choose another name; the rest is filled in from your application.". Red on main.
3. **And it ends.** With another name, made: `myApplication()` is null and `myCharacters()` holds the one character, a
   Heel. Red on main.
4. **No application, no line.** A newcomer who never applied sees neither. `[holds]`

Acceptance: `web/src/App.name-taken.acceptance.test.tsx`

## Task 7. It lights

Model: sonnet
PR: 7, after 3, 4, 5, 6
Lifts: application-form

**Files:**

- `engine/flags.ts`: the entry goes, and every read of it. `SignInScreen` loses its `register` mode, except what an
  emailed link and a session with no account need.
- `supabase/functions/account/core.ts`: `applies` goes and its `true` branch stays. `index.ts` follows.
- `supabase/migrations/0950_application_grants.sql`: `my_application()` is granted to `authenticated`.
- `engine/ui/data/fake.ts`: a request without an application never makes an account; its message is Task 3's case 7.
- `engine/ui/account/SignIn.tsx`: "New here?" says "Registration is closed right now." in `closed` mode; the other two
  modes' words stand.
- `engine/mail/auth.ts` (`signUp`), and the two templates by `node tools/check-mail.mjs --write`.
- `instances/divided-world/ui/onboarding.ts`: the letter's last paragraph (the Spec's words). Nothing else in it changes.
- `instances/divided-world/guide/strategy-guide.md`, "Your first character", with the gabes-voice skill. Proposed: "To
  [create your first](/characters/new), you need the holy trinity of personhood" becomes "Your first came from your
  application. To [create another](/characters/new), you need the holy trinity of personhood"; and "When you create your
  first character, you'll be given a **Starter Pack**" becomes "Your first character comes with a **Starter Pack**".
- `README.md`, where it describes Sign in making an account, and the emails.
- The front door's and the HUD's words about registering, read against the form and changed only where untrue.
- **Laid tests that this makes wrong**, each amended (the PR then waits on the owner):
  `supabase/functions/account/core.one-account.acceptance.test.ts` (cases that ask for a login with no application),
  `engine/ui/account/SignIn.one-account.acceptance.test.tsx` (its Register cases),
  `engine/mail/auth.acceptance.test.ts` (the sign-up paragraph), and any of
  `web/src/App.arrival.acceptance.test.tsx` and `web/src/App.mail-link.acceptance.test.tsx` that make an account by signing
  in.

After it merges: `Closes #1500`, `#1502`, `#1503`; #1494 is closed with links to the seven PRs, and #1501 with it, since
the owner cut the bio it is about. The PR tells the owner to paste the two templates into Supabase's dashboard after the
release.

Boundary: engine/flags.ts, supabase/functions/account/core.ts, engine/mail/auth.ts, engine/mail/types.ts, web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec:

1. **The flag is gone.** `engineFlags.names` does not hold `application-form`, and `runAccount` with nothing said of
   `applies` takes the form of Task 3 (202, saved) and, with no application in `open` mode, asks Auth for nothing where
   `door_check` answers `none`. Red on main.
2. **The email.** `signUp(theme, parts)`, for a theme named Test Board: subject "Your application to Test Board"; the
   heading "Your application has been accepted"; the paragraph "Enter this code where you applied, or use the button, to
   open your account."; the code; the button "Open your account" to the link; the note "The code works for one hour. If you
   did not apply, you can ignore this email: nothing is made without the code or the button.". Red on main.
3. **Sign in, no account.** In the app, `open` mode, signed out: an address with no account asked for at `/sign-in` says
   "If this address has an account, a code is on its way. If not, the email says how to apply."; then `fake.verifyCode`
   for it is refused, and no account was made. The words are the same for the demo player's address, whose code signs in.
   Red on main.
4. **Sign in, closed.** In `closed` mode `/sign-in` says "Registration is closed right now." and nothing about leaving an
   email. Red on main.
5. **The whole way in.** `/register` filled in and submitted, the code entered: `/welcome`, whose letter ends "select a
   Board theme and your preferred settings, and then you'll be ready to post."; "Go to the board" pressed, the board is
   drawn and the HUD holds Gloomba. Red on main.
6. **The grant** (`supabase/tests/0950-application-grants.acceptance.sql`): `authenticated` can call `my_application()`,
   and `anon` cannot. Red on main.

Acceptance: `supabase/functions/account/core.lift.acceptance.test.ts`, `engine/mail/accepted.acceptance.test.ts`, `web/src/App.first-hour.acceptance.test.tsx`, `supabase/tests/0950-application-grants.acceptance.sql`; by eye: both emails in the mail preview, and the whole way in on a phone.

## Review focus

- **An application and a class beside an address**: nothing logs the payload, and no error repeats it.
- **The later form wins** (§4): check that the second email still reaches the owner, whose first code no longer works.
- **Two sign-ins at once** with one code or a code and a link: one character, by `open_account`'s own lock.
- **`create_character` inside `open_account`**: a refusal rolls back only the character, and never the account, the invite
  or the conduct's acceptance.
- **A door miss**: `door_check` answers `none` for a login it cannot find by address or key (its own comment in 0530 names
  the case). That player would now be told they have no account. Check whether any can exist, and how they get in.
- **The release's own minutes**: an old page against the new functions asks with no application, and gets the email with
  the form's link; a new page against old functions is refused on `application`. Functions deploy before the site.
- **Email volume**: the no-account email is not counted by Supabase's hourly cap; the door's limits are the only bound.
- **Back and reload** on the form lose its answers. Say so nowhere; check only that the code's step survives a reload once
  #2988 is in.
- **The dialog on a phone**: the placed card is in view when it opens, and Back closes it.
- **The welcome for a player who came for a thread**: `next` is not followed from the welcome today; check that "Go to the
  board" is not worse than before for them.
