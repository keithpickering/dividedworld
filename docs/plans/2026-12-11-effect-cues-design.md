Record, written 2026-12-11.

# Effect cues: a call to action pointing at the Mark, in place of the first-time callouts

A design session with the owner. Each decision below is the owner's answer to a question put to them, unless it is
marked as the session's own choice, which the owner confirmed with the whole design. The plan that carries it out is
`docs/plans/2026-12-11-effect-cues-plan.md`, with its acceptance pack `docs/plans/2026-12-11-effect-cues-acceptance/`.

It supersedes #1398 ("Fewer card callouts, and smaller ones", `docs/plans/2026-11-30-fewer-callouts-design.md` on that
branch, never merged). That design's theory holds, that many effects are puzzles and explaining them spends the
surprise. What it built does not: a smaller glass callout that still reflows a phone's board, still names the card, and
still decides by "has this player seen this card".

## 1. Where it starts

The first-time callout (`engine/ui/cards/Callout.tsx`; `docs/plans/2026-10-31-marks-and-the-lens-design.md`, section 5)
is a glass bubble off the first mark of a card kind the account has not met, with the card's name, its `CardUi.hint` and
Got it. The owner, opening the session:

> The styling for these is too obtrusive, yet not indicative of interactability. It is a large glass row that reflows
> the board, at least on mobile. Seems what we really need is a tooltip, which we've already built for the Reaction
> row, but with the addition of a close button. We don't need to give the name of the effect, and we don't need more
> than a few words, a call to action.

And on what a hint is for:

> How do they take that leap from "I am looking at an old forum, but with a goop splat" to "I can make the goop splat
> go away"? It's a crucial bit of training to overcome if somebody is to understand the fundamentals of the game.

From which the owner drew:

- The front door, which shows no callouts today (it mounts no `CalloutProvider`, so its marks register with an inert
  store), is the most important place to explain effects.
- Explaining effects is not a matter of "has the player seen this effect"; it is onboarding a player to the concept of
  effects. Learning that goop can be washed and tape lifted teaches a player to try it on other things.
- That is no return to over-explaining. A Steel Chair is what it is; a tooltip undermines it. That holds for most
  effects.
- An effect stands as it is and speaks for itself, and the Mark is where a player goes to reach the Lens and learn
  more. So the cue points at the Mark, and enters a second or two after the post is in view, "so there is a moment to
  be perplexed before a solution presents itself".

## 2. Which cards give a cue

**Decided:** a card gives a cue when its effect **stands between the reader and the post, and the way through is a
gesture the screen does not label**. The owner's line was "effects that obscure post content"; the session found two
edges, which the owner accepted:

- What it stands between may be the post's controls as well as its words: Heads Will Roll hides no word, but shakes the
  reaction row loose so a reader cannot react until they catch one.
- An obstacle that labels its own way out needs no cue: Stick Around shows its Break free control and its certify box.

So an additive effect with something hidden to do (Laugh Track, Graffiti's Draw, Kick Me) is left to be found, and so is
every card whose rule the screen cannot show (Blind Study, Mooch, Toll, Tattle-Tale, Off Day, the Happy Hearts, Present
For You, Take the Fall, Time Machine, Whodunnit, Jimmy Wails, Line Cutter): its rule is the Lens's.

Weighed, for the hidden-rule cards: a call to action wherever a reader has something to do ("Chip in!" on Jimmy Wails,
"Open it!" on Present For You), and a second kind of tooltip holding a plain statement of the rule, shown per card. The
owner: the first two are purely additive, the third hides information but changes nobody's path of action, so none of
them needs explaining.

`CardUi.cue`'s doc comment states the rule, so a new card starts from it. The engine's cover contract (`obscure`) cannot
be the source of the list: only Hot Box reports a cover through it today.

## 3. The cues

**Decided** (the owner's drafts, with three of the session's changes the owner accepted):

| Card | Stands between the reader and | Cue | Gesture | Followed when |
| --- | --- | --- | --- | --- |
| Whoops! | words (ink) | Scrub the goop! | scrub | a wash clears any of the reader's ink |
| Autocorrect | words (tape) | Peel the tape! | peel | a strip is lifted |
| AdFlock | words (ads) | Close the ads! | tap | an ad is closed or dragged aside |
| Hot Box | words (smoke) | Part the smoke! | sweep | the smoke parts |
| It's Curtains | the whole post | Open the curtain! | tap | the curtain opens |
| Below the Fold | the whole post | Unfold the post! | tap | the bar is pressed |
| Console Slog | the whole post | Type it yourself! | type | the first character is typed |
| Tune It Out | the whole post | Change the channel! | turn | a dial turns |
| Heads Will Roll | the reaction row | Catch an emoji! | catch | a loose reaction is caught |
| Graffiti | words, where tags lie | Tag the wall, or scrub it! | scrub | a tag is drawn or scrubbed |

The session's changes: "Unfold the post!" for "Unhide the post!" (it names the fold the reader sees, and the card);
"Tag the wall, or scrub it!" for "Add graffiti, or scrub!" (both actions in five words, the scrub echoing Whoops!'s, and
no state to read). "Change the channel!" stays: true, and funnier than "Tune it in!".

**The voice.** A cue is an onboarding tip, so CLAUDE.md puts it in the persona's voice, and
`instances/divided-world/voice/gabe.md` section 3 allows Gabe one exclamation mark, when he is selling a bad idea.
**Decided:** a cue is a call from the sidelines, not a sentence of Gabe's, and the guide says so in one line: "A card's
cue is a call, not a sentence: a few words and an exclamation mark." Each cue passes `specs/player-copy.md`: it
prepares the player and leaves what doing the thing shows for the player to find.

## 4. The gestures

**Decided** (the owner raised it; the session shaped it): each cue carries a small looping drawing of its gesture,
24 by 24, in the ⓘ's place, because "Peel the tape!" does not say "drag from one end" and a drawing does, which lets the
words stay few.

- **A shared set, the engine's.** Seven gestures, each named by the motion and never by a card: `scrub` (a wavy stroke
  drawing itself), `peel` (a drag from one end), `tap` (a press that rings), `sweep` (a stroke aside), `turn` (an arc
  round a pivot), `type` (keys pressed in rhythm), `catch` (a press closing on a moving dot). A card names one; a new
  card picks from the set, or the set grows by one.
- **One drawing for every pointer.** The path alone, with no hand and no cursor, so it serves a mouse, a finger and a
  pen.
- **The glass's accent** (`--kb-glass-sweet`), as the tooltip's ⓘ is; system colors under forced colors.
- **Reduced motion** shows the last frame standing still, the whole path drawn, so nothing of the meaning is lost.
  Motion Off is the same.

## 5. When a cue shows

**Decided:** not "has this player seen this card", but "has this player learned that effects can be worked".

- **On the board:** a card's cue shows until the account has **followed two different cards' cues** (`CUE_LESSON`, 2).
  From then no cue shows anywhere. Two, because one can be an accident (a drag while scrolling), and two different
  cards are the generalization. Skip all tips ends cues too, and Settings › Show tips again brings them back.
- **Followed is dismissed.** The owner: "I would also consider completion of the task onscreen to be equivalent to
  pressing the close button." Carrying out a card's call to action hides its cue and counts toward the two.
- **✕ is this card, for good** (the owner chose it over "this page only", which nags a player who keeps closing it, and
  "every cue", which lets one irritated tap end the lesson). A closed card's cue never shows again on the account, and
  closing does not count toward the two.
- **On the front door,** a visitor has no account to remember on, so the page is the memory: every cue can show on each
  visit, a ✕ lasts for the page, and once the visitor has followed two cards' cues on the page, the door's cues stop.
- **The session's choice: a card is followed whether or not its cue was up.** A player who scrubs the goop before its
  cue enters has learned the thing the cue teaches, so it counts: `followed` records a card whose cue is still due
  (not closed, not followed, the lesson not done) whatever is on screen.
- **The session's choice: opening the Lens from a cued mark hides that card's cue for the page.** The player went where
  the cue pointed; the cue is not closed, and does not count.

## 6. The cue on screen

**The world:** the glass, on a board page (`docs/plans/2026-10-29-two-worlds-design.md`). Its look is the glass
tooltip's (`engine/ui/glass/Tooltip.tsx`, `tooltip.css`): `--kb-glass-field` behind, a 2px `--kb-glass-sweet` border, the
glass's strong label type, with the gesture first, the words, a thin rule, and a ✕.

**Placement. Decided** (the owner chose it from a mockup drawn over the real front door, against above the mark and
below it over the words): **beside the mark, in the post's date row**, its right edge a little left of the mark, its
tail pointing at the mark, vertically centered on it. The date row is the one strip of a post that is mostly empty, so
the cue covers no words and no postbit ("An obstacle blocks only what it sits on": a cue that teaches clearing a cover
must not be another one). Where there is no room (the row's own text would be under it), it stands above the mark with
its tail down, as the reaction tooltip does. While a cue shows, its mark wears a ring in the accent, so the line from the
words to the Mark is drawn twice.

**In the page, not portaled. The session's choice:** the reaction tooltip is portaled to the page's body, which would
put a ✕ at the end of the tab order. The cue hangs in the marks strip instead, as the callout did. The strip is out of
the page's flow (marks.css), so nothing reflows on any screen, the tab order is mark, then ✕, then the post, and the cue
moves with its post with no scroll listener.

**Entrance. The session's proposal, which the owner took:**

- A cue's clock starts when its post's content area is in view: the part of it in the window is at least half its own
  height, or half the window's, whichever is less (a post taller than two windows still counts). It enters after
  **1.5 seconds** in view without a break (`CUE_DELAY_MS`); a post that leaves first resets its clock.
- It unrolls leftward from behind the mark in about 250ms on the glass's overlay easing; the mark gives one small bump
  and takes its ring; the gesture starts its loop once the cue has landed. Reduced motion: a short fade, the gesture
  still, the ring without the bump. Motion Off: it is simply there.
- One at a time: of the posts whose clocks have run, the topmost shows. A cue waits while a spotlight tip shows or a
  takeover holds the screen. When a cue goes, the next post in view needs 1.5 seconds counted from then. So the door
  can teach Whoops!, Autocorrect, Below the Fold and It's Curtains in turn on one visit, until two are followed.
- A post that leaves the window while its cue shows takes the cue with it, quietly: not closed, not followed, and it
  can come back.
- **Screen readers:** while it shows, the cue's words are the mark's description (`aria-describedby`), so focusing the
  mark says "Scrub the goop!". The ✕ is a button named "Close tip", the next stop after the mark. Pressing it returns
  focus to the mark. The cue is no live region and takes no focus. The mark opens the Lens, where every obstacle's
  keyboard path already is ("An accessible path costs what the obstacle costs"), so pointing at the Mark is also the
  accessible route.
- The first cue shown on a page load spends the load's tip budget as the group `cue`, so no spotlight tip comes after
  it on that load, as a callout spent it before; cues of the same group come in turn.

**Where it hangs. The session's choice:** from a post's own strip in a thread and on the front door, where the strip
hangs from the date row. A spun thread's ORIGIN box and a character's postbit strip show none.

## 7. What goes

- **The callout** (`engine/ui/cards/Callout.tsx`, its phone room-making, its CSS in `marks.css`, its tests and stories)
  and **`CardUi.hint`**: all thirty hints, the fifteen puzzle hints becoming cues and the fifteen hidden-rule hints
  left to the Lens.
- **`EffectProps.met`**, replaced by **`followed`**, which only the ten cued cards call, at the moment in the table in
  section 3. The seven other cards that call `met` today (Laugh Track, Kick Me, Present For You, Blind Study, Steel
  Chair, Time Machine, Whodunnit) stop.
- **The `first-card` tip. Decided** (the owner chose to retire it, against folding "The mark explains every card" into
  the first cue, and a spotlight tip on the first mark): the cue already points at the Mark, rings it and describes it,
  and saying "press the mark" in words as well is the over-explaining this design cuts. `TIP_KEYS` loses it, and the
  instance's `onboarding.tips` loses its words. An account's `tips_seen` that holds the key keeps it harmlessly.

## 8. What the account remembers

**The session's choice, confirmed with the design:** `account_preferences.cards_met` meant "met" under the callout's
rule, which no longer exists, so it goes, and two lists take its place:

- `cues_closed`: the cards whose cue the account closed with ✕.
- `cues_followed`: the cards whose cue the account followed.

Each is written by its own function, `close_cue(card)` and `follow_cue(card)`, as `meet_card` wrote the met list: a key
in lowercase words joined by hyphens, kept once, at most 64. `restore_tips` (Show tips again) empties both. The
migration drops `cards_met` and `meet_card`; no player is waiting on what the old list held. `preferences_answer` and
`boot` name the two lists and not the old one. A client already loaded when the migration lands reads no `cards_met`
(its reader falls back to none) and gets a refusal from `meet_card` (its callout swallows it), so the old page degrades to
showing callouts until reloaded, which is acceptable with no players.

## 9. The rules it touches

- **No player is ever stuck:** the cue is a hint, never a state a player is in. It ends on ✕, on following it, on its
  post leaving the window, on opening the Lens from its mark, on Skip all tips, and by itself once two cards are
  followed. Show tips again brings cues back.
- **A response never proves a private fact:** both lists are the account's own preferences, read by their own account
  alone (the table's row policy, unchanged). Nothing a cue does is sent to or seen by another player. The front door
  calls no API; its memory is the page's.
- **The layers:** the engine has the cue, its store and pacing, the seven gestures, `followed`, `CUE_LESSON` and
  `CUE_DELAY_MS`, and names no card. The instance has each card's `cue: { words, gesture }` (through `CardUi`), each
  effect's call to `followed`, and the words.
- **At a busy instance:** only marks whose card has a cue still due register with the page's store, and only their
  posts are watched for view; once an account has learned the lesson, nothing registers. Registering compares with the
  topmost candidate alone, as the callout store did. A page of a hundred posts with no obstacles watches nothing.
- **Portable by construction:** the two columns are plain SQL, and the export carries them as it carried `cards_met`.
- **Write in American English:** the cues are.

## 10. Open

Nothing.
