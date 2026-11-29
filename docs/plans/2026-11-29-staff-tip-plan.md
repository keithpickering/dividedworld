# Telling a newcomer what the Personality Cores are: plan

Record, written 2026-11-29. The plan for `docs/plans/2026-11-29-staff-tip-design.md`, superseding
`docs/plans/2026-11-07-staff-tip-plan.md` (#333, never merged). One build session builds it in one PR from `main`, in
one release.

Every task is test first: name the test, record its red run, then write the code. No `check-*.mjs` is added. No
migration and no SQL: a tip seen is kept by its key in `account_preferences.tips_seen`, whose check (`tip_keys_ok`,
`supabase/migrations/0068_tips.sql`) holds a key's shape, not a list. The fake's seasoned account marks every
`TIP_KEYS` entry seen (`engine/ui/data/fake.ts`) and the test world words every key (`engine/ui/test-world.tsx`), so
both take the new key with no edit.

The layers: Task 1 is the engine's (`engine/ui/tips/`, `engine/ui/thread/Post.tsx`) with the instance's words for it
(`instances/divided-world/ui/onboarding.ts`), together because `instanceUiProblems` refuses an instance missing a key
the engine has. Task 2 is the instance's alone. Task 3 is `e2e/`.

Every word Gabe speaks here is the owner's, approved in the design PR's review; a build session copies it exactly and
changes none of it. If a check refuses a word, the session asks the owner rather than rewording.

## Task 1: the `staff` tip, asked by a staff badge in view

Model: sonnet

Files: `engine/ui/tips/keys.ts`, `engine/ui/thread/Post.tsx`, `instances/divided-world/ui/onboarding.ts`, a new
`engine/ui/tips/staff.test.tsx`.

- `keys.ts`: add `'staff'` to `TIP_KEYS`, after `'first-card'` and before `'shine'`, and a line to the header's list:
  "`staff`: the first staff post's group bar in view in a thread, while the staff are switched on
  (docs/plans/2026-11-29-staff-tip-design.md)." It is not a tour key and has no action.
- `Post.tsx`, in `PostArticle`: the badge is the postbit's `kb-postbit-group` span (`engine/ui/postbit/Postbit.tsx`),
  found inside the article (`ref.current?.querySelector('.kb-postbit-group')`) after render. A `staffRef` holds it; an
  effect watches it with `watchInView(badge, setInView, { threshold: 1 })` (`engine/ui/shine/inView.ts`) only when all
  hold, read when the effect runs: `person?.character.staff === true`, the office is not `anonymous` (the stand-in draws
  no span anyway; say so in the comment), `!plain`, `useKayfa().settings.systemEnabled`, and
  `useTipsStore().unseen('staff')`. Then `useTip('staff', staffRef, { when: inView })`, called unconditionally (a hook),
  with `when` false whenever the watch is not registered. Keep the memo on `PostArticle` and `Postbit` intact: the new
  state lives in `PostArticle`, nothing new is handed to `Postbit`, and no new attribute is added to the span (the
  class finds it, and `StaffBadge`'s own `data-kb-staff` keeps its office value).
- `onboarding.ts`: add the tip, after `'first-card'`, exactly:

  ```ts
  staff: {
    title: 'The Staff',
    line: 'The game\'s moderation, a trifling thing, has been taken out of human hands and given to my fleet of Personality Cores. You can trust the Boss and Mod Bots to lead with great reason and nuance. (Results may vary)',
  },
  ```

  Where the owner's review of the design PR changed these words, the words as merged in
  `docs/plans/2026-11-29-staff-tip-design.md` section 3 are the ones copied.

Tests first, in `staff.test.tsx`, driving the in-view watch as `engine/ui/tips/shine.test.tsx` drives its loop (a
stubbed `IntersectionObserver` the test calls), on a thread rendered through the test world with an account whose tips
are on, welcome seen and tour seen (the shape `engine/ui/tips/inplay.test.tsx` uses), the settings' `systemEnabled`
laid over as true (as `engine/ui/guide/Guide.board.stories.tsx` lays it), and a staff post seeded with
`fake.seed.staffPost` as `engine/ui/thread/Staff.test.tsx` does:

- **Shows on the badge.** With the staff post's group span reported in view, a dialog named "Title of staff" shows, and
  the spotlight's target is that post's `.kb-postbit-group`. Red before: `'staff'` is no tip key.
- **Waits for view.** Out of view, no dialog; reported in view, the dialog shows.
- **Not with the staff off.** The same thread with `systemEnabled` false: no dialog, and the stub's `observe` is never
  called with a group span.
- **Not for a player's post.** A thread of player posts alone, all in view: no dialog, and no span watched.
- **Not for the stand-in.** A staff post under a veil's stand-in (office `anonymous`), in view: no dialog.
- **Not once seen.** An account with `staff` in `tipsSeen`, and one with tips off: no dialog, and no span watched.
- **Got it.** Got it calls `seeTip('staff')` on the fake, and a second staff post coming into view asks nothing more.
- **One a load.** Two staff posts both in view: one dialog, on the first reported.
- **Not over typing.** Focus in the composer when the span comes into view: no dialog this load.
- **The memo holds.** A render counter on `Postbit` (or the existing memo test in the thread's tests, if one counts
  renders) shows that a staff post's in-view change redraws no `Postbit`.

Run `engine/ui/tips/problems.test.ts` (it builds its tips from `TIP_KEYS`) and `instances/divided-world/ui/index.test.tsx`
(which runs `instanceUiProblems` on the real instance) and record that the latter is red before `onboarding.ts` has the
tip and green after.

## Task 2: the Guide's two sentences

Model: haiku

Files: `instances/divided-world/guide/strategy-guide.md`, `instances/divided-world/ui/index.test.tsx`.

Test first, in `index.test.tsx`, beside its other tests of the real instance: read the guide's text and assert it
contains "Under the Boss are the **Mod Bots**." and "ADMINISTRATOR beside the group bar is the Boss, MODERATOR is a Mod
Bot", and does not contain "The other Cores are **Mod Bots**." Record its red run.

Then, in `strategy-guide.md`, under `### Mod Bots` inside the `system-on` passage of `## The staff`:

1. Replace "The other Cores are **Mod Bots**." with "Under the Boss are the **Mod Bots**." and leave the rest of that
   paragraph unchanged.
2. Insert after that paragraph, separated by a blank line on each side, exactly:

   ```markdown
   You can tell them apart on their posts. ADMINISTRATOR beside the group bar is the Boss, MODERATOR is a Mod Bot, and a Core with neither holds no office right now and just posts.
   ```

3. Leave every other line unchanged.

Run `node tools/check-guide.mjs` and record it green.

## Task 3: e2e, the tip on a thread

Model: sonnet

Files: `e2e/onboarding.spec.ts`, `e2e/onboarding.ts` if a helper is needed.

- Add a test: an unseasoned account signed in, the welcome finished and the tour walked (`signInUnseasonedOnBoard`,
  `walkTour`), the staff switched on in the fake's settings, then a thread with a staff post opened on a fresh load: the
  dialog "The Staff" shows, pointed at that post's group bar; Got it closes it; a reload of the same thread shows no
  dialog. Seed the staff post on the fake as the e2e boards do (`e2e/boards/`), or open a thread the fake's world
  already holds with one.
- Run the whole e2e suite once (`--trace off`) and record it: a spec that opens a thread with a staff post on an
  unseasoned account with the staff on may now meet this tip where it met none. Where one does, the spec walks it or
  seasons the account first, as its own subject decides; never by turning tips off for every spec.
- Where the glass-text and a11y specs (`e2e/glass-screens.ts`, `e2e/a11y.spec.ts`) list the tips' scenes, add this one.

## Review focus

- A thread of staff posts (Staff Announcements, a meeting's minutes) on a fresh account: how many in-view watches
  register, and that they all go once the tip is seen or skipped, not at the next load.
- `PostArticle` and `Postbit` are memoized and drawn per post on every page of a busy thread: the new state must not
  redraw a postbit the memo used to skip.
- The switch read live: an instance that turns the staff off mid-load leaves no tip asked from a post already watched.
- The stand-in and every other place a postbit draws (a spun thread's origin box, a nested reply, a Mod's outcome
  post): the tip asks only where the design says, and never points at a hidden author.
- The words as merged are the owner's, byte for byte.
