Record, written 2026-12-30.

# The Fighter Application, shorter: design

Settled with the owner on 2026-12-30. It takes what is good in #1494 (branch `ccr-2fb1e175-qkv4zj`, designed in
`docs/plans/2026-12-05-fighter-application-design.md`) onto today's main, and replaces that design where they differ.
The plan is `docs/plans/2026-12-30-short-application-plan.md`. The approved screens are
`docs/research/2026-12-30-fighter-application/` (`mock.html`, `welcome-desktop.png`, `welcome-phone.png`,
`avatar-crops.png`).

## 1. What it is for

A new player signs in for the first time and already has a character. Today they arrive with none, and everything on
the board waits until they make one. It is not needed to open the doors; the owner wants it ready for launch, for a
polished first hour.

The whole way in, after this:

1. **Register**: one form. Email, the main character's name and pronouns, four questions that place a class, a waiver.
2. **The email**: "Your application has been accepted", with a code and a button.
3. **The first sign-in** opens the account and makes the character, with its Starter Pack.
4. **The welcome page**, once: Gabe's letter, a theme, a few settings, "Go to the board".
5. **The board**, with the three tips of the tour. The player can post.

## 2. What was decided

| Question | Decided | Weighed and left |
|---|---|---|
| Fix #1494 or start again | New PRs carry its good parts; #1494 is closed at the end | Bringing it up to date: about 5,000 commits behind, and its bot checks are already in main in another form |
| Whose voice | The form is the comedy. The page round it, the progress lines, the placement and the email treat it seriously. Gabe first speaks in the welcome letter | Gabe round the form, as #1494 had it: two jokes at once |
| What the form asks | Email, name, pronouns, four class questions, waiver. Below it, 18 or older, the code of conduct, Submit | The forum checklist, the three 0 to 5 scales, the bio, "Re-run analysis" |
| A tie | Face and Heel both tied is a Tweener; any other tie goes to the class the earliest question favors, then class order | The scales, which existed only for ties. Every one of the 256 answer sets now ends in a class, each class between 6% and 23% of them |
| Sign in with an address that has no account | It never makes one. The page says the same line to everyone, and the email says how to apply | Making the account anyway, which leaves the no-character state open by the side door |
| The name is taken by the time the code is used | The account opens; the welcome page offers "Choose another name", with class and pronouns filled in | Refusing the code, which would strand them |
| Who sees the welcome | Everyone who registers, once, then the tour. Players from before are not sent back | Leaving it to accounts with no character: nobody who applied would ever see it, or the tour |
| The welcome's picture | The guide's pinned Polaroid beside the letter; the row with the old picture and "Made this. Sorry." goes from that page | Keeping both |
| Gabe's square picture elsewhere | Cropped to the whole head (A in `avatar-crops.png`), nothing redrawn | Two tighter crops |
| How long an application waits | Seven days, fixed in the engine | A setting: no instance has asked for another, and a setting brings its own bounds, seed and screen |

The page also stops explaining worries nobody raised: no "nothing legally binding", no paragraph on what is kept, no
word on why every address gets one answer.

## 3. How it works

**The form decides the class in the browser.** Only the email, the invite where one is needed, the name, the class, the
pronouns and the version of the code of conduct leave the page. The answers do not.

**An application is one row, by address** (`applications`), written before the answer for every address alike. The
latest one wins. The first sign-in (`open_account`) reads it, makes the character by the same `create_character` that
New character calls, and deletes the row. If the name was taken meanwhile, the row is kept and marked with the new
account, so New character can fill itself in; making any character deletes it. A row marked with an account is the only
kind anyone can read back, and only that account can, which settles #1500.

**Sign in** asks the door which kind of address it is, after the page has been answered, as today. An address with a
login gets its code. One with none gets "No account uses this address", with a button to the form (where registration
is closed it says so, with no button). One that is a variant of an account's address gets today's variant email.

## 4. The masks

- The answer to an application, and to Sign in, is the same words in the same time for every address. What differs is
  only the email, which only the address's owner reads.
- "That name is taken" is said of characters on the board, which are public. A name that another waiting application
  asked for is never mentioned: it would say somebody applied.
- An application holds a class beside an address. No client can read the table; the one read answers a player about
  their own.
- An application sent for somebody else's address makes nothing unless that person uses the code. If they already have
  an account, their next sign-in deletes it and shows them nothing.

**Accepted:** someone who knows an address can apply for it after its owner did and before the owner uses the code; the
owner then gets a second email, and the later form is the one that counts. It costs a wrongly named character, needs
the address and the timing, and is held to three asks an hour. A secret kept in the browser would stop it and would also
break the email's button on another device.

## 5. The ways out

| State | How it ends |
|---|---|
| An application waiting | It is used by the first sign-in, replaced by a later one, or lapses in seven days |
| A name taken | "Choose another name" on the welcome page, or New character at any time |
| An application lapsed, the login made | Sign in still works: the account opens with no character, and the welcome says "Make your first character", as today |
| An invite spent meanwhile | The "no account yet" page takes another invite, and the character is still made |
| No account at that address | The email's button, or Register |
| Registration closed | The page and the email say so; an admin opens it |

## 6. The layers

The engine holds the form's shapes, the scoring, the page, the table, the emails and every plain word. Divided World
gives the form through a new field, `InstanceUi.application`: its title, sections, questions, weights and progress
lines. Every instance has a form, so there is one way to register and not two.

## 7. What is dark, and when it lights

One flag, `application-form`, covers the form, the server's part and the taken-name page. The last PR lights all of it
together, because Sign in may stop making accounts only at the moment Register shows the form. Three parts stand alone
and wait for nothing: the picture's crop, the scoring (nothing calls it), and the welcome page.

## 8. At a busy instance

One row for each address that applied in the last seven days, read by its key. Each new application first deletes the
lapsed ones, by an index on their date, so each row is deleted once. A sign-in reads one more row, by key. The welcome
is decided from boot, which every page already holds.

## 9. Open

- The two emails sent outside Supabase's own (this one and the variant) do not count toward Supabase's hourly cap. They
  are held by the door's limits: ten asks an hour from one network, three for one address from it.

**Settled after the plan was written** (the owner, 2026-12-30):

- The Strategy Guide keeps its words. "The strategy guide is publicly visible now, so it's possible somebody is reading
  it without having created a character or filled the application at all."
- The email for closed registration, and New character's line for a taken name, stand as the plan has them.
