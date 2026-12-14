Record, written 2026-12-14.

# Glass interface sounds: design

The glass makes no sound today. This design gives it a small set of struck-glass sounds: a reaction's press, its last
three seconds, its undo and its landing; the menu opening and closing; a screen's pane arriving; a dialog; and the
controls. It takes up the sound half of #1722 from the event band's vocabulary
(`docs/plans/2026-12-14-event-band-design.md`, section 7). The motion half of #1722 is not here.

The reference is the bench, `docs/research/2026-12-14-glass-sounds/bench.html`, as it opens: the owner heard it over
four rounds on 2026-12-14, and its README holds each round's words.

## 1. What the owner decided

1. **The set**: "I'm happy with this pretty much as-is. Love the pentatonic scale." The material is glass, the
   countdown is a tick for each of the last three seconds, pitch follows position and quadrant, and there are no hover
   ticks. The rising charge and the hover tick are not built.
2. **Entrances have heft**: the dialog's two-note open and close were "a little too windows XP"; an entrance is a pane
   moving through the air. "Dialog noise is very nice now."
3. **A screen's pane is the heaviest**: "the H1 for each screen is a massive glass pane ... it should feel
   heftier/deeper than the dialog".
4. **Opening the menu**: "I like 'air and one low note'": the thump, the rising air and one low D. No chord.
5. **Captions** (asked 2026-12-14): only the cues a player did not just press for are captioned. A cue that answers the
   player's own press says no caption.
6. **Stacking** (asked 2026-12-14): when one press causes two cues, an arriving pane takes over from the press's own
   sound, and a leaving pane layers under the press that dismissed it. No call site says anything; the cue player holds
   the rule.
7. **The motion feel** (asked 2026-12-14): two renders of each pane. Smooth is the bench's; Snappy is the same pane
   0.7 as long at the same pitch; with motion off or reduced, only the seat is heard.

## 2. The cues

The engine knows twenty-four cue names and nothing of what they sound like. An instance names a sound for each.

| Cue | When | Varies by | Voice | Captioned |
| --- | --- | --- | --- | --- |
| `react.press` | a reaction is pressed and its grace begins | quadrant | hand | no |
| `react.tick` | three, two and one seconds before a held reaction lands | step 1, 2, 3 | event | yes |
| `react.undo` | a held reaction is pressed again | | hand | no |
| `react.land` | the stamp's impact | quadrant | event | yes |
| `picker.open` | the reaction picker opens | | hand | no |
| `picker.close` | the picker closes without a pick | | hand | no |
| `menu.open` | the glass opens over a board | feel | hand | no |
| `menu.back` | the glass closes back to the board | feel | pane | no |
| `tab.major` | a menu tab is pressed | step: the tab's place | hand | no |
| `tab.minor` | a sub-strip choice or a `Tabs` tab is pressed | step: its place | hand | no |
| `pane.screen` | a new screen's pane arrives | feel and side | pane | no |
| `pane.strip` | a new page within one tab arrives | feel and side | pane | no |
| `dialog.open` | an `Overlay` opens | feel | hand | no |
| `dialog.close` | an `Overlay` closes | feel | pane | no |
| `dialog.confirm` | a primary button inside an `Overlay` | | hand | no |
| `btn.primary`, `btn.secondary`, `btn.quiet` | a `GlassButton` of that kind | | hand | no |
| `dead` | a press that does nothing: an unavailable control, a landed reaction, the reaction cap, a stepper at its end | | hand | no |
| `toggle.on`, `toggle.off` | a `Tabs` toggle turns on or off | | hand | no |
| `step` | a `Stepper`, a `Choice` or a volume slider moves | step: the value's place | hand | no |
| `toast` | an alert's toast becomes visible | | event | yes |
| `refusal` | a `RefusalLine` appears | | event | yes |

Against the bench's table: `react.refused` and `refusal` are one cue, since a refused reaction is drawn by a
`RefusalLine`; `react.spent` is `dead`; the bench's `menu.tab` is `tab.major` at the press and `pane.screen` when the
screen arrives, because in the real glass a route loads between the two; `menu.strip` splits the same way; a switch in
the real Settings is a `Choice`, so it takes `step` (Off the low note, On the next), and the two toggle cues are for
`Tabs`' toggles.

**Voices** are the stacking rule (decision 6), held in one table:

- **hand**: one voice. Each cue takes over from the last with a 40ms fade. A dialog opening and the menu opening are
  hand cues, so they take over from the button that caused them: a click, then the pane.
- **pane**: one voice of its own, so a pane layers with the hand. A dialog closing layers under Confirm's chime; a
  screen's pane layers under its tab's note, as in the bench.
- **event**: up to four voices, never cut by a press: the ticks, a landing, a toast, a refusal.

A refinement of decision 6, for the owner to overrule: a new screen's pane does not cut its tab's note. The bench
plays them together and the owner chose the pentatonic notes; only a dialog and the menu's own opening take over.

Weighed: a prop on every button that opens a dialog (dozens of call sites, and an unmarked one stacks); and layering
everything (the busiest to listen to). Both were put to the owner.

## 3. How a cue varies

An instance's map is from a name to a sound key. A varied cue is asked for as `cue:variant`, and falls back to the
bare cue, and to silence when neither is named:

- **Quadrant**: `react.press:excitedPositive`. Divided World names all four for the press and the landing.
- **Step**: `tab.major:3`. A step with no sound of its own takes the highest named step below it, so a ninth tab or a
  stepper past the scale's top holds the top note. Divided World names twelve steps (the bench's two octaves of D
  major pentatonic from D5) for `tab.major` and `step`, two for `tab.minor`, three for `react.tick`.
- **Feel**: `dialog.open:smooth`, `:snappy`, and `:still` when there is no feel (motion off or reduced).
- **Feel and side**: `pane.screen:smooth:right` when the new screen comes from the left and travels right. Divided
  World names no `:still` pane for a screen, so with motion off a tab change is its click and note alone.

Each note is a file of its own. Weighed: one file played at a rate for each note, which the mixer can already do. A
rate shortens the ping and raises its click with the pitch, so the top tab would sound for a third as long as the
bottom one; the bench holds every length fixed, and the bench is what the owner chose.

## 4. Reactions

- **Press**: `react.press` in the kind's quadrant, when a press holds (the tile, the picker or a card's deck).
- **Countdown**: `react.tick` at three, two and one seconds before the hold is due, timed from the hold's own due
  time. Its notes climb (steps 1, 2, 3) to the landing. A hold with less than a second left has no tick. An undo, a
  landing, or leaving the page cancels the ticks still to come.
- **Undo**: `react.undo`.
- **Landing**: `react.land` in the kind's quadrant, when the row is told the send was accepted and draws its stamp. The
  sound's file opens with 150ms of air before its impact, and it is started so the impact meets the stamp's (32% into
  720ms on Smooth, into 480ms on Snappy, after the picker's exit when the kind came from the picker). With no stamp
  (motion off or reduced) it plays at once.
- **Refused**: the row's `RefusalLine` sounds `refusal`.
- **A landed reaction pressed**, and a press refused at the cap: `dead`.
- **Leaving the page** during a hold sends at once and sounds nothing.

A reaction row is on the board, in the House theme, and still takes these: the owner named reactions first. Everything
here is heard only by the player who pressed. Nothing is sent anywhere, and nothing is computed from a private fact:
the quadrant is the pressed kind's, which the instance's public list gives.

## 5. The menu, screens and dialogs

- **Opening**: `menu.open` when the glass mounts over a board. The first screen's own pane is not sounded then.
- **Back to the board**: `menu.back` when the glass is left for a board, by Back, by Esc or by the browser's back.
- **A tab**: `tab.major` at the press, with the tab's place as its step. **A new screen**: `pane.screen` when it
  arrives, by any route (a tab, a link inside a screen), from the side the screen already slides from. A change of page
  within one tab is `tab.minor` and `pane.strip`, lighter.
- **A dialog**: `dialog.open` when an `Overlay` mounts and `dialog.close` when it starts to leave, by any path. A
  primary button inside one is `dialog.confirm`. The Lens, a tooltip and the board's own modal make no sound.

## 6. Controls

`GlassButton` sounds its kind's cue on a press, `dead` when it is `aria-disabled`, and nothing while it is busy; a
`cue` prop names another or none. `Tabs`, `Choice` and `Stepper` sound as section 2 says. Settings' volume sliders
sound `step` as they move and keep their preview on release; the interface volume's preview becomes the primary
button's sound, which is what that bus now mostly plays (it was the banner toy's coin). A toast sounds when it becomes
visible, not when it is queued behind an open hand. A `RefusalLine` sounds when it mounts.

## 7. How the sounds are made

As the event band's: a seeded script with no dependency, `instances/divided-world/ui/sounds/glass/make.mjs`, writes
16-bit WAVs at 32,000 Hz, the same bytes on every run, held by a test. It renders the bench's four voices (the struck
pane with partials 1, 2.32, 4.25, 6.63 and 9.38; the click; the air; the thump) and the bench's room at its default
(two feedback delays, mixed in at 0.27), with the room's tail in each file. A pane that crosses is a stereo file; the
rest are mono. About ninety files, about a megabyte and a half, each fetched only when first wanted.

The files hold the mix: each is rendered at the bench's own level against the others, and one constant in the
instance sets the whole set against the game's sounds, by ear. They are not brought to a common loudness one by one,
which would make a tick as loud as a landing.

The script's shared parts (the seeded generator and the WAV writer, which `chip/make.mjs` holds today and the event
band's script will copy) move to one module beside the sounds folder, and each script that exists when this is built
imports it, with its bytes unchanged.

Weighed: synthesizing in the page (the event band's design weighed and left it: a caption, a gain and a preload are
per file); and waiting for recorded takes (the owner likes these, and a take can replace any file later).

## 8. The bus, the settings and captions

Every cue is on the interface bus, under the Interface sounds setting and its volume. That setting is off for a new
account, so the glass is silent until a player turns it on, or the front door's sound button holds it on.

Every sound has a caption, as every sound must, and each is incidental. The engine says a cue's caption only for the
four cues nobody just pressed for (decision 5): "Reaction lands", "Countdown ticks", "Alert chimes", "Refused". They
show at the All level, and only while they sound, as interface captions do. The set of important captions is
unchanged.

## 9. The rules

- **KayfaBB never knows which instance it runs.** The engine holds cue names, voices and the lookup. The files, the
  scale, the captions and the level are Divided World's, through `InstanceUi.glassSounds` and `InstanceUi.sounds`. An
  instance that names none has a silent glass.
- **A response never proves a private fact.** Nothing here is a response: every cue is local to the player whose press
  or alert caused it. A sound file is a public static file.
- **No player is ever stuck.** No state is added.
- **The fiction may lie; the log never does.** The sounds say nothing in character and claim nothing. A `dead` cue
  sounds only where a press truly did nothing.
- **An accessible path costs what the obstacle costs.** No sound carries anything the screen does not show; reduced
  motion drops the whoosh with the movement it belongs to.
- **Weigh a design at the scale of a busy instance.** The cost that grows is a thread page's reaction rows, each with
  the cue hook and, while a reaction is held, three timers. Files are fetched on first use and decoded once.

## 10. Open

- **The level** of the set against the game's sounds, and each caption's words: the owner's, by ear and by eye in the
  build's PR.
- **The Snappy renders and the seats** were not in the bench. The owner hears them first in the build.
- **Motion across the glass** stays with #1722.
- **The event band's sounds** are on the game bus and are not touched.
