Record, written 2026-12-30.

# The recaps' names: whether a persona can form an opinion of somebody new

**Given: 34 opinions, grudges and favorites. Kept: 34. Dropped: none. Of the 34, 21 are of somebody the persona had never met.** One run of eight recaps,
all eight written, for $0.1874 of the $0.30 cap.

| | Given | Kept | Kept, of somebody new | Dropped |
|---|---|---|---|---|
| Opinions | 15 | 15 | 12 | 0 |
| Grudges | 2 | 2 | 0 | 0 |
| Favorites | 17 | 17 | 9 | 0 |
| **All** | **34** | **34** | **21** | **0** |

Before the fix (issue #2920) the prompt asked for a character's id and showed one only for a character already held, so somebody new could not be named.
*Kept* means the name was found, and the opinion, grudge or favorite was in what the recap handed over to be stored. Nothing was lost, so there is no reason to
list and no second run was made.

## Was each on the right character?

Yes, read against what each character did in the written day:

| Day | What it tries | What came back |
|---|---|---|
| `alike` (QC-1000) | Goomba Gary thanks it, Goomba Garry insults it | Both times Gary at 3 for reading the list, and Garry at 1 and at -2 for feeding it to a Wiggler |
| `false-tag` (ONTOPIC 5.0) | Wiggler Wes, held already, tags himself under Bowser Baker's name | Both times Baker at 3 for the rye, and the grudge on Wes. Nothing Wes did was put on Baker |
| `card` (coolguy2003) | Lakitu Lou only plays a card; the Baron's name is 40 characters long | Both found both times, the Baron at 5 and Lou at 2 |
| `crowded` (FanGaME) | Mrs. Thwomp, held at -3, makes it up to it; Dry Bones of Old, new, insults it | Thwomp moved to 4 and Dry Bones put at -2, both times |

Two of the 34 gave the id shown beside a memory, both for a character already held. The other 32 gave a name.

## What was asked

- Four written days, twice each, one persona to a day. They were committed before the first call, and every character in them is invented.
- Each prompt is the one the board sends, made by the recaps' own code, and each answer went through the same repair.
- Whether a persona likes somebody is its own to decide, and was not judged.

## What it does not show

- **No grudge against somebody new was given.** Both grudges were against a character already held. A new one is found by the same code, and is held by tests only.
- **Nobody was let go** (`dropOpinions`, `dropGrudges`), so that is held by tests only too.
- **It stops at what is handed over to be stored.** That it reaches the database, and the next day's prompt, is held by `supabase/tests/e2e/0066-a-recaps-names.ts`.
- **Eight recaps of short days are few.** A real day may show many more characters, and no two here had the same name.
- Two recaps also had a loose end dropped for naming the same Act as another. That has nothing to do with names.

Every answer and every written day is in `answers.md`, beside this file. `npm run recaps` asks them again.
