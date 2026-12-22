Record, written 2026-12-21.

# The Pound's re-debut: plan

An adopted character's first post for its new player is preceded by the debut band, reading "Re-debut". The owner's idea,
settled 2026-12-21; the design is section 9 of `docs/plans/2026-12-21-the-pound-design.md`, on the band of
`docs/plans/2026-12-15-debut-band-design.md`.

One PR of two tasks, since the function's new columns have only the thread as a caller. It is optional, and is built once
PR 16 of `docs/plans/2026-12-21-the-pound-plan.md` (the lift) is on main. It stands in a plan of its own because a plan's
flag lifts in its last PR (`tools/check-flags.mjs`), and this comes after that one. It has no flag: it is complete in
itself, and shows nothing until a character has been adopted. Its pack is
`docs/plans/2026-12-21-the-pound-re-debut-acceptance/`.

**The masks.** Everything here is computed from `acts_public` and `characters_public`: the `placed` placements and the posts
after them. No caller is read, so every reader gets the same page. The band looks the same when the player who gave the
character up is the one chosen. It says a new hand may be at work, which the placement already said in public.

**Ways out.** No state is added and nothing is written.

**The layers.** All of it is the engine's. The band's hit is the debut's, already the instance's.

**At a busy instance.** One index probe for each placement of each author on the page, on `acts_entrances`, and one for the
placements, through an index on the kind's targets.

## Task 1. Which posts are a return

Model: sonnet

**Files:** `supabase/migrations/0524_re_debut.sql` (numbered above main's newest when built; `character_entrances` dropped
and made again with two more columns, keeping its search path, its generic plan and its grants; `thread_page` copied from
its newest migration with the two fields added to `people`; a partial index on `acts (target)` for placements, unless one
stands), an amendment to the laid `supabase/tests/0489-entrances.acceptance.sql`, its SQL test, the export's and the cold-read budget's lists where they name either function.

A placement targets the `give_up` Act, whose character is the one placed. `character_entrances` runs with its caller's
rights and `authenticated` cannot select from `acts`, so it reads both from `acts_public`. `supabase/tests/0491-entrances.sql`,
a builder's test, lifts the function's one `return query select` and requires its reads of the Acts to use `acts_entrances`;
the query keeps that form, or the test is changed with it and the PR says why.

The laid 0489 test holds each of `thread_page`'s `people` to an exact list of keys. The amendment adds `returns` and
`returning` to the list as PR 9 of the Pound's plan left it, so this PR waits on the owner.

Boundary: supabase/migrations/0524_re_debut.sql, supabase/tests/setup/fixtures.sql

Spec:

`character_entrances(chars uuid[]) returns table (character uuid, entrance uuid, entered boolean, returns uuid[],
returning boolean)`. `character`, `entrance` and `entered` are as today `[holds]`.

The **return** of a character after an adoption is its first row in `acts_public` of kind `post`, `spin`, `unmask` or
`announce` whose `created_at` is later than the adoption's and, where the character was adopted again, not later than the
next adoption's; by `created_at` and then `id`. An adoption is a `placement` Act whose payload's `verdict` is `placed`,
targeting a `give_up` Act of the character's.

- `returns` holds the id of each return that is a `post` or a `spin`, oldest first; never the character's `entrance`; and
  is `{}`, not null, where there is none.
- `returning` is true when the character has `entered`, has been adopted, and has no return yet after its latest adoption.
  Else false.
- A placement whose verdict is `nobody`, and a `reclaim`, change neither.
- A return that is an `unmask` or an `announce` is no entry of `returns`, and ends `returning`.
- A character adopted before it ever posted: its first post is its `entrance`, and not in `returns`.
- A post under a live author veil is no return; the character's next post that is not veiled is, until the veil ends.
- A staff character has `{}` and false.
- `thread_page`'s `people` each have `returns` (a list) and `returning`, equal to this function's row.
- `anon` cannot run it; `authenticated` can `[holds]`.

Acceptance: `supabase/tests/0524-re-debut.acceptance.sql`

## Task 2. The band in the thread

Model: sonnet

**Files:** `engine/ui/thread/event.ts` (`debutCard`, `EventCard.again`), `engine/ui/thread/EventFace.tsx` (the eyebrow),
`engine/ui/thread/Thread.tsx` (the band before each post in its author's `returns`; a post heard live from an author who is
`returning` draws it, and the author stops returning, as `entered` works today; an `unmask` or an `announce` heard live
stops it too; a `placement` heard live makes its character `returning`), `engine/ui/data/api.ts` (`Entrance` and
`ThreadPerson` gain `returns` and `returning`), `engine/ui/data/fake.ts`, `web/src/data/supabase.ts`, a story beside the
debut's, and a sentence in the Strategy Guide's Pound section only if the owner asks for one.

By eye, in the PR: the owner sees a re-debut play in a thread, at rest, and with motion off, beside a first debut.

Boundary: engine/ui/thread/event.ts, engine/ui/thread/EventFace.tsx, engine/ui/a11y.ts, engine/ui/test-world.tsx

Spec:

```ts
export interface EventCard { /* as today, and: */ readonly again?: true }
export function debutCard(name: string, again?: boolean): EventCard;
```

- `debutCard(name)` and `debutCard(name, false)` are as today, with no `again` key `[holds]`.
- `debutCard(name, true)` is the same card with `again: true` and the sentence "{name} re-debuts."
- `EventFace` draws the eyebrow "Re-debut" where the card has `again`, and "Debut" where a debut's has not `[holds]`.
  Everything else it draws for the two is the same, and neither draws a class.

What `Thread.tsx` draws, and when, is by eye here and held by the builder's own tests, one for each clause of its Files
line above; so are the two fields in `api.ts`, the fake and the Supabase client.

Acceptance: `engine/ui/thread/re-debut.acceptance.test.tsx`, and by eye: the band before an adopted character's first post, live and on a page loaded after

## Review focus

- **A page read against a live post.** A read answered before the post was written says `returning`; the band must play once
  and stay on the first post, as the debut's live entrance does.
- **A character adopted twice in one thread**: two bands, each before its own post.
- **`thread_page`'s budget**: the added probes on a page of a hundred authors, none of them adopted.
