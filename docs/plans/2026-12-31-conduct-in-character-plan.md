Record, written 2026-12-31.

# The code of conduct, version 3: plan

Carries out `docs/plans/2026-12-31-conduct-in-character-design.md`. One task, one PR, instance content only: no engine
code, SQL, setting shape, grant or edge function changes. The acceptance pack is
`docs/plans/2026-12-31-conduct-in-character-acceptance/`.

**The PR waits on the owner's merge.** It adds one acceptance amendment, below.

## Task 1. The three sections and the version

Model: inline

**Files:**

- `instances/divided-world/ui/conduct.ts`: `version: 3`, and the `text` of `harassment`, `stop` and `onBoard` as in the
  Spec. Keys, titles, order and the other five sections stay. The header comment says that version 3 rewrites these three
  so that they follow the first section's distinction between the mask and the person, and names the design; its
  sentence that version 1's seven "stand unchanged" becomes true of version 2 only.
- `instances/divided-world/ui/index.test.tsx`, "Divided World's code of conduct": change the version to 3 and the title to
  match, first, and show its red run.
- The amendment, `<NN>-one-account.acceptance.test.ts` in `docs/plans/2026-12-18-one-account-acceptance/amendments/`, its
  line in that folder's `README.md`, and the laid `instances/divided-world/one-account.acceptance.test.ts` to match it.
  `<NN>` is the next free number when the build starts (14 on 2026-12-31).

**The amendment.** The laid test pins version 2 and all seven of version 1's texts. This plan's own test now holds the
version and the three new texts, so the amendment removes only those pins:

- `SEVEN` becomes `STANDING`: the entries `person`, `hate`, `reportAbuse` and `outing`, words unchanged.
- The first case holds that each of those four is in the code with the same title and text, found by key.
- The case "the code of conduct is version 2" goes.
- The case for eight sections keeps every assertion, with the first seven keys written out in order: `person`, `hate`,
  `harassment`, `stop`, `onBoard`, `reportAbuse`, `outing`.
- The settings cases do not change.

Its README line: `<NN> instances/divided-world/one-account.acceptance.test.ts (Task 7): the owner's decision of 2026-12-31
(docs/plans/2026-12-31-conduct-in-character-design.md) rewrites the harassment, stop and onBoard sections in version 3;
the pins on those three texts and on version 2 go, and that plan's own acceptance test holds the new ones. Nothing else
is looser.` It is written on one line.

Boundary: instances/divided-world/ui/conduct.ts

Spec:

- `conduct.version` is 3.
- The section with key `harassment` has the title `No sexual harassment.` and exactly this text: `Flirting, innuendo and
  dirty jokes between characters are fair game. Sexual remarks about the real person behind a mask aren't, and neither is
  getting graphic about someone's character unless they're playing along. Nothing sexual involving minors, ever, fiction
  included.`
- The section with key `stop` has the title `Stop when asked.` and exactly this text: `If someone tells you out of
  character that a joke or a storyline isn't fun for them, drop it, even if it's "just the game."`
- The section with key `onBoard` has the title `Keep it on the board.` and exactly this text: `Characters can threaten each
  other all day. Never threaten the real person, post their private information, or follow them off the site.`
- Each text is one line with single spaces; the line breaks above are this document's. Apostrophes and quotation marks are
  straight.

Acceptance: `instances/divided-world/conduct-in-character.acceptance.test.ts`

## Review focus

- **The amendment.** Check that it loosens only the version and the three texts, and that every other assertion of the laid
  test is still held.
- **A second telling.** Check that no other current copy (the Strategy Guide, the welcome letter, onboarding tips, the
  conduct emails) restates one of the three old rules.
