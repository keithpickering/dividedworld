# The Fighter Application: registration through a form, a placement quiz and character bios

Record, written 2026-12-05. A design session with the owner, who opened it with a draft "Divided World Season 1
Fighter Application Form": a goofy, in-voice registration form meant to let registration open beyond invites while
quietly putting off people who do not enjoy this kind of humor. Its placement questions recommend a main character
class, and every applicant is "graciously accepted". The boards drawn with the owner are
`docs/research/2026-12-05-fighter-application/` (`mock-1.html`, the board-only form against the form framed by the glass;
`mock.html`, the chosen form with its placement dialog). The plan that carries this out is
`docs/plans/2026-12-05-fighter-application-plan.md`.

## 0. Where it starts

Read from the code on 2026-12-05:

- **Registration modes.** `settings.registrationMode` is `open`, `invite` or `closed` (`engine/rules/instance.ts`).
  Divided World runs `invite`.
- **The register page** is `SignInScreen` in register mode (`engine/ui/account/SignIn.tsx`, routed at `/register` in
  `engine/ui/glass-routes.tsx`). It is on the glass. It asks for an email address, an invite when the mode is `invite`,
  an "I am 18 or older" box and a code of conduct box, then sends a code.
- **The code request** is the `account` Edge Function's `requestCode` (`supabase/functions/account/core.ts`). It
  answers the same words for every address, held to a whole number of `ANSWER_FLOOR_MS`, and asks Auth only after the
  answer. Auth makes a login only when the invite opens (or the mode is `open`), carrying the invite and the conduct
  version as the login's metadata, and sends the sign-up email (`engine/mail/auth.ts` `signUp`) to a new login and the
  sign-in email to an existing one.
- **The first sign-in** runs `verifyCode` or `verifyLink`, then `open_account` (latest in
  `supabase/migrations/0020_admins_invites.sql`), which opens the account and spends the invite. A signed-in session
  with no account sees `OpenAccount` (`engine/ui/account/OpenAccount.tsx`), the way on.
- **After the account opens:** the code of conduct gate (`engine/ui/conduct/Accept.tsx`) where the version moved, the
  welcome page (`engine/ui/welcome/Welcome.tsx`, whose button is "Make your first character"), then New character
  (`engine/ui/characters/NewCharacter.tsx`): name, class (`ClassCards`, the carousel the Turn also uses), pronouns
  (`PronounPicker`), calling `create_character` (latest in `supabase/migrations/0377_sealed_packs.sql`).
- **Profiles** are state, not Acts (`supabase/migrations/0019_profiles.sql`): `character_profiles` holds a title, a
  signature, avatar keys, a pip style and pronouns, set with `setProfile` from My characters
  (`engine/ui/characters/Characters.tsx`). When a profile was set is kept and never shown. There is no description or
  bio.
- **The digest** the Mod Bots read (`engine/system/digest.ts`) names each character in its window with its pronouns.

## 1. The flow: the form first, then the code

**Decided** (the owner, B): the form is the registration form. The visitor fills it in signed out, with their email
address in it, submits it, and receives their code in an "application accepted" email. The code opens the account and
makes the main character from the form.

The owner's reasons: putting the plain sign-up page before the form lets a visitor sign up and never fill the form in,
which leaves a dead account; and a form that skips New character must still let the class be changed somewhere honest
(section 3). A form lost between devices is no concern at this size.

Weighed: email and code first, then the form in place of the invite step (A: the form stops being the barrier it is
meant to be); the form after the welcome page, making only the character (C).

**Every account opens through the form** (the owner, A), whenever the instance declares one: in `invite` mode the
form carries the invite field, in `open` it does not, and in `closed` the page says plainly that registration is
closed and offers sign-in. An instance that declares no form keeps today's plain register page, so the engine never
assumes one. Weighed: the form in `open` mode only (two ways in that drift apart); a fourth mode, `application` (a
second list saying what the instance's declaration already says).

## 2. The pending application

The application is held for the address until its code is used. Auth keeps a login's metadata from the first request
and does not update it when the same address asks again, so the application lives in a table of the engine's own:

- **`applications`**, written only by the `account` function as the service: the address (normalized), the character's
  name, class, pronouns and profile fields, the invite and conduct version, a status (`received`, `opened`) and an
  expiry (a new setting, `applicationLifetime`, 7 days in Divided World, the same span as `inviteLifetime`). A later
  submission for the same address replaces it. No player reads it, except the one row of their own address through
  `my_application()` (section 2.2).
- **Its status is built for admin approval** (section 9): a later `accepted` status between received and opened is the
  only change that needs to the data. Without approval, acceptance is the submission itself.

### 2.1 Opening

At the first sign-in, `open_account` reads the application for the caller's address. Where one is there and unexpired,
it opens the account and makes the main character from it in the same transaction, through `create_character` (debut
"Drop now", loudness announced, the defaults New character uses) and the profile fields, then marks it `opened`. Every
first-character effect New character's path has (the welcome grant or starter pack of its time) follows, because the
character is made the same way.

### 2.2 Ways out

- **The name was taken** between submit and code: the account opens, the character is not made, and the player lands
  on New character with the class, pronouns and profile fields filled in from `my_application()`. Only the name needs
  changing.
- **The application expired** before the code was used: the account opens as today in `open` mode (or asks for an
  invite in `invite` mode, as `OpenAccount` does), and New character follows with nothing filled in.
- **Someone applied with another person's address:** nothing happens unless that person uses the code. The row expires.
- **The address already has an account:** the row is written all the same (section 5), the sign-in email goes out, and
  at that sign-in `open_account` finds the account open, drops the row and makes nothing.
- **A refusal** (rate limit, closed registration, an invite that opens nothing) says plainly what happened and when to
  try again.

## 3. The placement

**Decided** (the owner, A): the placement is shown and changed on the form, before submit.

- **The analysis runs on the board's row.** The placement row stays sealed until all four placement questions are
  answered; then a 2003 progress bar steps through made-up lines ("Cross-referencing post history…") for about two and
  a half seconds, the owner's "make it look like real work is happening in the background". The result really is
  computed from the answers; only the wait is theater, which is the persona joking about his process, not a bluff
  about the game.
- **The result opens in a glass dialog** (the owner: the class cards on the sheet "break up the flow of the forum
  world"). The dialog is the Turn's frame: "Your placement", a sentence naming the placed class, and `ClassCards` with
  the placed class selected and marked Placed, as the Turn marks Now. Each card shows its usual description and what
  hurts it, so "a player's first class selection is not less informed than later ones" (the owner). Choosing another
  card is the appeal; the main button reads "Keep Heel" or "Choose Jabroni" as the choice moves. The dialog says the
  class can change later by Turning.
- **The board row keeps a summary:** "Placed: HEEL · Your class: HEEL" and Review placement, which reopens the dialog.
- **The dialog opens by itself once**, when the first analysis completes. Changing an answer later runs a shorter
  analysis (about one second) and updates Placed on the row without opening the dialog. If the player has not
  appealed, their class follows the placement; if they have, their choice stands and the row shows both.
- **Closing** with Escape or the close control keeps the selection as it stands and returns focus to Review placement.
- **Access.** Each analysis line is announced in a polite live region. Reduced motion keeps the lines and the wait and
  drops the bar's animation. The wait is a joke and short, and needs no skip. The dialog traps focus as the Turn's
  does.

Weighed: the class in the acceptance email (B: a private fact in an inbox and the mail logs, and no way to change it);
New character after the code with the class preselected (C: the payoff lands on a plain screen, and a step comes back).

### 3.1 The weights

**Decided** (the owner: "the table looks right"). Each answer gives 2 to the class it most reads as and 1 to a second:

| Question | A | B | C | D |
|---|---|---|---|---|
| An opinion you disagree with | Technician 2, Face 1 | Heel 2, Tweener 1 | Lurker 1, Technician 1 | Jabroni 2, Lurker 1 |
| A big debate | Face 2, Technician 1 | Heel 2, Jabroni 1 | Lurker 2, Tweener 1 | Tweener 2, Heel 1 |
| A poor sprite sheet | Face 2, Technician 1 | Heel 2, Technician 1 | Jabroni 2, Face 1 | Lurker 2, Heel 1 |
| The Mods' grave error | Lurker 2, Jabroni 1 | Technician 2 | Face 2, Tweener 1 | Jabroni 2, Tweener 1 |

The owner's reading that settled the coup: "social leverage implies this is what the crowd desires and the mods are
acting as the villains", so it is Face. Staying out of a debate while watching is partly Tweener (a Tweener earns when
its post sets others debating and it stays out); starting it is Tweener first; taking heat feeds a Jabroni a little
(Salty cards others land); reporting others so the error repeats is the anti-comedy answer, Jabroni.

**Ties.** A tie between Face and Heel is the split room: Tweener. Any other tie is broken by the three 1–5 scales
(the owner, A), which count only then: Face gains the wanted popularity, Heel five less it, Technician how highly
posting is valued, Lurker five less it, Jabroni five less the popularity now, and Tweener twice the gap between the
popularity now and the wanted, at most five. A tie left after that falls to the instance's class order.

Weighed: a fixed order for every tie (B: about a quarter of placements decided by a list); the scales in every
placement with small weights (C: harder to reason about, and one scale can dominate).

**The balance, measured on 2026-12-05.** Of the 256 placement answer sets, 69 tie on the questions alone. Across every
answer set and every setting of the three scales (55,296), 4.4% stay tied after the scales, and the classes come out
Lurker 20.7%, Jabroni 18.7%, Face 17.9%, Heel 17.2%, Technician 16.8%, Tweener 8.7%. Tweener is rarest because its
answers reach 4 points against the others' 6 or 7; it is the subtle class, and the owner approved the table so. A test
keeps the table honest: every class reachable, and each between 5% and 30% across all combinations.

## 4. Character bios: profile fields the instance declares

**Decided** (the owner, C then A): the form's description of the main character becomes its public bio, "rich context
for Mod Bots, a single textarea to add to character settings, and not something that needs to be reactable/spinnable
when edited", and the storage is "something extendable later for fields beyond bio".

- **The engine knows a list of free-text profile fields** the instance declares in a new setting, `profileFields`:
  each a key, a label, a length limit, and whether the Mod Bots read it. Values live in `character_profile_fields`
  (character, field key, text), profile state like the title: no Act, set by the character's player, its time never
  shown. A key the instance no longer declares is kept and not drawn.
- **Divided World declares one**, `bio`, labeled Bio, at most 500 characters (a signature's limit), read by the Mod
  Bots.
- **Where it shows.** The board's profile page (`engine/ui/profile/Profile.tsx`) draws each declared field as a row, in
  the 2003 profile's way (Location, Occupation, Interests). It is public once the character has debuted, as the rest
  of a profile is. Edit profile on My characters gains a textarea per field, saved with the title and signature.
- **The Mod Bots read it.** The digest adds a field the instance marks as read to each character entry in its window,
  so its cost grows with the characters active in a window, never with all characters. It is player text read as data,
  as a post already is.
- **The form asks about the main character only** (the owner). A public bio that described "my other characters"
  would tie masks to one player, so neither the form's question nor the Edit profile hint mentions other characters.
  The form's question and the field's label are separate copy: the field's label is plain ("Bio"), and the form asks in
  the persona's voice.
- **Everything else on the form is read once and not kept** (the owner, A, for the rest): the forums Split from, the
  three scales and the placement answers never leave the browser. The submission carries the email, the invite, the
  boxes, the name, the chosen class, the pronouns and the profile fields. The waiver box must be checked to submit, as
  a joke; the real code of conduct box stays beside it, plainly.

Weighed: a `bio` column on `character_profiles` (B: each later field costs a migration, a form row, a profile line and
a digest line); one JSON column (C: the same checks with weaker guarantees).

### 4.1 Pronouns

**Decided** (the owner): a board row on the sheet, the four presets and the custom set both, the picker's custom fields
drawn in the board's styling ("they're just standard form elements"). `PronounPicker` gains a board look; its logic and
problems are unchanged. Weighed: the presets only, the custom set left to Edit profile; the picker in the glass dialog
beside the class (two decisions in one dialog).

## 5. The masks

- **The code request answers alike for every address.** The form's submission is `requestCode` with the application
  added: the same answer, the same floor, and the application row written for every address, whether it has an account
  or not. Only the email differs, and only the inbox sees it: a new address receives "application accepted" with the
  code, an address with an account receives the ordinary sign-in email.
- **The name check** at submit reads existing characters' names, which are public. It never counts pending
  applications, so a refusal never says that someone else has applied with that name.
- **The placement** is computed in the browser and shown only there. The class chosen is sent once, held in the private
  `applications` row, and becomes the character's class, private as every class is. Nothing class-related is in the
  email.
- **The answers about the player** (the forums Split from, the popularity scales) are never sent.
- **The bio** is about one character and public like its title; when it was set is never shown, so two masks rewritten
  a minute apart show nothing.
- **Rate limits** count by IP address and by address submitted, never by account, and their refusal is the same words
  for every address.

## 6. Bots

**Decided** (the owner, A): our own checks, no third-party service. A hidden honeypot field that people never see and a
bot fills, a minimum time between the page loading and submit, and rate limits on submissions by IP address and by
address submitted, beside the email limits Supabase Auth already applies. A refusal says plainly when to try again.
This keeps the instance portable to self-hosted Supabase ("Portable by construction").

**Open:** Cloudflare Turnstile, which Supabase Auth supports, as an instance switch if spam arrives.

Weighed: Turnstile now (B: a vendor and a third-party script on the front door); admin approval as the filter (C, and
section 9).

## 7. The page

**Decided** (the owner, C): the board's form framed by the glass. The owner: the code of conduct and the front door's
Register button are both on the glass, so "it may be slightly odd to remove the user entirely from that world just for
the middle step", and A needed its fine print headed "(Real)", which "could be read as sarcasm. The glass makes it
clearly distinct."

- **The glass around it:** the page's title and its step ("Step 1 of 2 · then your code"), a short lede, the invite
  field in `invite` mode, and under the sheet the plain fine print: the 18+ box, the code of conduct box, what the code
  does and what is kept, and the Submit button. After submit, the code step as today.
- **The sheet:** the board's look (Verdana and Courier, the house table form, its header bars), drawn as one sheet of
  paper set in the glass with the seam's pale cyan edge. It holds the joke: the banner, the general information, the
  aptitude portion, the placement analysis and its summary row, and the waiver. It follows the board's rules: WCAG 2.2
  AA, each question a fieldset with its legend.
- **The placement dialog** is the glass (section 3), so the class cards, a game piece, are drawn in the glass's world
  and the sheet stays the forum's.
- **The words** are the persona's on the sheet and in the lede, and plain in the fine print and on every refusal. The
  owner's draft is the sheet's starting text; the persona's voice pass (`.claude/skills/gabes-voice/SKILL.md`) writes
  the analysis lines, the dialog's sentence, the lede and the email, and the owner approves them in review.

Weighed: the board whole (A: its fine print reads as part of the joke); the glass whole (B: a modern sign-up with joke
questions).

## 8. The email

**Decided** (the owner, A): the sign-up email becomes the persona's acceptance letter ("your application has been
reviewed with tremendous care…") with the code and the plain facts set apart: what the code is for, how long it lasts,
and that someone who did not apply can ignore it. It is an instance override of the engine's `signUp` words, as the
conduct emails already take one. The sign-in email is unchanged. Weighed: a plain email (B); an email from The System
or a Mod Bot (C, which CLAUDE.md rules out: email is out of character, and the glass's one voice is the persona's).

## 9. Admin approval, later

**Decided** (the owner): admin approval becomes an instance option in a later design; this one is shaped for it. What
that design takes up: where admins review (the Queue or a list of its own), what a declined applicant hears, how
"graciously accepted" changes when a person really reviewed, and the way out of waiting, since "No player is ever
stuck" and an instance whose admins are away must never stall: a stated end, such as accepted automatically after 48
hours unless declined. What this design leaves ready: the `applications` status, the acceptance email sent at
acceptance rather than at submission, and the code step unchanged.

## 10. The layers

- **Engine:** the application form interface in `InstanceUi` (sections; questions of kinds email, character name,
  profile field, checks, scale, choice and waiver; each choice's class weights; the tie points; the analysis lines; the
  dialog's words); the scorer, pure TypeScript in `engine/rules/`; the page, the sheet, the dialog; the
  `applications` table and its opening; `profileFields`, `character_profile_fields`, the profile rows and the digest's
  field lines; the bot checks; the `signUp` override hook.
- **Divided World:** the form's text, its weights and tie points, the analysis lines, the `bio` field, the acceptance
  letter, and the welcome page's words for an account that already has its main character.
- **Checks:** `instanceProblems` refuses a form whose weights or tie points name a class the instance lacks, which
  leaves a class unreachable, or which binds a profile field the instance does not declare. Divided World's own test
  holds the balance (section 3.1).

## Open

- **Turnstile** (section 6).
- **Admin approval** (section 9).
- **The welcome page** for an account opened with its main character: its button becomes "Go to the board", and its
  "Your first character" line changes. The persona's words, approved by the owner.
- **The phone layout** of the sheet: the two-column table folds to one column, checked on a real phone.
- **The persona's voice pass** over the sheet, the analysis lines, the dialog, the lede and the email.

## Amendment, 2026-12-08: the Fan Site theme for MFGG applicants

**Decided** (the owner, at the build): an applicant who checks Mario Fan Games Galaxy among the forums they Split from
starts on the Fan Site theme. The owner: "Do we already offer the theme during the first step after sign up (when
selecting accessibility settings etc)? If so I think preselecting it there might be good enough." The welcome page's
Before you start already draws the theme tiles (`engine/ui/welcome/Welcome.tsx`), so the preselection lands there: the
new account's theme preference is Fan Site when the welcome page first shows, and the player keeps it or picks another
there, as any theme is changed.

- **The engine knows no forum.** A `checks` option may name a theme key; the form's theme is the first checked option's
  that names one, in the options' order. Divided World's Mario Fan Games Galaxy option names `fan-site`.
- **What leaves the browser** is the theme key only, never which forums were checked. It rides in the application, is
  held in the service-only `applications` row and becomes the account's own `account_preferences.theme` when the
  account opens, a preference only that account reads. It is sent alike for every address, as the rest of the
  application is (section 5).
- **The fine print says so,** plainly: checking that forum starts the board on Fan Site, and the welcome page changes
  it.
- **No new state:** a theme is a preference the player changes on the welcome page or in Settings at any time.

Weighed: a theme row on the form itself (another decision on a long sheet, when the welcome page already asks); setting
it silently without the fine print (the glass says what it keeps).
