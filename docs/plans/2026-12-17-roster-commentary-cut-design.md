Record, written 2026-12-17.

# The Roster Report's commentary ends on a sentence: design

## 1. The ask

The owner, 2026-12-17: "ONTOPIC's posts have been getting cut off, which I haven't noticed on any other Personas."

The Dec 16 Roster Report, the season's first, opens with the Boss's commentary (ONTOPIC 5.0 is the Boss) and stops
mid-clause: "…Both moves are on topic for a season that is, after all, about where". Its call's ledger row records the
cut: `{"path": "commentary", "predicate": "maxLength(280)", "before": 384, "after": 278}`. Nothing else ONTOPIC writes
has been cut. Its chatter, minutes and turns all end on whole sentences, and their ledger rows show no trims.

## 2. The cause

`rosterCommentary` (`engine/system/roster.ts`) holds the answer to `COMMENTARY_MOST` (280), the same number the
prompt asks for, and cuts an overshoot with `cutAtWord`. A model counts characters loosely. It wrote 384 against a
request for 280, which is the ordinary way a model treats "at most 280" (CLAUDE.md, "A validator tighter than the
schema is a place a paid answer goes to die"). A word cut then leaves a post that stops mid-thought. Every other
persona text the engine bounds (chatter, minutes, concessions, owed lines) is cut with `cutAtSentence`. Only ONTOPIC
showed the fault because the report is the Boss's duty alone.

## 3. What was decided

**The prompt still asks for at most 280 characters. The answer is held to 400, and an answer past 400 is cut at the
last sentence that fits.**

- `COMMENTARY_MOST` stays 280, the number the prompt names.
- A new `COMMENTARY_ACCEPT` is 400, the bound `COMMENTARY_RULE` and `rosterCommentary` hold. An answer up to 400
  posts whole with no trim. Dec 16's 384 would have.
- Past 400, the commentary is `cutAtSentence(text, 400)` (`engine/system/chatter.ts`), and the trim is recorded with
  the predicate `maxLength(400)`.
- `settle/core.ts` checks, before it pays for a call, that the report's posts can be built with the longest commentary
  the call may give. It checks with `COMMENTARY_ACCEPT` characters, since that is now the longest.

Weighed and set aside:

- *Cut at a sentence and keep 280.* Dec 16 would have posted its first sentence, about 205 characters, throwing away
  most of a usual overshoot.
- *A bound in sentences* (ask for one or two, keep the first two). It is a new kind of bound for one call, and the
  character bound already holds the post's size.

## 4. The rules

- **No player is ever stuck; the masks; the fiction and the log.** Nothing changes: the commentary is the Boss's words
  in character, given public facts only, as before.
- **The layers.** Engine only (`engine/system/roster.ts`, `supabase/functions/settle/core.ts`). No instance copy changes.
- **Release order.** No migration, no setting. One release.

## 5. Open

Nothing.
