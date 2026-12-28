Record, written 2026-12-21.

# The Effects Deck at full definition: design

A design session with the owner, amending `docs/plans/2026-12-05-effects-deck-design.md` (issue #1451) before any of
its plan was built. Every decision of that design stands unless this one changes it, and its text is left as written,
as a record. The plan `docs/plans/2026-12-21-effects-deck-plan.md` replaces `docs/plans/2026-12-05-effects-deck-plan.md`
whole: nothing of the earlier plan was built, so a build session works from the new plan alone. Its acceptance pack is
`docs/plans/2026-12-21-effects-deck-acceptance/`.

## 0. Why it was opened

The owner, 2026-12-21: "We now have visual effects I am really happy with on all posts, so it seems like a good time to
actually record this thing. Can we check the plans and see if there are any concerns?" The session read the plan
against main and found these:

- **The pile-up cannot land.** It names nine cards, and every one declares `drawsEffect`, which a post holds at most
  eight of (`postEffects: 8`, `instances/divided-world/settings.ts`). The plan's own pile-up test would fail.
- **The camera films a lesser game.** A probe of the film camera (`tools/hype/camera.mjs`), 2026-12-21, found that its
  headless browser:
  - reports no hovering pointer (`(hover: hover)` false), so the glass's light (`engine/ui/glass/light.ts`), its lit
    controls, glitter's pickup (`engine/ui/shine/flakes.ts`) and Whoops!'s cursor never run;
  - draws WebGL with SwiftShader, a software renderer, which the haze's moving loop refuses
    (`engine/ui/glass/haze-motion.ts`, `isSoftwareRenderer`), as do Steel Chair's solids
    (`instances/divided-world/ui/steel-chair/solid.ts`). Its decoder also answers `powerEfficient: false`, which the
    haze refuses as well;
  - shows a playing video's frames on its own schedule, not the camera's: a video's `currentTime` keeps the film's pace,
    but its frames are presented on about half the filmed frames, with runs of three or more frames between them, so
    the haze, which draws on each presented frame, moves in jumps. The haze's loop and Tune It Out's channel clips are
    videos.
- **The run sheet predates two weeks of work.** Every live play now has a landing (the play landing,
  `docs/plans/2026-12-16-play-landing-design.md`); AdFlock has sounds, music and three toys
  (`docs/plans/2026-12-19-adflock-toys-design.md`); the effect bands set the order between kinds of effect
  (`docs/plans/2026-12-18-effect-bands-design.md`).
- **Smaller things.** The mixer now sets a loop's `loopStart` and `loopEnd` (`engine/ui/audio/mixer.ts`), which the
  score must keep. Hot Debate's theme key is `hot-rod`. The hype stage's story already runs near the accessibility
  sweep's 30-second limit (#1995, #2126). The one-account design (`docs/plans/2026-12-18-one-account-design.md`, not
  yet built) folds `+tag` addresses together, which touches the snapshot's reader account.

What stands, checked on main: the roster is still exactly the 22 cards that declare `drawsEffect` plus Glitter Bomb and
Feelin' Glam; there are still seven looks; the glass's screens are done (Task 11, #1708, merged 2026-12-14), so the
first design's gate is passed; and the adapter calls the snapshot makes all still exist.

## 1. Decisions

Each was put to the owner one at a time, with alternatives and a recommendation.

1. **Full definition, everywhere** (the owner: "We want moving smoke for sure, we should show all effects at max
   definition (this would include haze in the HUD, glass pointer highlights etc)"). The deck shows every effect and the
   glass at the most the game draws on the best device it supports.
2. **How: a film switch in the engine** (the owner, over a tools-only spoof of the GPU's name and the decoder's answers,
   and over filming on the owner's own machine with a real GPU). The camera stays the cloud's frame-exact camera, so any
   session can film a take again. The page is told to draw its best by switches a story sets, as Steel Chair's solids
   already are. The earlier plan's "no task changes `engine/`" is lifted for this one switch. Weighed: the spoof lies to
   every check the engine adds later, so a new check would drop the deck back to stills with no error; the owner's GPU
   makes the owner the only one who can film, and leaves the video clock to solve anyway.
3. **THIS leaves the pile-up** (the owner, over Feelin' Fab, Steel Chair and Graffiti). The pile-up is eight cards:
   Graffiti under the words; Whoops!, Steel Chair, Feelin' Fab and Autocorrect on them; Hot Box, It's Curtains and Tune
   It Out over the row. THIS keeps its own segment.
4. **Every play lands** (the owner, over the first play of each segment only, and over landing only after the play
   form). Every play in every segment arrives live, so its landing and sting play as a player sees them: a segment's
   first play, its stacks and its further examples alike. About 1.15 s each at Smooth; the deck grows by about 28 s for
   the first plays alone.
5. **AdFlock: the flock and the Wiggler** (the owner, over every toy and over the flock alone). The ads arrive with their
   sounds, close, dodge and spawn more, one is dragged by its title bar, and the reader plays the Wiggler, pressing his
   segments red until he gets mad. The catching toy and the keygen are left for players to find.

## 2. Full definition: what it covers

The deck's stage draws every path below at its best, and the plan's proof take shows each.

| What | What drops it today in the camera | What the deck does |
|---|---|---|
| The glass's light, its lit controls, the lit hosts | `(hover: hover)` false | The camera emulates a mouse: `hover`, `any-hover` as `hover`, `pointer`, `any-pointer` as `fine` (`Emulation.setEmulatedMedia`, which the probe showed answers all four) |
| Glitter's pickup, Whoops!'s cursor, Graffiti's fine-pointer rules | `(hover: hover) and (pointer: fine)` false | The same emulation |
| The haze's moving loop, behind the page and in the HUD's panes | a software renderer; `powerEfficient: false` | The engine's new story switch, `allowSoftwareMotion(true)` |
| Steel Chair's solids | a software renderer | Its existing story switch, `allowSoftware(true)` |
| Hot Box's fog and Steel Chair's puff | the shared cost ladder stepping down a rung over `FOG_BUDGET_MS` | Its existing story switch, `forceFogLevel(0)`, the top rung |
| The haze's loop, Tune It Out's clips, a video in a post | a playing video runs on its own clock | The camera steps every video to the film's clock, one frame at a time (below) |
| Smoke, motion, contrast, text size | a preference | Smoke `full`, motion Smooth (`full`), contrast and text size at their defaults |

**The haze's switch.** `engine/ui/glass/haze-motion.ts` gains `allowSoftwareMotion(on)` and `softwareMotionAllowed()`,
beside `isSoftwareRenderer`. While it is on, `createHazeMotion`'s choice of source does not refuse a software renderer,
and takes the first source the decoder calls `supported`, whether or not it is `smooth` and `powerEfficient`. It still
refuses no WebGL, no MediaCapabilities and reduced motion. A change of the switch starts the check again, as a change of
the loop does. Nothing in the app calls it: only the deck's story, and the engine's own tests. It is the engine's, not
Divided World's, because the haze is the engine's.

**The video clock.** Before the page loads, the camera's `init` puts a script on it that holds every `HTMLVideoElement`
the page makes, whichever way it is made. The page's `play()` and `pause()` are kept as what the page asked for, and the
element itself stays paused. On each filmed frame the camera sets each playing element's `currentTime` to where it would
be had it played at its own rate on the film's clock (wrapping a looped one), waits for the element to show that frame,
and only then asks for the frame. So `requestVideoFrameCallback`, `currentTime` and the picture all agree with the film.
Paused elements are left where they stand. If a seek cannot finish while the page's virtual time is paused, the task
that builds this stops and asks the owner, naming what it measured. A fallback (the loop's frames decoded ahead with
ffmpeg and handed to the element) is weighed then, not now.

**The score keeps the stepped videos.** A media element's `play`, `pause` and `seeked` are written on the score at the
film's times, so Tune It Out's channel sound follows its stepped picture.

**What it costs.** A software renderer drawing the haze, the fog, the solids and the foil at 2880 by 1620 is slow: the
deck renders in hours, not minutes. The camera is frame-exact, so slowness never shows in the film. Takes are filmed one
segment at a time (`shoot.mjs --segment`), so a change refilms only its own segments.

## 3. The run sheet, as amended

The earlier design's section 4 stands, with these changes:

- **Every segment lands.** Every play arrives live through the fake's Realtime path, so the landing draws. A play-form
  segment runs: the form, cut to about 1.5 s as before, then the landing in full. The label wipes in on the first
  landing's hit, and holds as the earlier design says.
- **Segment 15, AdFlock (Minimal Green):** "Ads arrive with their popup sounds, close, dodge and spawn more; one is
  dragged by its title bar; the reader presses the Wiggler's segments red until he gets mad."
- **The pile-up:** eight cards, landed one after another, each with its landing: Graffiti; Whoops!, Steel Chair,
  Feelin' Fab and Autocorrect; Hot Box, It's Curtains and Tune It Out. The reader tunes the dials, opens the curtain,
  parts the smoke, scrubs the ink and peeks the tape. The look changes with each layer cleared. The alternates replace a
  card, never add one: Below the Fold replaces It's Curtains, and AdFlock replaces Tune It Out, each only if the engine
  refuses the card it replaces in this set, and the take's JSON says so.
- **The stacking order** is the engine's: the effect bands decide which kind draws over which. The take checks each
  layer as it lands and clears; it never reorders one.
- **The looks are named by their theme keys:** `house` with `mode=light` or `mode=dark`, `blue-steel`, `midnight`,
  `hot-rod` (Hot Debate), `fan-site` and `minimal-green`. The look counts and the no-two-in-a-row rule stand.

## 4. The session's own choices

The owner confirmed these with the design.

- **The fixes with no choice in them.** The score records `loopStart` and `loopEnd` with `loop`. The deck's story draws
  the small sample world (`world.sample.json`) by default, the snapshot only when asked (`world=snapshot`), so the
  accessibility sweep reads a small page well inside its 30 s.
- **The reader account.** The snapshot's reader is an account with no character, on an inbox of its own, not a `+tag` of
  the owner's: once the one-account design is built, a `+tag` folds into the owner's own login. The owner has said a
  second account for testing is within the code of conduct ("There's no reason to have multiple accounts for
  non-testing purposes").
- **One plan, replacing the old.** The 2026-12-05 plan is a record; the new plan restates what of it stands, so a build
  session reads one file. It is dated after 2026-12-11, so it carries `PR:` lines, `Boundary:` and `Spec:` lines, and
  an acceptance pack.
- **No flag.** Nothing a player can reach is added. The haze's switch is a function only a story calls, and the deck's
  stage is drawn only by the story route and Storybook, on the fake.

## 5. The rules

- **The layers.** The haze's switch is the engine's. The deck's stage, world, run sheet and label are Divided World's
  (`instances/divided-world/ui/deck/`); it calls the engine's switch and its own two (Steel Chair's and the fog
  ladder's). The camera, the video clock, the score, the snapshot, the takes and the edit are the repository's tools
  (`tools/deck/`, `tools/hype/camera.mjs`). The engine learns no instance's name.
- **The masks.** Unchanged from the earlier design, section 3. The switch reads nothing and sends nothing.
- **Ways out.** No state is added that a player, a character or a post can be put in.
- **At a busy instance.** Nothing here runs in an instance.
- **The fiction and the log.** Everything on screen except the label and the end card is the game drawing itself, now
  at its best.
- **An accessible path.** Unchanged: the deck films full motion, as the earlier design chose. The switch changes no
  reduced-motion path; under reduced motion the haze stays still with the switch on.

## 6. Open

- **Where the deck is published**, and whether the front door or an Updates post links it (from the earlier design).
- **Whodunnit?'s reveal line** (from the earlier design).
- **The music**, chosen by the owner once the edit prints the deck's length.
- **The video clock's fallback**, if stepping a video under paused virtual time cannot work (section 2).
