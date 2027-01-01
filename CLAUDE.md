# Working rules for this repository

A rule enters this file when an incident earns it. Each section opens with its rule in one bold sentence, so the file
can be scanned; the conditions a session acts on follow it. Each rule's incident and the owner's words that earned it
are in `docs/working-rules/<slug>.md`, where the slug is the rule's heading, or a standing permission's bold name, in
lowercase with each run of other characters turned into a hyphen. Read it when a rule is in question. The rules carried
in at the first commit were earned in the project this machinery was first built in. Their incidents are not retold
here, and that project's subjects and data do not appear in this repository. `tools/check-working-rules.mjs` holds the
shape: a heading, one bold sentence, then prose, and a record for every heading.

This repository builds **KayfaBB**, an open-source engine for a kayfabe forum game: a message board where each person
plays several masked characters with hidden classes, everything anyone does is a public Act, and an arbitrary machine,
The System, runs the board. It is built for a small circle of people who know each other, so that any character might
be someone you know; small is a choice of play, never a limit of the architecture. **Divided World** (dw.gripe) is its
first instance, for the MFGG and Minus World community. The words this file uses: a **player** is the person behind the
masks; an **account** is their login; a **character** is a mask; an **Act** is the unit everything is made of; **The
System** is the machine (the Director, its Mod Bots, appeals). The design that settled these is
`docs/plans/2026-10-28-kit-step-1-design.md`.

**How a task starts here:** a plan before code, made with the owner by a design session
(`.claude/skills/design-session/SKILL.md`); the plan carried out task by task by a build session
(`.claude/skills/build-session/SKILL.md`), in the PRs the plan marks (one build session for each); the plan's acceptance
tests written for the design session by a separate test-writer and laid in by the build, and the builder's own tests
first, each with its red run; a claim of done shown with the output that proves it; a root cause found before a fix; and
a spec reviewer and a quality reviewer on each task. A small fix reported by the owner skips the design session and its
pack (Small fixes, below). No process skill is read for these. This repository holds only its own skills
(`.claude/skills/`), which carry the practices to the sessions that use them. This file and the person's own
instructions take precedence over the repository's skills, which take precedence over default behavior.

## A hotfix is for a player being harmed

**A bug that is harming players now may be met with the smallest safe fix, and its proper fix is filed the same day;
everything else is built the way it should stand, however long that takes.**

Harm is one of three things: players are locked out or stuck, players' words are being lost, or something private is
being shown. A hotfix changes no more than the harm needs, takes the path of a small fix (Small fixes, below) with its
tests, reviews and green CI, and names in its PR the issue that holds the proper fix. Where it needs a schema change or
a design choice, the owner decides first.

Nothing else is urgent. A design is never scoped down for a deadline or for how few are playing: a design session plans
the form the change should keep, and a follow-up is for a separate concern, never the proper version of this one. A
first PR may be small where it is the first step of the full design and the plan says what follows. How many players or
Acts an instance holds says what a change gains now ("Weigh a design at the scale of a busy instance"), never how far
to build it. A session that finds itself trimming a design to save time asks the owner instead.

## This repository copies; it never imports

**Machinery arrives here by copy from currents, the project it was first built in; nothing here depends on that
project, and none of its product enters this repository.**

No shared git history, no package dependency, no submodule, no fetch at build time. Copied files lose their origin's
literals and keep their header comments' reasoning, and each check arrives with the test that drives it red. The
porting session attaches currents read-only and works from `docs/plans/port-manifest.md`, which names what was copied,
what it became and what was left behind.

## KayfaBB never knows which instance it runs

**The engine never imports from an instance; Divided World's classes, postcards, Mod Bot personas, prompts, theme and
copy plug into the engine's interfaces, and the engine moves to a repository of its own when KayfaBB is first
published as open source.**

Until then both live here, in two layers: the engine, and each instance's content beside it. The boundary is held by a
build check from the first commit that adds code to either side, driven red once on a planted import. A feature that
cannot be built without the engine knowing an instance's name is a sign the interface is missing, and the plan says
which interface it adds. Once the engine has its own repository, this one holds Divided World alone and maintains no
other community's instance.

## The System acts; it never destroys what a player wrote

**The System decides on its own, inside effects the code defines and bounds; nothing it or any player does destroys
the words a player wrote, and a move that reshapes a board is shown to admins before it lands.**

The System's arbitrariness is the game's chance: a model encouraged to be unreasonable, reading the state of play the
way a game director does, so that a ruling feels earned or cruel rather than a coin flip. So no person signs its
rulings in play. What bounds it is the code: every verdict, reward and punishment it can give is one of a fixed list of
choices the code maps to an effect with limits, and a model's free text is never read as a choice. Its words may be
posted, or become a card's words within the bounds that card's own rules check for any player: a card a Mod Bot plays
is a game move like a player's, it lands at once, and an admin can end it after it lands. A player's post may be
shredded, redacted, splatted or autocorrected, but each of those is a layer over the original, which survives and can
come back by the game's own means or an admin's. A move that reshapes a board (creating, merging, restricting or
renaming one) or permabans a character goes to admins about 24 hours before it lands and lands unless one holds it, and
an admin can reverse any move after it lands, so an admin can override The System while the illusion holds, and an
instance whose admins are away never stalls.

## Append-only

**An Act is never edited in place; every change is a new Act, and what a post or a character shows now is computed
from its Acts.**

An edit, a postcard, a punishment, a reversal and a transfer are each an Act beside the ones before them. A state that
changes often during play (how much of a splat is washed away) lives in a row of its own that the Act it belongs to
points at, never in the Act. Nothing here has an UPDATE on an Act's content.

## No player is ever stuck

**Every state a player, a character or a post can be put in names its way out, and a dead end found anywhere is filed
as an issue the day it is found.**

The game may be unfair; it may never be a trap. A ban from a board, a splat, a timebomb, an appeal waiting on The
System, a locked thread, a full warn bar and every state added later each say how they end: by themselves within a stated time, by a
player's act on the screen where the state shows, or by an admin. A plan that adds a state names its way out, and a
change that adds one builds that way out in the same change.

## The fiction may lie; the log never does

**What The System and its Mod Bots say in character may bluff and mislead; what a player's own log says was done to
their characters is always true, and the out-of-character screens speak plainly.**

The bluffing is the game. The log is what lets a frustrated friend step back and see that a game is being played. So
the log names which Act did a thing, what it changed and how much Aura moved, in plain words, and it never reveals
what is hidden: who reacted, or anyone's class. Settings, the account, errors and anything about real moderation are
written plainly and honestly, for a player's understanding, never in character. The glass never speaks as The System
or as any character in play; its one voice is the instance's developer persona. It speaks on the Updates page, written
only by admins in the running instance and never by a model, and in the instance's own welcome page, Strategy Guide and
onboarding tips (on whatever page a tip appears), which are committed to the repository and approved by the owner in
review. The persona may tell tall tales about himself and about where the game came from, which no player could take
for the game's rules, and may be cheerfully wrong about how his own decisions will turn out. Whatever he says about how
the game works, what is switched on, and what was done to a player's characters is always true: the glass's copy may
joke wherever it describes the game, but never bluffs about it. An Easter egg may go unmentioned: the glass and the persona may leave a hidden thing out so a player can find it, as long
as nothing they say is made false by it, and once a player finds it, it works as the log and the glass describe what it
does.

## An accessible path costs what the obstacle costs

**The forum itself is fully accessible; a game obstacle's accessible path gives every player the same challenge,
never a way around it.**

A website aims at no friction; a game balances usability against difficulty, and a standard written for websites,
followed to the letter, leads a game to no difficulty at all. So reading, posting, navigating, settings and the log
meet the usual standards: contrast, focus, keyboard and labels. The site's name and tagline on the masthead are
decorative text, held to no contrast ratio: a reader who cannot make them out loses only the name of the site they
already know they are on, so a theme may letter them as its look asks. The board's title bar's words are decorative
text too: they repeat the page's title, which the browser's tab and a screen reader already give, so a player's two
colors are held to no ratio. Its buttons hold to contrast, focus, keyboard and labels as the rest of the forum does, but
to no target size: Minimize and Close are a toy and Maximize is a full screen the device already gives, so on a phone
they keep a small drawing, smaller than the toolbar's icons as a 2003 browser's were. Everything else on the masthead (its focus
ring, its loading status, its search) holds as the rest of the forum does. A card or a game effect that is meant to be tough to
get through has an accessible path that takes about as long and costs about as much as the one it replaces: Whoops!'s
wash control is timed like a scrub, and reduced motion makes Stick Around's snap-back instant, but it still snaps back.
The front door, shown to a visitor who has no settings yet, draws card effects at their full colors unless the device
asks for more contrast: it demonstrates the game, and a reader who needs contrast gets it from their device's own
setting.

## An obstacle blocks only what it sits on

**An effect that covers part of a post's words blocks a reader only from the words it covers; what lies clear of it is
pressed, tabbed to, read out, selected, copied and quoted as on any post.**

A reader may want one part of a long post, so clearing a few lines is enough to use those lines. A cover makes the
post's words inert as a whole only when it sits on the whole post (a shut curtain, a fold). A press is judged where it
lands, against the cover as it stood just before the press, so the clearing the press itself opens does not count. Tab,
a screen reader and a selection are judged word by word: a word is covered when half of it or more is hidden. A copy or a
quote is judged when it is made and leaves the covered words out. A card says what it covers through the engine's cover
contract, and the engine holds the gate, so a card supplies only its model. A plan that adds a covering effect says what
it covers and how each of those paths is judged.

## An effect fills the post, border to border

**An effect drawn on a post is designed against the content area the post is shown in, the bordered box that holds the
words, in a thread and in a spun thread's ORIGIN box alike: it fills that box border to border, and may leave it where
leaving is the joke; the words' own unbordered box is never its container.**

The content area's borders are the frame the game draws on. Whoops!'s ink and Feelin' Fab's foil fill it, and an
effect that breaks out of it is funny because there is a frame to break. An effect sized to the block of text draws a
rectangle with no border of its own inside the post, which reads as a fault and leaves the frame meaning nothing. What
an effect acts on may still be the words alone: it may hide, dent or clear them, and a sweep may travel their lines.
What it fills is the content area. An effect that marks particular words (a note that points at a phrase, a highlight)
is placed against those words and fills nothing; this rule is about what covers or fills. A plan that adds an effect on
a post says which box it fills and, where it leaves the content area, why that is funny. Whatever a reader presses
inside the area stays pressable or is plainly covered.

A post is shown in more than one place, and each has a content area. In a thread it is the post's body, between its
bars and borders. In a spun thread's ORIGIN box it is the box under its band, out to the box's other three borders,
whether the box shows the post live or as it was at a moment. An effect on the post shown there fills that area as it
fills the post's body in its own thread, and its floor and walls are that box's borders. A place added later that shows
a post in a bordered box says where its content area is, and the effects fill it.

## A response never proves a private fact

**No page, payload, Realtime event, presence update or timing may be computed from a private fact, so nothing the
system says proves one or lets a player measure it; who owns a character, a character's class, who reacted, and
whether an address has an account are private.**

What characters do in public, and when, is play. Working out who is behind a mask from the clues it leaves ("you never
see Superman and Clark Kent in the same room") is part of the game, and the system does not hide those clues: when a
character posted, when its avatar file was written, a mask dropped the hour a story broke, which masks read a thread.
What it never does is answer from the private fact itself: a count of players where it could count characters, an
amount that changes when the same player reacts again, a quota shared across a player's masks that someone else can
see, a refusal or a delay that differs with who owns the target. Before a response depends on anything, ask whether it
is computed from a private fact, and who could trigger it and watch. A clue the game would rather not give is a design
choice, never this rule's duty.

A player may make one of their own private facts public: a character's class, by a reveal or a Turn announced with its
old class. From then that fact, as of its date, is public, and nothing else about it is.

The one exception is The System's own scoring: it reads who reacted and who owns what to settle, and shows only each
settled window's sums. In a very quiet stretch a sum can still be read; that is accepted, with no noise added. Nothing
live, and nothing else, is computed from a private fact. The live estimate is not that exception: it leaves out only the
caller's own reactions, counts every other as anyone's, and the settlement is exact.

## Portable by construction

**Supabase is the platform and self-hosted Supabase is the way out; the game's rules live in plain SQL and pure
TypeScript, every model call goes through one provider-neutral interface, and an instance's export is complete and
round-trips.**

No rules module imports a vendor client; a Supabase client lives only at the edges. Migrations, policies and functions
are plain SQL. An instance can swap its model provider or switch The System off. A test proves that an instance
exported and imported again is the same forum, because the community this is built for has lost forums to the software
under them before.

## Weigh a design at the scale of a busy instance

**A design choice is weighed against a busy instance, with many players, characters, threads and Acts; a count from
today says what a change gains now, never on its own whether it is worth building.**

A small cast is how the game is meant to be played, and that is a choice about play. Many players may become a problem
for the game's design; they must never become a problem for its architecture. Where a design's cost grows with players,
characters, threads, Acts, reactions or viewers, the design says how it behaves at a busy instance's scale, and that is
what it is chosen on.

## A guard that has never been red is not known to work

**Every check has a self-test that drives it red on a poisoned input before the check is trusted, and the pair travels
together.**

A check that has only ever passed proves that it runs, not that it detects. Write the self-test with the defect the
check exists to catch, watch it fail, then make it pass. `check-*.mjs` and `test-*.mjs` are one unit; the build refuses
a check without its test.

## Built means the plan's tests pass

**A plan's acceptance tests are written before the code, and the build never edits them; a test the build finds wrong
is an amendment the owner merges.**

The design session settles each task's `Boundary:` and `Spec:` with the owner. A separate test-writer, a fresh subagent
briefed with the spec alone, writes the acceptance tests and the stubs they import into a pack beside the plan. They
test only through the boundary and mock nothing in the repository. A case fails before the build unless it is marked
`[holds]`, and `.github/workflows/acceptance.yml` proves the pack red on its base. The build lays the pack in, which
means committing it unchanged as its first commit (`node tools/acceptance.mjs lay <pack> --pr <n>`, or with no flag
where the plan has no `PR:` lines).

`tools/check-acceptance.mjs` fails the build if a laid test differs from its pack or from its newest amendment. A build
that finds a test wrong writes an amendment, `amendments/<NN>-<test file's base name>`, with a README line `<NN>
<target> (Task <n>): <reason>`. It lists each amendment in the PR, which then waits on the owner, unless every
amendment in it only renumbers a migration (Merging, below). Deleting a laid test takes an empty amendment, or the
acceptance workflow fails. A visual task says `Acceptance: by eye:` and what the owner checks. Plans dated from
2026-12-11 carry these lines, one task to a `## Task` section; earlier plans are unchanged. A plan lands in the PRs it
marks: each task's `PR:` line names its PR, and the build of a PR lays only its own tasks' tests, proved red on its
merge base.

The builder's own tests are written first as before. `tools/check-mutants.mjs` (`npm run mutate`) holds a sample of the
lines a PR changes, one mutant on each and at most 50 for a PR, to a test that notices it changing. Module-level
strings, code that runs only as its file loads, and the dev and test doubles a player's build never runs are held to no
test. A sampled survivor is killed by a new test or answered in the PR description under exactly `## Equivalent
mutants`, one line `path:line:column mutator: reason`. It runs each sampled file against the nearest few of the tests
that import it directly, never a sweep, within a budget for the whole check, plus every test the PR adds or changes, and
is not transitive. A pick the cap leaves untested is reported so, and the build splits its PR along the plan's tasks;
only a one-task PR that still runs past the cap is the owner's question.

## A half-built feature is dark

**A plan that lands in several PRs keeps what a player could reach dark behind a build-time flag until its last PR
lifts it, so a deployed instance never shows half a feature.**

A flag lives in the engine's registry (`engine/flags.ts`) or in an instance's own, made with the engine's factory, so
the engine never learns an instance's flag names. It is lit in tests, stories, the dev server and the e2e build, and
dark in every deployed build. The server stays dark by what a PR leaves out: no grant, policy, trigger on an existing
table or schedule reaches new code before the lift, and a new edge-function path refuses while its flag is dark. A plan
names its flags on a `Flags:` line, and one task of its last PR carries `Lifts:` for each. That task deletes the flag's
registry entry, so the type check finds every read left behind. Its acceptance test sees the feature reachable as
deployed, and it brings the feature's Guide, tip and welcome copy and its grants. `tools/check-flags.mjs` fails on a
flag whose plan does not lift it. A cut between PRs never separates a state from its way out, flag or no flag. Flags are
build-time only: lighting one on a running instance is a design of its own.

The owner may choose the day a finished feature arrives, such as a new card. Its lifting PR is then built, reviewed and
green, and waits for the owner's word; the first release after it merges brings the feature.

## Two lists that must agree are one list

**A build step is added once, in the one `STEPS` list in `tools/build.mjs`; a relation between two lists that is only
stated has already drifted.**

Two command chains that are "the same except for one step" diverge the first time somebody types a step into one of
them. The runner is one array; `--check` prepends the type check to it, and a self-test asserts that is the only
difference. CI runs the same two commands: `npm run typecheck` as its own step, then `npm run build:ci`.

## A test that builds its own subject cannot tell you the subject is missing

**Every check that reads a database says which database it reads, refuses when it cannot tell, and something compares
the repository's migrations against the deployed one.**

A migration suite replayed from zero into a throwaway proves the migrations' content and says nothing about whether
they were applied anywhere. A guard that could be pointed at the throwaway by mistake would report perfect agreement
over exactly the question it exists to ask.

## Record every schema change as a migration in the same change

**Every SQL change applied to any database gets a migration file in the same commit.**

Applying SQL by hand works and leaves the repository behind the deployed database. Both directions drift: a migration
written and never applied is the same defect mirrored, which is why the rule above exists beside this one.

## Write in American English

**What a player reads is in American English ("select" and not "tick", "-ize" and not "-ise", "color" and not
"colour"), and so is every current document written or edited here; a record is left as written.**

## Cost is a column, not a report

**Every model call lands in a ledger row against an instance, priced from the provider's own usage block; the tier the
usage block reports is the sole authority on what was billed.**

Prices live in one table per provider with a verification date, and a model missing from the table throws rather than
pricing at zero. The ledger is reconciled against each provider's bill monthly, because the table drifts and an
unpriced call disappearing from the budget is the silent failure the ledger exists to prevent.

## A validator tighter than the schema is a place a paid answer goes to die

**Trim a bound the model overshoots by one, reject only what cannot be repaired without inventing content, and name
the predicate that failed.**

A provider's structured output cannot express a list length or a word count, so those bounds are checked after the
fact. Rejection is right for a field that cannot be repaired without inventing content and wrong for a bound overshot
by one, which is the ordinary way a model treats "at most six". Ask what a rejection costs before choosing it, and
write the trim on the call's record.

## Three unrelated timeouts are not a poison pill

**Retry a transport failure on the request itself, count only consecutive crashes toward a cap, and keep a dead run's
full record.**

A scheduled job collects any background failure rate there is. A crash counter with no window is a lifetime counter. A
5xx or a fetch that never answered is retried where it happened; a database error is a fact about the request and is
thrown at once.

## A path in prose is a claim, and it rots in silence

**A path or script named in a current document must exist, or the sentence must say it is gone; a record is left as
written and only reported on.**

Documents declare which kind they are (`specs/2026-10-28-doc-layers.md`). A dead reference in a current document fails
the build; a dead reference in a record is listed in the build's tail and never edited away, because the record's date
is what it is for.

## A rule that fights the product is asked about, not obeyed into a worse product

**Where a rule followed to the letter fights the game's premise and could make it worse to play, the owner is asked to
clarify it, since it is likely the rule that is the problem; until the owner answers, the work that turns on it waits
and every other rule applies unchanged.**

The premise a rule is read against is the one this file states: a kayfabe game among people who know each other, where
The System's arbitrariness is the fun ("The System acts; it never destroys what a player wrote"), the masks hold
("A response never proves a private fact"), and a player can always step back and see the game ("The fiction may
lie; the log never does").

Asking is the whole of the remedy. The rule is neither followed into the worse result nor set aside: the work that
turns on it waits, and the rest goes on. The question names the rule, what following its letter would do to a player,
the case that shows it, and a proposed rewording. It is filed as an issue the day the conflict is found, so that it
outlives the conversation, and the owner's answer is written into the rule before the work that waited goes on. Ask
once per rule and kind of case, and never about friction that costs a player nothing: a rule that only makes the work
slower is not fighting the product.

## A standing permission is written down, or it is only remembered

**What the owner lets a session do without asking is listed here; anything not listed is asked, each time.**

A permission a session relies on is a rule like any other, and a rule lives in this file. The owner starts each
session from the app: a design session designs with the owner and commits a design and a plan; a build session builds
one plan, or one PR of it, reviews it and owns its PR. The owner merges, except as Merging below allows.

- **Closing an issue.** An issue is closed with the kind of close and a link to where its work went. *Fixed*: a merged
  PR's `Closes #N` closes it, and where a PR did not say so, a session closes it with the merged PR's link once main is
  shown to carry the fix. *Duplicate*: closed with a link to the issue kept, after anything only the duplicate held is
  copied onto the kept issue. *Won't fix or obsolete*: only on the owner's word. A dead end, a rule that fights the
  product or a question waiting on the owner is never closed as won't-fix or obsolete; it closes when it is fixed or
  answered, or as a duplicate of an open issue of the same kind.
- **Build sessions, and every subagent**, touch no deployed database, bucket or connector, and test against Postgres
  on localhost.
- **Preparing a new project.** When the owner asks for it in that session, a session may build a new Supabase project for
  an instance, following the README's steps, up to the seed: create the project (the owner agrees to any cost first) and
  its keys, set Auth, email, the CAPTCHA and the rate limits, set the functions' secrets, deploy the functions, add the
  two Vault entries, and read the project back to check all of it. It may also set the sending domain in Resend and the
  site's variables in Netlify where the README says to. This covers only a project that has never been seeded and that the
  `production` environment does not name. The schema push, the seed, the Release and its GitHub secrets, opening
  registration, making an admin, and the export or pause of the old project stay the owner's. Keys the session needs are
  saved by the owner as network secrets, and a value it must carry from one place to another is piped, never shown. A
  build session or a subagent does none of this.
- **Secrets** are never printed, pasted or asked for.
- **Tidying.** A change may tidy what it passes through, and leaves it cleaner than it found it.
- **Merging.** A session that dispatches build sessions merges their PRs, its own design and plan PRs, and the owner's
  PRs the owner asks it to merge, once the PR's head is green in CI, it has no merge conflict, its review findings are
  answered, and no question to the owner waits on it. What merges reaches the players in the next nightly release, its
  migrations included, so these wait for the owner's yes to that PR:
  - one that adds or changes a migration, or an access policy or grant;
  - one that touches sign-in, registration, what is private, or bans and other moderation;
  - one that changes what play earns, costs or pays;
  - one that changes this file, or whose work waits on a rule that fights the product (one the owner was asked to
    clarify, whose answer is not yet written into the rule);
  - one that adds an acceptance amendment, including an empty one that removes a laid test ("Built means the plan's
    tests pass").

  The owner's yes to a PR with a migration is the go-ahead for the release to apply it; applying one to an instance by
  hand is asked each time. A renumbering needs no yes of its own: it changes only a migration's number, because main
  took the old one, in the laid test's or its migration's file name and wherever either file names that number. The
  session that merges it reads the difference first, and an amendment that changes anything a test checks waits as
  before. A PR that only writes a design, a plan or its acceptance pack changes nothing players reach, whatever its
  subject, and is held to the last two of those alone. A PR that builds the owner's recorded answer to a question about
  applying a rule needs no second answer to it. A dark PR, one whose plan's flag still covers what it changes, merges
  without waiting on its by-eye or by-ear checks; its plan's lifting PR waits until every such check of the plan is
  answered. Before a release that carries something risky to players, the session that merged it tells the owner what
  it is.
- **Ticking the license box.** A session that opens a PR ticks the template's license box, "I license this
  contribution under the terms of the folders it changes", for the owner. It leaves the box unticked, and says why in the
  PR, when the PR carries new material made by the owner or anyone else that was not meant to be offered under the
  folder's regular terms, such as art, sound or writing supplied with other terms in mind.
- **Small fixes.** A bug the owner reports, whose fix changes no rule, schema, engine interface or laid acceptance test
  and needs no design choice the owner has not already made, is filed as an issue and built by a build session with the
  issue as its spec: no design session, plan or acceptance pack, but the builder's own tests first with their red run, a
  root cause before the fix, and both reviewers. The issue says what the fix is and what it leaves alone. A fix that
  turns out to need any of those goes back to the owner as a design, and the issue says so. A small fix to code a plan's
  flag still covers reads the flag through the registry and merges as a dark PR, and the plan's lifting PR lifts it. A
  small fix's PR merges as Merging allows.
