Record, written 2026-12-11.

# Captions that say what the screen does not: design

Decided with the owner in a design session on 2026-12-11. The plan is `docs/plans/2026-12-11-caption-levels-plan.md`,
and its acceptance pack is `docs/plans/2026-12-11-caption-levels-acceptance/`. This changes the caption stack's store
and its inputs (`engine/ui/audio/captions.ts`, `engine/ui/audio/sound.ts`, `engine/ui/audio/types.ts`), adds one
account preference with its Settings row, and gives each of Divided World's sounds a kind. The stack's look, its
counts and its placement (`docs/plans/2026-11-20-sound-stack-design.md`) are unchanged.

## 1. Why

The owner asked for a critical look at the captions: "subtitles fly on and off the screen while all sorts of incidental
sound effects play." What the session found:

- **Every sound is captioned, always.** `SoundSlot.caption` is required and never empty, and the sound stack's design
  kept every caption when Game sounds is off. Sound is off by default (`0200_sound_preferences.sql`), so the most
  common view of the board is a muted reader shown a caption for every game sound.
- **Much of it repeats what the screen already shows.** "Tape lifts", "Sponge scrubs", "Ink squelches" and "Chair
  clangs" describe an action the reader is watching, usually one they caused. Captioning practice (broadcast
  guidance, and games' "subtitles and sound effects" modes) leaves out sound synchronized with visible action that adds
  nothing to it. The banner toy is the plainest case: its sounds are captioned only while heard, so its only audience
  is a reader who hears the jump while watching the mushroom they made jump.
- **A heard sound's caption lasts the sound.** `sound.ts` says it for `r.lengthMs`, so the coin, the bump (under
  400 ms) and Autocorrect's pick-up (270 ms) flash for a fraction of a second, less the fade in. A caption nobody can
  read is the churn the owner saw.
- **The live region follows the stack.** A screen-reader user hears "Tape lifts" over the sound itself, and polite
  announcements queue behind whatever they were reading.

Some captions are the only way a muted or deaf reader gets something: Laugh Track's audience, a lid landing out of
sight, a drumroll before the curtain, Tune It Out's channels. Those stay.

## 2. What was decided

1. **Each sound names its caption kind, per slot.** `SoundSlot` gains a required `captionKind: 'important' |
   'incidental'`, beside the caption's words. An *important* sound tells the reader something the screen does not; an
   *incidental* one accompanies something the reader can see. `play()` takes an optional `captionKind` for one play, as
   it already takes `caption` for one play's words. A media element's caption (`element()`) carries its kind with its
   words. *Weighed:* every play naming its kind (every card must remember; the slot is where the words already live),
   and a split by bus (interface incidental, game important), which keeps "Tape lifts" and "Chair clangs" important.
2. **A Captions setting: Off, Important sounds, All sounds; Important by default.** An account preference,
   `captions`, in the Sound section of Settings after the two sound rows. Important shows the important captions;
   All shows today's every caption; Off shows none. The default is the same for an account that exists now: the
   migration moves everyone to Important, as it would a new account. A visitor, who has no settings, gets the default,
   as with every other preference. *Weighed:* the same three with All by default (today's busy board stays the first
   view), and Important and All with no Off (important captions as the only cue a muted reader gets, always on). The
   owner chose an Off a player can pick.
3. **The live region follows the setting.** What is drawn is what is announced: Important announces important
   captions, All announces all of them, Off announces nothing. *Weighed:* announcing only important captions even
   under All, and announcing important captions under Off with nothing drawn. One setting has one meaning.
4. **A caption shows at least 2500 ms.** A said caption lasts the longer of its sound and `CAPTION_MS` (2500 ms), heard
   or skipped, which is what a skipped game sound already gets. Repeats still fold into one counted line. *Weighed:* a
   1500 ms floor for heard sounds with 2500 ms kept for skipped ones (two numbers), and a reading time that grows with
   the words (a formula to tune). An interface sound is still captioned only while it sounds (the owner, 2026-12-07);
   the floor applies to it too.
5. **Divided World's sounds, by kind.** Confirmed by the owner, sound by sound:

   | Kind | Sounds | Why |
   |---|---|---|
   | important | `laugh-track.laugh-1`…`3`, `cheer-1`…`3`, `boo-1`…`3`, `chip-laugh`, `chip-cheer`, `chip-boo` | The audience's reaction is the card's whole content, and nothing drawn shows it |
   | important | `steel-chair.can-settle-1`, `-2` | The can's lid lands out of sight, 900 ms after it leaves |
   | important | `its-curtains.drumroll`, `present-for-you.rattle` | Build-ups: the anticipation is in the sound |
   | important | `its-curtains.crash`, `its-curtains.tada` | Stings: a comic beat, not a visible action |
   | important | `tuneItOut.hiss`, `.bars`, `.card`, `.weather`, and a clip's voice (`element()` in `tune-it-out/Cover.tsx`) | The sound is the channel's content |
   | incidental | `laugh-track.titter`, `.ooh`, `.grumble`, `.chip-murmur` | The stir as a reader nears a cue; the dotted underline already fades in with nearness, in the reaction's ink |
   | incidental | `steel-chair.hit`, `.settle-1`…`4`, `.ladder-settle-1`, `-2`, `.extinguisher-hit`, `.extinguisher-settle-1`, `-2`, `.extinguisher-hiss` | Seen as they happen |
   | incidental | `its-curtains.whoosh`, `present-for-you.pop`, `.fizzle`, `kick-me.thud`, `.rip` | The visible outcome |
   | incidental | `below-the-fold.open`, `.close`, `.slam` | The door is drawn |
   | incidental | every `autocorrect.*`, every `sponge.*`, `whoops.goop`, `whoops.splat` | Foley under the reader's own hand |
   | incidental | every `banner-toy.*`, `banner-toy.over` included | The reader is playing it and watching it |

   The lid and the visible landings share the words "Clatter" and differ in kind: under Important the lid's line shows
   alone; under All they count on one line, as now. *Weighed:* the stirs as important (a muted reader's clue to which
   reaction is near; the underline's ink already says so), and the stings as incidental.
6. **The words in Settings.** The row's legend is "Captions", its choices "Off", "Important sounds" and "All sounds",
   and its sentence: "Words for the sounds the board plays, shown whether or not sound is on. Important sounds are the
   ones the screen doesn't already show you." Game sounds' sentence drops "Every one is also shown as a caption.",
   which would no longer be true, and reads "Sounds that cards and other game effects make on the board. An iPhone set
   to silent keeps them silent." *Weighed:* naming examples in the sentence, and a shorter sentence leaving the rest to
   the choices' names.
7. **Laugh Track's rules text keeps its promise true.** "Every reaction is also shown as a caption, so it works with
   sound off." becomes "Every reaction is also shown as a caption unless a reader has turned captions off, so it works
   with sound off." *Weighed:* dropping the sentence, and keeping it as it was.

## 3. How the store holds a level

The session's own choices, confirmed by the owner with the whole design:

- **A level, and a kind on every say and hold.** The store gains `setLevel(level)` and `level()`, `'important'` until
  told. `CaptionWords` gains a required `kind`. A kind is *shown* at a level when the level is `all`, or the level is
  `important` and the kind is `important`; nothing is shown at `off`.
- **A say not shown is dropped.** No line, no count, no announcement, and it never appears later.
- **A hold not shown is kept, hidden.** It is in no line, counts toward no limit and announces nothing; raising the
  level shows it at once, without an announcement (holds announce nothing today). A release ends it either way.
- **A say folds only into a line that is shown.** Under Important, the lid's "Clatter" does not disappear into a hidden
  line; under All, a line said with both kinds is important, so lowering the level keeps it.
- **Lowering the level removes the shown lines it no longer shows,** at once and without an announcement (not as a
  leave, which announces a total), and their timers. Raising it shows the hidden holds; a said line already dropped
  does not return.
- **The level reaches the store with the sound preference.** `SoundPreference` gains `captions`, and
  `setSoundPreference` passes it to the store. Every screen that holds the account's preferences already calls
  `setSoundPreference` with the whole of them (`engine/ui/account/preferences.ts`, `web/src/App.tsx`), so no call
  site learns a second list ("Two lists that must agree are one list").

## 4. Within the rules

- **The layers.** The kind, the level, the store and the Settings row are engine code and name no card or caption.
  Divided World's content says each of its sounds' kind through `SoundSlot.captionKind` and its one `element()` call.
- **The masks.** The setting is the account's own, read by that account alone like the rest of `account_preferences`.
  Which captions show depends on the reader's own setting and the sound's slot, never on who cast a card or owns a post.
- **Ways out.** Nothing a player, a character or a post can be put in is added. A hidden hold ends at its release as a
  shown one does.
- **An accessible path.** Captions are the forum's own accessibility, not a game obstacle. A reader who needs every
  sound described picks All; the default describes what the screen cannot.
- **The fiction and the glass.** The Settings copy says plainly what each choice does; the Game sounds sentence stops
  promising a caption for every sound, and Laugh Track's rules text names the exception.
- **Portable.** One migration in plain SQL, with the column in the export round-trip.
- **Release order.** A new column with a default and a new optional parameter of `set_preferences`; the client sends
  `captions` only once it is deployed, and a release applies migrations before it deploys. One release, as the window
  title bar's colors were (`docs/plans/2026-12-10-window-titlebar-plan.md`).
- **Two worlds.** Settings is the glass; the row is the glass's existing `Choice`. No board screen changes.

## 5. Open

Nothing the owner left open. An instance that adds a sound decides its kind; the engine's type makes it decide.
